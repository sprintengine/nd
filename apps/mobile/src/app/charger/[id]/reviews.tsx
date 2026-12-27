import type { REVIEW_REPORT_REASONS } from "@nd/domain";
import { useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { StyleSheet, View } from "react-native";

import { failureText } from "../../../data/api/errors.ts";
import { useClient, useData } from "../../../data/DataProvider.tsx";
import { reviewerName, ReviewItem } from "../../../features/journey1/ReviewItem.tsx";
import { color, pad } from "../../../theme/tokens.ts";
import { Gap, Stars } from "../../../ui/Bits.tsx";
import { Button } from "../../../ui/Button.tsx";
import { type Option, RadioList } from "../../../ui/Controls.tsx";
import { ProgressBar } from "../../../ui/Figures.tsx";
import { Card, Group } from "../../../ui/List.tsx";
import { LoadState } from "../../../ui/LoadState.tsx";
import { Screen } from "../../../ui/Screen.tsx";
import { Sheet } from "../../../ui/Sheet.tsx";
import { T } from "../../../ui/T.tsx";
import { useToast } from "../../../ui/Toast.tsx";
import { IconButton, TopBar } from "../../../ui/TopBar.tsx";

type ReviewReportReason = (typeof REVIEW_REPORT_REASONS)[number];

/** Four plain reasons, out of the API's report reasons. */
const REASONS: readonly Option<ReviewReportReason>[] = [
  { key: "not_about_this_booking", label: "It isn't about this charger" },
  { key: "offensive", label: "It's offensive or abusive" },
  { key: "personal_information", label: "It shares personal details" },
  { key: "spam", label: "It's false or spam" },
];

/** Drivers' reviews of a charger's host: the average, the spread and the list, newest first. */
export default function Reviews() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const client = useClient();
  const toast = useToast();
  const [reporting, setReporting] = useState<
    { readonly id: string; readonly name: string } | undefined
  >();
  const [reason, setReason] = useState<ReviewReportReason | undefined>();
  const [sending, setSending] = useState(false);
  const { data, error, reload } = useData(
    async (c) => {
      const [listing, page] = await Promise.all([c.charger(id), c.chargerReviews(id)]);
      return { listing, page };
    },
    [id],
  );

  if (data === undefined) {
    return (
      <Screen testID="screen-reviews">
        <TopBar title="Reviews" fallback={`/charger/${id}`} />
        <LoadState error={error} onRetry={reload} />
      </Screen>
    );
  }
  const { listing, page } = data;
  // The bars, the average and the list are all the host's reviews from drivers.
  const { rating, reviewCount, ratingCounts: counts, firstName } = listing.host;
  const most = Math.max(1, ...counts);

  const close = () => {
    setReporting(undefined);
    setReason(undefined);
  };
  const send = () => {
    if (reporting === undefined || reason === undefined) return;
    setSending(true);
    client
      .reportReview(reporting.id, { reason })
      .then(
        () => {
          close();
          toast("Thanks. We'll look at it and let you know.", "check");
        },
        (error: unknown) => {
          toast(failureText(error, "That didn't send. Try again in a moment."), "warn");
        },
      )
      .finally(() => {
        setSending(false);
      });
  };

  return (
    <Screen testID="screen-reviews">
      <TopBar title={`Reviews of ${firstName}`} fallback={`/charger/${id}`} />
      <Gap size={8} />
      <Card padded style={styles.summary}>
        <View style={styles.average}>
          {rating === null ? (
            <T v="xl">New</T>
          ) : (
            <>
              <T v="display" num>
                {rating.toFixed(1)}
              </T>
              <Stars value={rating} />
            </>
          )}
          <T v="s">
            {reviewCount} {reviewCount === 1 ? "review" : "reviews"}
          </T>
        </View>
        <View
          style={styles.spread}
          accessible
          accessibilityLabel={counts.map((n, i) => `${String(n)} ${String(5 - i)}-star`).join(", ")}
        >
          {counts.map((n, i) => (
            <View key={5 - i} style={styles.level}>
              <T v="xs" num>
                {5 - i}
              </T>
              <ProgressBar value={n / most} style={styles.bar} />
              <T v="xs" num style={styles.count}>
                {n}
              </T>
            </View>
          ))}
        </View>
      </Card>

      <Gap />
      <Group>
        {page.reviews.map((r) => {
          const name = reviewerName(r);
          return (
            <ReviewItem
              key={r.id}
              review={r}
              timeZone={listing.timezone}
              end={
                <View style={styles.report}>
                  <IconButton
                    icon="flag"
                    label={`Report ${name}'s review`}
                    testID={`Report ${name}`}
                    color={color.fg3}
                    onPress={() => {
                      setReporting({ id: r.id, name });
                    }}
                  />
                </View>
              }
            />
          );
        })}
      </Group>
      <T v="xs" style={styles.about}>
        {page.reviews.length < reviewCount
          ? `The latest ${String(page.reviews.length)}, from`
          : "From"}{" "}
        drivers who charged here. Shown once both sides have rated, or after 14 days.
      </T>

      <Sheet
        open={reporting !== undefined}
        onClose={close}
        title="Report this review"
        text={`What's wrong with what ${reporting?.name ?? "they"} wrote?`}
        testID="sheet-report"
      >
        <RadioList options={REASONS} value={reason} onChange={setReason} />
        <Button
          label={reason === undefined ? "Pick a reason" : "Send report"}
          testID="Send report"
          disabled={reason === undefined}
          busy={sending}
          onPress={send}
        />
        <Button label="Don't report" kind="ghost" onPress={close} />
      </Sheet>
    </Screen>
  );
}

const styles = StyleSheet.create({
  summary: { flexDirection: "row", alignItems: "center", gap: 24 },
  average: { alignItems: "center", gap: 6 },
  spread: { flex: 1, minWidth: 0, gap: 6 },
  level: { flexDirection: "row", alignItems: "center", gap: 10 },
  bar: { flex: 1 },
  count: { minWidth: 18, textAlign: "right" },
  report: { marginRight: -12 },
  about: { paddingTop: 16, paddingHorizontal: pad },
});
