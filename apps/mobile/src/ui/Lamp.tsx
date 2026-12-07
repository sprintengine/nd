import { useId } from "react";
import { StyleSheet } from "react-native";
import Animated, {
  type SharedValue,
  useAnimatedStyle,
  useDerivedValue,
} from "react-native-reanimated";
import Svg, { Circle, Defs, Ellipse, RadialGradient, Stop } from "react-native-svg";

import { breathe } from "../lib/motion.ts";
import { breath, glow, type Light } from "../theme/motion.ts";
import { useClock, useLoops, useReducedMotion } from "./motion/clock.ts";
import type { ZappiModel, ZappiState } from "./zappi-art.ts";

/**
 * The charger as a light source. Its light throws a glow onto the wall behind
 * it, a pool onto the ground under it and a wash down from the top of the
 * page: green while it is free, amber while a car charges. The light breathes
 * slowly, deeply while charging and gently while free. Each glow is a still
 * gradient; only its opacity moves, so nothing is blurred on the fly.
 */

/** The colour of a charger's light, or none when it is off or faulty. */
export function lightOf(state: ZappiState): Light | undefined {
  return state === "available" ? "green" : state === "busy" ? "amber" : undefined;
}

/**
 * How strong the light is now, from 0 to 1, breathing while the screen is in
 * front. Every glow of one charger shares it, so they breathe together.
 */
export function useBreath(which: Light | undefined): SharedValue<number> {
  const loops = useLoops();
  const reduced = useReducedMotion();
  const clock = useClock(loops && which !== undefined);
  const low = which === "amber" ? breath.deep : breath.gentle;
  return useDerivedValue(() => breathe(clock.value, low, reduced));
}

function useStrength(strength: SharedValue<number>) {
  return useAnimatedStyle(() => ({ opacity: strength.value }));
}

/** Where each model's own light sits in the large drawing's 260 × 340 box. */
const SOURCE: Record<ZappiModel, { readonly x: number; readonly y: number }> = {
  glo: { x: 126, y: 65 },
  v2: { x: 126, y: 142 },
};

const GLOW = 520;

/**
 * The glow on the wall and the pool on the ground, drawn behind a large
 * charger. It fills the drawing's 260 × 340 box and spills far outside it.
 */
export function Lamp({
  model,
  light,
  strength,
}: {
  readonly model: ZappiModel;
  readonly light: Light;
  readonly strength: SharedValue<number>;
}) {
  const id = `lamp${useId().replace(/\W/g, "")}`;
  const look = useStrength(strength);
  const at = SOURCE[model];
  return (
    <Animated.View style={[StyleSheet.absoluteFill, look]} pointerEvents="none">
      <Svg
        width={GLOW}
        height={GLOW}
        style={[styles.glow, { left: at.x - GLOW / 2, top: at.y - GLOW / 2 }]}
      >
        <Defs>
          <RadialGradient id={`${id}w`} cx="50%" cy="50%" r="50%">
            <Stop offset="0" stopColor={glow(light, 0.42)} />
            <Stop offset="0.38" stopColor={glow(light, 0.16)} />
            <Stop offset="0.7" stopColor={glow(light, 0.05)} />
            <Stop offset="1" stopColor={glow(light, 0)} />
          </RadialGradient>
        </Defs>
        <Circle cx={GLOW / 2} cy={GLOW / 2} r={GLOW / 2} fill={`url(#${id}w)`} />
      </Svg>
      <Svg width={280} height={44} style={[styles.glow, styles.pool]}>
        <Defs>
          <RadialGradient id={`${id}f`} cx="50%" cy="50%" r="50%">
            <Stop offset="0" stopColor={glow(light, 0.3)} />
            <Stop offset="1" stopColor={glow(light, 0)} />
          </RadialGradient>
        </Defs>
        <Ellipse cx={140} cy={22} rx={140} ry={22} fill={`url(#${id}f)`} />
      </Svg>
    </Animated.View>
  );
}

/**
 * The same light washing down from the top of the page, behind everything on
 * it. It sits at the top of its container, which should start at the top of
 * the screen.
 */
export function Wash({
  light,
  strength,
}: {
  readonly light: Light;
  readonly strength: SharedValue<number>;
}) {
  const id = `wash${useId().replace(/\W/g, "")}`;
  const look = useStrength(strength);
  return (
    <Animated.View style={[styles.wash, look]} pointerEvents="none">
      <Svg width="100%" height="100%" viewBox="0 0 100 100" preserveAspectRatio="none">
        <Defs>
          <RadialGradient id={id} cx="50%" cy="50%" r="50%">
            <Stop offset="0" stopColor={glow(light, 0.2)} />
            <Stop offset="0.55" stopColor={glow(light, 0.06)} />
            <Stop offset="0.8" stopColor={glow(light, 0)} />
            <Stop offset="1" stopColor={glow(light, 0)} />
          </RadialGradient>
        </Defs>
        {/* As CSS's radial-gradient(130% 60% at 50% 0%): an ellipse centred on the top edge. */}
        <Ellipse cx={50} cy={0} rx={130} ry={60} fill={`url(#${id})`} />
      </Svg>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  glow: { position: "absolute" },
  pool: { left: -10, top: 308 },
  wash: { position: "absolute", top: 0, left: 0, right: 0, height: 620 },
});
