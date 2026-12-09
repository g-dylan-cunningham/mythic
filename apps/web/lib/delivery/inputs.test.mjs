import assert from "node:assert/strict";
import test from "node:test";
import { deliveryAddressSchema, deliveryLocationSchema, deliveryTaskSchema, unverifiedAddressFields } from "./inputs.ts";

test("tasks accept an optional typed address and a separate task salesperson", () => {
  const task = { overview: "Visit customer", address: "", salesperson: " Sales contact ", details: "", type: "sales", location: "" };
  assert.equal(deliveryTaskSchema.parse(task).address, "");
  assert.equal(deliveryTaskSchema.parse(task).salesperson, "Sales contact");
  assert.equal(deliveryTaskSchema.parse({ ...task, address: " 2015 E 3rd St, Tulsa, OK 74104 " }).address, "2015 E 3rd St, Tulsa, OK 74104");
  assert.equal(deliveryAddressSchema.safeParse("123").success, false);
  assert.equal(deliveryAddressSchema.safeParse("x".repeat(801)).success, false);
  assert.equal(deliveryLocationSchema.safeParse({ name: "Shop", address: "" }).success, false);
  assert.equal(deliveryLocationSchema.safeParse({ name: " ", address: "2015 E 3rd St, Tulsa" }).success, false);
});

test("changing an address discards stale mapping and pricing without clearing Printavo attention", () => {
  const task = unverifiedAddressFields("2015 E 3rd St, Tulsa", "task");
  assert.deepEqual(task, {
    address: "2015 E 3rd St, Tulsa", place_id: null, zone: null,
    round_trip_miles: null, round_trip_minutes: null, fee_label: null, address_error: null,
  });
  assert.equal(unverifiedAddressFields("", "task").address, null);
  assert.match(unverifiedAddressFields("2015 E 3rd St, Tulsa", "printavo").address_error, /Verify/);
});
