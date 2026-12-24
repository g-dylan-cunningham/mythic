import { defaultPrintavoRequestGate, type PrintavoRequestGate } from "./request-limit.ts";

type PrintavoConnectionResult =
  | {
      ok: true;
      status: number;
      url: string;
      data: unknown;
    }
  | {
      ok: false;
      status: number | null;
      url: string | null;
      error: string;
      data?: unknown;
    };

export type PrintavoOrder = {
  amount_outstanding?: number | string | null;
  amount_paid?: number | string | null;
  approved?: boolean | null;
  id: number;
  custom_created_at?: string | null;
  customer?: {
    company?: string | null;
    email?: string | null;
    phone?: string | null;
    phone_number?: string | null;
    full_name?: string | null;
    name?: string | null;
  } | null;
  due_date?: string | null;
  formatted_custom_created_at_date?: string | null;
  lineitems_attributes?: PrintavoLineItem[] | null;
  order_nickname?: string | null;
  order_subtotal?: number | string | null;
  order_total?: number | string | null;
  orderstatus_id?: number | null;
  orderstatus?: {
    id?: number | null;
    name?: string | null;
  } | null;
  stats?: {
    paid?: boolean | null;
  } | null;
  updated_at?: string | null;
  user?: {
    name?: string | null;
  } | null;
  visual_id?: number | string | null;
};

export type PrintavoLineItem = {
  category?: string | { name?: string | null } | null;
  color?: string | null;
  goods_status?: string | null;
  id?: number | null;
  size?: string | null;
  style_description?: string | null;
  style_number?: string | null;
  total_quantities?: number | string | null;
  unit_cost?: number | string | null;
  [key: string]: unknown;
};

export type PrintavoOrdersResponse = {
  meta?: {
    page?: number;
    per_page?: number;
    total_count?: number;
    total_pages?: number;
  };
  data?: PrintavoOrder[];
};

export type PrintavoJsonRequestOptions = {
  requestGate?: PrintavoRequestGate;
  maxRetries?: number;
  requestTimeoutMs?: number;
  maxRetryDelayMs?: number;
  retryBaseDelayMs?: number;
};

export class PrintavoConfigurationError extends Error {}

export class PrintavoHttpError extends Error {
  readonly status: number;
  readonly body: unknown;
  readonly url: string;
  readonly retryDelayMs: number | null;
  constructor(
    message: string,
    status: number,
    body: unknown,
    url: string,
    retryDelayMs: number | null = null,
  ) {
    super(message);
    this.status = status;
    this.body = body;
    this.url = url;
    this.retryDelayMs = retryDelayMs;
  }
}

export type PrintavoSalesReportCell = {
  amount: number;
  count: number;
};

export type PrintavoSalesReportRow = {
  date: string;
  dateKey: string;
  owners: Record<string, PrintavoSalesReportCell>;
  total: PrintavoSalesReportCell;
};

export type PrintavoSalesReportStatus = {
  status: string;
  amount: number;
  count: number;
};

export type PrintavoSalesReport =
  | {
      ok: true;
      startDate: string;
      endDate: string;
      owners: string[];
      rows: PrintavoSalesReportRow[];
      totalsByOwner: Record<string, PrintavoSalesReportCell>;
      grandTotal: PrintavoSalesReportCell;
      statusBreakdown: PrintavoSalesReportStatus[];
      scannedOrders: number;
      matchedOrders: number;
      pagesFetched: number;
      totalPages: number | null;
      truncated: boolean;
    }
  | {
      ok: false;
      error: string;
    };

export function getPrintavoConfig() {
  const baseUrl = process.env.PRINTAVO_API_BASE_URL ?? "https://www.printavo.com";
  const version = process.env.PRINTAVO_API_VERSION ?? "v1";
  const email = process.env.PRINTAVO_API_EMAIL;
  const token = process.env.PRINTAVO_API_TOKEN;

  if (!email || !token) {
    return {
      ok: false as const,
      error: "Missing PRINTAVO_API_EMAIL or PRINTAVO_API_TOKEN.",
    };
  }

  return {
    ok: true as const,
    baseUrl,
    email,
    token,
    version,
  };
}

