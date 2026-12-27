import { type } from "@nd/design";
import { type ComponentProps, type ReactNode, useEffect, useState } from "react";
import {
  Animated,
  Pressable,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
  type ViewStyle,
} from "react-native";

import { color, faces, pad, platformText, radius, smooth } from "../theme/tokens.ts";
import { Icon } from "./Icon.tsx";
import { Hairline } from "./List.tsx";
import { T } from "./T.tsx";
import { Tap } from "./Tap.tsx";

/** A choice that filters or picks, in a row of others. Chosen is white. */
export function Chip({
  label,
  sub,
  pressed = false,
  onPress,
  testID,
}: {
  readonly label: string;
  /** A second line, such as the date under "Tonight". */
  readonly sub?: string;
  readonly pressed?: boolean;
  readonly onPress?: () => void;
  readonly testID?: string;
}) {
  const tone = pressed ? "ink" : "fg";
  return (
    <Tap
      accessibilityRole="button"
      accessibilityLabel={sub === undefined ? label : `${label}, ${sub}`}
      accessibilityState={{ selected: pressed }}
      onPress={onPress}
      testID={testID ?? label}
      style={[
        styles.chip,
        smooth,
        sub === undefined ? null : styles.chipTall,
        pressed && styles.chipOn,
      ]}
    >
      <T v="s" w="medium" tone={tone}>
        {label}
      </T>
      {sub === undefined ? null : (
        <T v="xs" tone={pressed ? "ink" : "fg2"}>
          {sub}
        </T>
      )}
    </Tap>
  );
}

/** A horizontal row of chips that scrolls to the edges of the screen. */
export function Chips({
  children,
  style,
}: {
  readonly children: ReactNode;
  readonly style?: ViewStyle;
}) {
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={[styles.chips, style]}
    >
      {children}
    </ScrollView>
  );
}

export interface Option<K extends string> {
  readonly key: K;
  readonly label: string;
}

/** A choice in a RadioList, which has room for more than its name. */
export interface RadioOption<K extends string> extends Option<K> {
  readonly sub?: string;
  /** Anything before the text, such as a picture of the charger. */
  readonly lead?: ReactNode;
}

/**
 * One choice out of two or three, all in view: the tabs over a list, or a
 * question on a form (give it a `label`).
 */
export function Segmented<K extends string>({
  options,
  value,
  onChange,
  label,
  tabs = false,
  style,
}: {
  readonly options: readonly Option<K>[];
  readonly value: K;
  readonly onChange: (key: K) => void;
  readonly label?: string;
  /** Whether it switches between lists, which a screen reader calls tabs. */
  readonly tabs?: boolean;
  readonly style?: ViewStyle;
}) {
  return (
    <View style={[styles.labelled, style]}>
      {label === undefined ? null : <T v="s">{label}</T>}
      <View
        style={[styles.segmented, smooth]}
        accessibilityRole={tabs ? "tablist" : "radiogroup"}
        accessibilityLabel={label}
      >
        {options.map(({ key, label: text }) => {
          const on = key === value;
          return (
            <Tap
              key={key}
              accessibilityRole={tabs ? "tab" : "radio"}
              accessibilityState={tabs ? { selected: on } : { checked: on }}
              testID={text}
              onPress={() => {
                onChange(key);
              }}
              style={[styles.segment, smooth, on && styles.segmentOn]}
            >
              <T v="s" w={on ? "semibold" : "medium"} tone={on ? "fg" : "fg2"} numberOfLines={1}>
                {text}
              </T>
            </Tap>
          );
        })}
      </View>
    </View>
  );
}

