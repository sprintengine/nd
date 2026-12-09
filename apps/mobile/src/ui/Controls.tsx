import { type ReactNode, useEffect, useState } from "react";
import {
  Animated,
  Platform,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
  type ViewStyle,
} from "react-native";

import { color, font, pad, radius } from "../theme/tokens.ts";
import { Icon } from "./Icon.tsx";
import { T } from "./T.tsx";
import { Tap } from "./Tap.tsx";

export function Chip({
  label,
  pressed = false,
  onPress,
}: {
  readonly label: string;
  readonly pressed?: boolean;
  readonly onPress?: () => void;
}) {
  return (
    <Tap
      accessibilityRole="button"
      accessibilityState={{ selected: pressed }}
      onPress={onPress}
      testID={label}
      style={[styles.chip, pressed && styles.chipOn]}
    >
      <T style={[styles.chipText, pressed && styles.chipTextOn]}>{label}</T>
    </Tap>
  );
}

/** A horizontal row of chips that scrolls past the page padding. */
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
  minusDisabled = false,
  plusDisabled = false,
}: {
  readonly value: string;
  readonly onMinus: () => void;
  readonly onPlus: () => void;
  readonly label: string;
  readonly minusDisabled?: boolean;
  readonly plusDisabled?: boolean;
}) {
  return (
    <View style={styles.stepper}>
      <Tap
        accessibilityRole="button"
        accessibilityLabel={`Less ${label}`}
        testID={`Less ${label}`}
        disabled={minusDisabled}
        onPress={onMinus}
        style={[styles.stepBtn, minusDisabled && styles.dim]}
      >
        <Icon name="minus" size={20} />
      </Tap>
      <T num style={styles.stepValue}>
        {value}
      </T>
      <Tap
        accessibilityRole="button"
        accessibilityLabel={`More ${label}`}
        testID={`More ${label}`}
        disabled={plusDisabled}
        onPress={onPlus}
        style={[styles.stepBtn, plusDisabled && styles.dim]}
      >
        <Icon name="plus" size={20} />
      </Tap>
    </View>
  );
}

/** Underlined tabs. */
export function Tabs<K extends string>({
  tabs,
  value,
  onChange,
}: {
  readonly tabs: readonly { readonly key: K; readonly label: string }[];
  readonly value: K;
  readonly onChange: (key: K) => void;
}) {
  return (
    <View style={styles.tabs} accessibilityRole="tablist">
      {tabs.map((tab) => {
        const on = tab.key === value;
        return (
          <Tap
            key={tab.key}
            accessibilityRole="tab"
            accessibilityState={{ selected: on }}
            testID={tab.label}
            onPress={() => {
              onChange(tab.key);
            }}
            style={[styles.tab, on && styles.tabOn]}
          >
            <T style={[styles.tabText, on && styles.tabTextOn]}>{tab.label}</T>
          </Tap>
        );
      })}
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
            size={34}
            filled={n <= value}
            color={n <= value ? color.fg : color.fg3}
          />
        </Tap>
      ))}
    </View>
  );
}

export function TextArea({
  value,
  onChange,
  placeholder,
  maxLength,
}: {
  readonly value: string;
  readonly onChange: (text: string) => void;
  readonly placeholder: string;
  readonly maxLength: number;
}) {
  return (
    <TextInput
      multiline
      value={value}
      onChangeText={onChange}
      placeholder={placeholder}
      placeholderTextColor={color.fg3}
      maxLength={maxLength}
      testID={placeholder}
      style={[styles.area, Platform.OS === "android" && styles.areaAndroid]}
      maxFontSizeMultiplier={1.4}
      selectionColor={color.accent}
      cursorColor={color.accent}
      textAlignVertical="top"
      keyboardAppearance="dark"
    />
  );
}

