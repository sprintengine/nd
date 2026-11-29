import { beforeEach, describe, expect, it, vi } from "vitest";

import {
  BOOKING_ID,
  bookingDetail,
  payment,
  PAYMENT_ID,
  recordHoldDecisions,
} from "../../test/booking-detail.ts";
import { unitServices } from "../../test/services.ts";
import * as data from "../data/bookings.ts";
import * as paymentData from "../data/payments.ts";
import { BOOKING_JOBS, expireRequestJob, noShowJob, resumePaymentJob } from "./jobs.ts";

vi.mock("../data/bookings.ts");
vi.mock("../data/payments.ts");

const DRIVER = "user-cian";
const attempt = { jobId: "j1", retryCount: 0, lastAttempt: false };

let env: ReturnType<typeof unitServices>;

beforeEach(() => {
  vi.resetAllMocks();
  env = unitServices(new Date("2027-01-11T22:00:00Z"));
  vi.mocked(data.updatePaymentFrom).mockResolvedValue(true);
  vi.mocked(data.updateBookingFrom).mockResolvedValue(true);
  vi.mocked(paymentData.unsentRefunds).mockResolvedValue([]);
  vi.mocked(paymentData.refundsAwaitingStripe).mockResolvedValue([]);
});

/** The booking (and its payment, also returned by findPayment) the jobs will read. */
function given(overrides: Parameters<typeof bookingDetail>[1] = {}) {
  const detail = bookingDetail(DRIVER, overrides);
  vi.mocked(data.findBookingDetail).mockResolvedValue(detail);
  vi.mocked(data.findPayment).mockResolvedValue(detail.payment ?? undefined);
  recordHoldDecisions(detail);
  return detail;
}

describe("BOOKING_JOBS", () => {
  it("lists every job once", () => {
    expect(BOOKING_JOBS.map((job) => job.name)).toEqual([
      "booking-no-show",
      "booking-expire-request",
      "resume-payment",
    ]);
  });
});

describe("booking-no-show", () => {
  const end = new Date("2027-01-13T02:00:00Z");

  it("waits until 15 minutes after the slot", async () => {
    given();
    env.clock.current = new Date(end.getTime() + 14 * 60_000);
    await noShowJob.run({ bookingId: BOOKING_ID }, env.services, attempt);
    expect(data.updateBookingFrom).not.toHaveBeenCalled();
  });

  it("marks the booking a no-show and captures the hold in full", async () => {
    given();
    env.clock.current = new Date(end.getTime() + 15 * 60_000);
    await noShowJob.run({ bookingId: BOOKING_ID }, env.services, attempt);
    expect(paymentData.updateBookingWithHold).toHaveBeenCalledWith(
      expect.anything(),
      BOOKING_ID,
      ["confirmed"],
      { status: "no_show" },
      { paymentId: PAYMENT_ID, action: "capture" },
    );
    expect(env.payments.callsTo("capture")[0]?.input).toEqual({
      paymentIntentId: "pi_1",
      idempotencyKey: `booking-${BOOKING_ID}-capture`,
    });
    expect(data.updatePaymentFrom).toHaveBeenCalledWith(
      expect.anything(),
      PAYMENT_ID,
      ["authorised"],
      { status: "paid", stripeChargeId: "ch_pi_1", failureReason: null },
    );
  });

  it("queues a resume when Stripe does not answer the no-show's capture", async () => {
    given();
    env.payments.state.capture = "error";
    env.clock.current = new Date(end.getTime() + 15 * 60_000);
    await noShowJob.run({ bookingId: BOOKING_ID }, env.services, attempt);
    expect(env.jobs.sent[0]).toMatchObject({
      name: "resume-payment",
      payload: { paymentId: PAYMENT_ID },
    });
  });

  it("marks a booking charged upfront before holds a no-show, moving no money", async () => {
    given({ payment: { status: "paid", captureMethod: "automatic" } });
    env.clock.current = new Date(end.getTime() + 15 * 60_000);
    await noShowJob.run({ bookingId: BOOKING_ID }, env.services, attempt);
    expect(paymentData.updateBookingWithHold).toHaveBeenCalledWith(
      expect.anything(),
      BOOKING_ID,
      ["confirmed"],
      { status: "no_show" },
      undefined,
    );
    expect(env.payments.calls).toHaveLength(0);
  });

  it("captures nothing when another change won the booking first", async () => {
    given();
    vi.mocked(paymentData.updateBookingWithHold).mockResolvedValue(false);
    env.clock.current = new Date(end.getTime() + 15 * 60_000);
    await noShowJob.run({ bookingId: BOOKING_ID }, env.services, attempt);
    expect(env.payments.calls).toHaveLength(0);
  });

  it("cancels, rather than marks a no-show, a booking whose hold never went through", async () => {
    given({ payment: { status: "pending" } });
    env.clock.current = new Date(end.getTime() + 15 * 60_000);
    await noShowJob.run({ bookingId: BOOKING_ID }, env.services, attempt);
    expect(data.updateBookingFrom).toHaveBeenCalledWith(
      expect.anything(),
      BOOKING_ID,
      ["confirmed"],
      expect.objectContaining({
        status: "cancelled",
        cancelledBy: "system",
        cancellationReason: "payment_not_completed",
      }),
    );
    expect(env.jobs.sent[0]).toMatchObject({
      name: "resume-payment",
      payload: { paymentId: PAYMENT_ID },
    });
  });

  it("leaves bookings that were not left confirmed", async () => {
    given({ booking: { status: "completed" } });
    env.clock.current = new Date(end.getTime() + 60 * 60_000);
    await noShowJob.run({ bookingId: BOOKING_ID }, env.services, attempt);
    expect(data.updateBookingFrom).not.toHaveBeenCalled();
  });
});