/** One choice out of a list, one per line, each with a round mark: the reasons in a sheet. */
export function RadioList<K extends string>({
  options,
  value,
  onChange,
}: {
  readonly options: readonly RadioOption<K>[];
  readonly value: K | undefined;
  readonly onChange: (key: K) => void;
}) {
  return (
    <View accessibilityRole="radiogroup">
      {options.map(({ key, label, sub, lead }, i) => {
        const on = key === value;
        return (
          <View key={key}>
            {i > 0 ? <Hairline /> : null}
            <Tap
              spring={false}
              accessibilityRole="radio"
              accessibilityState={{ checked: on }}
              testID={label}
              onPress={() => {
                onChange(key);
              }}
              style={styles.radio}
            >
              {lead}
              <View style={styles.flex}>
                <T v="b">{label}</T>
                {sub === undefined ? null : <T v="s">{sub}</T>}
              </View>
              <View style={[styles.mark, on && styles.markOn]}>
                {on ? <Icon name="check" size={14} strokeWidth={3} color={color.ink} /> : null}
              </View>
            </Tap>
          </View>
        );
      })}
    </View>
  );
}

/** An on/off switch, 52 × 32, with a 44 pt tall hit area. */
export function Toggle({
  value,
  onChange,
  label,
}: {
  readonly value: boolean;
  readonly onChange: (next: boolean) => void;
  readonly label: string;
}) {
  const [x] = useState(() => new Animated.Value(value ? 1 : 0));
  useEffect(() => {
    Animated.timing(x, { toValue: value ? 1 : 0, duration: 200, useNativeDriver: true }).start();
  }, [value, x]);
  return (
    <Tap
      accessibilityRole="switch"
      accessibilityLabel={label}
      accessibilityState={{ checked: value }}
      hitSlop={{ top: 6, bottom: 6, left: 2, right: 2 }}
      testID={label}
      onPress={() => {
        onChange(!value);
      }}
      style={[styles.toggle, value && styles.toggleOn]}
    >
      <Animated.View
        style={[
          styles.knob,
          {
            transform: [
              { translateX: x.interpolate({ inputRange: [0, 1], outputRange: [0, 20] }) },
            ],
          },
        ]}
      />
    </Tap>
  );
}

/** Minus, a value, plus. */
export function Stepper({
  value,
  onMinus,
  onPlus,
  label,
  names,
  minusDisabled = false,
  plusDisabled = false,
}: {
  readonly value: string;
  readonly onMinus: () => void;
  readonly onPlus: () => void;
  /** What it changes, for a screen reader: "Less price", "More price". */
  readonly label: string;
  /** Names of the two buttons, when "Less" and "More" do not fit: a time gets earlier or later. */
  readonly names?: { readonly minus: string; readonly plus: string };
  readonly minusDisabled?: boolean;
  readonly plusDisabled?: boolean;
}) {
  const button = (sign: "minus" | "plus", onPress: () => void, disabled: boolean) => {
    const name = names?.[sign] ?? `${sign === "minus" ? "Less" : "More"} ${label}`;
    return (
      <Tap
        accessibilityRole="button"
        accessibilityLabel={name}
        accessibilityState={{ disabled }}
        testID={name}
        disabled={disabled}
        onPress={onPress}
        style={[styles.stepBtn, disabled && styles.stepBtnOff]}
      >
        <Icon name={sign} size={20} color={disabled ? color.fg3 : color.fg} />
      </Tap>
    );
  };
  return (
    <View style={styles.stepper}>
      {button("minus", onMinus, minusDisabled)}
      <T v="h" num center style={styles.stepValue} accessibilityLiveRegion="polite">
        {value}
      </T>
      {button("plus", onPlus, plusDisabled)}
    </View>
  );
}

/** Five big stars to tap. */
export function StarInput({
  value,
  onChange,
}: {
  readonly value: number;
  readonly onChange: (n: number) => void;
}) {
  return (
    <View
      style={styles.starsIn}
      accessibilityRole="adjustable"
      accessibilityValue={{ min: 0, max: 5, now: value }}
    >
      {[1, 2, 3, 4, 5].map((n) => (
        <Tap
          key={n}
          accessibilityRole="button"
          accessibilityLabel={`${String(n)} star${n === 1 ? "" : "s"}`}
          testID={`${String(n)} stars`}
          onPress={() => {
            onChange(n);
          }}
          style={styles.starBtn}
        >
          <Icon
            name="star"
            size={38}
            strokeWidth={1.4}
            filled={n <= value}
            color={n <= value ? color.fg : color.fg3}
          />
        </Tap>
      ))}
    </View>
  );
}

