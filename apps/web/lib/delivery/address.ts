export const FULL_ADDRESS_MESSAGE = "Enter a full US street address, city, state, and ZIP. Use: 2015 E 3rd Street, Tulsa, OK 74104.";
export const REQUIRED_ADDRESS_MESSAGE = "A delivery destination requires a full street address, city, state, and ZIP.";

const states = new Set([
  "AL", "ALABAMA", "AK", "ALASKA", "AZ", "ARIZONA", "AR", "ARKANSAS", "CA", "CALIFORNIA",
  "CO", "COLORADO", "CT", "CONNECTICUT", "DE", "DELAWARE", "DC", "DISTRICT OF COLUMBIA",
  "FL", "FLORIDA", "GA", "GEORGIA", "HI", "HAWAII", "ID", "IDAHO", "IL", "ILLINOIS",
  "IN", "INDIANA", "IA", "IOWA", "KS", "KANSAS", "KY", "KENTUCKY", "LA", "LOUISIANA",
  "ME", "MAINE", "MD", "MARYLAND", "MA", "MASSACHUSETTS", "MI", "MICHIGAN", "MN", "MINNESOTA",
  "MS", "MISSISSIPPI", "MO", "MISSOURI", "MT", "MONTANA", "NE", "NEBRASKA", "NV", "NEVADA",
  "NH", "NEW HAMPSHIRE", "NJ", "NEW JERSEY", "NM", "NEW MEXICO", "NY", "NEW YORK",
  "NC", "NORTH CAROLINA", "ND", "NORTH DAKOTA", "OH", "OHIO", "OK", "OKLAHOMA", "OR", "OREGON",
  "PA", "PENNSYLVANIA", "RI", "RHODE ISLAND", "SC", "SOUTH CAROLINA", "SD", "SOUTH DAKOTA",
  "TN", "TENNESSEE", "TX", "TEXAS", "UT", "UTAH", "VT", "VERMONT", "VA", "VIRGINIA",
  "WA", "WASHINGTON", "WV", "WEST VIRGINIA", "WI", "WISCONSIN", "WY", "WYOMING",
  "AS", "AMERICAN SAMOA", "GU", "GUAM", "MP", "NORTHERN MARIANA ISLANDS", "PR", "PUERTO RICO", "VI", "US VIRGIN ISLANDS",
]);
const separator = "(?:\\s*,\\s*|\\s+)";
const stateAndZip = new RegExp(`^(.*?)${separator}(${[...states].sort((a, b) => b.length - a.length).join("|")})${separator}(\\d{5}(?:-\\d{4})?)$`, "i");
const streetAndCity = /^(\d[\p{L}\p{N}/-]*\s+.+?\b(?:street|st|avenue|ave|road|rd|drive|dr|lane|ln|boulevard|blvd|court|ct|circle|cir|way|place|pl|terrace|ter|parkway|pkwy|trail|trl|loop)\.?)\s+(.+)$/iu;

// Format completeness only. This does not verify a real destination, ZIP/state
// correspondence, coordinates, delivery zone, or driving distance.
export function isFullDeliveryAddress(value: string) {
  const text = value.trim().replace(/\s+/g, " ").replace(/(?:,\s*|\s+)(?:US|USA|UNITED STATES(?: OF AMERICA)?)$/i, "");
  const match = text.match(stateAndZip);
  if (!match) return false;
  const parts = match[1].split(",").map((part) => part.trim());
  if (parts.some((part) => !part)) return false;
  // Without commas, require a recognizable street suffix to separate the city.
  // Less common street formats can use the explicit "street, city, state ZIP".
  if (parts.length === 1) {
    const split = parts[0].match(streetAndCity);
    if (!split) return false;
    parts.splice(0, 1, split[1], split[2]);
  }
  const city = parts.pop() || "";
  if (!/^[\p{L}\p{N}][\p{L}\p{N} .’'-]*$/u.test(city) || !/\p{L}/u.test(city)) return false;
  if (/^(?:apt|suite|ste|unit)\b/i.test(city)) return false;
  // A street number and street name are required; remaining comma-separated
  // street segments may contain a suite, unit, building, or receiving entrance.
  return /^\d[\p{L}\p{N}/-]*\s+.*\p{L}/u.test(parts[0] || "");
}

export function deliveryAddressError(address: string, required = false) {
  if (!address.trim()) return required ? REQUIRED_ADDRESS_MESSAGE : "";
  return isFullDeliveryAddress(address) ? "" : FULL_ADDRESS_MESSAGE;
}
