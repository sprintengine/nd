import Stripe from "stripe";

import { HttpProblem } from "../http/problem.ts";

// Driver payments as Stripe Connect destination charges: a Customer per
// driver, cards saved with SetupIntents, and one PaymentIntent per booking
// whose funds go to the host's connected account, less an application fee
// (the platform fee plus the card fee passed on to the host). Every booking
// holds its price on the card (manual capture), confirmed while the driver
// is booking so the hold is customer-initiated and lasts 7 days, and is
// captured or released afterwards (docs/adr/0006-hold-then-charge.md).
// Refunds after a capture reverse the host's share and the application fee.
// Card numbers never reach the API; only brand, last four digits and expiry
// are read back.

/** A card saved on a driver's Customer. */
export interface SavedCard {
  readonly id: string;
  readonly brand: string;
  readonly last4: string;
  readonly expMonth: number;
  readonly expYear: number;
}

/** The outcome of holding (or, for a booking charged upfront, charging) a booking's price. */
export type ChargeResult =
  | {
      /** Charged (automatic capture, or a hold captured since). */
      readonly status: "paid";
      readonly paymentIntentId: string;
      readonly chargeId: string | null;
    }
  | {
      /** Held on the card until captured (manual capture). */
      readonly status: "authorised";
      readonly paymentIntentId: string;
      /** When the hold lapses (the charge's `capture_before`), when Stripe said. */
      readonly holdExpiresAt: Date | null;
    }
  | {
      /**
       * The driver's bank wants authentication (Strong Customer
       * Authentication): the app completes it with Stripe's SDK and this
       * client secret, then a webhook reports the hold.
       */
      readonly status: "requires_action";
      readonly paymentIntentId: string;
      readonly clientSecret: string | null;
    }
  | {
      /** Stripe has not decided yet (`processing`); a webhook settles it. */
      readonly status: "pending";
      readonly paymentIntentId: string;
    }
  | {
      readonly status: "failed";
      readonly paymentIntentId: string | null;
      /** A decline code or the PaymentIntent's status; never card details. */
      readonly reason: string;
    };

/** The outcome of capturing a held booking. */
export type CaptureResult =
  | { readonly status: "paid"; readonly chargeId: string | null }
  | {
      /** The hold can no longer be captured (it expired or was released). */
      readonly status: "failed";
      readonly reason: string;
    };

/** The Stripe calls payments make. Tests pass a fake. */
export interface StripePayments {
  createCustomer(input: {
    readonly userId: string;
    readonly email: string;
    readonly name: string;
  }): Promise<{ id: string }>;
  /** A SetupIntent the app confirms with Stripe's SDK to save a card for off-session use. */
  createSetupIntent(input: {
    readonly customerId: string;
    readonly userId: string;
    readonly idempotencyKey: string;
  }): Promise<{ id: string; clientSecret: string }>;
  listCards(customerId: string): Promise<{ cards: SavedCard[]; defaultCardId: string | null }>;
  /** The card, if it is saved on this customer. */
  findCard(customerId: string, paymentMethodId: string): Promise<SavedCard | undefined>;
  setDefaultCard(customerId: string, paymentMethodId: string): Promise<void>;
  /**
   * Holds a booking's price on a saved card while the driver is booking (an
   * on-session, customer-initiated payment), as a destination charge to the
   * host's connected account with `applicationFeeCents` kept back. `manual`
   * holds it for capture after the session; `automatic` charges at once (only
   * for bookings made before holds, whose retries must match).
   */
  charge(input: {
    readonly bookingId: string;
    readonly amountCents: number;
    readonly currency: string;
    readonly customerId: string;
    readonly paymentMethodId: string;
    readonly destination: string;
    readonly applicationFeeCents: number;
    readonly captureMethod: "automatic" | "manual";
    readonly idempotencyKey: string;
  }): Promise<ChargeResult>;
  /** A PaymentIntent made earlier, as Stripe has it now. */
  retrieveCharge(paymentIntentId: string): Promise<ChargeResult>;
  /** Releases a hold. Succeeds if it was already released. */
  cancelAuthorisation(input: {
    readonly paymentIntentId: string;
    readonly idempotencyKey: string;
  }): Promise<void>;
  /** Captures the whole of a hold. A hold that lapsed or was released cannot be captured: `failed`. */
  capture(input: {
    readonly paymentIntentId: string;
    readonly idempotencyKey: string;
  }): Promise<CaptureResult>;
  /** Refunds part or all of a charge, reversing the host's share and the application fee in proportion. */
  refund(input: {
    readonly paymentIntentId: string;
    readonly amountCents: number;
    readonly metadata: Record<string, string>;
    readonly idempotencyKey: string;
  }): Promise<{ id: string; status: "pending" | "succeeded" | "failed" }>;
  /** A refund as Stripe has it now. */
  retrieveRefund(
    refundId: string,
  ): Promise<{ id: string; status: "pending" | "succeeded" | "failed" }>;
  /** Deletes a driver's Customer and the cards saved on it. Succeeds if it is already gone. */
  deleteCustomer(customerId: string): Promise<void>;
}

