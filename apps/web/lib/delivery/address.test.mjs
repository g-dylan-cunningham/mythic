import assert from "node:assert/strict";
import test from "node:test";
import { deliveryAddressError, isFullDeliveryAddress } from "./address.ts";
import { deliveryLocationSchema, deliveryTaskSchema } from "./inputs.ts";

test("full addresses allow units, state names, separate ZIPs, and ZIP+4", () => {
  for (const address of [
    "2015 E 3rd Street, Tulsa, OK 74104",
    "2015 E 3rd Street Tulsa OK 74104",
    "2015 E 3rd Street, Tulsa OK 74104",
    "4305 E Rose Ln. Paradise Valley AZ 85253",
    " 2015 E 3rd Street, Tulsa, oklahoma 74104 ",
    "2015 E 3rd Street, Suite 100, Tulsa, OK, 74104-1234",
    "123 1/2 Main St, St. Louis, MO 63101, USA",
    "12-14 Main St, Winston-Salem, North Carolina 27101, United States",
  ]) assert.equal(isFullDeliveryAddress(address), true, address);
});

test("partial destinations cannot become tasks or favorites", () => {
  for (const address of [
    "", "836 East Paradise Lane", "2015 E 3rd Street, Tulsa",
    "2015 E 3rd Street, Tulsa, OK", "2015 E 3rd Street, OK 74104",
    "2015 E 3rd Street, Tulsa, 74104", "2015 E 3rd Street, Tulsa, ZZ 74104",
    "2015 E 3rd Street, Tulsa, OK 7410", "2015 E 3rd Street, Tulsa, OK 74104-123",
    "Main St, Tulsa, OK 74104", "2015 E 3rd Street,, Tulsa, OK 74104",
    "2015 E 3rd Street OK 74104", "2015 E 3rd Street Suite 100 OK 74104",
  ]) {
    assert.equal(isFullDeliveryAddress(address), false, address);
    assert.equal(deliveryTaskSchema.safeParse({ overview: "Delivery", address, salesperson: "", details: "", type: "delivery", location: "" }).success, false, address);
    assert.equal(deliveryLocationSchema.safeParse({ name: "Favorite", address }).success, false, address);
  }
});

test("only checklist tasks can omit the destination", () => {
  assert.equal(deliveryAddressError("", false), "");
  assert.match(deliveryAddressError("", true), /requires a full/);
  assert.match(deliveryAddressError("2015 E 3rd St"), /full US/);
  assert.equal(deliveryAddressError("2015 E 3rd St, Tulsa, OK 74104", true), "");
  for (const type of ["errand", "pickup", "sales"]) {
    const task = { overview: "Checklist", address: "", salesperson: "", details: "", type, location: "" };
    assert.equal(deliveryTaskSchema.safeParse(task).success, true);
    assert.equal(deliveryTaskSchema.safeParse({ ...task, address: "2015 E 3rd St" }).success, false);
  }
});
