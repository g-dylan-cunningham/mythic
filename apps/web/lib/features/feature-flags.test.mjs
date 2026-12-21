import assert from "node:assert/strict";
import test from "node:test";
import {
  canAccessFeatureWithFlags,
  dashboardTools,
  canImportPrintavoDelivery,
  canViewOrderDetails,
  canViewOrderDesk,
  canAccessFeature,
} from "./feature-flags.ts";

const activeFlags = {
  pricing: true,
  deliveryDesk: true,
  jobTracking: true,
  auditReview: true,
  apparelOrdering: true,
  operationalReports: true,
  printavoFetching: true,
  printavoScheduledFetching: false,
  productionSuite: true,
  ssInventory: true,
};

test("background Printavo sync needs its own flag even with retained features enabled", () => {
  for (const role of ["owner", "admin", "staff", "customer"]) {
    const account = profile({ role });
    assert.equal(canAccessFeatureWithFlags(account, "printavoScheduledFetching", activeFlags), false);
    assert.equal(canAccessFeatureWithFlags(account, "printavoScheduledFetching", { ...activeFlags, printavoScheduledFetching: true }), role === "owner" || role === "admin");
  }
});

test("saved Printavo delivery import is internal and follows the delivery flag without enabling vendor fetching", () => {
  for (const role of ["owner", "admin", "staff"]) assert.equal(canImportPrintavoDelivery(profile({ role }), activeFlags), true);
  assert.equal(canImportPrintavoDelivery(profile({ role: "customer" }), activeFlags), false);
  assert.equal(canImportPrintavoDelivery(profile({ is_active: false }), activeFlags), false);
  assert.equal(canImportPrintavoDelivery(profile(), { ...activeFlags, deliveryDesk: false }), false);
  assert.equal(canImportPrintavoDelivery(profile(), { ...activeFlags, printavoFetching: false, productionSuite: false }), true);
});

function profile(overrides = {}) {
  return {
    authority_level: "junior_employee",
    department: "sales",
    is_active: true,
    role: "staff",
    ...overrides,
  };
}

test("shared order details allow internal delivery staff without granting raw order access", () => {
  assert.equal(canViewOrderDetails(profile()), true);
  assert.equal(canAccessFeatureWithFlags(profile(), "printavoFetching", activeFlags), false);
  assert.equal(canViewOrderDetails(profile({ role: "customer" })), false);
  assert.equal(canViewOrderDetails(profile({ is_active: false })), false);
  assert.equal(canViewOrderDesk(profile()), true);
  assert.equal(canViewOrderDetails(profile({ role: "owner" })), true);
  assert.equal(canViewOrderDesk(null), false);
});

test("sales staff can use S&S inventory but not admin Printavo sync", () => {
  const salesProfile = profile();

  assert.equal(
    canAccessFeatureWithFlags(salesProfile, "ssInventory", activeFlags),
    true,
  );
  assert.equal(
    canAccessFeatureWithFlags(salesProfile, "printavoFetching", activeFlags),
    false,
  );
});

test("non-sales staff cannot use the S&S inventory tool", () => {
  assert.equal(
    canAccessFeatureWithFlags(
      profile({ department: "production" }),
      "ssInventory",
      activeFlags,
    ),
    false,
  );
});

test("owners and admins can use enabled internal tools", () => {
  for (const role of ["owner", "admin"]) {
    assert.equal(
      canAccessFeatureWithFlags(
        profile({ department: null, role }),
        "printavoFetching",
        activeFlags,
      ),
      true,
    );
    assert.equal(
      canAccessFeatureWithFlags(
        profile({ department: null, role }),
        "apparelOrdering",
        activeFlags,
      ),
      true,
    );
  }
});

test("staff cannot start apparel ordering during the admin rollout", () => {
  assert.equal(
    canAccessFeatureWithFlags(
      profile({ department: "sales", role: "staff" }),
      "apparelOrdering",
      activeFlags,
    ),
    false,
  );
});

test("a disabled feature remains inaccessible regardless of permission", () => {
  assert.equal(
    canAccessFeatureWithFlags(
      profile({ role: "owner" }),
      "productionSuite",
      { ...activeFlags, productionSuite: false },
    ),
    false,
  );
});

