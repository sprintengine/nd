import { beforeEach, describe, expect, it, vi } from "vitest";

import {
  BOOKING_ID,
  bookingDetail,
  PAYMENT_ID,
  recordHoldDecisions,
} from "../../test/booking-detail.ts";
import {
  SESSION_ID,
  settlementServices,
  settlementSession,
  SLOT,
} from "../../test/settlement-session.ts";
import * as bookingData from "../data/bookings.ts";
import * as paymentData from "../data/payments.ts";
import * as data from "../data/settlement.ts";
import { reconcileSession } from "./reconcile.ts";
import { closeStaleSession } from "./stale.ts";

vi.mock("../data/bookings.ts");
vi.mock("../data/payments.ts");
vi.mock("../data/settlement.ts");

let env: ReturnType<typeof settlementServices>;
const warn = vi.fn();
const NOW = new Date("2027-01-13T09:00:00Z");

function found(...args: Parameters<typeof settlementSession>) {
  const value = settlementSession(...args);
  vi.mocked(data.findSettlementSession).mockResolvedValue(value);
  // The booking as settling its hold reads it, sharing the payment row.
  const detail = { ...bookingDetail("user-cian"), payment: value.payment };
  vi.mocked(bookingData.findBookingDetail).mockResolvedValue(detail);
  recordHoldDecisions(detail);
  return value;
}

beforeEach(() => {
  vi.resetAllMocks();
  env = settlementServices(NOW, { log: { info: vi.fn(), warn, error: vi.fn() } });
  vi.mocked(data.updateSessionFrom).mockResolvedValue(true);
  vi.mocked(bookingData.updateBookingFrom).mockResolvedValue(true);
  vi.mocked(bookingData.updatePaymentFrom).mockResolvedValue(true);
});

const captured = () => env.payments.callsTo("capture").map((call) => call.input);
const released = () => env.payments.callsTo("cancelAuthorisation").map((call) => call.input);
const captureCall = { paymentIntentId: "pi_1", idempotencyKey: `booking-${BOOKING_ID}-capture` };
const releaseCall = { paymentIntentId: "pi_1", idempotencyKey: `booking-${BOOKING_ID}-release` };

const sessionChanges = () => vi.mocked(data.updateSessionFrom).mock.calls.map((call) => call[3]);

