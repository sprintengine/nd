import { REVIEW_COMMENT_MAX_LENGTH, type ReviewInput, reviewInputSchema } from "@nd/domain";
import { type ReactNode, useState } from "react";
import { StyleSheet, useWindowDimensions, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { failureText } from "../data/api/errors.ts";
import { color, pad } from "../theme/tokens.ts";
import { Stars } from "../ui/Bits.tsx";
import { Button } from "../ui/Button.tsx";
import { StarInput, TextArea } from "../ui/Controls.tsx";
import { Icon } from "../ui/Icon.tsx";
import { Outcome } from "../ui/Outcome.tsx";
import { Screen } from "../ui/Screen.tsx";
import { T } from "../ui/T.tsx";
import { useToast } from "../ui/Toast.tsx";
import { TopBar } from "../ui/TopBar.tsx";
import { BookedBadge } from "./journey1/BookedMoment.tsx";

const WORDS = ["Tap a star", "Poor", "Not great", "OK", "Good", "Great"] as const;

/**
 * A review of a finished booking, the same for a driver who rates a charger
 * and a host who rates a driver: who it is about, the stars, a comment, and
 * then a thank you. Reviews are double-blind, which `privacy` says in a line.
 */
export function ReviewForm({
  lead,
  question,
  about,
  commentLabel,
  commentExample,
  privacy,
  thanks,
  fallback = "/",
  onSend,
  onDone,
  testID,
}: {
  /** The person or their charger, over the question. */
  readonly lead: ReactNode;
  readonly question: string;
  /** Which booking it was. */
  readonly about: string;
  readonly commentLabel: string;
  /** The sort of thing to write, shown while the box is empty. */
  readonly commentExample: string;
  /** When the other side sees it. */
  readonly privacy: string;
  readonly thanks: string;
  /** Where Back goes when there is no history. */
  readonly fallback?: string;
  readonly onSend: (review: ReviewInput) => Promise<unknown>;
  readonly onDone: () => void;
  readonly testID: string;
}) {
  const toast = useToast();
  const { height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const [rating, setRating] = useState(0);
  const [comment, setComment] = useState("");
  const [problem, setProblem] = useState<string | undefined>();
  const [stage, setStage] = useState<"writing" | "sending" | "sent">("writing");

  const send = () => {
    const text = comment.trim();
    const review = reviewInputSchema.safeParse({
      rating,
      ...(text === "" ? {} : { comment: text }),
    });
    if (!review.success) {
      setProblem(`Your comment ${review.error.issues[0]?.message ?? "can't be sent as it is"}.`);
      return;
    }
    setStage("sending");
    onSend(review.data)
      .then(() => {
        setStage("sent");
      })
      .catch((error: unknown) => {
        setStage("writing");
        toast(failureText(error, "That didn't send. Try again in a moment."), "warn");
      });
  };

  if (stage === "sent")
    return (
      <Screen testID={testID} dock={<Button label="Done" onPress={onDone} />}>
        {/* In the middle of what the dock leaves free. */}
        <View style={[styles.sent, { minHeight: height - insets.top - insets.bottom - 124 }]}>
          <Outcome
            art={<BookedBadge requested={false} />}
            title="Thanks for your review"
            text={thanks}
          >
            <View style={styles.given}>
              <Stars value={rating} size={24} />
              {comment.trim() === "" ? null : (
                <T center style={styles.quote}>
                  “{comment.trim()}”
                </T>
              )}
            </View>
          </Outcome>
        </View>
      </Screen>
    );

  return (
    <Screen
      testID={testID}
      dock={
        <Button
          label="Send review"
          disabled={rating === 0}
          busy={stage === "sending"}
          onPress={send}
        />
      }
    >
      <TopBar fallback={fallback} />
      <View style={styles.head}>
        {lead}
        <T v="l" center accessibilityRole="header" style={styles.question}>
          {question}
        </T>
        <T v="s" center>
          {about}
        </T>
      </View>
      <StarInput value={rating} onChange={setRating} />
      <T v="b" center tone={rating === 0 ? "fg2" : "fg"} style={styles.word}>
        {WORDS[rating] ?? ""}
      </T>
      <View style={styles.comment}>
        <TextArea
          label={commentLabel}
          placeholder={commentExample}
          value={comment}
          onChange={(text) => {
            setComment(text);
            setProblem(undefined);
          }}
          maxLength={REVIEW_COMMENT_MAX_LENGTH}
          error={problem}
          testID="review-comment"
        />
        <View style={styles.privacy}>
          <Icon name="eyeOff" size={18} color={color.fg2} />
          <T v="xs" style={styles.flex}>
            {privacy}
          </T>
        </View>
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  head: { alignItems: "center", paddingTop: 4, paddingBottom: 24, paddingHorizontal: pad, gap: 4 },
  question: { marginTop: 14 },
  word: { marginTop: 8 },
  comment: { marginTop: 28, marginHorizontal: pad, gap: 14 },
  privacy: { flexDirection: "row", alignItems: "center", gap: 10 },
  sent: { justifyContent: "center" },
  given: { alignItems: "center", gap: 16, paddingHorizontal: pad },
  quote: { maxWidth: 320 },
});