interface EntryProps {
  /** What to write, over the box at all times. */
  readonly label: string;
  readonly value: string;
  readonly onChange: (text: string) => void;
  /** An example of what to write. */
  readonly placeholder?: string;
  readonly maxLength: number;
  /** A line under the box: why it is asked, or how to find it. */
  readonly hint?: string;
  /** What is wrong with what is written; it takes the hint's place. */
  readonly error?: string | undefined;
  /** The box itself, for a screen that puts the cursor in it. */
  readonly inputRef?: ComponentProps<typeof TextInput>["ref"];
  readonly testID?: string;
}

/** Several lines of text, with how many characters are left once the end is near. */
export function TextArea(props: EntryProps) {
  const left = props.maxLength - props.value.length;
  return (
    <Entry
      {...props}
      hint={left <= 100 ? `${String(left)} characters left` : (props.hint ?? "")}
      multiline
    />
  );
}

/** One line of text, such as a number plate or an address. */
export function Field({
  kind = "text",
  onSubmit,
  capitals,
  ...props
}: EntryProps & {
  /** The keyboard and the phone's suggestions: digits, or the person's own email. */
  readonly kind?: "text" | "digits" | "email";
  readonly capitals?: "characters" | "words" | "sentences";
  /** The keyboard's done key was pressed. */
  readonly onSubmit?: () => void;
}) {
  return (
    <Entry
      {...props}
      keyboardType={
        kind === "email" ? "email-address" : kind === "digits" ? "number-pad" : "default"
      }
      autoCapitalize={kind === "email" ? "none" : (capitals ?? "sentences")}
      autoComplete={kind === "email" ? "email" : "off"}
      textContentType={kind === "email" ? "emailAddress" : "none"}
      {...(onSubmit === undefined ? {} : { onSubmitEditing: onSubmit })}
    />
  );
}

/** The box both kinds of entry share: a label, a border that lights up on focus, and a line under it. */
function Entry({
  label,
  value,
  onChange,
  placeholder,
  maxLength,
  hint,
  error,
  testID,
  inputRef,
  multiline = false,
  ...input
}: EntryProps &
  Pick<
    ComponentProps<typeof TextInput>,
    | "multiline"
    | "keyboardType"
    | "autoCapitalize"
    | "autoComplete"
    | "textContentType"
    | "onSubmitEditing"
  >) {
  const [focused, setFocused] = useState(false);
  const note = error ?? (hint === "" ? undefined : hint);
  return (
    <View style={styles.labelled}>
      <T v="s">{label}</T>
      <TextInput
        {...input}
        {...(inputRef === undefined ? {} : { ref: inputRef })}
        multiline={multiline}
        value={value}
        onChangeText={onChange}
        placeholder={placeholder}
        placeholderTextColor={color.fg3}
        maxLength={maxLength}
        testID={testID ?? label}
        accessibilityLabel={label}
        accessibilityHint={note}
        onFocus={() => {
          setFocused(true);
        }}
        onBlur={() => {
          setFocused(false);
        }}
        style={[
          styles.field,
          smooth,
          platformText,
          multiline && styles.area,
          focused && styles.fieldFocused,
          error !== undefined && styles.fieldBad,
        ]}
        maxFontSizeMultiplier={1.4}
        selectionColor={color.accent}
        cursorColor={color.accent}
        keyboardAppearance="dark"
        returnKeyType={multiline ? "default" : "done"}
        {...(multiline ? { textAlignVertical: "top" as const } : { autoCorrect: false })}
      />
      {note === undefined ? null : (
        <T v="xs" {...(error === undefined ? {} : { tone: "bad" as const })}>
          {note}
        </T>
      )}
    </View>
  );
}