type PaymentIntentLike = Pick<
  Stripe.PaymentIntent,
  | "id"
  | "status"
  | "amount"
  | "amount_capturable"
  | "amount_received"
  | "latest_charge"
  | "client_secret"
>;

type PaymentMethodLike = Pick<Stripe.PaymentMethod, "id" | "card" | "customer">;

/** The part of the Stripe SDK payments use, so tests can pass a fake. */
export interface PaymentsSdk {
  readonly customers: {
    create(
      params: Stripe.CustomerCreateParams,
      options?: Stripe.RequestOptions,
    ): Promise<{ id: string }>;
    retrieve(id: string): Promise<Stripe.Customer | Stripe.DeletedCustomer>;
    update(id: string, params: Stripe.CustomerUpdateParams): Promise<unknown>;
    del(id: string): Promise<unknown>;
  };
  readonly setupIntents: {
    create(
      params: Stripe.SetupIntentCreateParams,
      options?: Stripe.RequestOptions,
    ): Promise<{ id: string; client_secret: string | null }>;
  };
  readonly paymentMethods: {
    list(params: Stripe.PaymentMethodListParams): Promise<{ data: PaymentMethodLike[] }>;
    retrieve(id: string): Promise<PaymentMethodLike>;
  };
  readonly paymentIntents: {
    create(
      params: Stripe.PaymentIntentCreateParams,
      options?: Stripe.RequestOptions,
    ): Promise<PaymentIntentLike>;
    retrieve(id: string, params?: Stripe.PaymentIntentRetrieveParams): Promise<PaymentIntentLike>;
    cancel(
      id: string,
      params?: Stripe.PaymentIntentCancelParams,
      options?: Stripe.RequestOptions,
    ): Promise<PaymentIntentLike>;
    capture(
      id: string,
      params?: Stripe.PaymentIntentCaptureParams,
      options?: Stripe.RequestOptions,
    ): Promise<PaymentIntentLike>;
  };
  readonly refunds: {
    create(
      params: Stripe.RefundCreateParams,
      options?: Stripe.RequestOptions,
    ): Promise<{ id: string; status: string | null }>;
    retrieve(id: string): Promise<{ id: string; status: string | null }>;
  };
}

function cardOf(method: PaymentMethodLike): SavedCard | undefined {
  const card = method.card;
  if (card === undefined) return undefined;
  return {
    id: method.id,
    brand: card.brand,
    last4: card.last4,
    expMonth: card.exp_month,
    expYear: card.exp_year,
  };
}

const idOf = (value: string | { id: string } | null | undefined): string | null =>
  value === null || value === undefined ? null : typeof value === "string" ? value : value.id;

/** A Stripe refund status as ours: succeeded, failed (or cancelled), or still pending. */
export function refundStatusOf(
  status: string | null | undefined,
): "pending" | "succeeded" | "failed" {
  if (status === "succeeded") return "succeeded";
  if (status === "failed" || status === "canceled") return "failed";
  return "pending";
}

/** When a hold lapses: its charge's `capture_before`, when the charge was expanded. */
function holdExpiryOf(intent: PaymentIntentLike): Date | null {
  const charge = intent.latest_charge;
  if (charge === null || typeof charge === "string") return null;
  const captureBefore = charge.payment_method_details?.card?.capture_before;
  return typeof captureBefore === "number" ? new Date(captureBefore * 1000) : null;
}

/** What a PaymentIntent's status means for the booking's charge. */
function chargeResultOf(intent: PaymentIntentLike): ChargeResult {
  if (intent.status === "succeeded") {
    return { status: "paid", paymentIntentId: intent.id, chargeId: idOf(intent.latest_charge) };
  }
  if (intent.status === "requires_capture") {
    return {
      status: "authorised",
      paymentIntentId: intent.id,
      holdExpiresAt: holdExpiryOf(intent),
    };
  }
  if (intent.status === "requires_action") {
    return {
      status: "requires_action",
      paymentIntentId: intent.id,
      clientSecret: intent.client_secret,
    };
  }
  if (intent.status === "processing") return { status: "pending", paymentIntentId: intent.id };
  return { status: "failed", paymentIntentId: intent.id, reason: intent.status };
}

