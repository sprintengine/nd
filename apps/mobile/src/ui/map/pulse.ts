import { useEffect, useMemo, useRef, useState } from "react";

import {
  choosePulsing,
  pinPulse,
  PULSE_FRAME_MS,
  pulseDelays,
  type PulsePin,
  ringAt,
  type View,
  youBreath,
} from "../../lib/motion-map.ts";
import { frozenMoment, useLoops, useReducedMotion } from "../motion/clock.ts";
import { YOU_ID } from "./glow.ts";

/** Sets one feature's state on the map: a number for each of the layers' keys. */
type Apply = (featureId: number, values: Record<string, number>) => void;

/** What a map tells the pulses: that its style has loaded, and when it moves. */
export interface PulseEvents {
  readonly loaded: () => void;
  readonly moveStart: () => void;
  readonly moveEnd: (view: View) => void;
}

/**
 * Drives the glow's pulses. It returns what the map tells it: when a move
 * starts, and where the map looks once a move ends.
 */
export function usePinPulse(
  pins: readonly PulsePin[],
  selectedId: string | undefined,
  you: boolean,
  apply: Apply,
): PulseEvents {
  const loops = useLoops();
  const reduced = useReducedMotion();
  const [view, setView] = useState<View>();
  const [moving, setMoving] = useState(false);
  // A map takes no feature state until its style has loaded, so the light is drawn again then.
  const [loaded, setLoaded] = useState(false);
  const elapsed = useRef(0);
  const latest = useRef(apply);
  useEffect(() => {
    latest.current = apply;
  });

  const key = pins.map((p) => `${p.id}:${p.light}`).join(",");
  const viewKey = view?.join(",") ?? "";
  useEffect(() => {
    const set: Apply = (id, values) => {
      latest.current(id, values);
    };
    const index = new Map(pins.map((p, i) => [p.id, i]));
    const pulsing = choosePulsing(pins, view, selectedId);
    const delays = pulseDelays(pulsing);
    const sel = selectedId === undefined ? undefined : index.get(selectedId);
    const draw = (t: number) => {
      for (const id of pulsing) {
        const fid = index.get(id);
        if (fid !== undefined) set(fid, { pulse: reduced ? 0 : pinPulse(t, delays.get(id) ?? 0) });
      }
      if (sel !== undefined) {
        const ring = ringAt(t, reduced);
        set(sel, { s: ring.scale, o: ring.opacity });
      }
      if (you) {
        const dot = youBreath(t, reduced);
        set(YOU_ID, { s: dot.scale, o: dot.opacity });
      }
    };
    // Every charger that stops pulsing settles back to rest.
    for (const [id, fid] of index) if (!pulsing.includes(id)) set(fid, { pulse: 0 });
    if (reduced || !loops || moving) {
      draw(reduced ? 0 : elapsed.current);
      return;
    }
    let last = Date.now();
    const tick = () => {
      const now = Date.now();
      elapsed.current += Math.min(now - last, 100);
      last = now;
      draw(frozenMoment() ?? elapsed.current);
    };
    tick();
    const timer = setInterval(tick, PULSE_FRAME_MS);
    return () => {
      clearInterval(timer);
    };
    // The pins are named by their key; a new array with the same pins changes nothing.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, viewKey, selectedId, you, loops, reduced, moving, loaded]);

  return useMemo(
    () => ({
      loaded: () => {
        setLoaded(true);
      },
      moveStart: () => {
        setMoving(true);
      },
      moveEnd: (next: View) => {
        setMoving(false);
        setView(next);
      },
    }),
    [],
  );
}