/** A value to copy into another app, in a monospace face so that every character is plain. */
export function CopyValue({
  label,
  value,
  onCopy,
}: {
  readonly label: string;
  readonly value: string;
  readonly onCopy: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`Copy ${label}, ${value}`}
      testID={`Copy ${label}`}
      onPress={onCopy}
      style={({ pressed }) => [styles.copy, pressed && styles.copyPressed]}
    >
      <View style={styles.flex}>
        <T v="xs">{label}</T>
        <T v="xs" tone="fg" mono>
          {/* A long address breaks after a slash or a dot, never inside a word. */}
          {value.replaceAll(/[/.](?=[^/.])/g, "$&\u200b")}
        </T>
      </View>
      <Icon name="copy" size={20} color={color.fg2} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  labelled: { gap: 8 },
  field: {
    minHeight: 54,
    paddingHorizontal: 16,
    borderRadius: radius.m,
    borderWidth: 1.5,
    borderColor: color.edge,
    backgroundColor: color.card,
    color: color.fg,
    fontFamily: faces.medium,
    fontSize: type.b.size,
  },
  fieldFocused: { borderColor: color.fg },
  fieldBad: { borderColor: color.bad },
  area: {
    minHeight: 128,
    paddingTop: 14,
    paddingBottom: 14,
    fontFamily: faces.regular,
    fontSize: type.body.size,
    lineHeight: type.body.line,
  },
  chips: { gap: 8, paddingHorizontal: pad },
  chip: {
    minHeight: 44,
    paddingHorizontal: 16,
    borderRadius: radius.full,
    borderWidth: 1,
    borderColor: color.edge,
    backgroundColor: color.card,
    alignItems: "center",
    justifyContent: "center",
  },
  chipTall: { minWidth: 76, paddingVertical: 9, borderRadius: radius.m },
  chipOn: { backgroundColor: color.fg, borderColor: color.fg },
  segmented: {
    flexDirection: "row",
    padding: 4,
    gap: 4,
    borderRadius: radius.m,
    backgroundColor: color.card,
    borderWidth: 1,
    borderColor: color.edge,
  },
  segment: {
    flex: 1,
    minHeight: 44,
    paddingHorizontal: 8,
    borderRadius: radius.m - 4,
    alignItems: "center",
    justifyContent: "center",
  },
  segmentOn: { backgroundColor: color.card3 },
  radio: {
    flexDirection: "row",
    alignItems: "center",
    gap: 16,
    minHeight: 56,
    paddingVertical: 12,
  },
  mark: {
    width: 24,
    height: 24,
    borderRadius: 12,
    borderWidth: 2,
    borderColor: color.outlineStrong,
    alignItems: "center",
    justifyContent: "center",
  },
  markOn: { backgroundColor: color.fg, borderColor: color.fg },
  toggle: {
    width: 52,
    height: 32,
    borderRadius: radius.full,
    backgroundColor: color.outline,
    padding: 3,
  },
  toggleOn: { backgroundColor: color.accent },
  knob: {
    width: 26,
    height: 26,
    borderRadius: 13,
    backgroundColor: color.fg,
    boxShadow: "0 1px 3px rgba(0,0,0,0.35)",
  },
  stepper: { flexDirection: "row", alignItems: "center", gap: 4 },
  stepBtn: {
    width: 44,
    height: 44,
    borderRadius: radius.full,
    backgroundColor: color.card2,
    alignItems: "center",
    justifyContent: "center",
  },
  stepBtnOff: { backgroundColor: "transparent" },
  stepValue: { minWidth: 72 },
  starsIn: { flexDirection: "row", justifyContent: "center", gap: 6 },
  starBtn: { width: 54, height: 54, alignItems: "center", justifyContent: "center" },
  copy: {
    flexDirection: "row",
    alignItems: "center",
    gap: 16,
    minHeight: 68,
    paddingVertical: 12,
    paddingHorizontal: 20,
  },
  copyPressed: { backgroundColor: color.card2 },
});
