import { describe, expect, it } from "vitest";

import { justConfirmed } from "./select.ts";

describe("justConfirmed", () => {
  const held = { status: "authorised", amountCents: 1920 } as const;

  it("is true for a confirmed booking whose price is held on the card", () => {
    expect(justConfirmed({ status: "confirmed", paymentAction: null, payment: held })).toBe(true);
  });

  it("is false for a request that waits for the host", () => {
    expect(justConfirmed({ status: "requested", paymentAction: null, payment: held })).toBe(false);
  });

  it("is false while the bank or the payment provider has still to answer", () => {
    expect(
      justConfirmed({
        status: "confirmed",
        paymentAction: { clientSecret: "pi_1_secret_2" },
        payment: { status: "pending", amountCents: 1920 },
      }),
    ).toBe(false);
    expect(
      justConfirmed({
        status: "confirmed",
        paymentAction: null,
        payment: { status: "pending", amountCents: 1920 },
      }),
    ).toBe(false);
    expect(justConfirmed({ status: "confirmed", paymentAction: null, payment: null })).toBe(false);
  });
});
