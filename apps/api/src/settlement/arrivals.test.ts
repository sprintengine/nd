import { beforeEach, describe, expect, it, vi } from "vitest";

import {
  BOOKING_ID,
  bookingDetail,
  PAYMENT_ID,
  recordHoldDecisions,
} from "../../test/booking-detail.ts";
import { sessionRow, settlementServices, SLOT } from "../../test/settlement-session.ts";
import * as bookingData from "../data/bookings.ts";
import * as paymentData from "../data/payments.ts";
import * as data from "../data/settlement.ts";
import { closeArrivedBooking } from "./arrivals.ts";

vi.mock("../data/bookings.ts");
vi.mock("../data/settlement.ts");
vi.mock("../data/payments.ts");

const AFTER = new Date(SLOT.end.getTime() + 11 * 60_000);
let env: ReturnType<typeof settlementServices>;

function arrived(overrides: Parameters<typeof bookingDetail>[1] = {}) {
  const detail = bookingDetail("user-cian", {
    ...overrides,
    booking: { status: "arrived", slot: SLOT, ...overrides.booking },
  });
  vi.mocked(bookingData.findBookingDetail).mockResolvedValue(detail);
  recordHoldDecisions(detail);
}

const refund = {
  id: "refund-1",
  paymentId: PAYMENT_ID,
  amountCents: 1000,
  currency: "EUR" as const,
  reason: "charger_fault" as const,
  status: "pending" as const,
  stripeRefundId: null,
  issuedById: null,
  note: null,
  operationId: null,
  failureReason: null,
  createdAt: AFTER,
  updatedAt: AFTER,
};

beforeEach(() => {
  vi.resetAllMocks();
  env = settlementServices(AFTER);
  vi.mocked(bookingData.updateBookingFrom).mockResolvedValue(true);
  vi.mocked(bookingData.updatePaymentFrom).mockResolvedValue(true);
  vi.mocked(data.billedSessionOf).mockResolvedValue(undefined);
  vi.mocked(data.startFailedAtCharger).mockResolvedValue(false);
  vi.mocked(paymentData.updateBookingWithRefund).mockResolvedValue({ changed: true, refund });
});

