// The REST contracts between the API and the apps: what a client sends
// (bodies and query strings) and what it gets back. The API validates and
// documents its routes with these schemas, and the apps parse and type
// requests and responses with exactly the same ones. Request types are a
// schema's input (`z.input`), response types its output (`z.infer`).
//
// Schemas with a `.meta({ id })` become components of the API's OpenAPI
// document, listed in the order they were created. These side-effect imports
// fix that order (the realtime module first, for SessionState); add a new
// module where its components should appear.
import "../realtime.ts";
import "./problem.ts";
import "./account-deletion.ts";
import "./reviews.ts";
import "./bookings.ts";
import "./chargers.ts";
import "./devices.ts";
import "./hosts.ts";
import "./host-dashboard.ts";
import "./me.ts";
import "./payment-methods.ts";
import "./receipts.ts";
import "./tax-details.ts";

export * from "./account-deletion.ts";
export * from "./bookings.ts";
export * from "./chargers.ts";
export * from "./devices.ts";
export * from "./disputes.ts";
export * from "./host-dashboard.ts";
export * from "./hosts.ts";
export * from "./me.ts";
export * from "./payment-methods.ts";
export * from "./problem.ts";
export * from "./receipts.ts";
export * from "./reviews.ts";
export * from "./sessions.ts";
export * from "./tax-details.ts";
