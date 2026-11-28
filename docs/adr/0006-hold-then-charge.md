# 0006. Payments: hold at booking, charge after the session

- Status: Accepted
- Date: 2026-11-28
- Supersedes: [0005](0005-pay-upfront.md) in part (the "Pay upfront" decision and the refund rules that follow from it). Price per hour, destination charges, the card fee passed on to the host, tax details before listing and the order of operations stay as 0005 decided.

## Context

[ADR 0005](0005-pay-upfront.md) charged an instant booking in full when it was made, and a request when the host approved it. A driver whose session never happened was refunded afterwards, by rule or by support. Two problems came out of review:

- **Fairness and abuse.** A driver should never pay for a night that did not happen, even for the few days until a refund lands. A refund after the charge also leaves the host's Stripe balance negative if they have already been paid out.
- **Billing by energy is not an option.** Legal research found that billing per kWh from the Zappi's own meter is not allowed in Ireland, because the meter is not MID-certified. The price stays time-based and kWh stays informational, so the fix has to be in _when_ the money moves, not in what it is computed from.

At the same time the host needs protection against a card that fails after the electricity has been used. A card hold (an authorisation captured later) gives both: the driver is not charged until the session is over, and the money is reserved for the host from the moment the slot is booked.

Stripe's documented authorisation validity windows for online (card-not-present) payments ([Place a hold on a payment method](https://docs.stripe.com/payments/place-a-hold-on-a-payment-method#authorization-validity-windows), read on 2026-11-28):

| Card brand       | Customer-initiated (CIT) | Merchant-initiated (MIT)          |
| ---------------- | ------------------------ | --------------------------------- |
| Visa             | 7 days                   | 5 days (exactly 4 days, 18 hours) |
| Mastercard       | 7 days                   | 7 days                            |
| American Express | 7 days                   | 7 days                            |
| Discover         | 7 days                   | 7 days                            |

Stripe adds that it and the networks classify a payment as CIT or MIT from signals of cardholder participation, not from the `off_session` parameter alone. When a hold expires uncaptured, the funds are released and the PaymentIntent becomes `canceled`. The charge's `payment_method_details.card.capture_before` says when a given hold expires. A manual-capture PaymentIntent that becomes capturable sends `payment_intent.amount_capturable_updated`.

## Decision

- **Price** is unchanged: the host's hourly price × the booked hours. kWh is shown for information only.
- **Every booking is a hold.** Instant bookings and requests alike create one manual-capture destination charge when the booking is made. Nothing is captured when a request is approved: approval keeps the hold.
- **The hold is placed with the driver present.** The PaymentIntent is confirmed on-session (no `off_session` flag) when the driver books, so it is a customer-initiated payment with the 7-day window. Charges made off-session are merchant-initiated, and a Visa hold placed that way would last only 4 days and 18 hours. On-session payments in the UK and Ireland may need Strong Customer Authentication: when Stripe answers `requires_action`, `POST /bookings` returns the PaymentIntent's client secret (`paymentAction.clientSecret`) for the app to complete with Stripe's SDK, and the `payment_intent.amount_capturable_updated` webhook records the hold. A hold not completed within 15 minutes is cancelled with the booking.
- **Booking horizon.** In v1 a slot must end within **6 days** of when it is booked (422 `beyond-booking-horizon` otherwise), so a 7-day hold placed at booking outlives the slot and the capture that follows it by about a day, without re-authorising off-session. As a second check, the hold's own expiry (`capture_before`) is recorded on the payment, and a booking whose hold would expire less than 2 hours after the slot ends is released and refused (422 `hold-too-short`). Search windows were already limited to 24 hours; no earlier booking horizon existed.
- **What is captured** is the booked price (hours booked × the hourly price), never the time actually plugged in: the host reserved the driveway for the slot. The refund rules of 0005 become release-or-capture rules:

  | Case                                                                                                                          | Hold                                      |
  | ----------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------- |
  | Driver cancels before the host's cutoff                                                                                       | Released                                  |
  | Driver cancels after the cutoff, or a no-show                                                                                 | Captured in full                          |
  | Host cancels or declines; a request expires; the platform cancels                                                             | Released                                  |
  | Host makes an emergency stop (`POST /hosts/chargers/:id/stop`) during the booking's session: it counts as the host cancelling | Released, never captured                  |
  | Driver stops early (`POST /bookings/:id/stop` before the slot ends)                                                           | Captured in full after reconciliation     |
  | The booking ends without charging because of the charger (a failed start, the charger offline, a session the charger ended)   | Released, never captured                  |
  | Otherwise                                                                                                                     | Captured once the session has been closed |

  The emergency stop records the release before the charger is asked to stop, and records it even when the charger rejects the stop or does not answer: the host has asked to end the booking. Since the first decision recorded on a payment stands, the capture that reconciliation would otherwise decide does not apply, and the hold is released when the session closes. Under 0005 the emergency stop moved no money (the host kept the upfront payment); a booking charged upfront before this change still is not refunded automatically. A driver stopping early changes nothing: the slot was reserved, so the booked price is captured as for any session.

  "Closed" means reconciled, or flagged `needs_review` for support. A session flagged for review is captured too: the price is for the slot, not the energy, and under 0005 such a booking had already been paid and support refunded it by hand if needed. Support still does that, after the capture.

