import { REVIEW_WINDOW_DAYS, reviewWindowClosesAt } from "@nd/domain";
import { router, useLocalSearchParams } from "expo-router";

import { useClient, useData } from "../../../data/DataProvider.tsx";
import { ReviewForm } from "../../../features/ReviewForm.tsx";
import { dateLabel, dayLabel, rangeLabel, sameDay } from "../../../lib/format.ts";
import { Avatar } from "../../../ui/Bits.tsx";
import { LoadState } from "../../../ui/LoadState.tsx";
import { Screen } from "../../../ui/Screen.tsx";

/** The host rates the driver of a finished booking: two-way, double-blind reviews. */
export default function RateDriver() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const client = useClient();
  const { data, error, reload } = useData(
    async (c) => {
      const [booking, { pending }] = await Promise.all([c.booking(id), c.pendingReviews()]);
      return { now: c.now(), booking, pending: pending.find((p) => p.bookingId === id) };
    },
    [id],
  );

  if (data === undefined)
    return (
      <Screen testID="screen-rate-driver">
        <LoadState error={error} onRetry={reload} />
      </Screen>
    );
  const { now, booking, pending } = data;
  const tz = booking.timezone;
  const name = booking.driverFirstName ?? "your driver";
  const start = new Date(booking.start);
  const end = new Date(booking.end);
  const noShow = booking.status === "no_show";
  const closes = dateLabel(
    pending === undefined ? reviewWindowClosesAt(end) : new Date(pending.reviewWindowClosesAt),
    tz,
  );
  const day = sameDay(end, now, tz) ? "Last night" : dayLabel(start, tz);

  return (
    <ReviewForm
      testID="screen-rate-driver"
      lead={<Avatar name={booking.driverFirstName ?? "?"} large />}
      question={noShow ? `How would you rate ${name}?` : `How was ${name}?`}
      about={noShow ? `${day} · Didn't turn up` : `${day}, ${rangeLabel(start, end, tz)}`}
      commentLabel="Comment for other hosts (optional)"
      commentExample="On time, careful, easy to host?"
      // A driver who missed the booking can't rate it, so the wait runs its full length.
      privacy={
        noShow
          ? `Hidden from ${name} until ${closes}`
          : `Hidden until you've both rated, or for ${String(REVIEW_WINDOW_DAYS)} days`
      }
      thanks={
        noShow
          ? `${name} sees it on ${closes}.`
          : `${name} sees it once you've both rated,\nor on ${closes}.`
      }
      onSend={(review) => client.review(booking.id, review)}
      onDone={() => {
        router.dismissTo("/");
      }}
    />
  );
}
