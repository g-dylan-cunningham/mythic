import assert from "node:assert/strict";
import test from "node:test";
import {
  canAccessFeatureWithFlags,
  dashboardTools,
  canImportPrintavoDelivery,
} from "./feature-flags.ts";

const activeFlags = {
  pricing: true,
  deliveryDesk: true,
  jobTracking: true,
  auditReview: true,
  apparelOrdering: true,
  operationalReports: true,
  printavoFetching: true,
  productionSuite: true,
  ssInventory: true,
};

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

test("sales staff can use S&S inventory but not admin Printavo fetching", () => {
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

test("dashboard catalog contains only the active rollout tools", () => {
  assert.deepEqual(
    dashboardTools.map((tool) => tool.feature),
    ["pricing", "deliveryDesk", "jobTracking", "auditReview", "ssInventory", "printavoFetching"],
  );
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
