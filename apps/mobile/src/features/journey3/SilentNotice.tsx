import { StyleSheet } from "react-native";

import { Button } from "../../ui/Button.tsx";
import { Notice } from "../../ui/Notice.tsx";
import { T } from "../../ui/T.tsx";
import { useToast } from "../../ui/Toast.tsx";

const since = (minutes: number) =>
  minutes < 60 ? `${String(minutes)}\u00a0min` : `${String(Math.floor(minutes / 60))}\u00a0h`;

/**
 * The host's charger has gone quiet: for how long, what to check, and a way to
 * ask again. The same card stands on every host screen that shows the charger.
 */
export function SilentNotice({
  minutes,
  onCheck,
}: {
  /** Whole minutes since the charger last reported, or nothing when it never has. */
  readonly minutes: number | undefined;
  /** Loads the screen's data again. */
  readonly onCheck: () => void;
}) {
  const toast = useToast();
  return (
    <Notice
      tone="warn"
      title={minutes === undefined ? "No word yet" : `No word for ${since(minutes)}`}
      testID="silent-notice"
    >
      <T v="s">Check that your Zappi has power and your Wi-Fi works.</T>
      <Button
        label="Check again"
        kind="fill"
        size="m"
        style={styles.check}
        onPress={() => {
          onCheck();
          toast("Checking for news from your Zappi", "retry");
        }}
      />
    </Notice>
  );
}

const styles = StyleSheet.create({ check: { marginTop: 14, alignSelf: "flex-start" } });
