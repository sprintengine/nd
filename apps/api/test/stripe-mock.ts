import Stripe from "stripe";

import type { PaymentsSdk } from "../src/stripe/payments.ts";
import { createStripeSdk } from "../src/stripe/stripe.ts";

/** Where stripe-mock listens; CI runs it as a service container. */
export const STRIPE_MOCK_URL = process.env.STRIPE_API_BASE_URL ?? "http://localhost:12111";

interface IntentState {
  id: string;
  status: Stripe.PaymentIntent.Status;
  amount: number;
  amount_capturable: number;
  amount_received: number;
  latest_charge: string | null;
  client_secret: string;
  /** When the hold lapses (unix seconds), once there is one. */
  capture_before: number | null;
  metadata: Record<string, string>;
}

/** How long a hold lasts by default: Stripe's customer-initiated window. */
const HOLD_SECONDS = 7 * 24 * 3600;

/**
 * The Stripe SDK against stripe-mock, with state on top. stripe-mock checks
 * every request against Stripe's OpenAPI spec but is stateless: it answers
 * from fixtures (a PaymentIntent is always `requires_payment_method`). This
 * wrapper sends each call through for that check, then applies the state
 * changes Stripe documents (an off-session confirm makes the intent
 * `succeeded`, or `requires_capture` with manual capture, its charge carrying
 * `capture_before`; capture makes it `succeeded`, cancel `canceled`; refunds
 * count against what was received), replays idempotent requests, and lets a
 * test decline the next charge, ask for authentication, shorten or lapse a
 * hold.
 */
