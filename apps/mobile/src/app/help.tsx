import { router } from "expo-router";
import { Linking } from "react-native";

import { useData } from "../data/DataProvider.tsx";
import { Questions } from "../features/journey4/parts.tsx";
import { Gap, SectionHeading } from "../ui/Bits.tsx";
import { Group, Row } from "../ui/List.tsx";
import { Screen } from "../ui/Screen.tsx";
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
    "What if I can't make it?",
    "Cancel before the host's cutoff, usually 2 h before the start, and the hold is released. Cancel later, or don't turn up, and the full price is charged.",
  ],
  [
    "What if charging fails?",
    "Nothing is charged and the hold is released. The same happens if the host declines or cancels.",
  ],
] as const;

const HOSTING = [
  [
    "What can I earn?",
    "Your charger sits idle most of the day and night. Drivers who can't charge at home book it by the hour, at a price you set. You get the price less Stripe's card fee of 1.5% and €0.25: on a €20.00 booking that's €19.45. NightDock takes no fee.",
  ],
  [
    "Which chargers can I share?",
    "A myenergi Zappi v2.1 (the serial starts with 2) or Zappi GLO, on firmware 5.794 or later, tethered or untethered. You connect it in the myenergi app with three values we give you.",
  ],
  [
    "Is my address shown?",
    "No. Until someone books, the map shows your charger at an approximate spot a short walk from your home. Only a driver with a booking gets the exact address.",
  ],
] as const;

const REVIEWS = [
  [
    "When is my review shown?",
    "Hosts and drivers rate each other after a completed booking. You have 14 days. Neither side sees the other's review until both have rated, or the 14 days are up.",
  ],
  [
    "How do I report a review?",
    "Tap Report on any review. We remove reviews that aren't about the booking, are abusive, share personal details or are false.",
  ],
] as const;

/** The ways to get something put right, then questions and answers by subject. */
export default function Help() {
  const toast = useToast();
  const { data: isHost } = useData(async (c) => (await c.me()).isHost, []);
  return (
    <Screen testID="screen-help">
      <TopBar title="Help" />

      <Gap size={12} />
      <Group>
        <Row
          icon="calendar"
          label="A problem with a booking"
          sub="Cancel it, or see its receipt"
          chevron
          onPress={() => {
            router.dismissTo("/bookings");
          }}
        />
        {isHost === true ? (
          <Row
            icon="plug"
            label="My Zappi shows offline"
            sub="See when it last connected"
            chevron
            onPress={() => {
              router.push("/host/settings");
            }}
          />
        ) : null}
      </Group>
      <Gap size={12} />
      <Group>
        <Row
          icon="mail"
          label="Email us"
          sub={SUPPORT_EMAIL}
          chevron
          onPress={() => {
            Linking.openURL(`mailto:${SUPPORT_EMAIL}`).catch(() => {
              toast(`Email us at ${SUPPORT_EMAIL}`, "mail");
            });
          }}
        />
      </Group>

      <SectionHeading title="Paying and cancelling" />
      <Questions items={PAYING} />
      <SectionHeading title="Sharing your charger" />
      <Questions items={HOSTING} />
      <SectionHeading title="Reviews" />
      <Questions items={REVIEWS} />
    </Screen>
  );
}
