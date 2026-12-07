import type { REVIEW_REPORT_REASONS } from "@nd/domain";
import { useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { StyleSheet, View } from "react-native";

import { failureText } from "../../../data/api/errors.ts";
import { useClient, useData } from "../../../data/DataProvider.tsx";
import { zappiModel } from "../../../features/nearby.tsx";
import { dateLabel, monthLong } from "../../../lib/format.ts";
import { color, font, pad, radius } from "../../../theme/tokens.ts";
import { Avatar, SectionLabel, Stars } from "../../../ui/Bits.tsx";
import { Button } from "../../../ui/Button.tsx";
import { Icon } from "../../../ui/Icon.tsx";
import { LoadFailed } from "../../../ui/LoadFailed.tsx";
import { Screen } from "../../../ui/Screen.tsx";
import { Sheet } from "../../../ui/Sheet.tsx";
import { T } from "../../../ui/T.tsx";
import { Tap } from "../../../ui/Tap.tsx";
import { useToast } from "../../../ui/Toast.tsx";
import { TopBar } from "../../../ui/TopBar.tsx";
import { Zappi } from "../../../ui/Zappi.tsx";

type ReviewReportReason = (typeof REVIEW_REPORT_REASONS)[number];

/** The mock-ups' four reasons, mapped onto the API's report reasons. */
const REASONS: readonly { readonly reason: ReviewReportReason; readonly label: string }[] = [
  { reason: "not_about_this_booking", label: "It isn't about this charger or booking" },
  { reason: "offensive", label: "It's offensive or abusive" },
  { reason: "personal_information", label: "It shares someone's personal details" },
  { reason: "spam", label: "It's false or spam" },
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
  const { data, error, reload } = useData(
    async (c) => {
      const [listing, page] = await Promise.all([c.charger(id), c.chargerReviews(id)]);
      return { listing, page };
    },
    [id],
  );

  const close = () => {
    setReporting(undefined);
    setReason(undefined);
  };

  if (data === undefined) {
    return (
      <Screen testID="screen-reviews">
        <TopBar title="Reviews" fallback={`/charger/${id}`} />
        <LoadFailed error={error} onRetry={reload} />
      </Screen>
    );
  }
  const { listing, page } = data;
  // The bar chart, the average and the list are all the host's reviews from drivers.
  const { rating, reviewCount, ratingCounts: counts } = listing.host;
  const total = counts.reduce((a, b) => a + b, 0);
  const tz = listing.timezone;
  const since = monthLong(new Date(listing.host.memberSince), tz);

  return (
    <Screen testID="screen-reviews">
      <TopBar title="Reviews" fallback={`/charger/${id}`} />
      <View style={styles.who}>
        <View style={styles.whoZappi}>
          <Zappi
            model={zappiModel(listing.model)}
            finish={listing.finish}
            size="sm"
            tethered={listing.connectorType === "tethered"}
          />
        </View>
        <View style={styles.flex}>
          <T style={styles.whoB}>{listing.host.firstName}'s charger</T>
          <T style={styles.whoS}>
            {listing.area === null
              ? `Hosting since ${since}`
              : `Near ${listing.area} · hosting since ${since}`}
          </T>
        </View>
      </View>

      <View style={styles.sum}>
        <View>
          <T v="big" num>
            {rating === null ? "New" : rating.toFixed(1)}
          </T>
          <Stars value={rating ?? 0} size={16} />
          <T v="s" style={styles.n}>
            {reviewCount} reviews
          </T>
        </View>
        <View
          style={styles.dist}
          accessibilityLabel={counts.map((n, i) => `${String(n)} ${String(5 - i)}-star`).join(", ")}
        >
          {counts.map((n, i) => (
            <View key={5 - i} style={styles.distRow}>
              <T style={styles.distN}>{5 - i}</T>
              <View style={styles.bar}>
                <View
                  style={[
                    styles.barFill,
                    { width: `${String(total === 0 ? 0 : Math.round((n / total) * 100))}%` },
                  ]}
                />
              </View>
            </View>
          ))}
        </View>
      </View>

      <T style={styles.about}>
        From drivers who completed a booking. Each review appears once both sides have rated each
        other, or after 14 days.
      </T>
      <SectionLabel title="Newest first" />
      <View style={styles.list}>
        {page.reviews.map((r, i) => {
          const name = r.reviewerFirstName ?? "A driver";
          return (
            <View
              key={r.id}
              style={[styles.rv, i > 0 && styles.rvDivided]}
              testID={`review-${name}`}
            >
              <View style={styles.rvHead}>
                <View style={styles.rvAvatar}>
                  <Avatar name={name} />
                </View>
                <View style={styles.flex}>
                  <T style={styles.rvName}>{name}</T>
                  <T style={styles.rvDate}>{dateLabel(new Date(r.createdAt), tz)}</T>
                </View>
                <Tap
                  accessibilityRole="button"
                  accessibilityLabel={`Report ${name}'s review`}
                  testID={`Report ${name}`}
                  onPress={() => {
                    setReporting({ id: r.id, name });
                  }}
                  style={({ pressed }) => [styles.more, pressed && styles.morePressed]}
                >
                  <Icon name="flag" size={16} color={color.fg2} />
                  <T style={styles.moreText}>Report</T>
                </Tap>
              </View>
              <View style={styles.rvStars}>
                <Stars value={r.rating} />
              </View>
              {r.comment === null ? (
                <T style={styles.none}>No comment</T>
              ) : (
                <T style={styles.rvText}>{r.comment}</T>
              )}
            </View>
          );
        })}
      </View>

      <Sheet
        open={reporting !== undefined}
        onClose={close}
        title="Report review"
        text={`Tell us what's wrong with ${reporting?.name ?? ""}'s review. We'll look at it, and remove it if it breaks the review rules.`}
        testID="sheet-report"
      >
        <View style={styles.opts} accessibilityRole="radiogroup">
          {REASONS.map((o) => {
            const on = o.reason === reason;
            return (
              <Tap
                key={o.reason}
                spring={false}
                accessibilityRole="radio"
                accessibilityState={{ checked: on }}
                testID={o.label}
                onPress={() => {
                  setReason(o.reason);
                }}
                style={styles.opt}
              >
                <T style={styles.optText}>{o.label}</T>
                <View style={on ? null : styles.hidden}>
                  <Icon name="check" color={color.fg} />
                </View>
              </Tap>
            );
          })}
        </View>
        <View style={styles.stack}>
          <Button
            label="Send report"
            disabled={reason === undefined}
            onPress={() => {
              if (reporting === undefined || reason === undefined) return;
              client.reportReview(reporting.id, { reason }).then(
                () => {
                  close();
                  toast("Thanks. We'll look at it and let you know.");
                },
                (error: unknown) => {
                  toast(failureText(error, "That didn't send. Try again in a moment."));
                },
              );
            }}
          />
          <Button label="Cancel" kind="outline" onPress={close} />
        </View>
      </Sheet>
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  who: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingTop: 4,
    paddingBottom: 16,
    paddingHorizontal: pad,
  },
  whoZappi: { marginVertical: -8 },
  whoB: { fontFamily: font.semibold, fontSize: 18, lineHeight: 23, color: color.fg },
  whoS: { fontFamily: font.regular, fontSize: 16, lineHeight: 21, color: color.fg2 },
  sum: {
    flexDirection: "row",
    alignItems: "center",
    gap: 20,
    paddingTop: 8,
    paddingHorizontal: pad,
  },
  n: { marginTop: 6 },
  dist: { flex: 1, gap: 5 },
  distRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  distN: { fontFamily: font.regular, fontSize: 12, color: color.fg2, width: 8 },
  bar: { flex: 1, height: 4, borderRadius: 2, backgroundColor: "#2a2b2f", overflow: "hidden" },
  barFill: { height: 4, borderRadius: 2, backgroundColor: color.fg },
  about: {
    marginTop: 20,
    marginHorizontal: 16,
    paddingVertical: 14,
    paddingHorizontal: 16,
    borderRadius: radius.m,
    borderWidth: 1,
    borderColor: color.line,
    fontFamily: font.regular,
    fontSize: 14,
    lineHeight: 21,
    color: color.fg2,
  },
  list: { paddingHorizontal: pad, paddingBottom: 32 },
  rv: { paddingVertical: 18 },
  rvDivided: { borderTopWidth: 1, borderTopColor: color.line },
  rvHead: { flexDirection: "row", alignItems: "center", gap: 12 },
  rvAvatar: { transform: [{ scale: 40 / 44 }] },
  rvName: { fontFamily: font.semibold, fontSize: 17, color: color.fg },
  rvDate: { fontFamily: font.regular, fontSize: 13, color: color.fg2, marginTop: 2 },
  more: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    minHeight: 44,
    paddingHorizontal: 10,
    marginRight: -10,
    borderRadius: radius.s,
  },
  morePressed: { backgroundColor: color.card },
  moreText: { fontFamily: font.regular, fontSize: 14, color: color.fg2 },
  rvStars: { marginTop: 10 },
  rvText: { marginTop: 6, fontFamily: font.regular, fontSize: 16, lineHeight: 24, color: color.fg },
  none: { marginTop: 6, fontFamily: font.regular, fontSize: 15, color: color.fg3 },
  opts: { marginHorizontal: -pad, marginBottom: 16, borderTopWidth: 1, borderTopColor: color.line },
  opt: {
    flexDirection: "row",
    alignItems: "center",
    gap: 16,
    minHeight: 60,
    paddingVertical: 10,
    paddingHorizontal: pad,
    borderBottomWidth: 1,
    borderBottomColor: color.line,
  },
  optText: { flex: 1, fontFamily: font.regular, fontSize: 17, lineHeight: 22, color: color.fg },
  hidden: { opacity: 0 },
  stack: { gap: 12 },
});
