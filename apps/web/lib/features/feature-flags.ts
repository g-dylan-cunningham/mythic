import { isSeniorDepartmentMember, type Profile } from "../auth/roles.ts";
import { migratedTools } from "../tools/catalog.ts";
import { apparelOrderingRollout } from "../apparel-ordering/rollout.ts";

export const FEATURE_KEYS = [
  "apparelOrdering",
  "pricing",
  "deliveryDesk",
  "jobTracking",
  "auditReview",
  "ssInventory",
  "printavoFetching",
  "printavoScheduledFetching",
  "productionSuite",
  "operationalReports",
] as const;

export type FeatureKey = (typeof FEATURE_KEYS)[number];
export type FeatureFlags = Record<FeatureKey, boolean>;

const retainedFeaturesEnabled =
  process.env.MYTHIC_ENABLE_RETAINED_FEATURES === "true";

export const featureFlags: FeatureFlags = Object.freeze({
  apparelOrdering: apparelOrderingRollout.featureEnabled,
  pricing: true,
  deliveryDesk: process.env.MYTHIC_ENABLE_DELIVERY_DESK !== "false",
  jobTracking: process.env.MYTHIC_ENABLE_JOB_TRACKING !== "false",
  auditReview: process.env.MYTHIC_ENABLE_AUDIT_REVIEW !== "false",
  ssInventory: false,
  printavoFetching: true,
  printavoScheduledFetching: process.env.MYTHIC_ENABLE_PRINTAVO_SCHEDULE === "true",
  productionSuite: retainedFeaturesEnabled,
  operationalReports: retainedFeaturesEnabled,
});

export type FeatureAccessProfile = Pick<
  Profile,
  "authority_level" | "department" | "is_active" | "role"
>;

export function canAccessFeatureWithFlags(
  profile: FeatureAccessProfile | null | undefined,
  feature: FeatureKey,
  flags: FeatureFlags,
) {
  if (!profile?.is_active || !flags[feature]) {
    return false;
  }

  if (profile.role === "owner" || profile.role === "admin") {
    return true;
  }

  switch (feature) {
    case "pricing":
    case "deliveryDesk":
      return true;
    case "jobTracking":
      return profile.role === "staff";
    case "auditReview":
      return false;
    case "apparelOrdering":
      return false;
    case "ssInventory":
      return profile.role === "staff" && profile.department === "sales";
    case "productionSuite":
      return profile.role === "staff";
    case "printavoFetching":
      return profile.role === "staff" && isSeniorDepartmentMember(profile.authority_level);
    case "printavoScheduledFetching":
    case "operationalReports":
      return false;
  }
}

export function canAccessFeature(
  profile: FeatureAccessProfile | null | undefined,
  feature: FeatureKey,
) {
  return canAccessFeatureWithFlags(profile, feature, featureFlags);
}

// Saved order import is internal planning work; it doesn't grant vendor-fetch
// access or expose owner/admin-only raw Printavo payloads.
export function canImportPrintavoDelivery(profile: FeatureAccessProfile | null | undefined, flags = featureFlags) {
  return canAccessFeatureWithFlags(profile, "deliveryDesk", flags) && profile?.role !== "customer";
}

// Reading saved order facts is independent of vendor fetching and delivery tools.
export function canViewOrderDesk(profile: FeatureAccessProfile | null | undefined) {
  return !!profile?.is_active && ["owner", "admin", "staff"].includes(profile.role);
}

export function canViewOrderDetails(profile: FeatureAccessProfile | null | undefined) {
  return canViewOrderDesk(profile);
}

export const dashboardTools = [
  ...migratedTools,
  {
    description:
      "Plan local routes, organize pickups and errands, and track delivery work.",
    feature: "deliveryDesk",
    href: "/delivery-planning",
    label: "Delivery Desk",
    source: "Mythic Press",
  },
  {
    description: "Find delivery jobs, check their current status, and follow their activity.",
    feature: "jobTracking",
    href: "/job-tracking",
    label: "Delivery Tracking",
    source: "Mythic Press",
  },
  {
    description: "Review recorded employee and system changes across Mythic tools.",
    feature: "auditReview",
    href: "/audit-review",
    label: "Audit Review",
    source: "Mythic Press",
  },
  {
    description:
      "Look up S&S styles and SKUs, check availability, and review warehouse quantities.",
    feature: "ssInventory",
    href: "/reporting/ss-inventory",
    label: "S&S Inventory",
    source: "S&S Activewear",
  },
  {
    description:
      "Fetch recent Printavo orders and inspect ingestion health without creating production work.",
    feature: "printavoFetching",
    href: "/reporting/printavo-sync",
    label: "Printavo Sync",
    source: "Printavo",
  },
] as const satisfies ReadonlyArray<{
  description: string;
  feature: FeatureKey;
  href: string;
  label: string;
  source: string;
}>;