/** One line of text, such as a number plate or an address. */
export function Field({
  value,
  onChange,
  placeholder,
  maxLength,
  capitals = "sentences",
  digits = false,
  email = false,
  onSubmit,
  testID,
}: {
  readonly value: string;
  readonly onChange: (text: string) => void;
  readonly placeholder: string;
  readonly maxLength: number;
  readonly capitals?: "characters" | "words" | "sentences";
  /** Show the number pad. */
  readonly digits?: boolean;
  /** An email address: the email keyboard, no capitals, and the phone offers the person's own. */
  readonly email?: boolean;
  /** The keyboard's done key was pressed. */
  readonly onSubmit?: () => void;
  readonly testID?: string;
}) {
  return (
    <TextInput
      value={value}
      onChangeText={onChange}
      placeholder={placeholder}
      placeholderTextColor={color.fg3}
      maxLength={maxLength}
      testID={testID ?? placeholder}
      accessibilityLabel={testID ?? placeholder}
      style={[styles.field, Platform.OS === "android" && styles.areaAndroid]}
      maxFontSizeMultiplier={1.4}
      selectionColor={color.accent}
      cursorColor={color.accent}
      keyboardAppearance="dark"
      keyboardType={email ? "email-address" : digits ? "number-pad" : "default"}
      autoCapitalize={email ? "none" : capitals}
      autoComplete={email ? "email" : "off"}
      textContentType={email ? "emailAddress" : "none"}
      autoCorrect={false}
      returnKeyType="done"
      onSubmitEditing={onSubmit}
    />
  );
}

const styles = StyleSheet.create({
  field: {
    height: 56,
    paddingHorizontal: 16,
    borderRadius: radius.s,
    backgroundColor: color.card,
    color: color.fg,
    fontFamily: font.medium,
    fontSize: 18,
  },
  chips: { gap: 10, paddingHorizontal: pad, paddingTop: 4, paddingBottom: 12 },
  chip: {
    height: 44,
    paddingHorizontal: 16,
    borderRadius: radius.s,
    borderWidth: 2,
    borderColor: color.outline,
    justifyContent: "center",
  },
  // Chosen is white with black text, like the night tiles on the book screen.
  chipOn: { backgroundColor: color.fg, borderColor: color.fg },
  chipText: { fontFamily: font.medium, fontSize: 15, color: color.fg },
  chipTextOn: { color: "#000000" },
  toggle: { width: 52, height: 32, borderRadius: 99, backgroundColor: "#45474c", padding: 3 },
  toggleOn: { backgroundColor: color.accent },
  knob: { width: 26, height: 26, borderRadius: 13, backgroundColor: "#ffffff" },
  stepper: { flexDirection: "row", alignItems: "center", gap: 8 },
  stepBtn: {
    width: 44,
    height: 44,
    borderRadius: radius.s,
    backgroundColor: color.card2,
    alignItems: "center",
    justifyContent: "center",
  },
  dim: { opacity: 0.4 },
  stepValue: {
    fontFamily: font.semibold,
    fontSize: 19,
    color: color.fg,
    minWidth: 60,
    textAlign: "center",
  },
  tabs: { flexDirection: "row", borderBottomWidth: 1, borderBottomColor: color.line },
  tab: {
    flex: 1,
    alignItems: "center",
    paddingTop: 14,
    paddingBottom: 16,
    borderBottomWidth: 3,
    borderBottomColor: "transparent",
    marginBottom: -1,
  },
  tabOn: { borderBottomColor: color.fg },
  tabText: { fontFamily: font.semibold, fontSize: 17, color: color.fg3 },
  tabTextOn: { color: color.fg },
  starsIn: { flexDirection: "row", gap: 4, marginLeft: -8 },
  starBtn: { width: 52, height: 52, alignItems: "center", justifyContent: "center" },
  areaAndroid: { includeFontPadding: false },
  area: {
    minHeight: 120,
    paddingHorizontal: 16,
    paddingTop: 14,
    paddingBottom: 14,
    borderRadius: radius.s,
    backgroundColor: color.card,
    color: color.fg,
    fontFamily: font.regular,
    fontSize: 16,
    lineHeight: 23,
  },
});
