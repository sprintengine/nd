import { REVIEW_COMMENT_MAX_LENGTH, REVIEW_WINDOW_DAYS, reviewInputSchema } from "@nd/domain";
import { router, useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { StyleSheet, View } from "react-native";

import { failureText } from "../../../data/api/errors.ts";
import { useClient, useData } from "../../../data/DataProvider.tsx";
import { toHostCents } from "../../../features/journey3/host.tsx";
import { dateLabel, dayLabel, money, rangeLabel, sameDay } from "../../../lib/format.ts";
import { color, font, pad, radius } from "../../../theme/tokens.ts";
import { Avatar, Stars } from "../../../ui/Bits.tsx";
import { Button } from "../../../ui/Button.tsx";
import { StarInput, TextArea } from "../../../ui/Controls.tsx";
import { Icon } from "../../../ui/Icon.tsx";
import { LoadFailed } from "../../../ui/LoadFailed.tsx";
import { Screen } from "../../../ui/Screen.tsx";
import { T } from "../../../ui/T.tsx";
import { TopBar } from "../../../ui/TopBar.tsx";

const WORDS = ["", "Poor", "Not great", "OK", "Good", "Great"] as const;

/** The host rates the driver of a finished booking (two-way, double-blind reviews). */
export default function RateDriver() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const client = useClient();
  const [stars, setStars] = useState(0);
  const [comment, setComment] = useState("");
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | undefined>();
  const {
    data,
    error: loadError,
    reload,
  } = useData(
    async (c) => {
      const [booking, { pending }] = await Promise.all([c.booking(id), c.pendingReviews()]);
      return { now: c.now(), booking, pending: pending.find((p) => p.bookingId === id) };
    },
    [id],
  );

  if (data === undefined)
    return (
      <Screen testID="screen-rate-driver">
        <LoadFailed error={loadError} onRetry={reload} />
      </Screen>
    );
  const { now, booking: b, pending } = data;
  const tz = b.timezone;
  const name = b.driverFirstName ?? "your driver";
  const start = new Date(b.start);
  const end = new Date(b.end);
  const noShow = b.status === "no_show";
  const closes =
    pending === undefined
      ? new Date(end.getTime() + REVIEW_WINDOW_DAYS * 86_400_000)
      : new Date(pending.reviewWindowClosesAt);
  const when = noShow
    ? `${dayLabel(start, tz)} · didn't turn up`
    : `${sameDay(end, now, tz) ? "Last night" : dayLabel(start, tz)}, ${rangeLabel(start, end, tz)}${b.kwh === null ? "" : ` · ${b.kwh.toFixed(1)} kWh`}`;
  const hint = noShow
    ? `Charged in full: ${money(b.quotedAmountCents, b.currency)}, ${money(toHostCents(b.quotedAmountCents), b.currency)} to you`
    : "On time, careful with your charger, left when the booking ended";
  const blind = noShow
    ? `${name} can't rate a booking they missed, so they'll see this when the 14 days are up, on ${dateLabel(closes, tz)}.`
    : `${name} won't see this until you've both rated each other, or after 14 days. Then other hosts see it when ${name} asks to book.`;

  const send = async () => {
    const trimmed = comment.trim();
    const parsed = reviewInputSchema.safeParse({
      rating: stars,
      ...(trimmed === "" ? {} : { comment: trimmed }),
    });
    if (!parsed.success) {
      setError(
        parsed.error.issues[0]?.message === undefined
          ? "Check your comment"
          : `The comment ${parsed.error.issues[0].message}.`,
      );
      return;
    }
    setBusy(true);
    try {
      await client.review(b.id, parsed.data);
      setSent(true);
    } catch (failure) {
      setError(failureText(failure, "That didn't send. Try again in a moment."));
    } finally {
      setBusy(false);
    }
  };

  if (sent) {
    return (
      <Screen testID="screen-rate-driver">
        <TopBar title="Rate your driver" />
        <View style={styles.done}>
          <View style={styles.badge}>
            <Icon name="check" size={28} strokeWidth={2} color={color.accent} />
          </View>
          <T v="xl">Thanks</T>
          <T v="s" style={styles.after}>
            {noShow
              ? `${name} sees your review on ${dateLabel(closes, tz)}. You can't change it after that.`
              : `${name} sees your review once they've rated you, or on ${dateLabel(closes, tz)}. You can't change it after that.`}
          </T>
          <View style={styles.mine}>
            <Stars value={stars} size={16} />
            <T style={styles.mineT}>{comment.trim() === "" ? "No comment" : comment.trim()}</T>
          </View>
          <View style={styles.full}>
            <Button
              label="Done"
              onPress={() => {
                router.dismissTo("/");
              }}
            />
          </View>
        </View>
      </Screen>
    );
  }

  return (
    <Screen
      testID="screen-rate-driver"
      dock={
        <Button
          label="Send review"
          disabled={stars === 0}
          busy={busy}
          onPress={() => {
            void send();
          }}
        />
      }
    >
      <TopBar title="Rate your driver" />
      <View style={styles.who}>
        <Avatar name={name} />
        <View style={styles.flex}>
          <T style={styles.whoT}>{name}</T>
          <T style={styles.whoS}>{when}</T>
        </View>
      </View>
      <View style={styles.q}>
        <T v="l">{noShow ? `How would you rate ${name}?` : `How was ${name} as a guest?`}</T>
        <View style={styles.stars}>
          <StarInput value={stars} onChange={setStars} />
        </View>
        <T style={styles.word}>{stars === 0 ? hint : WORDS[stars]}</T>
      </View>
      <View style={styles.cm}>
        <T style={styles.cmLabel}>Add a comment (optional)</T>
        <TextArea
          value={comment}
          onChange={(text) => {
            setComment(text);
            setError(undefined);
          }}
          placeholder="What should other hosts know?"
          maxLength={REVIEW_COMMENT_MAX_LENGTH}
        />
        <T num style={styles.count}>
          {comment.length} / {REVIEW_COMMENT_MAX_LENGTH}
        </T>
        {error === undefined ? null : <T style={styles.error}>{error}</T>}
      </View>
      <View style={styles.blind}>
        <Icon name="eyeOff" />
        <T style={styles.blindT}>{blind}</T>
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
  whoT: { fontFamily: font.semibold, fontSize: 20, letterSpacing: -0.2, color: color.fg },
  whoS: { fontFamily: font.regular, fontSize: 15, color: color.fg2, marginTop: 2 },
  q: { paddingTop: 28, paddingHorizontal: pad },
  stars: { marginTop: 16 },
  word: {
    minHeight: 24,
    marginTop: 6,
    fontFamily: font.regular,
    fontSize: 16,
    lineHeight: 22,
    color: color.fg2,
  },
  cm: { paddingTop: 24, paddingHorizontal: pad },
  cmLabel: { fontFamily: font.regular, fontSize: 15, color: color.fg2, marginBottom: 8 },
  count: {
    textAlign: "right",
    fontFamily: font.regular,
    fontSize: 13,
    color: color.fg3,
    marginTop: 6,
  },
  error: { fontFamily: font.regular, fontSize: 14, color: color.bad, marginTop: 4 },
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
  blindT: { flex: 1, fontFamily: font.regular, fontSize: 15, lineHeight: 22, color: color.fg2 },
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
  after: { marginTop: 10, fontSize: 16, lineHeight: 24 },
  mine: {
    alignSelf: "stretch",
    marginTop: 24,
    paddingVertical: 16,
    paddingHorizontal: 18,
    borderRadius: radius.m,
    borderWidth: 1,
    borderColor: color.line,
  },
  mineT: { marginTop: 8, fontFamily: font.regular, fontSize: 15, color: color.fg2 },
  full: { alignSelf: "stretch", marginTop: 28 },
});