describe("closeArrivedBooking", () => {
  const captureCall = { paymentIntentId: "pi_1", idempotencyKey: `booking-${BOOKING_ID}-capture` };
  const releaseCall = { paymentIntentId: "pi_1", idempotencyKey: `booking-${BOOKING_ID}-release` };

  it("makes a driver who never plugged in at a working charger a no-show, and captures the hold", async () => {
    arrived();
    await expect(closeArrivedBooking(env.services, BOOKING_ID)).resolves.toBe("no_show");
    expect(paymentData.updateBookingWithHold).toHaveBeenCalledWith(
      expect.anything(),
      BOOKING_ID,
      ["arrived"],
      { status: "no_show" },
      { paymentId: PAYMENT_ID, action: "capture" },
    );
    expect(env.payments.callsTo("capture").map((call) => call.input)).toEqual([captureCall]);
    expect(env.pushed).toEqual([{ kind: "booking", bookingId: BOOKING_ID }]);
  });

  it.each([
    [
      "a start failed at the charger",
      () => vi.mocked(data.startFailedAtCharger).mockResolvedValue(true),
    ],
    [
      "the charger is offline",
      () => {
        arrived({ charger: { status: "offline" } });
      },
    ],
  ])("releases the hold, never capturing it, when %s", async (_case, arrange) => {
    arrived();
    arrange();
    await expect(closeArrivedBooking(env.services, BOOKING_ID)).resolves.toBe("released");
    expect(paymentData.updateBookingWithHold).toHaveBeenCalledWith(
      expect.anything(),
      BOOKING_ID,
      ["arrived"],
      { status: "completed" },
      { paymentId: PAYMENT_ID, action: "release" },
    );
    expect(env.payments.callsTo("cancelAuthorisation").map((call) => call.input)).toEqual([
      releaseCall,
    ]);
    expect(env.payments.callsTo("capture")).toEqual([]);
  });

  it("captures the hold of a driver who plugged in and stopped before charging began", async () => {
    arrived({ booking: { pluggedInAt: SLOT.start } });
    await expect(closeArrivedBooking(env.services, BOOKING_ID)).resolves.toBe("no_show");
    expect(data.startFailedAtCharger).toHaveBeenCalledWith(
      expect.anything(),
      BOOKING_ID,
      expect.any(String),
    );
    expect(env.payments.callsTo("capture")).toHaveLength(1);
  });

  it("resumes a release Stripe did not answer", async () => {
    arrived({ charger: { status: "faulted" } });
    env.payments.state.release = "error";
    await expect(closeArrivedBooking(env.services, BOOKING_ID)).resolves.toBe("released");
    expect(env.jobs.sent[0]).toMatchObject({ name: "resume-payment" });
  });

  describe("a booking charged upfront before holds", () => {
    const upfront = { status: "paid" as const, captureMethod: "automatic" as const };

    it("is refunded in full, automatically, when the charger let the driver down", async () => {
      arrived({ charger: { status: "offline" }, payment: upfront });
      await expect(closeArrivedBooking(env.services, BOOKING_ID)).resolves.toBe("released");
      expect(paymentData.updateBookingWithRefund).toHaveBeenCalledWith(
        expect.anything(),
        BOOKING_ID,
        ["arrived"],
        { status: "completed" },
        { paymentId: PAYMENT_ID, amountCents: "remainder", reason: "charger_fault" },
      );
      expect(env.payments.callsTo("refund")[0]?.input).toMatchObject({
        amountCents: 1000,
        idempotencyKey: "refund-refund-1",
      });
    });

    it("resumes a refund Stripe did not answer", async () => {
      arrived({ charger: { status: "faulted" }, payment: upfront });
      env.payments.state.refund = "error";
      await expect(closeArrivedBooking(env.services, BOOKING_ID)).resolves.toBe("released");
      expect(env.jobs.sent[0]).toMatchObject({ name: "resume-payment" });
    });

    it("becomes a no-show with nothing captured", async () => {
      arrived({ payment: upfront });
      await expect(closeArrivedBooking(env.services, BOOKING_ID)).resolves.toBe("no_show");
      expect(vi.mocked(paymentData.updateBookingWithHold).mock.calls[0]?.[4]).toBeUndefined();
      expect(env.payments.calls).toEqual([]);
    });
  });

  it("moves no money for a booking whose hold never went through", async () => {
    arrived({ charger: { status: "offline" }, payment: { status: "pending" } });
    vi.mocked(paymentData.updateBookingWithRefund).mockResolvedValue({
      changed: true,
      refund: undefined,
    });
    await expect(closeArrivedBooking(env.services, BOOKING_ID)).resolves.toBe("released");
    expect(vi.mocked(paymentData.updateBookingWithRefund).mock.calls[0]?.[4]).toBeUndefined();
    expect(env.payments.calls).toEqual([]);
  });

  it("leaves other bookings, unfinished slots, started sessions and lost races alone", async () => {
    arrived({ booking: { status: "active" } });
    await expect(closeArrivedBooking(env.services, BOOKING_ID)).resolves.toBe("skipped");
    arrived();
    env.clock.current = new Date(SLOT.end.getTime() + 9 * 60_000);
    await expect(closeArrivedBooking(env.services, BOOKING_ID)).resolves.toBe("skipped");
    env.clock.current = AFTER;
    vi.mocked(data.billedSessionOf).mockResolvedValueOnce(sessionRow());
    await expect(closeArrivedBooking(env.services, BOOKING_ID)).resolves.toBe("skipped");
    arrived({ charger: { status: "offline" } });
    vi.mocked(paymentData.updateBookingWithHold).mockResolvedValue(false);
    await expect(closeArrivedBooking(env.services, BOOKING_ID)).resolves.toBe("skipped");
    arrived();
    vi.mocked(paymentData.updateBookingWithHold).mockResolvedValue(false);
    await expect(closeArrivedBooking(env.services, BOOKING_ID)).resolves.toBe("skipped");
    arrived({ charger: { status: "offline" }, payment: { status: "paid" } });
    vi.mocked(paymentData.updateBookingWithRefund).mockResolvedValue({
      changed: false,
      refund: undefined,
    });
    await expect(closeArrivedBooking(env.services, BOOKING_ID)).resolves.toBe("skipped");
    expect(env.payments.calls).toEqual([]);
  });
});
