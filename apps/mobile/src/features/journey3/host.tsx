import {
  type ChargerPill,
  chargeSplit,
  DEFAULT_CARD_FEE_BPS,
  DEFAULT_CARD_FEE_FIXED_CENTS,
  type DriverStanding,
} from "@nd/domain";
import { StyleSheet, View } from "react-native";

import { color, font } from "../../theme/tokens.ts";
import { Rating } from "../../ui/Bits.tsx";
import { T } from "../../ui/T.tsx";
import { Zappi, type ZappiProps } from "../../ui/Zappi.tsx";
import type { ZappiState } from "../../ui/zappi-art.ts";

/** Stripe's card fee, passed on to the host; NightDock takes no fee. */
export const HOST_FEES = {
  platformFeeBps: 0,
  cardFeeBps: DEFAULT_CARD_FEE_BPS,
  cardFeeFixedCents: DEFAULT_CARD_FEE_FIXED_CENTS,
} as const;

/** The card fee on a payment of `grossCents`. */
export function cardFeeCents(grossCents: number): number {
  return grossCents === 0 ? 0 : chargeSplit(grossCents, HOST_FEES).cardFeeCents;
}

/** What reaches the host from a payment of `grossCents`. */
export function toHostCents(grossCents: number): number {
  return grossCents - cardFeeCents(grossCents);
}

/** The unit's own light for a dashboard pill. */
export function lightFor(pill: ChargerPill | undefined): ZappiState {
  switch (pill) {
    case "charging":
      return "busy";
    case "offline":
    case "onboarding":
      return "offline";
    case "faulted":
      return "fault";
    case "locked":
    case "online":
    case undefined:
      return "available";
  }
}

/** "★ 4.9 · 22 bookings", or "New · 2 bookings". */
export function DriverLine({
  driver,
  size = 14,
}: {
  readonly driver: DriverStanding | null;
  readonly size?: number;
}) {
  const n = driver?.completedBookings ?? 0;
  return (
    <View style={styles.line}>
      <Rating rating={driver?.rating ?? null} size={size} />
      <T style={[styles.sub, { fontSize: size }]}>
        {" "}
        · {n} booking{n === 1 ? "" : "s"}
      </T>
    </View>
  );
}

/** The charger drawing at any size, scaled from the large one. */
export function ScaledZappi({ width, ...props }: ZappiProps & { readonly width: number }) {
  const scale = width / 260;
  return (
    <View style={{ width, height: 340 * scale }}>
      <View
        style={{ width: 260, height: 340, transform: [{ scale }], transformOrigin: "top left" }}
      >
        <Zappi {...props} size="lg" />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  line: { flexDirection: "row", alignItems: "center", marginTop: 2 },
  sub: { fontFamily: font.regular, color: color.fg2 },
});
