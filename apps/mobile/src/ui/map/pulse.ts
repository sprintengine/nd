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
  /** A map that is a picture: its chargers and its dot hold still, and only a ring moves. */
  still = false,
): PulseEvents {
  const loops = useLoops();
  const reduced = useReducedMotion();
  const [view, setView] = useState<View>();
  const [moving, setMoving] = useState(false);
  // A map takes no feature state until its style has loaded, so the light is drawn again then.
  // A style that loads again has lost the state, so each load counts.
  const [loaded, setLoaded] = useState(0);
  const elapsed = useRef(0);
  const latest = useRef(apply);
  useEffect(() => {
    latest.current = apply;
  });

  const key = pins.map((p) => `${p.id}:${p.light}`).join(",");
  const viewKey = view?.join(",") ?? "";
  useEffect(() => {
    // A value goes to the map only when it differs from the last one sent:
    // a halo rests for a quarter of its beat, and a ring for a quarter of its own.
    const sent = new Map<number, string>();
    const set: Apply = (id, values) => {
      const text = JSON.stringify(values);
      if (sent.get(id) === text) return;
      sent.set(id, text);
      latest.current(id, values);
    };
    const index = new Map(pins.map((p, i) => [p.id, i]));
    const pulsing = still ? [] : choosePulsing(pins, view, selectedId);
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
        const dot = youBreath(t, reduced || still);
        set(YOU_ID, { s: dot.scale, o: dot.opacity });
      }
    };
    // Every charger that stops pulsing settles back to rest.
    for (const [id, fid] of index) if (!pulsing.includes(id)) set(fid, { pulse: 0 });
    // Nothing moves on a still map without a ring.
    if (reduced || !loops || moving || (still && sel === undefined)) {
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
  }, [key, viewKey, selectedId, you, loops, reduced, moving, loaded, still]);

  return useMemo(
    () => ({
      loaded: () => {
        setLoaded((n) => n + 1);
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
