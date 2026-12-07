import { StyleSheet, View } from "react-native";

import { failureText } from "../data/api/errors.ts";
import { Button } from "./Button.tsx";
import { T } from "./T.tsx";

/**
 * What a screen shows in place of its content when loading it failed: why,
 * in a sentence, and a way to try again. Nothing while there is no error.
 */
export function LoadFailed({
  error,
  onRetry,
}: {
  readonly error: unknown;
  readonly onRetry: () => void;
}) {
  if (error === undefined) return null;
  return (
    <View style={styles.box} testID="load-failed">
      <T v="s" center>
        {failureText(error, "This didn't load. Try again in a moment.")}
      </T>
      <Button label="Try again" kind="outline" onPress={onRetry} style={styles.button} />
    </View>
  );
}

const styles = StyleSheet.create({
  box: {
    flexGrow: 1,
    justifyContent: "center",
    paddingHorizontal: 32,
    paddingVertical: 64,
    gap: 20,
  },
  button: { alignSelf: "center", paddingHorizontal: 28 },
});