/**
 * Stripe refused a call and would refuse it again (an invalid request, a
 * permission or capability lost, a charge already refunded): retrying with
 * the same key cannot help. `code` is Stripe's error code.
 */
export class PaymentRejectedError extends Error {
  override name = "PaymentRejectedError";
  readonly code: string;
  constructor(code: string, message: string) {
    super(message);
    this.code = code;
  }
}

/** Whether a Stripe error may go away: no answer, a server error, a rate limit, or a request still in flight. */
function isTransient(error: Stripe.errors.StripeError): boolean {
  return (
    error instanceof Stripe.errors.StripeConnectionError ||
    error instanceof Stripe.errors.StripeAPIError ||
    error instanceof Stripe.errors.StripeRateLimitError ||
    error.code === "idempotency_key_in_use" ||
    error.code === "lock_timeout" ||
    (error.statusCode ?? 0) >= 500
  );
}

/** Turns a Stripe error that will not go away into a `PaymentRejectedError`; passes the rest on. */
function rejectPermanent(error: unknown): never {
  if (error instanceof Stripe.errors.StripeError && !isTransient(error)) {
    throw new PaymentRejectedError(error.code ?? error.type, error.message);
  }
  throw error;
}

/**
 * Payments on top of the Stripe SDK. In the calls that move money, a Stripe
 * error that will not go away becomes a `PaymentRejectedError`, so callers
 * can tell it from one worth retrying.
 */
export function stripePaymentsFrom(sdk: PaymentsSdk): StripePayments {
  const calls = stripeCalls(sdk);
  return {
    ...calls,
    charge: (input) => calls.charge(input).catch(rejectPermanent),
    retrieveCharge: (id) => calls.retrieveCharge(id).catch(rejectPermanent),
    cancelAuthorisation: (input) => calls.cancelAuthorisation(input).catch(rejectPermanent),
    capture: (input) => calls.capture(input).catch(rejectPermanent),
    refund: (input) => calls.refund(input).catch(rejectPermanent),
    retrieveRefund: (id) => calls.retrieveRefund(id).catch(rejectPermanent),
  };
}

