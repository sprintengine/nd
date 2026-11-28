# 0007. Two-way, double-blind reviews

- Status: Accepted
- Date: 2026-11-28

## Context

Drivers could rate hosts after a completed booking, and listings averaged those ratings. Hosts had no way to rate drivers, so a host deciding on a request knew nothing about the driver. A host could also read the driver's review before the stay was settled in their mind, and a one-way system invites retaliation once it becomes two-way: whoever reviews second can answer the first.

The ratings also need to be where decisions are made: drivers choose chargers in search and on the listing; hosts choose drivers when they approve a request.

## Decision

- **Both sides review.** After a booking the driver rates the host (the charger and the stay) and the host rates the driver, 1 to 5 with an optional comment. The driver may review a `completed` booking; the host a `completed` booking or a `no_show` (the host has something to say about a driver who never came; the driver does not). Nobody reviews a `cancelled` booking or a deleted account. One review per side per booking. `POST /bookings/:id/review` works out the caller's side from the booking.
- **A 14-day window.** Either side may review until 14 days after the slot ends.
- **Double-blind.** A review is hidden from the other side, and from every average and list, until both sides have reviewed or the window closes, whichever comes first. Each review stores `visible_at`: the window's close when written, brought forward to the moment the second review arrives. Reviews of one booking are written under a per-booking advisory lock, so two arriving together still reveal each other. The author always sees their own review.
- **Content.** A rating from 1 to 5 and an optional comment of at most 500 characters, trimmed, with no links or phone numbers (reviews are not a way to take bookings off the platform). Validated with Zod in `@nd/domain`. Reviews are immutable: there is no edit or delete route, and a database trigger rejects any change except revealing a review sooner and removing its comment.
- **Aggregates are computed when read**, from reviews visible at the time of the request, over an index on `(reviewee_id, reviewer_side, visible_at)`. A host's rating (drivers' reviews of them, across all their chargers) is on search results and the listing, which also keeps a per-charger rating. A driver's rating (hosts' reviews of them) and their count of completed bookings are on every booking the host sees: `GET /hosts/bookings`, `GET /bookings/:id`, the dashboard's tonight and pending-request lists and the calendar. Below 3 visible reviews the apps show "New" (`isNew: true`, `rating: null`) rather than an average of one or two.
- **Endpoints.** `GET /bookings/:id/reviews` (both reviews of a booking as the caller may see them), `GET /me/reviews/pending` (bookings the caller can still review, so the app can prompt), `GET /chargers/:id/reviews` (drivers' reviews of the charger's host; public for a listed charger, like the listing) and `GET /bookings/:id/driver-reviews` (hosts' reviews of the booking's driver, for that booking's host or driver). The lists page with an opaque cursor and show reviewers by first name only, with no booking details or addresses. Drivers' reviews are reached through a booking rather than a user id, so a driver's history is shown only to hosts they have asked to book.
- **Prompts.** An hour after a session stops, a `review_prompt` notification job asks each side that has not reviewed yet ("Rate your stay" to the driver under booking updates, "Rate your driver" to the host under session updates). It checks again when it runs and sends nothing once the window has closed or the booking is not `completed`.
- **Account deletion** follows the existing tombstone policy: reviews are kept, so their ratings keep counting, but the comments written by the user and those written about them are removed, and a deleted reviewer shows without a name. Report details the user wrote are removed too.
- **Reporting.** `POST /reviews/:id/report` records a flag (`review_reports`: reason and optional details) for support, once per review and reporter, for any review the reporter can see. It changes nothing by itself; support deletes a review by hand if it must go.

## Consequences

- Nothing needs a job to reveal reviews: visibility is a time comparison, so a review whose window closes appears in lists and averages on the next read.
- Reading aggregates costs one indexed aggregate per host or driver shown: a lateral subquery per search result, and two batched queries per booking list. That is cheap at pilot scale. If search latency suffers, a summary table maintained on insert and on reveal (with a sweep for windows closing) can replace it without an API change.
- Until both sides review, the count a user sees about themselves lags reality; that is the point of the blind.
- Reviews written before this change stay visible from when they were written; the migration marks them as written by the driver or the host from the booking.
- A booking completed without a `StopTransaction` (a stale session closed by the API, or an arrival whose hold was released for a charger fault) gets no push prompt; it still appears in `GET /me/reviews/pending`.
- The receipt's `review` and `canReview` are now the viewer's own, for the host as for the driver.