function wait(ms: number) {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

function retryAfterMs(value: string | null) {
  if (!value) {
    return null;
  }

  const seconds = Number(value);

  if (Number.isFinite(seconds)) {
    return Math.max(0, seconds * 1000);
  }

  const retryAt = Date.parse(value);

  if (Number.isFinite(retryAt)) {
    return Math.max(0, retryAt - Date.now());
  }

  return null;
}

async function readResponseBody(response: Response) {
  const contentType = response.headers.get("content-type") ?? "";

  if (contentType.includes("application/json")) {
    return response.json();
  }

  return response.text();
}

async function mutatePrintavoJson<T>(
  url: URL,
  {
    body,
    method,
    retryBaseDelayMs = 1500,
  }: {
    body: unknown;
    method: "POST" | "PUT";
    retryBaseDelayMs?: number;
  },
): Promise<T> {
  let lastError: unknown = null;
  const gate = await defaultPrintavoRequestGate();

  for (let attempt = 0; attempt <= 3; attempt += 1) {
    await gate.acquire();
    try {
      const response = await fetch(url, {
        method,
        headers: {
          Accept: "application/json",
          "Content-Type": "application/json",
        },
        body: JSON.stringify(body),
        cache: "no-store",
      });
      const responseBody = await readResponseBody(response);

      if (response.ok) {
        return responseBody as T;
      }

      const retryable = response.status === 429 || response.status >= 500;
      if (response.status === 429) await gate.cooldown(retryAfterMs(response.headers.get("retry-after")) ?? 5000);

      if (!retryable || attempt >= 3) {
        throw new PrintavoHttpError(
          `Printavo request failed with ${response.status} ${response.statusText}.`,
          response.status,
          responseBody,
          `${url.origin}${url.pathname}`,
        );
      }

      const requestedDelay = retryAfterMs(response.headers.get("retry-after"));
      const fallbackDelay = retryBaseDelayMs * 2 ** attempt;

      await wait(requestedDelay ?? fallbackDelay);
    } catch (error) {
      lastError = error;

      if (error instanceof PrintavoHttpError) {
        throw error;
      }

      if (attempt >= 3) {
        break;
      }

      await wait(retryBaseDelayMs * 2 ** attempt);
    }
  }

  if (lastError instanceof Error) {
    throw lastError;
  }

  throw new Error("Unknown Printavo mutation failure.");
}

export async function fetchPrintavoJson<T>(
  url: URL,
  {
    maxRetries = 3,
    requestTimeoutMs,
    maxRetryDelayMs,
    retryBaseDelayMs = 1500,
    requestGate,
  }: PrintavoJsonRequestOptions = {},
): Promise<T> {
  let lastError: unknown = null;
  const gate = requestGate ?? await defaultPrintavoRequestGate();

  for (let attempt = 0; attempt <= maxRetries; attempt += 1) {
    await gate.acquire();
    try {
      const response = await fetch(url, {
        method: "GET",
        headers: {
          Accept: "application/json",
        },
        cache: "no-store",
        ...(requestTimeoutMs ? { signal: AbortSignal.timeout(requestTimeoutMs) } : {}),
      });
      const body = await readResponseBody(response);

      if (response.ok) {
        return body as T;
      }

      const retryable = response.status === 429 || response.status >= 500;
      if (response.status === 429) await gate.cooldown(retryAfterMs(response.headers.get("retry-after")) ?? 5000);

      if (!retryable || attempt >= maxRetries) {
        throw new PrintavoHttpError(
          `Printavo request failed with ${response.status} ${response.statusText}.`,
          response.status,
          body,
          `${url.origin}${url.pathname}`,
          response.status === 429 ? retryAfterMs(response.headers.get("retry-after")) : null,
        );
      }

      const requestedDelay = retryAfterMs(response.headers.get("retry-after"));
      const fallbackDelay = retryBaseDelayMs * 2 ** attempt;
      const delayMs = requestedDelay ?? fallbackDelay;

      // Scheduled workers must respect their execution budget. A long vendor
      // Retry-After ends this run; the next scheduled check can try again.
      if (maxRetryDelayMs !== undefined && delayMs > maxRetryDelayMs) {
        throw new PrintavoHttpError("Printavo requested a longer cooldown.", response.status, null, `${url.origin}${url.pathname}`, delayMs);
      }

      console.warn("[printavo] retrying request after rate limit/server error", {
        attempt: attempt + 1,
        delayMs,
        status: response.status,
        url: `${url.origin}${url.pathname}`,
      });

      await wait(delayMs);
    } catch (error) {
      lastError = error;

      if (error instanceof PrintavoHttpError) {
        throw error;
      }

      if (attempt >= maxRetries) {
        break;
      }

      await wait(retryBaseDelayMs * 2 ** attempt);
    }
  }

  if (lastError instanceof Error) {
    throw lastError;
  }

  throw new Error("Unknown Printavo request failure.");
}

// This function is used to update the order status of a Printavo order. It takes in the order ID, the new order status ID, and an optional retry base delay in milliseconds. It first retrieves the Printavo configuration and checks if it is valid. If not, it throws an error. Then, it constructs the URL for the API request and sets the necessary query parameters. Finally, it calls the mutatePrintavoJson function to send a PUT request to update the order status and returns the updated Printavo order.
// IMPORTANT: mutates order status in printavo - will have customer impact
// to be used during rampup intentionally only.
export async function updatePrintavoOrderStatus({
  orderId,
  orderstatusId,
  retryBaseDelayMs,
}: {
  orderId: number;
  orderstatusId: number;
  retryBaseDelayMs?: number;
}) {
  if (!apparelOrderingRollout.printavoStatusUpdatesEnabled) {
    throw new Error(
      "Printavo status updates are disabled by the apparel-ordering rollout guard.",
    );
  }

  const config = getPrintavoConfig();

  if (!config.ok) {
    throw new Error(config.error);
  }

  const url = new URL(
    `/api/${config.version}/orders/${orderId}/update_orderstatus`,
    config.baseUrl,
  );
  url.searchParams.set("email", config.email);
  url.searchParams.set("token", config.token);

  return mutatePrintavoJson<PrintavoOrder>(url, {
    body: {
      orderstatus_id: orderstatusId,
    },
    method: "PUT",
    retryBaseDelayMs,
  });
}

export async function testPrintavoConnection(): Promise<PrintavoConnectionResult> {
  const config = getPrintavoConfig();

  if (!config.ok) {
    console.error("[printavo] connection test skipped:", config.error);

    return {
      ok: false,
      status: null,
      url: null,
      error: config.error,
    };
  }

  const url = new URL(`/api/${config.version}/accounts`, config.baseUrl);
  url.searchParams.set("email", config.email);
  url.searchParams.set("token", config.token);

  try {
    const data = await fetchPrintavoJson<unknown>(url);

    return {
      ok: true,
      status: 200,
      url: `${url.origin}${url.pathname}`,
      data,
    };
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Unknown Printavo request error.";

    console.error("[printavo] connection test error:", error);

    return {
      ok: false,
      status: null,
      url: `${url.origin}${url.pathname}`,
      error: message,
    };
  }
}

function toDateKey(order: PrintavoOrder) {
  if (order.custom_created_at) {
    return order.custom_created_at.slice(0, 10);
  }

  const formattedDate = order.formatted_custom_created_at_date;

  if (!formattedDate) {
    return null;
  }

  const [month, day, year] = formattedDate.split("/");

  if (!month || !day || !year) {
    return null;
  }

  return `${year.padStart(4, "0")}-${month.padStart(2, "0")}-${day.padStart(2, "0")}`;
}

function formatDate(dateKey: string) {
  const [year, month, day] = dateKey.split("-");

  return `${Number(month)}/${Number(day)}/${year}`;
}

function toMoneyNumber(value: number | string | null | undefined) {
  if (typeof value === "number") {
    return Number.isFinite(value) ? value : 0;
  }

  if (typeof value === "string") {
    const parsed = Number(value);

    return Number.isFinite(parsed) ? parsed : 0;
  }

  return 0;
}

function addCell(
  current: PrintavoSalesReportCell | undefined,
  amount: number,
): PrintavoSalesReportCell {
  return {
    amount: (current?.amount ?? 0) + amount,
    count: (current?.count ?? 0) + 1,
  };
}

export async function fetchPrintavoOrdersPage({
  direction = "desc",
  page,
  perPage,
  retryBaseDelayMs,
  maxRetries,
  requestTimeoutMs,
  maxRetryDelayMs,
  sortColumn = "custom_created_at",
}: {
  direction?: "asc" | "desc";
  page: number;
  perPage: number;
  retryBaseDelayMs?: number;
  maxRetries?: number;
  requestTimeoutMs?: number;
  maxRetryDelayMs?: number;
  sortColumn?: string;
}) {
  const config = getPrintavoConfig();

  if (!config.ok) {
    throw new PrintavoConfigurationError(config.error);
  }

  const url = new URL(`/api/${config.version}/orders`, config.baseUrl);
  url.searchParams.set("email", config.email);
  url.searchParams.set("token", config.token);
  url.searchParams.set("page", String(page));
  url.searchParams.set("per_page", String(perPage));
  url.searchParams.set("sort_column", sortColumn);
  url.searchParams.set("direction", direction);

  return fetchPrintavoJson<PrintavoOrdersResponse>(url, {
    retryBaseDelayMs,
    maxRetries,
    requestTimeoutMs,
    maxRetryDelayMs,
  });
}

export async function fetchPrintavoOrder(orderId: number, options: PrintavoJsonRequestOptions = {}) {
  const config = getPrintavoConfig();

  if (!config.ok) {
    throw new PrintavoConfigurationError(config.error);
  }

  const url = new URL(
    `/api/${config.version}/orders/${orderId}`,
    config.baseUrl,
  );
  url.searchParams.set("email", config.email);
  url.searchParams.set("token", config.token);

  const order = await fetchPrintavoJson<PrintavoOrder>(url, options);

  if (order.id !== orderId) {
    throw new Error("Printavo returned a different order than requested.");
  }

  return order;
}

export async function getPrintavoSalesReport({
  endDate = "2026-06-30",
  maxPages = 80,
  pageDelayMs = 200,
  perPage = 100,
  startDate = "2025-12-01",
}: {
  endDate?: string;
  maxPages?: number;
  pageDelayMs?: number;
  perPage?: number;
  startDate?: string;
} = {}): Promise<PrintavoSalesReport> {
  const rowsByDate = new Map<string, PrintavoSalesReportRow>();
  const owners = new Set<string>();
  const totalsByOwner: Record<string, PrintavoSalesReportCell> = {};
  const totalsByStatus: Record<string, PrintavoSalesReportCell> = {};
  let grandTotal: PrintavoSalesReportCell = { amount: 0, count: 0 };
  let scannedOrders = 0;
  let matchedOrders = 0;
  let pagesFetched = 0;
  let totalPages: number | null = null;
  let reachedBeforeStart = false;

  try {
    for (let page = 1; page <= maxPages; page += 1) {
      if (page > 1 && pageDelayMs > 0) {
        await wait(pageDelayMs);
      }

      const body = await fetchPrintavoOrdersPage({
        page,
        perPage,
        retryBaseDelayMs: Math.max(pageDelayMs, 1500),
      });
      const orders = body.data ?? [];
      pagesFetched = page;
      totalPages = body.meta?.total_pages ?? totalPages;

      if (orders.length === 0) {
        break;
      }

      for (const order of orders) {
        scannedOrders += 1;
        const dateKey = toDateKey(order);

        if (!dateKey) {
          continue;
        }

        if (dateKey > endDate) {
          continue;
        }

        if (dateKey < startDate) {
          reachedBeforeStart = true;
          continue;
        }

        const owner = order.user?.name?.trim() || "Unassigned";
        const amount = toMoneyNumber(order.order_subtotal);
        const row =
          rowsByDate.get(dateKey) ??
          ({
            date: formatDate(dateKey),
            dateKey,
            owners: {},
            total: { amount: 0, count: 0 },
          } satisfies PrintavoSalesReportRow);

        row.owners[owner] = addCell(row.owners[owner], amount);
        row.total = addCell(row.total, amount);
        rowsByDate.set(dateKey, row);

        owners.add(owner);
        totalsByOwner[owner] = addCell(totalsByOwner[owner], amount);
        const status = order.orderstatus?.name?.trim() || "No status";
        totalsByStatus[status] = addCell(totalsByStatus[status], amount);
        grandTotal = addCell(grandTotal, amount);
        matchedOrders += 1;
      }

      if (reachedBeforeStart) {
        break;
      }
    }

    return {
      ok: true,
      startDate,
      endDate,
      owners: Array.from(owners).sort((a, b) => a.localeCompare(b)),
      rows: Array.from(rowsByDate.values()).sort((a, b) =>
        a.dateKey.localeCompare(b.dateKey),
      ),
      totalsByOwner,
      grandTotal,
      statusBreakdown: Object.entries(totalsByStatus)
        .map(([status, cell]) => ({
          status,
          amount: cell.amount,
          count: cell.count,
        }))
        .sort((a, b) => b.amount - a.amount),
      scannedOrders,
      matchedOrders,
      pagesFetched,
      totalPages,
      truncated: !reachedBeforeStart && pagesFetched >= maxPages,
    };
  } catch (error) {
    const message =
      error instanceof Error
        ? error.message
        : "Unknown Printavo sales report error.";

    console.error("[printavo] sales report error:", error);

    return {
      ok: false,
      error: message,
    };
  }
}
import { apparelOrderingRollout } from "../apparel-ordering/rollout.ts";
