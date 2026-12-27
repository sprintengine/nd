import { REVIEW_WINDOW_DAYS } from "@nd/domain";
import { router, useLocalSearchParams } from "expo-router";

import { useClient, useData } from "../../../data/DataProvider.tsx";
import { loadBookingView } from "../../../features/journey2/booking-view.ts";
import { ScaledZappi } from "../../../features/journey2/ScaledZappi.tsx";
import { zappiModel } from "../../../features/nearby.tsx";
import { ReviewForm } from "../../../features/ReviewForm.tsx";
import { nightLabel } from "../../../lib/format.ts";
import { LoadState } from "../../../ui/LoadState.tsx";
import { Screen } from "../../../ui/Screen.tsx";

/** The driver rates the host's charger: two-way, double-blind reviews. */
export default function RateHost() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const client = useClient();
  const { data, error, reload } = useData((c) => loadBookingView(c, id), [id]);

  if (data === undefined)
    return (
      <Screen testID="screen-rate-host">
        <LoadState error={error} onRetry={reload} />
      </Screen>
    );
  const { booking, listing } = data;
  const host = booking.hostFirstName;

  return (
    <ReviewForm
      testID="screen-rate-host"
      lead={
        <ScaledZappi
          model={zappiModel(listing.model)}
          finish={listing.finish}
          state="available"
          tethered={listing.connectorType === "tethered"}
          width={84}
        />
      }
      question={`How was ${host}'s charger?`}
      about={nightLabel(new Date(booking.start), new Date(booking.end), booking.timezone)}
      commentLabel="Comment for other drivers (optional)"
      commentExample="Easy to find, park and plug in?"
      privacy={`Shown with your first name once you've both rated, or after ${String(REVIEW_WINDOW_DAYS)}\u00a0days`}
      thanks={`It shows on ${host}'s charger once you've both rated, or after ${String(REVIEW_WINDOW_DAYS)}\u00a0days.`}
      fallback={`/booking/${id}/receipt`}
      onSend={(review) => client.review(id, review)}
      onDone={() => {
        router.dismissTo("/");
      }}
    />
  );
}