describe("reconcileSession", () => {
  it("records the energy delivered, marks it reconciled, captures the booked price and tells the host", async () => {
    const value = found();
    vi.mocked(data.updateSessionFrom).mockImplementation(() => {
      // The capture is decided before the session is closed, and made after.
      expect(value.payment?.holdAction).toBe("capture");
      expect(captured()).toEqual([]);
      return Promise.resolve(true);
    });
    await expect(reconcileSession(env.services, SESSION_ID)).resolves.toBe("reconciled");
    expect(data.updateSessionFrom).toHaveBeenCalledWith(
      expect.anything(),
      SESSION_ID,
      ["stopped"],
      {
        status: "reconciled",
        kwh: 22.5,
        reconciledAt: NOW,
      },
    );
    expect(paymentData.decideHold).toHaveBeenCalledWith(expect.anything(), PAYMENT_ID, "capture");
    expect(captured()).toEqual([captureCall]);
    expect(bookingData.updatePaymentFrom).toHaveBeenCalledWith(
      expect.anything(),
      PAYMENT_ID,
      ["authorised"],
      { status: "paid", stripeChargeId: "ch_pi_1", failureReason: null },
    );
    expect(env.pushed).toEqual([{ kind: "session", bookingId: BOOKING_ID }]);
    expect(env.jobs.sent[0]).toMatchObject({
      name: "notify",
      payload: { type: "session_settled", bookingId: BOOKING_ID, sessionId: SESSION_ID },
    });
  });

  it("captures the full booked price when the driver stopped early", async () => {
    // The driver stopped an hour into a four-hour slot, having drawn 5 kWh.
    found({
      session: {
        stopReason: "Remote",
        stoppedAt: new Date(SLOT.start.getTime() + 60 * 60_000),
        meterStopWh: 6_000,
      },
      lastMeterValue: { ts: new Date(SLOT.start.getTime() + 59 * 60_000), energyWh: 6_000 },
    });
    await expect(reconcileSession(env.services, SESSION_ID)).resolves.toBe("reconciled");
    // The whole hold: no partial amount is ever asked for.
    expect(captured()).toEqual([captureCall]);
    expect(released()).toEqual([]);
  });

  it("releases, never captures, a session the charger ended without delivering anything", async () => {
    found({
      session: { stopReason: "PowerLoss", meterStopWh: 1_000 },
      lastMeterValue: { ts: SLOT.start, energyWh: 1_000 },
    });
    await expect(reconcileSession(env.services, SESSION_ID)).resolves.toBe("reconciled");
    expect(paymentData.decideHold).toHaveBeenCalledWith(expect.anything(), PAYMENT_ID, "release");
    expect(released()).toEqual([releaseCall]);
    expect(captured()).toEqual([]);
  });

  it("captures a session that delivered nothing for a reason other than the charger", async () => {
    found({ session: { meterStopWh: 1_000 }, lastMeterValue: { ts: SLOT.start, energyWh: 1_000 } });
    await expect(reconcileSession(env.services, SESSION_ID)).resolves.toBe("reconciled");
    expect(captured()).toEqual([captureCall]);
  });

  it("releases a hold the host's emergency stop already decided to release", async () => {
    found({ payment: { holdAction: "release" } });
    await expect(reconcileSession(env.services, SESSION_ID)).resolves.toBe("reconciled");
    expect(released()).toEqual([releaseCall]);
    expect(captured()).toEqual([]);
  });

  it("queues a resume when Stripe does not answer the capture", async () => {
    found();
    env.payments.state.capture = "error";
    await expect(reconcileSession(env.services, SESSION_ID)).resolves.toBe("reconciled");
    expect(env.jobs.sent.map((job) => job.name)).toEqual(["resume-payment", "notify"]);
  });

  it("captures nothing for a booking charged upfront before holds", async () => {
    found({ payment: { status: "paid", captureMethod: "automatic" } });
    await expect(reconcileSession(env.services, SESSION_ID)).resolves.toBe("reconciled");
    expect(env.payments.calls).toEqual([]);
  });

  it("does nothing more once reconciled, or when another run got there first", async () => {
    found({ session: { status: "reconciled" } });
    await expect(reconcileSession(env.services, SESSION_ID)).resolves.toBe("already_reconciled");
    found();
    vi.mocked(data.updateSessionFrom).mockResolvedValue(false);
    await expect(reconcileSession(env.services, SESSION_ID)).resolves.toBe("already_reconciled");
    expect(env.jobs.sent).toEqual([]);
    expect(captured()).toEqual([]);
  });

  it("is not_found for an unknown session and waits for one still open", async () => {
    vi.mocked(data.findSettlementSession).mockResolvedValue(undefined);
    await expect(reconcileSession(env.services, SESSION_ID)).resolves.toBe("not_found");
    found({ session: { status: "charging" } });
    await expect(reconcileSession(env.services, SESSION_ID)).resolves.toBe("waiting");
  });

  it("flags a meter disagreement of 0.5 kWh for review", async () => {
    found({ lastMeterValue: { ts: SLOT.start, energyWh: 23_000 } });
    await expect(reconcileSession(env.services, SESSION_ID)).resolves.toBe("needs_review");
    expect(sessionChanges()).toEqual([{ status: "needs_review", reviewReason: "meter_mismatch" }]);
    expect(warn).toHaveBeenCalled();
    // The price is for the slot, not the energy: captured all the same; support may refund.
    expect(captured()).toEqual([captureCall]);
  });

  it("flags a session without a usable stop reading", async () => {
    found({ session: { meterStopWh: null } });
    await expect(reconcileSession(env.services, SESSION_ID)).resolves.toBe("needs_review");
    expect(sessionChanges()[0]).toMatchObject({ reviewReason: "meter_invalid" });
  });

  it("gives a session the gateway flagged a reason, once", async () => {
    found({ session: { status: "needs_review", reviewReason: null } });
    await expect(reconcileSession(env.services, SESSION_ID)).resolves.toBe("needs_review");
    found({ session: { status: "needs_review", reviewReason: "meter_invalid" } });
    await expect(reconcileSession(env.services, SESSION_ID)).resolves.toBe("needs_review");
    expect(data.updateSessionFrom).toHaveBeenCalledTimes(1);
    expect(captured()).toEqual([captureCall, captureCall]);
  });
});