describe("booking-expire-request", () => {
  const requested = {
    booking: { status: "requested" as const, idTag: null },
    payment: { status: "authorised" as const, captureMethod: "manual" as const },
  };

  it("cancels an unanswered request 24 hours after it was made, then releases the hold", async () => {
    given(requested);
    env.clock.current = new Date("2027-01-11T11:59:00Z");
    await expireRequestJob.run({ bookingId: BOOKING_ID }, env.services, attempt);
    expect(paymentData.updateBookingWithHold).not.toHaveBeenCalled();
    env.clock.current = new Date("2027-01-11T12:00:00Z");
    await expireRequestJob.run({ bookingId: BOOKING_ID }, env.services, attempt);
    const [, , from, change, hold] =
      vi.mocked(paymentData.updateBookingWithHold).mock.calls[0] ?? [];
    expect(from).toEqual(["requested"]);
    expect(change).toMatchObject({
      status: "cancelled",
      cancelledBy: "system",
      cancellationReason: "host_did_not_respond",
    });
    expect(hold).toEqual({ paymentId: PAYMENT_ID, action: "release" });
    expect(env.payments.callsTo("cancelAuthorisation")[0]?.input).toEqual({
      paymentIntentId: "pi_1",
      idempotencyKey: `booking-${BOOKING_ID}-release`,
    });
    expect(data.updatePaymentFrom).toHaveBeenCalledWith(
      expect.anything(),
      PAYMENT_ID,
      ["authorised"],
      { status: "cancelled" },
    );
  });

  it("releases nothing when another change won the booking first", async () => {
    given(requested);
    vi.mocked(paymentData.updateBookingWithHold).mockResolvedValue(false);
    env.clock.current = new Date("2027-01-12T00:00:00Z");
    await expireRequestJob.run({ bookingId: BOOKING_ID }, env.services, attempt);
    expect(env.payments.calls).toHaveLength(0);
  });

  it("leaves answered requests alone", async () => {
    given();
    env.clock.current = new Date("2027-01-12T00:00:00Z");
    await expireRequestJob.run({ bookingId: BOOKING_ID }, env.services, attempt);
    expect(data.updateBookingFrom).not.toHaveBeenCalled();
  });
});