- **Each decision is recorded before Stripe is called.** The payment row carries `hold_action` (`capture` or `release`), written once (the first decision stands), in the same transaction as the booking change that decides it, or, when closing a session decides it, just before the session is closed, so a retried run decides the same (the existing "claim the status first, then call Stripe" pattern). The capture or release is then called with its own idempotency key (`booking-<id>-capture`, `booking-<id>-release`). A call Stripe does not answer is finished by the `resume-payment` job and the minute sweep from what the row says.
- **Destination charges stay.** With manual capture, the transfer to the host and the application fee (the card fee passed on to the host; platform fee 0) happen at capture. Disputes and refunds after capture work as before, with `reverse_transfer` and `refund_application_fee`.
- **A lapsed hold or a failed capture is not retried blindly.** Stripe's errors are handled as Stripe documents them: a capture that Stripe refuses (the hold expired or was cancelled) is final, and the payment is recorded as `unpaid` for support to follow up with the driver; the booking itself is not changed. Only a call that went unanswered is repeated, with the same idempotency key. A `payment_intent.canceled` webhook for a hold that was owed a capture records `unpaid` too.
- **Receipts** show "Held €X at booking · Charged €X after your session", or "Held €X at booking · Released" (with "Charged €X: no-show" or "Charged €X: cancelled after the cutoff" when there was no session, "To be charged after your session" while the hold waits, and "Not charged yet: we will be in touch" when unpaid).
- **Bookings charged before this change** keep the refund rules of 0005: cancelling or a charger fault refunds them, as before.

## Consequences

- A driver is charged only after the session, or after a late cancellation or no-show, and never for a booking released by rule. No refunds are needed for the automatic rules, so the platform no longer absorbs Stripe's fee on a refunded booking, and hosts are not left with a negative balance by automatic refunds.
- The host is paid at capture, after the session, instead of at booking.
- Bookings can be made at most 6 days ahead. Longer horizons need off-session re-authorisation (and its failure handling) or extended authorisations; that is a later decision.
- **Risk: unpaid bookings.** A hold that lapses early (an issuer with a shorter window, or a payment Stripe classifies as MIT despite being on-session) or a capture Stripe refuses leaves the booking `unpaid`. The host has delivered the slot and is owed the money. Support has to recover it; there is no automatic re-charge in v1. `hold_expires_at` on the payment shows when each hold lapses.
- **Risk: SCA.** Some drivers' banks will ask for authentication at booking. The app must handle `paymentAction` with Stripe's SDK, or those bookings are cancelled after 15 minutes.
- A driver sees a pending authorisation on their card statement from booking until capture; some banks show it like a charge.
- Webhooks still only record what Stripe did: a hold placed (`payment_intent.amount_capturable_updated`), captured (`succeeded`), cancelled or lapsed (`canceled`), or failed (`payment_failed`); refunds; card disputes; account updates.

## Open question: forcing FAST mode for bookings

Not in scope here; recorded so it is decided later. A host's solar or ECO mode could starve a driver of energy during their slot. What OCPP 1.6 on the Zappi allows, from myenergi's support articles and community testing (myenergi's support pages could not be fetched directly, so this needs confirming against a unit):

- myenergi runs OCPP in its cloud and translates to the Zappi's own protocol; the charger does not speak OCPP itself.
- The **`OCPPChargeMode`** configuration key (`Fast`, `Eco`, `Eco_Plus`) sets the mode an OCPP-started session charges in. The gateway already pushes `OCPPChargeMode = Fast` on boot ([ARCHITECTURE section 8.3](../ARCHITECTURE.md#83-configuration-pushed-on-boot)). Open: whether the host can still change the mode in the myenergi app during a session, and whether myenergi resets the key (community reports say it resets some keys when the OCPP configuration is changed). A cheap mitigation is to read the key with `GetConfiguration` before each remote start and re-push it when it is not `Fast`, within the gateway's limit of 24 configuration writes per charger per hour.
- **Charging profiles** (`SetChargingProfile`, `TxProfile` and `TxDefaultProfile`, recurring profiles) work from firmware 5.5, but only with `CommercialMode = True`. In commercial mode the Zappi ignores its own timed boosts and schedules, which changes how the host's own car charges. Profiles set limits (amps or watts, 6 A minimum, 32 A with no profile), not modes, so they cannot switch ECO to FAST. myenergi limits profile writes to about 24–26 an hour.
- So FAST is a configuration setting, not something a charging profile can force. Charging profiles in commercial mode are the wrong tool unless the platform takes over the host's own scheduling too.

Sources: [How can I use the zappi charge modes with OCPP?](https://support.myenergi.com/hc/en-gb/articles/16906913471121-How-can-I-use-the-zappi-charge-modes-with-OCPP), [Can I use OCPP charging profiles with zappi?](https://support.myenergi.com/hc/en-gb/articles/23455893370257-Can-I-use-OCPP-charging-profiles-with-zappi), [How do I turn on commercial mode on zappi?](https://support.myenergi.com/hc/en-gb/articles/23430209604369-How-do-I-turn-on-commercial-mode-on-zappi), [OCPP 1.6J Complete Overview](https://support.myenergi.com/hc/en-gb/articles/24132819243025-OCPP-1-6J-Complete-Overview).
