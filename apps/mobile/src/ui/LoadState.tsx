import { useEffect, useState } from "react";
import { StyleSheet, View } from "react-native";

import { failureText } from "../data/api/errors.ts";
import { pad, radius } from "../theme/tokens.ts";
import { Button } from "./Button.tsx";
import { Outcome } from "./Outcome.tsx";
import { Skeleton } from "./Skeleton.tsx";

/** Most data is there sooner than this, and a skeleton that only flashes is worse than none. */
const PATIENCE_MS = 250;

/**
 * What a screen shows in place of its content until it has loaded: the shapes
 * of a page after a moment, or, when loading failed, why and a way to try again.
 */
export function LoadState({
  error,
  onRetry,
}: {
  readonly error: unknown;
  readonly onRetry: () => void;
}) {
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => {
      setSlow(true);
    }, PATIENCE_MS);
    return () => {
      clearTimeout(timer);
    };
  }, []);
  if (error === undefined) return slow ? <PageSkeleton /> : null;
  return (
    <View style={styles.box} testID="load-failed">
      <Outcome
        icon="retry"
        title="This didn't load"
        text={failureText(error, "Check your connection, then try again.")}
      >
        <Button label="Try again" kind="fill" size="m" onPress={onRetry} style={styles.button} />
      </Outcome>
    </View>
  );
}

/** The shapes of a page: a title, a line and two cards. */
export function PageSkeleton() {
  return (
    <View style={styles.page} accessibilityLabel="Loading">
      <Skeleton style={styles.title} />
      <Skeleton style={styles.line} />
      <Skeleton style={styles.card} />
      <Skeleton style={styles.card} />
    </View>
  );
}

const styles = StyleSheet.create({
  box: { flexGrow: 1, justifyContent: "center", paddingVertical: 40 },
  button: { alignSelf: "center" },
  page: { paddingHorizontal: pad, paddingTop: 16, gap: 12 },
  title: { width: "62%", height: 32, borderRadius: radius.s },
  line: { width: "44%", height: 16, marginBottom: 16 },
  card: { height: 168, borderRadius: radius.l },
});
