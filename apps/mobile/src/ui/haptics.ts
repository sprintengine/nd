import * as Haptics from "expo-haptics";
import { useIsFocused } from "expo-router";
import { useEffect, useRef } from "react";
import { Platform } from "react-native";

/**
 * The few moments that the phone marks with a tap that the person can feel.
 * Each is played once the server has confirmed the thing, never when a button
 * is pressed, and ordinary presses have none. On the web, and on a phone
 * without the native module, each is silently nothing, and none ever throws.
 */
export type Moment =
  /** The server has confirmed a booking and the price is held on the card. */
  | "booked"
  /** A booking failed, or the bank declined the card. */
  | "bookingFailed"
  /** Power has started to flow into the car. */
  | "chargeStarted"
  /** The server has stopped the charge that the driver asked to stop. */
  | "chargeStopped"
  /** The host's emergency stop has cut the charger off. */
  | "emergencyStop";

const PLAY: Record<Moment, () => Promise<void>> = {
  booked: () => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success),
  bookingFailed: () => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error),
  chargeStarted: () => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium),
  chargeStopped: () => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium),
  // A warning rather than a heavier tap: it tells the host that something
  // was cut off, and it feels unlike the ordinary start and stop.
  emergencyStop: () => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning),
};

/** Plays a moment's haptic. */
export function haptic(moment: Moment): void {
  if (Platform.OS === "web") return;
  try {
    PLAY[moment]().catch(() => undefined);
  } catch {
    // A phone without haptics simply has none.
  }
}

/**
 * Plays a moment's haptic when `on` turns from false to true while the screen
 * is in front, as when a reading from the server shows that a charge has
 * started. Nothing plays for what the screen first loads, and `on` is
 * undefined until it has loaded.
 */
export function useHapticWhen(moment: Moment, on: boolean | undefined): void {
  const focused = useIsFocused();
  const was = useRef<boolean | undefined>(undefined);
  useEffect(() => {
    if (on === undefined) return;
    if (was.current === false && on && focused) haptic(moment);
    was.current = on;
  }, [moment, on, focused]);
}