function stripeCalls(sdk: PaymentsSdk): StripePayments {
  return {
    async createCustomer({ userId, email, name }) {
      const customer = await sdk.customers.create(
        { email, name, metadata: { userId } },
        // A retried request for the same driver returns the same customer.
        { idempotencyKey: `customer-${userId}` },
      );
      return { id: customer.id };
    },

    async createSetupIntent({ customerId, userId, idempotencyKey }) {
      const intent = await sdk.setupIntents.create(
        {
          customer: customerId,
          usage: "off_session",
          automatic_payment_methods: { enabled: true, allow_redirects: "never" },
          metadata: { userId },
        },
        { idempotencyKey },
      );
      if (intent.client_secret === null) throw new Error("SetupIntent has no client secret");
      return { id: intent.id, clientSecret: intent.client_secret };
    },

    async listCards(customerId) {
      const [methods, customer] = await Promise.all([
        sdk.paymentMethods.list({ customer: customerId, type: "card", limit: 100 }),
        sdk.customers.retrieve(customerId),
      ]);
      const cards = methods.data.flatMap((method) => cardOf(method) ?? []);
      const defaultCardId =
        customer.deleted === true ? null : idOf(customer.invoice_settings.default_payment_method);
      return { cards, defaultCardId };
    },

    async findCard(customerId, paymentMethodId) {
      try {
        const method = await sdk.paymentMethods.retrieve(paymentMethodId);
        return idOf(method.customer) === customerId ? cardOf(method) : undefined;
      } catch (error) {
        if (error instanceof Stripe.errors.StripeInvalidRequestError) return undefined;
        throw error;
      }
    },

    async setDefaultCard(customerId, paymentMethodId) {
      await sdk.customers.update(customerId, {
        invoice_settings: { default_payment_method: paymentMethodId },
      });
    },

    async charge({
      bookingId,
      amountCents,
      currency,
      customerId,
      paymentMethodId,
      destination,
      applicationFeeCents,
      captureMethod,
      idempotencyKey,
    }) {
      try {
        const intent = await sdk.paymentIntents.create(
          {
            amount: amountCents,
            currency: currency.toLowerCase(),
            customer: customerId,
            payment_method: paymentMethodId,
            // Saved cards only: nothing that would need a redirect. 3-D Secure,
            // if the bank asks for it, is completed in the app (requires_action).
            automatic_payment_methods: { enabled: true, allow_redirects: "never" },
            capture_method: captureMethod,
            // Confirmed now, with the driver booking: a customer-initiated
            // payment, whose hold lasts 7 days on every major card brand (a
            // merchant-initiated Visa hold lasts 4 days 18 hours), so no
            // `off_session`.
            confirm: true,
            // The charge carries `capture_before`: when the hold lapses.
            expand: ["latest_charge"],
            // Destination charge: the host's account receives the price less the application fee.
            transfer_data: { destination },
            application_fee_amount: applicationFeeCents,
            transfer_group: bookingId,
            metadata: { bookingId },
          },
          { idempotencyKey },
        );
        return chargeResultOf(intent);
      } catch (error) {
        if (error instanceof Stripe.errors.StripeCardError) {
          // A card error's decline code is empty when the issuer gave none.
          const declined: Stripe.errors.StripeError = error;
          const reason = [declined.decline_code, declined.code].find(
            (code) => code !== undefined && code !== "",
          );
          return {
            status: "failed",
            paymentIntentId: declined.payment_intent?.id ?? null,
            reason: reason ?? "card_declined",
          };
        }
        throw error;
      }
    },

    async retrieveCharge(paymentIntentId) {
      return chargeResultOf(
        await sdk.paymentIntents.retrieve(paymentIntentId, { expand: ["latest_charge"] }),
      );
    },

    async cancelAuthorisation({ paymentIntentId, idempotencyKey }) {
      try {
        await sdk.paymentIntents.cancel(paymentIntentId, {}, { idempotencyKey });
      } catch (error) {
        // Already released (by us earlier, or by Stripe when it expired).
        if (
          error instanceof Stripe.errors.StripeInvalidRequestError &&
          error.code === "payment_intent_unexpected_state"
        ) {
          const intent = await sdk.paymentIntents.retrieve(paymentIntentId);
          if (intent.status === "canceled") return;
        }
        throw error;
      }
    },

    async capture({ paymentIntentId, idempotencyKey }) {
      try {
        const intent = await sdk.paymentIntents.capture(paymentIntentId, {}, { idempotencyKey });
        return { status: "paid", chargeId: idOf(intent.latest_charge) };
      } catch (error) {
        if (
          error instanceof Stripe.errors.StripeInvalidRequestError &&
          error.code === "payment_intent_unexpected_state"
        ) {
          // Captured already (an earlier answer was lost), or the hold expired
          // or was released and nothing can be captured any more.
          const intent = await sdk.paymentIntents.retrieve(paymentIntentId);
          if (intent.status === "succeeded") {
            return { status: "paid", chargeId: idOf(intent.latest_charge) };
          }
          return {
            status: "failed",
            reason: intent.status === "canceled" ? "authorisation_expired" : intent.status,
          };
        }
        throw error;
      }
    },

    async refund({ paymentIntentId, amountCents, metadata, idempotencyKey }) {
      const refund = await sdk.refunds.create(
        {
          payment_intent: paymentIntentId,
          amount: amountCents,
          // Take the host's share back from their account, and give up the application fee.
          reverse_transfer: true,
          refund_application_fee: true,
          metadata,
        },
        { idempotencyKey },
      );
      return { id: refund.id, status: refundStatusOf(refund.status) };
    },

    async retrieveRefund(refundId) {
      const refund = await sdk.refunds.retrieve(refundId);
      return { id: refund.id, status: refundStatusOf(refund.status) };
    },

    async deleteCustomer(customerId) {
      try {
        await sdk.customers.del(customerId);
      } catch (error) {
        if (
          error instanceof Stripe.errors.StripeInvalidRequestError &&
          error.code === "resource_missing"
        ) {
          return;
        }
        throw error;
      }
    },
  };
}

const unavailable = (): Promise<never> =>
  Promise.reject(
    new HttpProblem(503, "payments-unavailable", "Payments are not configured on this server"),
  );

/** Used when no Stripe key is configured: every payment call answers 503. */
export const unconfiguredStripePayments: StripePayments = {
  createCustomer: unavailable,
  createSetupIntent: unavailable,
  listCards: unavailable,
  findCard: unavailable,
  setDefaultCard: unavailable,
  charge: unavailable,
  retrieveCharge: unavailable,
  cancelAuthorisation: unavailable,
  capture: unavailable,
  refund: unavailable,
  retrieveRefund: unavailable,
  deleteCustomer: unavailable,
};
