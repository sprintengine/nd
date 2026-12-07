import { type OwnReview, REVIEW_COMMENT_MAX_LENGTH, reviewInputSchema } from "@nd/domain";
import { router, useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { StyleSheet, View } from "react-native";

import { failureText } from "../../../data/api/errors.ts";
import { useClient, useData } from "../../../data/DataProvider.tsx";
import { loadBookingView, streetOf } from "../../../features/journey2/booking-view.ts";
import { zappiModel } from "../../../features/nearby.tsx";
import { dateLabel, nightLabel } from "../../../lib/format.ts";
import { color, font, pad, radius } from "../../../theme/tokens.ts";
import { Stars } from "../../../ui/Bits.tsx";
import { Button } from "../../../ui/Button.tsx";
import { StarInput, TextArea } from "../../../ui/Controls.tsx";
import { Icon } from "../../../ui/Icon.tsx";
import { LoadFailed } from "../../../ui/LoadFailed.tsx";
import { Screen } from "../../../ui/Screen.tsx";
import { T } from "../../../ui/T.tsx";
import { TopBar } from "../../../ui/TopBar.tsx";
import { Zappi } from "../../../ui/Zappi.tsx";

const WORDS = [
  "The charger, the spot and how easy it was",
  "Poor",
  "Not great",
  "OK",
  "Good",
  "Great",
] as const;

/** The driver rates the host's charger and stay: two-way, double-blind reviews. */
export default function RateHost() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const client = useClient();
  const [rating, setRating] = useState(0);
  const [comment, setComment] = useState("");
  const [problem, setProblem] = useState<string | undefined>(undefined);
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState<OwnReview | undefined>(undefined);
  const { data, error, reload } = useData((c) => loadBookingView(c, id), [id]);

  if (data === undefined)
    return (
      <Screen testID="screen-rate-host">
        <LoadFailed error={error} onRetry={reload} />
      </Screen>
    );
  const { booking, listing } = data;
  const tz = booking.timezone;
  const host = booking.hostFirstName;
  const street = streetOf(booking.address);
  const when = nightLabel(new Date(booking.start), new Date(booking.end), tz);

  const send = () => {
    const trimmed = comment.trim();
    const parsed = reviewInputSchema.safeParse({
      rating,
      ...(trimmed === "" ? {} : { comment: trimmed }),
    });
    if (!parsed.success) {
      setProblem(parsed.error.issues[0]?.message ?? "Check your review and try again.");
      return;
    }
    setProblem(undefined);
    setSending(true);
    client
      .review(id, parsed.data)
      .then(setSent)
      .catch((error: unknown) => {
        setProblem(failureText(error, "That didn't send. Try again in a moment."));
      })
      .finally(() => {
        setSending(false);
      });
  };

  if (sent !== undefined) {
    return (
      <Screen testID="screen-rate-host">
        <TopBar title="Rate your stay" fallback="/" />
        <View style={styles.done}>
          <View style={styles.badge}>
            <Icon name="check" size={28} strokeWidth={2} color={color.accent} />
          </View>
          <T v="xl" accessibilityRole="header">
            Thanks
          </T>
          <T v="s" style={styles.doneText}>
            Your review shows on {host}'s charger once you've both rated each other, or on{" "}
            {dateLabel(new Date(sent.visibleAt), tz)}. You can't change it after that.
          </T>
          <View style={styles.mine}>
            <Stars value={sent.rating} size={16} />
            <T style={styles.mineText}>{sent.comment ?? "No comment"}</T>
          </View>
          <Button
            label="Done"
            style={styles.doneBtn}
            onPress={() => {
              router.replace("/");
            }}
          />
        </View>
      </Screen>
    );
  }

  return (
    <Screen
      testID="screen-rate-host"
      dock={<Button label="Send review" disabled={rating === 0} busy={sending} onPress={send} />}
    >
      <TopBar title="Rate your stay" fallback={`/booking/${id}/receipt`} />
      <View style={styles.who}>
        <Zappi
          model={zappiModel(listing.model)}
          finish={listing.finish}
          size="sm"
          tethered={listing.connectorType === "tethered"}
        />
        <View style={styles.flex}>
          <T style={styles.whoTitle}>{host}'s charger</T>
          <T style={styles.whoSub}>{[when, street].filter((p) => p !== undefined).join(" · ")}</T>
        </View>
      </View>

      <View style={styles.q}>
        <T v="l" accessibilityRole="header">
          How was it?
        </T>
        <View style={styles.stars}>
          <StarInput value={rating} onChange={setRating} />
        </View>
        <T style={styles.word}>{WORDS[rating] ?? ""}</T>
      </View>

      <View style={styles.cm}>
        <T style={styles.cmLabel}>Add a comment (optional)</T>
        <TextArea
          value={comment}
          onChange={setComment}
          placeholder="What should other drivers know?"
          maxLength={REVIEW_COMMENT_MAX_LENGTH}
        />
        <T num style={styles.count}>
          {comment.length} / {REVIEW_COMMENT_MAX_LENGTH}
        </T>
        {problem === undefined ? null : (
          <T style={styles.problem} testID="review-problem">
            {problem}
          </T>
        )}
      </View>

      <View style={styles.blind}>
        <Icon name="eyeOff" />
        <T style={styles.blindText}>
          {host} won't see this until you've both rated each other, or after 14 days. Then it shows
          on {host}'s charger with your first name.
        </T>
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  who: {
    flexDirection: "row",
    alignItems: "center",
    gap: 14,
    paddingTop: 8,
    paddingHorizontal: pad,
  },
  whoTitle: {
    fontFamily: font.semibold,
    fontSize: 20,
    lineHeight: 25,
    letterSpacing: -0.2,
    color: color.fg,
  },
  whoSub: {
    fontFamily: font.regular,
    fontSize: 15,
    lineHeight: 20,
    color: color.fg2,
    marginTop: 2,
  },
  q: { paddingTop: 28, paddingHorizontal: pad },
  stars: { marginTop: 16 },
  word: { minHeight: 24, marginTop: 6, fontFamily: font.regular, fontSize: 16, color: color.fg2 },
  cm: { paddingTop: 24, paddingHorizontal: pad },
  cmLabel: { fontFamily: font.regular, fontSize: 15, color: color.fg2, marginBottom: 8 },
  count: {
    textAlign: "right",
    fontFamily: font.regular,
    fontSize: 13,
    color: color.fg3,
    marginTop: 6,
  },
  problem: { fontFamily: font.regular, fontSize: 15, color: color.bad, marginTop: 6 },
  blind: {
    flexDirection: "row",
    gap: 14,
    marginTop: 20,
    marginHorizontal: 16,
    paddingVertical: 16,
    paddingHorizontal: 18,
    borderRadius: radius.m,
    backgroundColor: color.card,
  },
  blindText: { flex: 1, fontFamily: font.regular, fontSize: 15, lineHeight: 22, color: color.fg2 },
  done: { alignItems: "flex-start", paddingTop: 40, paddingHorizontal: pad },
  badge: {
    width: 56,
    height: 56,
    borderRadius: 28,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: color.accentSoft,
    marginBottom: 20,
  },
  doneText: { marginTop: 10, fontSize: 16, lineHeight: 24 },
  mine: {
    alignSelf: "stretch",
    marginTop: 24,
    paddingVertical: 16,
    paddingHorizontal: 18,
    borderRadius: radius.m,
    borderWidth: 1,
    borderColor: color.line,
  },
  mineText: {
    fontFamily: font.regular,
    fontSize: 15,
    lineHeight: 21,
    color: color.fg2,
    marginTop: 8,
  },
  doneBtn: { marginTop: 28 },
});
