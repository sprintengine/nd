import { useIsFocused } from "expo-router";
import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import { AccessibilityInfo, AppState, Platform } from "react-native";
import {
  type FrameInfo,
  makeMutable,
  type SharedValue,
  useFrameCallback,
  useSharedValue,
} from "react-native-reanimated";
import { scheduleOnRN } from "react-native-worklets";

/**
 * The clocks that drive the app's motion, and the switches that stop it.
 *
 * Each effect owns a clock: a shared value that counts the milliseconds since
 * the effect started, advanced on the UI thread once a frame while the effect
 * runs. The effect draws itself from that number with the functions in
 * src/lib/motion*.ts, so a clock that stops leaves the effect where it is, and
 * one that starts again carries on from there.
 *
 * Looping effects run only while their screen is in front, the app is in the
 * foreground and the person has not asked their phone to reduce motion.
 */

/** A tiny store of one value that React components can subscribe to. */
function store<T>(initial: T, start: (set: (value: T) => void) => void) {
  let value = initial;
  let started = false;
  const listeners = new Set<() => void>();
  const set = (next: T) => {
    if (next === value) return;
    value = next;
    for (const listener of listeners) listener();
  };
  return {
    subscribe: (listener: () => void) => {
      if (!started) {
        started = true;
        start(set);
      }
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    get: () => value,
  };
}

const reducedMotion = store(false, (set) => {
  void AccessibilityInfo.isReduceMotionEnabled().then(set, () => undefined);
  AccessibilityInfo.addEventListener("reduceMotionChanged", set);
});

const foreground = store(AppState.currentState !== "background", (set) => {
  AppState.addEventListener("change", (state) => {
    set(state === "active");
  });
});

/** Whether the person has asked their phone to reduce motion. It follows the setting live. */
export function useReducedMotion(): boolean {
  return useSyncExternalStore(reducedMotion.subscribe, reducedMotion.get);
}

/** Whether the app is in the foreground. */
export function useForeground(): boolean {
  return useSyncExternalStore(foreground.subscribe, foreground.get);
}

/**
 * Whether a looping effect on this screen may move: the screen is in front,
 * the app is in the foreground and motion is not reduced.
 */
export function useLoops(): boolean {
  const focused = useIsFocused();
  const awake = useForeground();
  const reduced = useReducedMotion();
  return focused && awake && !reduced;
}

/**
 * A moment that every clock shows instead of its own time, or -1 for none.
 * Only the web build's screenshot walk sets it, through `__ndMotion.seek`, so
 * that a frame of an animation can be captured exactly.
 */
const frozenAt = makeMutable(-1);

if (Platform.OS === "web") {
  (globalThis as { __ndMotion?: unknown }).__ndMotion = {
    seek(at: number) {
      frozenAt.set(at);
    },
    play() {
      frozenAt.set(-1);
    },
  };
}

/** The moment that the clocks are frozen at, if the screenshot walk froze them. */
export function frozenMoment(): number | undefined {
  const at = frozenAt.get();
  return at >= 0 ? at : undefined;
}

/**
 * A clock for one effect: milliseconds since it started, counted only while
 * `running`. A clock with an `until` stops counting there, and stops asking
 * for frames once it has reached it. A new `restart` value starts it again
 * from zero, as a sheet does each time it opens.
 */
export function useClock(
  running: boolean,
  until = Number.POSITIVE_INFINITY,
  restart?: unknown,
): SharedValue<number> {
  // The effect below sets the frozen moment; reading it here would read a shared value while rendering.
  const clock = useSharedValue(0);
  const [ended, setEnded] = useState(false);
  const [epoch, setEpoch] = useState(restart);
  if (epoch !== restart) {
    // Adjusting state while rendering, as React recommends for a reset by key.
    setEpoch(restart);
    setEnded(false);
  }
  useEffect(() => {
    clock.set(frozenMoment() ?? 0);
  }, [clock, epoch]);
  // The callback keeps its identity between renders. Reanimated registers a
  // new one again, and a fresh registration loses its first frame.
  const tick = useCallback(
    (info: FrameInfo) => {
      "worklet";
      const at = frozenAt.get();
      if (at >= 0) {
        clock.set(at);
        return;
      }
      // A long gap means the effect was paused or the phone was busy; skip it.
      const step = Math.min(info.timeSincePreviousFrame ?? 0, 100);
      const next = Math.min(until, clock.get() + step);
      clock.set(next);
      if (next >= until) scheduleOnRN(setEnded, true);
    },
    [clock, until],
  );
  const frame = useFrameCallback(tick, false);
  const active = running && !ended;
  useEffect(() => {
    frame.setActive(active);
  }, [frame, active]);
  return clock;
}
