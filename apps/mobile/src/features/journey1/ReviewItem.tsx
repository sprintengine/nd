import type { ReactNode } from "react";
import { StyleSheet, View } from "react-native";

import { dateLabel } from "../../lib/format.ts";
import { Avatar, Stars } from "../../ui/Bits.tsx";
import { T } from "../../ui/T.tsx";

/** A driver's review: who wrote it, the stars and the date, and what they said. */
export function ReviewItem({
  review,
  timeZone,
  end,
}: {
  readonly review: {
    readonly reviewerFirstName: string | null;
    readonly rating: number;
    readonly comment: string | null;
    readonly createdAt: string;
  };
  readonly timeZone: string;
  /** A control on the right of the name. */
  readonly end?: ReactNode;
}) {
  const name = reviewerName(review);
  return (
    <View style={styles.review} testID={`review-${name}`}>
      <View style={styles.head}>
        <Avatar name={name} />
        <View style={styles.who}>
          <T v="b">{name}</T>
          <View style={styles.meta}>
            <Stars value={review.rating} />
            <T v="xs">{dateLabel(new Date(review.createdAt), timeZone)}</T>
          </View>
        </View>
        {end}
      </View>
      {review.comment === null ? null : <T>{review.comment}</T>}
    </View>
  );
}

/** The reviewer's first name; someone who has closed their account has none. */
export function reviewerName(review: { readonly reviewerFirstName: string | null }): string {
  return review.reviewerFirstName ?? "A driver";
}

const styles = StyleSheet.create({
  review: { padding: 20, gap: 12 },
  head: { flexDirection: "row", alignItems: "center", gap: 14 },
  who: { flex: 1, minWidth: 0, gap: 3 },
  meta: { flexDirection: "row", alignItems: "center", gap: 10 },
});