describe("closeStaleSession", () => {
  const after = new Date(SLOT.end.getTime() + 10 * 60_000);

  it("closes an open session from its last meter value once the grace has passed", async () => {
    found({ session: { status: "charging", meterStopWh: null, stoppedAt: null } });
    env.clock.current = new Date(after.getTime() - 1);
    await expect(closeStaleSession(env.services, SESSION_ID)).resolves.toBe("skipped");
    env.clock.current = after;
    await expect(closeStaleSession(env.services, SESSION_ID)).resolves.toBe("closed");
    expect(bookingData.updateBookingFrom).toHaveBeenCalledWith(
      expect.anything(),
      BOOKING_ID,
      ["active"],
      { status: "completed" },
    );
    expect(sessionChanges()[0]).toEqual({
      status: "reconciled",
      stopReason: "NoStopTransaction",
      meterStopWh: 23_400,
      kwh: 22.4,
      stoppedAt: new Date(SLOT.start.getTime() + 218 * 60_000),
      reconciledAt: after,
    });
    expect(captured()).toEqual([captureCall]);
  });

  it("releases a session the charger dropped without delivering anything", async () => {
    env.clock.current = after;
    found({ session: { status: "charging" }, lastMeterValue: { ts: SLOT.start, energyWh: 1_000 } });
    await expect(closeStaleSession(env.services, SESSION_ID)).resolves.toBe("closed");
    expect(released()).toEqual([releaseCall]);
    expect(captured()).toEqual([]);
  });

  it("sends a session with no usable meter value to support", async () => {
    env.clock.current = after;
    found({ session: { status: "charging" }, lastMeterValue: null });
    await expect(closeStaleSession(env.services, SESSION_ID)).resolves.toBe("needs_review");
    expect(sessionChanges()[0]).toEqual({
      status: "needs_review",
      reviewReason: "missing_stop",
      stopReason: "NoStopTransaction",
    });
    found({ session: { status: "charging" }, lastMeterValue: { ts: SLOT.start, energyWh: 10 } });
    await expect(closeStaleSession(env.services, SESSION_ID)).resolves.toBe("needs_review");
    expect(sessionChanges()[1]).toMatchObject({ stoppedAt: SLOT.start });
    expect(captured()).toEqual([captureCall, captureCall]);
  });

  it("leaves sessions that are gone, starting, stopped, or closed by another run", async () => {
    env.clock.current = after;
    vi.mocked(data.findSettlementSession).mockResolvedValue(undefined);
    await expect(closeStaleSession(env.services, SESSION_ID)).resolves.toBe("skipped");
    found({ session: { status: "starting" } });
    await expect(closeStaleSession(env.services, SESSION_ID)).resolves.toBe("skipped");
    found();
    await expect(closeStaleSession(env.services, SESSION_ID)).resolves.toBe("skipped");
    found({ session: { status: "charging" } });
    vi.mocked(data.updateSessionFrom).mockResolvedValue(false);
    await expect(closeStaleSession(env.services, SESSION_ID)).resolves.toBe("skipped");
  });
});
