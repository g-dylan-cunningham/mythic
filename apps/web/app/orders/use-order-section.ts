"use client";

import { useEffect, useRef, useState } from "react";

// Cache only this mounted section. No prefetch, no shared per-user cache, and no
// repeat requests for an accordion that is merely closed and reopened.
export function useOrderSection<T>(url: string, revision = 0) {
  const [open, setOpen] = useState(false);
  const [refresh, setRefresh] = useState(0);
  const [record, setRecord] = useState<{ key: string; data?: T; error?: boolean } | null>(null);
  const completed = useRef<string | null>(null);
  const requests = useRef(new Map<string, AbortController>());
  const latestRequest = useRef<AbortController | null>(null);
  const key = `${url}:${revision}:${refresh}`;
  useEffect(() => {
    if (!open || completed.current === key || requests.current.has(key)) return;
    const controller = new AbortController();
    requests.current.set(key, controller);
    latestRequest.current = controller;
    fetch(url, { cache: "no-store", credentials: "same-origin", signal: controller.signal })
      .then(response => {
        if (!response.ok) throw new Error("Section unavailable");
        return response.json() as Promise<T>;
      })
      .then(data => {
        if (latestRequest.current === controller && !controller.signal.aborted) {
          completed.current = key;
          setRecord({ key, data });
        }
      })
      .catch(() => {
        if (latestRequest.current === controller && !controller.signal.aborted) {
          completed.current = key;
          setRecord({ key, error: true });
        }
      })
      .finally(() => { requests.current.delete(key); });
  }, [key, url, open]);
  useEffect(() => {
    const pending = requests.current;
    return () => { for (const controller of pending.values()) controller.abort(); };
  }, []);
  const current = record?.key === key ? record : null;
  return { open, setOpen, data: current?.data ?? null, error: !!current?.error, pending: open && !current, reload: () => setRefresh(value => value + 1) };
}