test("retained production access preserves the existing internal audience", () => {
  assert.equal(
    canAccessFeatureWithFlags(
      profile({ department: "production" }),
      "productionSuite",
      activeFlags,
    ),
    true,
  );
  assert.equal(
    canAccessFeatureWithFlags(
      profile({ department: null, role: "customer" }),
      "productionSuite",
      activeFlags,
    ),
    false,
  );
});

test("inactive accounts cannot access enabled tools", () => {
  assert.equal(
    canAccessFeatureWithFlags(
      profile({ is_active: false, role: "owner" }),
      "ssInventory",
      activeFlags,
    ),
    false,
  );
});

test("tool catalog retains entries while configured availability filters navigation and access", () => {
  assert.deepEqual(
    dashboardTools.map((tool) => tool.feature),
    ["pricing", "deliveryDesk", "jobTracking", "auditReview", "ssInventory", "printavoFetching"],
  );
  for (const role of ["owner", "admin", "staff", "customer"]) {
    const account = profile({ role });
    assert.equal(canAccessFeature(account, "ssInventory"), false);
    assert.equal(dashboardTools.filter(tool => canAccessFeature(account, tool.feature)).some(tool => tool.feature === "ssInventory"), false);
  }
});

test("pricing is available to every active role, department and authority", () => {
  for (const role of ["owner", "admin", "staff", "customer"]) {
    for (const department of [null, "sales", "design", "production", "logistics", "operations"]) {
      for (const authority_level of ["junior_employee", "senior_employee", "junior_manager", "senior_manager", "director"]) {
        const user = profile({ role, department, authority_level });
        assert.equal(canAccessFeatureWithFlags(user, "pricing", activeFlags), true);
        assert.equal(canAccessFeatureWithFlags(user, "pricing", { ...activeFlags, pricing: false }), false);
        assert.equal(canAccessFeatureWithFlags({ ...user, is_active: false }, "pricing", activeFlags), false);
      }
    }
  }
  assert.equal(canAccessFeatureWithFlags(null, "pricing", activeFlags), false);
});

test("Delivery Desk is available to every active role and respects its flag", () => {
  for (const role of ["owner", "admin", "staff", "customer"]) {
    for (const department of [null, "sales", "design", "production", "logistics", "operations"]) {
      const account = profile({ role, department });
      assert.equal(canAccessFeatureWithFlags(account, "deliveryDesk", activeFlags), true);
      assert.equal(canAccessFeatureWithFlags(account, "deliveryDesk", { ...activeFlags, deliveryDesk: false }), false);
      assert.equal(canAccessFeatureWithFlags({ ...account, is_active: false }, "deliveryDesk", activeFlags), false);
    }
  }
  assert.equal(canAccessFeatureWithFlags(null, "deliveryDesk", activeFlags), false);
});


test("job tracking is internal and audit review is owner/admin only", () => {
  for (const role of ["owner", "admin", "staff", "customer"]) {
    const account = profile({ role });
    assert.equal(canAccessFeatureWithFlags(account, "jobTracking", activeFlags), role !== "customer");
    assert.equal(canAccessFeatureWithFlags(account, "auditReview", activeFlags), role === "owner" || role === "admin");
    for (const feature of ["jobTracking", "auditReview"]) {
      assert.equal(canAccessFeatureWithFlags(account, feature, { ...activeFlags, [feature]: false }), false);
      assert.equal(canAccessFeatureWithFlags({ ...account, is_active: false }, feature, activeFlags), false);
    }
  }
});


test("every active employee can read orders but only seniors and owners/admins can fetch", () => {
  for (const role of ["owner", "admin", "staff", "customer"]) {
    for (const authority_level of ["junior_employee", "senior_employee", "junior_manager", "senior_manager", "director"]) {
      const account = profile({ role, authority_level });
      assert.equal(canViewOrderDesk(account), role !== "customer");
      assert.equal(canViewOrderDetails(account), role !== "customer");
      assert.equal(canAccessFeatureWithFlags(account, "printavoFetching", activeFlags), role === "owner" || role === "admin" || role === "staff" && authority_level !== "junior_employee");
      assert.equal(canViewOrderDesk({ ...account, is_active: false }), false);
      assert.equal(canAccessFeatureWithFlags({ ...account, is_active: false }, "printavoFetching", activeFlags), false);
    }
  }
});