describe("resume-payment", () => {
  const run = () => resumePaymentJob.run({ paymentId: PAYMENT_ID }, env.services, attempt);

  it("does nothing for a payment that is gone", async () => {
    vi.mocked(data.findPayment).mockResolvedValue(undefined);
    await run();
    vi.mocked(data.findPayment).mockResolvedValue(payment());
    vi.mocked(data.findBookingDetail).mockResolvedValue(undefined);
    await run();
    expect(env.payments.calls).toHaveLength(0);
  });

  it("asks again for a charge whose outcome was not known, with the same key", async () => {
    given({ payment: { status: "pending", stripePaymentIntentId: null } });
    vi.mocked(data.findPayment)
      .mockResolvedValueOnce(payment({ status: "pending", stripePaymentIntentId: null }))
      .mockResolvedValueOnce(payment({ status: "authorised" }));
    await expect(run()).resolves.toBeUndefined();
    expect(env.payments.callsTo("charge")[0]?.input).toMatchObject({
      destination: "acct_host",
      applicationFeeCents: 40,
      captureMethod: "manual",
      idempotencyKey: `booking-${BOOKING_ID}-charge`,
    });
    expect(vi.mocked(data.updatePaymentFrom).mock.calls[0]?.[3]).toMatchObject({
      status: "authorised",
    });
    // A hold in place with nothing decided yet is left until the booking is settled.
    expect(env.payments.callsTo("capture")).toEqual([]);
  });

  it("waits for authentication the driver's bank asked for, then drops the hold after 15 minutes", async () => {
    const pending = {
      status: "pending" as const,
      stripePaymentIntentId: "pi_1",
      failureReason: "requires_action",
      createdAt: new Date("2027-01-11T21:50:00Z"),
    };
    given({ payment: pending });
    env.payments.state.retrievedCharge = { status: "requires_action" };
    await expect(run()).rejects.toThrow(/waiting for authentication/);
    expect(env.payments.callsTo("cancelAuthorisation")).toEqual([]);

    env.clock.current = new Date("2027-01-11T22:05:00Z");
    vi.mocked(data.findPayment)
      .mockResolvedValueOnce(payment(pending))
      .mockResolvedValueOnce(payment(pending))
      .mockResolvedValueOnce(
        payment({ status: "failed", failureReason: "authentication_not_completed" }),
      );
    await run();
    expect(env.payments.callsTo("cancelAuthorisation")[0]?.input).toEqual({
      paymentIntentId: "pi_1",
      idempotencyKey: `booking-${BOOKING_ID}-release`,
    });
    expect(data.updatePaymentFrom).toHaveBeenCalledWith(
      expect.anything(),
      PAYMENT_ID,
      ["pending"],
      {
        status: "failed",
        failureReason: "authentication_not_completed",
      },
    );
    expect(vi.mocked(data.updateBookingFrom).mock.calls[0]?.[3]).toMatchObject({
      cancelledBy: "system",
      cancellationReason: "payment_failed: authentication_not_completed",
    });
  });

  it("keeps a hold whose authentication was completed in time", async () => {
    given({
      payment: {
        status: "pending",
        failureReason: "requires_action",
        createdAt: new Date("2027-01-11T21:50:00Z"),
      },
    });
    env.clock.current = new Date("2027-01-11T22:30:00Z");
    env.payments.state.retrievedCharge = { status: "authorised" };
    vi.mocked(data.findPayment)
      .mockResolvedValueOnce(payment({ status: "pending", failureReason: "requires_action" }))
      .mockResolvedValueOnce(payment({ status: "authorised" }));
    await run();
    expect(env.payments.callsTo("cancelAuthorisation")).toEqual([]);
    expect(data.updateBookingFrom).not.toHaveBeenCalled();
  });

  it("throws, so the job retries, while Stripe still does not answer", async () => {
    given({ payment: { status: "pending", stripePaymentIntentId: null } });
    env.payments.state.charge = { status: "error" };
    await expect(run()).rejects.toThrow(/still unknown/);
  });

  it("asks Stripe how a charge it has ended, instead of replaying the create", async () => {
    given({ payment: { status: "pending", stripePaymentIntentId: "pi_1" } });
    env.payments.state.retrievedCharge = { status: "failed", reason: "requires_payment_method" };
    vi.mocked(data.findPayment)
      .mockResolvedValueOnce(payment({ status: "pending" }))
      .mockResolvedValueOnce(
        payment({ status: "failed", failureReason: "requires_payment_method" }),
      );
    await run();
    expect(env.payments.callsTo("charge")).toEqual([]);
    expect(env.payments.callsTo("retrieveCharge")).toEqual([
      { method: "retrieveCharge", input: "pi_1" },
    ]);
    expect(vi.mocked(data.updateBookingFrom).mock.calls[0]?.[3]).toMatchObject({
      cancelledBy: "system",
      cancellationReason: "payment_failed: requires_payment_method",
    });
  });

  it("cancels the booking when the charge turns out declined", async () => {
    given({ payment: { status: "pending", stripePaymentIntentId: null } });
    env.payments.state.charge = { status: "failed", reason: "insufficient_funds" };
    vi.mocked(data.findPayment)
      .mockResolvedValueOnce(payment({ status: "pending", stripePaymentIntentId: null }))
      .mockResolvedValueOnce(payment({ status: "failed", failureReason: "insufficient_funds" }));
    await run();
    expect(vi.mocked(data.updateBookingFrom).mock.calls[0]?.[3]).toMatchObject({
      cancelledBy: "system",
      cancellationReason: "payment_failed: insufficient_funds",
    });
  });

  it("leaves a pending payment it cannot charge for support", async () => {
    given({
      payment: { status: "pending", stripePaymentIntentId: null },
      host: { stripeAccountId: null },
    });
    await run();
    expect(env.payments.calls).toHaveLength(0);
  });

  it("releases a hold on a booking cancelled before its hold went through", async () => {
    given({ booking: { status: "cancelled" }, payment: { status: "authorised" } });
    await run();
    expect(paymentData.decideHold).toHaveBeenCalledWith(expect.anything(), PAYMENT_ID, "release");
    expect(env.payments.callsTo("cancelAuthorisation")).toHaveLength(1);
    env.payments.state.release = "error";
    await expect(run()).rejects.toThrow(/release of .* unanswered/);
  });

  it("finishes a decided release", async () => {
    given({ booking: { status: "cancelled" }, payment: { holdAction: "release" } });
    await expect(run()).resolves.toBeUndefined();
    expect(paymentData.decideHold).not.toHaveBeenCalled();
    expect(data.updatePaymentFrom).toHaveBeenCalledWith(
      expect.anything(),
      PAYMENT_ID,
      ["authorised"],
      { status: "cancelled" },
    );
  });

  it("captures a decided capture with its key, and retries while Stripe does not answer", async () => {
    given({ booking: { status: "completed" }, payment: { holdAction: "capture" } });
    env.payments.state.capture = "error";
    await expect(run()).rejects.toThrow(/capture of .* unanswered/);
    env.payments.state.capture = "ok";
    await run();
    expect(env.payments.callsTo("capture").map((call) => call.input)).toEqual([
      { paymentIntentId: "pi_1", idempotencyKey: `booking-${BOOKING_ID}-capture` },
      { paymentIntentId: "pi_1", idempotencyKey: `booking-${BOOKING_ID}-capture` },
    ]);
  });

  it("records a capture the hold lapsed for as unpaid, for support, without retrying or cancelling", async () => {
    given({ booking: { status: "no_show" }, payment: { holdAction: "capture" } });
    env.payments.state.capture = "lapsed";
    await expect(run()).resolves.toBeUndefined();
    expect(data.updatePaymentFrom).toHaveBeenCalledWith(
      expect.anything(),
      PAYMENT_ID,
      ["authorised"],
      { status: "unpaid", failureReason: "capture_failed: authorisation_expired" },
    );
    expect(data.updateBookingFrom).not.toHaveBeenCalled();
    expect(env.payments.callsTo("capture")).toHaveLength(1);
  });

  it("records a capture Stripe refuses for good as unpaid", async () => {
    given({ booking: { status: "completed" }, payment: { holdAction: "capture" } });
    env.payments.state.capture = "rejected";
    await run();
    expect(data.updatePaymentFrom).toHaveBeenCalledWith(
      expect.anything(),
      PAYMENT_ID,
      ["authorised"],
      { status: "unpaid", failureReason: "capture_failed: account_invalid" },
    );
  });

  it("leaves a confirmed booking's hold in place until it is settled", async () => {
    given();
    await run();
    expect(env.payments.calls).toHaveLength(0);
  });

  it("leaves a request's hold in place while the host decides", async () => {
    given({ booking: { status: "requested", idTag: null }, payment: { status: "authorised" } });
    await run();
    expect(env.payments.calls).toHaveLength(0);
  });

  it("cancels a booking still holding its slot without a payment", async () => {
    given({ payment: { status: "failed", failureReason: null } });
    await run();
    expect(vi.mocked(data.updateBookingFrom).mock.calls[0]?.[3]).toMatchObject({
      cancellationReason: "payment_failed: failed",
    });
    vi.mocked(data.updateBookingFrom).mockClear();
    given({ booking: { status: "cancelled" }, payment: { status: "cancelled" } });
    await run();
    expect(data.updateBookingFrom).not.toHaveBeenCalled();
  });

  it("asks Stripe about a refund it still has pending, and records a failure", async () => {
    given({ booking: { status: "cancelled" }, payment: { status: "paid" } });
    vi.mocked(paymentData.refundsAwaitingStripe).mockResolvedValue([
      {
        id: "r1",
        paymentId: PAYMENT_ID,
        amountCents: 1000,
        currency: "EUR",
        reason: "host_cancelled",
        status: "pending",
        stripeRefundId: "re_1",
        issuedById: null,
        note: null,
        operationId: null,
        failureReason: null,
        createdAt: new Date(),
        updatedAt: new Date(),
      },
    ]);
    env.payments.state.retrievedRefund = "failed";
    await run();
    expect(env.payments.callsTo("retrieveRefund")).toEqual([
      { method: "retrieveRefund", input: "re_1" },
    ]);
    expect(paymentData.recordStripeRefund).toHaveBeenCalledWith(expect.anything(), {
      stripeRefundId: "re_1",
      refundId: "r1",
      status: "failed",
    });
  });

  it("marks a refund Stripe refuses for good failed, for support, without retrying", async () => {
    given({ booking: { status: "cancelled" }, payment: { status: "paid" } });
    const refund = {
      id: "r2",
      paymentId: PAYMENT_ID,
      amountCents: 1000,
      currency: "EUR" as const,
      reason: "host_cancelled" as const,
      status: "pending" as const,
      stripeRefundId: null,
      issuedById: null,
      note: null,
      operationId: null,
      failureReason: null,
      createdAt: new Date(),
      updatedAt: new Date(),
    };
    vi.mocked(paymentData.unsentRefunds).mockResolvedValueOnce([refund]).mockResolvedValueOnce([]);
    env.payments.state.refund = "rejected";
    await expect(run()).resolves.toBeUndefined();
    expect(paymentData.updatePendingRefund).toHaveBeenCalledWith(expect.anything(), "r2", {
      status: "failed",
      failureReason: "charge_already_refunded",
    });
  });

  it("refunds a charge that settled after the platform cancelled the booking", async () => {
    given({ booking: { status: "cancelled", cancelledBy: "system" }, payment: { status: "paid" } });
    await run();
    expect(paymentData.insertRefund).toHaveBeenCalledWith(expect.anything(), {
      paymentId: PAYMENT_ID,
      amountCents: "remainder",
      reason: "system_cancelled",
    });
    vi.mocked(paymentData.insertRefund).mockClear();
    given({ booking: { status: "cancelled", cancelledBy: "driver" }, payment: { status: "paid" } });
    await run();
    expect(paymentData.insertRefund).not.toHaveBeenCalled();
  });

  it("sends refunds that were recorded but not sent", async () => {
    given({ booking: { status: "cancelled" }, payment: { status: "paid" } });
    const refund = {
      id: "r1",
      paymentId: PAYMENT_ID,
      amountCents: 1000,
      currency: "EUR" as const,
      reason: "driver_cancelled" as const,
      status: "pending" as const,
      stripeRefundId: null,
      issuedById: null,
      note: null,
      operationId: null,
      failureReason: null,
      createdAt: new Date(),
      updatedAt: new Date(),
    };
    vi.mocked(paymentData.unsentRefunds).mockResolvedValueOnce([refund]).mockResolvedValueOnce([]);
    await run();
    expect(env.payments.callsTo("refund")[0]?.input).toMatchObject({
      paymentIntentId: "pi_1",
      amountCents: 1000,
      idempotencyKey: "refund-r1",
    });
    vi.mocked(paymentData.unsentRefunds).mockResolvedValue([refund]);
    env.payments.state.refund = "error";
    await expect(run()).rejects.toThrow(/unanswered/);
  });
});
