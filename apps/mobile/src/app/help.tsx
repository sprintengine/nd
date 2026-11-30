import { router } from "expo-router";
import { Linking, StyleSheet, View } from "react-native";

import { useData } from "../data/DataProvider.tsx";
import { Questions, Sub } from "../features/journey4/parts.tsx";
import { pad } from "../theme/tokens.ts";
import { SectionLabel } from "../ui/Bits.tsx";
import { Group, Row } from "../ui/List.tsx";
import { Screen } from "../ui/Screen.tsx";
import { T } from "../ui/T.tsx";
import { useToast } from "../ui/Toast.tsx";
import { TopBar } from "../ui/TopBar.tsx";

const SUPPORT_EMAIL = "help@example.com";

const PAYING = [
  [
    "How is the price worked out?",
    "The host sets a price per hour. You pay for the hours you book: 8 h at €2.40 is €19.20. There's no service fee. How much energy your car takes doesn't change the price.",
  ],
  [
    "When is my card charged?",
    "When you book, the price is held on your card, not charged. It's charged after the session.",
  ],
  [
    "Cancelling and no-shows",
    "Cancel before the host's cutoff, usually 2 h before the start, and the hold is released. Cancel later, or don't turn up, and the full price is charged.",
  ],
  [
    "If the charger doesn't charge",
    "Nothing is charged and the hold is released. The same happens if the host declines or cancels.",
  ],
] as const;

const HOSTING = [
  [
    "What can I earn from my charger?",
    "Your charger sits idle most of the day and night. Drivers who can't charge at home book it by the hour, at a price you set. You get the price less Stripe's card fee of 1.5% + €0.25: on a €20.00 booking that's €19.45. NightDock takes no fee.",
  ],
  [
    "Which chargers can be shared?",
    "A myenergi Zappi v2.1 (the serial starts with 2) or Zappi GLO, on firmware 5.794 or later, tethered or untethered. You connect it in the myenergi app with three values we give you.",
  ],
  [
    "Is my address shown?",
    "No. Until someone books, the map shows your charger at an approximate spot a short walk from your home. Only a driver with a booking gets the exact address.",
  ],
] as const;

const REVIEWS = [
  [
    "Who sees my review, and when?",
    "Hosts and drivers rate each other after a completed booking. You have 14 days. Neither side sees the other's review until both have rated, or the 14 days are up.",
  ],
  [
    "Reporting a review",
    "Tap Report on any review. We remove reviews that aren't about the booking, are abusive, share personal details or are false.",
  ],
] as const;

/** Questions and answers, and a way to reach support. */
export default function Help() {
  const toast = useToast();
  const { data: isHost } = useData(async (c) => (await c.me()).isHost, []);
  return (
    <Screen testID="screen-help">
      <TopBar title="Help" />
      <View style={styles.hd}>
        <T v="xl" accessibilityRole="header">
          How can we help?
        </T>
      </View>

      <SectionLabel title="A booking" />
      <Group>
        <Row
          icon="calendar"
          label="A problem with a booking"
          labelSize={17}
          sub={<Sub>Pick the booking and tell us</Sub>}
          chevron
          onPress={() => {
            router.push("/bookings");
          }}
        />
        <Row
          icon="warn"
          label="My Zappi shows offline"
          labelSize={17}
          sub={<Sub>Check its connection</Sub>}
          chevron
          onPress={() => {
            if (isHost === true) router.push("/host/settings");
            else toast("Once you share a charger, its connection shows here");
          }}
        />
      </Group>

      <SectionLabel title="Paying" />
      <Questions items={PAYING} />
      <SectionLabel title="Hosting" />
      <Questions items={HOSTING} />
      <SectionLabel title="Reviews" />
      <Questions items={REVIEWS} />

      <Group style={styles.contact}>
        <Row
          icon="mail"
          label="Contact us"
          labelSize={17}
          sub={<Sub>By email</Sub>}
          chevron
          onPress={() => {
            Linking.openURL(`mailto:${SUPPORT_EMAIL}`).catch(() => {
              toast(`Email us at ${SUPPORT_EMAIL}`);
            });
          }}
        />
      </Group>
    </Screen>
  );
}

const styles = StyleSheet.create({
  hd: { paddingVertical: 8, paddingHorizontal: pad },
  contact: { marginTop: 28 },
});
