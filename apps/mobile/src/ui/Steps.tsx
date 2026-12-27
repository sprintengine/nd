import { StyleSheet, View } from "react-native";

import { color, pad, radius } from "../theme/tokens.ts";
import { Icon } from "./Icon.tsx";
import { T } from "./T.tsx";

export interface StepItem {
  readonly title: string;
  readonly sub?: string;
  /** Leave it out for steps that only explain, where none is under way. */
  readonly state?: "done" | "now" | "todo";
}

/** Numbered steps down the page, joined by a line: what happens next, or how far along this is. */
export function Steps({ items }: { readonly items: readonly StepItem[] }) {
  return (
    <View style={styles.steps}>
      {items.map(({ title, sub, state }, i) => (
        <View key={title} style={styles.step} testID={`step-${String(i + 1)}`}>
          <View style={styles.rail}>
            <Bullet n={i + 1} state={state} />
            {i === items.length - 1 ? null : (
              <View style={[styles.line, state === "done" && styles.lineDone]} />
            )}
          </View>
          <View style={[styles.body, i === items.length - 1 && styles.last]}>
            <T v="b" {...(state === "todo" ? { tone: "fg2" as const } : {})}>
              {title}
            </T>
            {sub === undefined ? null : (
              <T v="s" tone={state === "todo" ? "fg3" : "fg2"}>
                {sub}
              </T>
            )}
          </View>
        </View>
      ))}
    </View>
  );
}

/** The same steps across the top of a form with several pages. */
export function StepBar({
  labels,
  at,
}: {
  readonly labels: readonly string[];
  /** The page that is open, from 0. */
  readonly at: number;
}) {
  return (
    <View
      style={styles.bar}
      accessible
      accessibilityLabel={`Step ${String(at + 1)} of ${String(labels.length)}, ${labels[at] ?? ""}`}
    >
      <View style={styles.segments}>
        {labels.map((label, i) => (
          <View key={label} style={[styles.segment, i <= at && styles.segmentOn]} />
        ))}
      </View>
      <T v="xs">
        Step {at + 1} of {labels.length} · {labels[at]}
      </T>
    </View>
  );
}

function Bullet({ n, state }: { readonly n: number; readonly state: StepItem["state"] }) {
  return (
    <View
      style={[styles.bullet, state === "done" && styles.done, state === "now" && styles.now]}
      accessibilityLabel={state === "done" ? "Done" : `Step ${String(n)}`}
    >
      {state === "done" ? (
        <Icon name="check" size={16} strokeWidth={2.4} color={color.accent} />
      ) : (
        <T v="xs" w="semibold" num tone={state === "now" ? "ink" : "fg2"}>
          {n}
        </T>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  steps: { marginHorizontal: pad },
  step: { flexDirection: "row", gap: 16 },
  rail: { alignItems: "center", width: 30 },
  bullet: {
    width: 30,
    height: 30,
    borderRadius: radius.full,
    backgroundColor: color.card2,
    alignItems: "center",
    justifyContent: "center",
  },
  done: { backgroundColor: color.accentSoft },
  now: { backgroundColor: color.fg },
  line: { flex: 1, width: 2, borderRadius: 1, marginVertical: 5, backgroundColor: color.line },
  lineDone: { backgroundColor: "rgba(61,220,151,0.35)" },
  body: { flex: 1, minWidth: 0, gap: 2, paddingTop: 3, paddingBottom: 22 },
  last: { paddingBottom: 0 },
  bar: { marginHorizontal: pad, marginTop: 4, gap: 10 },
  segments: { flexDirection: "row", gap: 6 },
  segment: { flex: 1, height: 4, borderRadius: 2, backgroundColor: color.card2 },
  segmentOn: { backgroundColor: color.fg },
});