export function statefulStripeMock() {
  const sdk = createStripeSdk("sk_test_ndintegration", STRIPE_MOCK_URL);
  const intents = new Map<string, IntentState>();
  const created: Stripe.PaymentIntentCreateParams[] = [];
  const captures: { id: string; amount: number }[] = [];
  const refunds: Stripe.RefundCreateParams[] = [];
  const deletedCustomers: string[] = [];
  const cards = new Map<string, { customer: string; card: Stripe.PaymentMethod.Card }>();
  const defaults = new Map<string, string>();
  const replay = new Map<string, unknown>();
  const declines: string[] = [];
  let authenticateNext = false;
  let holdSeconds = HOLD_SECONDS;
  let sequence = 0;

  async function once<T>(key: string | undefined, call: () => Promise<T>): Promise<T> {
    if (key !== undefined && replay.has(key)) {
      const saved = replay.get(key);
      if (saved instanceof Error) throw saved;
      return saved as T;
    }
    try {
      const result = await call();
      if (key !== undefined) replay.set(key, result);
      return result;
    } catch (error) {
      if (key !== undefined && error instanceof Stripe.errors.StripeCardError) {
        replay.set(key, error);
      }
      throw error;
    }
  }

  /** The intent as Stripe returns it, with its charge expanded (as the API asks). */
  const view = (state: IntentState) => {
    const { capture_before: captureBefore, ...intent } = state;
    return {
      ...intent,
      latest_charge:
        state.latest_charge === null
          ? null
          : ({
              id: state.latest_charge,
              payment_method_details: { card: { capture_before: captureBefore ?? undefined } },
            } as unknown as Stripe.Charge),
    };
  };

  const unexpectedState = (state: IntentState) =>
    new Stripe.errors.StripeInvalidRequestError({
      type: "invalid_request_error",
      code: "payment_intent_unexpected_state",
      message: `This PaymentIntent's status is ${state.status}`,
    });

  /** Places the hold on an intent, as a confirmation (or a completed authentication) does. */
  const hold = (state: IntentState) => {
    state.status = "requires_capture";
    state.amount_capturable = state.amount;
    state.latest_charge = `ch_${state.id}`;
    state.capture_before = Math.floor(Date.now() / 1000) + holdSeconds;
  };

  const wrapped: PaymentsSdk = {
    customers: {
      create: (params, options) =>
        once(options?.idempotencyKey, () => sdk.customers.create(params)),
      retrieve: async (id) => {
        const customer = (await sdk.customers.retrieve(id)) as Stripe.Customer;
        return {
          ...customer,
          deleted: undefined,
          invoice_settings: {
            ...customer.invoice_settings,
            default_payment_method: defaults.get(id) ?? null,
          },
        };
      },
      update: async (id, params) => {
        const result = await sdk.customers.update(id, params);
        const method = params.invoice_settings?.default_payment_method;
        if (typeof method === "string") defaults.set(id, method);
        return result;
      },
      del: async (id) => {
        const result = await sdk.customers.del(id);
        deletedCustomers.push(id);
        return result;
      },
    },
    setupIntents: {
      create: (params, options) =>
        once(options?.idempotencyKey, () => sdk.setupIntents.create(params)),
    },
    paymentMethods: {
      list: async (params) => {
        await sdk.paymentMethods.list(params);
        return {
          data: [...cards.entries()]
            .filter(([, saved]) => saved.customer === params.customer)
            .map(([id, saved]) => ({ id, customer: saved.customer, card: saved.card })),
        };
      },
      retrieve: (id) => {
        const saved = cards.get(id);
        if (saved === undefined) {
          return Promise.reject(
            new Stripe.errors.StripeInvalidRequestError({
              type: "invalid_request_error",
              code: "resource_missing",
              message: `No such PaymentMethod: '${id}'`,
            }),
          );
        }
        return Promise.resolve({ id, customer: saved.customer, card: saved.card });
      },
    },
    paymentIntents: {
      create: (params, options) =>
        once(options?.idempotencyKey, async () => {
          const fixture = await sdk.paymentIntents.create(params);
          created.push(params);
          sequence += 1;
          const state: IntentState = {
            id: `${fixture.id}_${String(sequence)}`,
            status: "requires_payment_method",
            amount: params.amount,
            amount_capturable: 0,
            amount_received: 0,
            latest_charge: null,
            client_secret: `${fixture.id}_${String(sequence)}_secret_test`,
            capture_before: null,
            metadata: { ...(params.metadata as Record<string, string> | undefined) },
          };
          intents.set(state.id, state);
          const decline = declines.shift();
          if (decline !== undefined) {
            throw new Stripe.errors.StripeCardError({
              type: "card_error",
              code: "card_declined",
              decline_code: decline,
              message: "Your card was declined.",
              payment_intent: view(state) as unknown as Stripe.PaymentIntent,
            });
          }
          if (params.confirm === true && authenticateNext) {
            authenticateNext = false;
            state.status = "requires_action";
          } else if (params.confirm === true && params.capture_method === "manual") {
            hold(state);
          } else if (params.confirm === true) {
            state.status = "succeeded";
            state.amount_received = params.amount;
            state.latest_charge = `ch_${state.id}`;
          }
          return view(state);
        }),
      retrieve: async (id, params) => {
        const state = intents.get(id);
        if (state === undefined) throw new Error(`no PaymentIntent ${id}`);
        await sdk.paymentIntents.retrieve(id, params);
        return view(state);
      },
      cancel: (id, params, options) =>
        once(options?.idempotencyKey, async () => {
          const state = intents.get(id);
          if (state === undefined) throw new Error(`no PaymentIntent ${id}`);
          await sdk.paymentIntents.cancel(id, params);
          if (state.status !== "requires_capture" && state.status !== "requires_action") {
            throw unexpectedState(state);
          }
          state.status = "canceled";
          state.amount_capturable = 0;
          return view(state);
        }),
      capture: (id, params, options) =>
        once(options?.idempotencyKey, async () => {
          const state = intents.get(id);
          if (state === undefined) throw new Error(`no PaymentIntent ${id}`);
          await sdk.paymentIntents.capture(id, params);
          if (state.status !== "requires_capture") throw unexpectedState(state);
          const amount = params?.amount_to_capture ?? state.amount_capturable;
          if (amount > state.amount_capturable) {
            throw new Stripe.errors.StripeInvalidRequestError({
              type: "invalid_request_error",
              code: "amount_too_large",
              message: "Cannot capture this amount",
            });
          }
          state.status = "succeeded";
          state.amount_received = amount;
          state.amount_capturable = 0;
          state.latest_charge = `ch_${id}`;
          captures.push({ id, amount });
          return view(state);
        }),
    },
    refunds: {
      create: (params, options) =>
        once(options?.idempotencyKey, async () => {
          const state = intents.get(String(params.payment_intent));
          if (state === undefined)
            throw new Error(`no PaymentIntent ${String(params.payment_intent)}`);
          const refund = await sdk.refunds.create(params);
          const refunded = refunds
            .filter((earlier) => earlier.payment_intent === params.payment_intent)
            .reduce((total, earlier) => total + (earlier.amount ?? 0), 0);
          const amount = params.amount ?? state.amount_received - refunded;
          if (state.status !== "succeeded" || refunded + amount > state.amount_received) {
            throw new Stripe.errors.StripeInvalidRequestError({
              type: "invalid_request_error",
              code: "charge_already_refunded",
              message: "Cannot refund more than was charged",
            });
          }
          refunds.push({ ...params, amount });
          return { id: `${refund.id}_${String(refunds.length)}`, status: "succeeded" };
        }),
      retrieve: async (id) => {
        await sdk.refunds.retrieve(id.replace(/_\d+$/, ""));
        return { id, status: "succeeded" };
      },
    },
  };

  return {
    sdk: wrapped,
    intents,
    created,
    captures,
    refunds,
    deletedCustomers,
    /** Saves a card on a customer, as confirming a SetupIntent in the app would. */
    saveCard(customerId: string, paymentMethodId = `pm_card_${String(cards.size + 1)}`) {
      cards.set(paymentMethodId, {
        customer: customerId,
        card: {
          brand: "visa",
          last4: "4242",
          exp_month: 12,
          exp_year: 2030,
        } as Stripe.PaymentMethod.Card,
      });
      if (!defaults.has(customerId)) defaults.set(customerId, paymentMethodId);
      return paymentMethodId;
    },
    /** The next PaymentIntent confirmation is declined with this code. */
    declineNext(code = "insufficient_funds") {
      declines.push(code);
    },
    /** The next PaymentIntent confirmation needs authentication (3-D Secure) in the app. */
    authenticateNext() {
      authenticateNext = true;
    },
    /** The driver completes the authentication in the app: the hold is placed. */
    completeAuthentication(id: string) {
      const state = intents.get(id);
      if (state?.status !== "requires_action") throw new Error(`${id} is not awaiting action`);
      hold(state);
    },
    /** Holds placed from now on lapse after this many seconds (Stripe's window is 7 days). */
    holdFor(seconds: number) {
      holdSeconds = seconds;
    },
    /** A hold lapses at Stripe: the intent is cancelled and can no longer be captured. */
    lapse(id: string) {
      const state = intents.get(id);
      if (state === undefined) throw new Error(`no PaymentIntent ${id}`);
      state.status = "canceled";
      state.amount_capturable = 0;
    },
  };
}
