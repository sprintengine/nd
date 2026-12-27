import type { Me } from "@nd/domain";
import { router } from "expo-router";
import { useState } from "react";
import { StyleSheet, View } from "react-native";

import { failureText } from "../../data/api/errors.ts";
import { useClient, useData } from "../../data/DataProvider.tsx";
import { streetOf } from "../../features/journey2/booking-view.ts";
import { lightFor } from "../../features/journey3/host.tsx";
import { monthYear, perHour } from "../../lib/format.ts";
import { color, radius } from "../../theme/tokens.ts";
import { Avatar, Gap, SectionHeading } from "../../ui/Bits.tsx";
import { Button } from "../../ui/Button.tsx";
import { type Stat, Stats } from "../../ui/Figures.tsx";
import { Icon } from "../../ui/Icon.tsx";
import { Card, Group, Hairline, Row } from "../../ui/List.tsx";
import { LoadState } from "../../ui/LoadState.tsx";
import { Screen } from "../../ui/Screen.tsx";
import { Sheet } from "../../ui/Sheet.tsx";
import { Span, T } from "../../ui/T.tsx";
import { useToast } from "../../ui/Toast.tsx";
import { TabTitle } from "../../ui/TopBar.tsx";
import { Zappi } from "../../ui/Zappi.tsx";

const PILL_LABEL = {
  charging: "Charging",
  locked: "Available",
  online: "Available",
  onboarding: "Connecting",
  offline: "Offline",
  faulted: "Fault",
} as const;

/** The person, their charger, their card and phone, and leaving. */
export default function Account() {
  const client = useClient();
  const toast = useToast();
  const [confirmDelete, setConfirmDelete] = useState(false);
  const { data, error, reload } = useData(async (c) => {
    const [me, cards] = await Promise.all([c.me(), c.savedCards()]);
    if (!me.isHost) return { me, cards, charger: null };
    const dash = await c.hostDashboard();
    const card = dash.chargers[0];
    const charger = card === undefined ? null : { card, detail: await c.hostCharger(card.id) };
    return { me, cards, charger };
  }, []);

  if (data === undefined) {
    return (
      <Screen testID="screen-account">
        <TabTitle title="Account" />
        <LoadState error={error} onRetry={reload} />
      </Screen>
    );
  }
  const { me, cards, charger } = data;
  const rated = ratings(me);
  const card = cards.cards.find((c) => c.isDefault) ?? cards.cards[0];

  return (
    <Screen testID="screen-account">
      <TabTitle title="Account" />
      <Gap size={8} />
      <Card>
        <View style={styles.me}>
          <Avatar name={me.name} large />
          <View style={styles.name}>
            <T v="h" accessibilityRole="header" numberOfLines={1}>
              {me.name}
            </T>
            <T v="s" numberOfLines={1}>
              {me.email}
            </T>
            <T v="xs">Joined {monthYear(new Date(me.memberSince))}</T>
          </View>
        </View>
        {rated.length === 0 ? null : (
          <>
            <Hairline inset />
            <Stats items={rated} />
          </>
        )}
      </Card>

      {charger === null ? (
        <>
          <Gap />
          <Group>
            <Row
              lead={<Zappi model="v2" finish="white" size="sm" />}
              label="Share your charger"
              sub="Earn while it sits idle"
              chevron
              onPress={() => {
                router.push("/host/connect");
              }}
            />
          </Group>
        </>
      ) : (
        <>
          <SectionHeading title="Your charger" />
          <Group>
            <Row
              label={streetOf(charger.detail.address) ?? "Your charger"}
              testID="Your charger"
              lead={
                <Zappi
                  model={charger.detail.model.toLowerCase().includes("glo") ? "glo" : "v2"}
                  finish={charger.detail.finish}
                  state={lightFor(charger.card.pill)}
                  tethered={charger.detail.connectorType === "tethered"}
                  size="sm"
                />
              }
              sub={
                <T v="s">
                  <Span
                    {...(charger.card.pill === "charging"
                      ? { tone: "busy" as const }
                      : charger.card.pill === "faulted"
                        ? { tone: "bad" as const }
                        : {})}
                  >
                    {PILL_LABEL[charger.card.pill]}
                  </Span>
                  {charger.detail.pricePerHourCents === null
                    ? ""
                    : ` · ${perHour(charger.detail.pricePerHourCents, charger.detail.currency)}`}
                </T>
              }
              chevron
              onPress={() => {
                router.push("/host/settings");
              }}
            />
            <Row
              lead={
                <View style={styles.plus}>
                  <Icon name="plus" color={color.fg} />
                </View>
              }
              label="Add a charger"
              chevron
              onPress={() => {
                router.push("/host/connect");
              }}
            />
          </Group>
        </>
      )}

      <SectionHeading title="Your details" />
      <Group>
        <Row
          icon="phone"
          label={me.phoneNumber ?? "Add a phone number"}
          testID="Phone"
          sub={me.phoneVerified ? "Verified" : "Needed to book"}
          chevron
          onPress={() => {
            toast("Changing your phone number comes in the next version");
          }}
        />
        {card === undefined ? (
          <Row
            icon="card"
            label="Add a card"
            chevron
            onPress={() => {
              toast("Adding a card opens Stripe's secure card form in the next version");
            }}
          />
        ) : (
          <Row
            icon="card"
            label={`Card •••• ${card.last4}`}
            accessibilityLabel={`Change your card ending ${card.last4}`}
            testID="Card"
            sub={`Expires ${String(card.expMonth).padStart(2, "0")}/${String(card.expYear % 100).padStart(2, "0")}`}
            chevron
            onPress={() => {
              toast("Changing your card opens Stripe's secure card form in the next version");
            }}
          />
        )}
      </Group>

      <Gap />
      <Group>
        <Row
          icon="help"
          label="Help"
          chevron
          onPress={() => {
            router.push("/help");
          }}
        />
      </Group>

      <Gap />
      <Group>
        <Row
          icon="signOut"
          label="Sign out"
          onPress={() => {
            void client.signOut().then(() => {
              // On the API the app shows the signed-out page; the mock stays signed in.
              if (client.kind === "mock") toast("Signed out (demo: you stay signed in)");
            });
          }}
        />
        <Row
          icon="trash"
          label="Delete account"
          tone="bad"
          onPress={() => {
            setConfirmDelete(true);
          }}
        />
      </Group>

      <Sheet
        open={confirmDelete}
        onClose={() => {
          setConfirmDelete(false);
        }}
        title="Delete your account?"
        text="You have 7 days to change your mind."
        testID="sheet-delete"
      >
        <Group style={styles.inSheet}>
          {me.isHost ? <Row icon="plug" label="Your charger stops taking bookings" /> : null}
          <Row icon="calendar" label="Upcoming bookings are cancelled" />
          <Row icon="card" label="Holds on cards are released" />
        </Group>
        <Button
          label="Delete account"
          kind="danger"
          testID="Confirm delete account"
          onPress={() => {
            setConfirmDelete(false);
            client.deleteAccount().then(
              () => {
                toast("Account deleted. You can undo it for 7 days.", "check");
              },
              (error: unknown) => {
                toast(
                  failureText(error, "Couldn't delete your account. Try again in a moment."),
                  "warn",
                );
              },
            );
          }}
        />
        <Button
          label="Keep account"
          kind="ghost"
          onPress={() => {
            setConfirmDelete(false);
          }}
        />
      </Sheet>
    </Screen>
  );
}

const reviews = (n: number) => `${String(n)} review${n === 1 ? "" : "s"}`;

/** What others say: both sides for a host, and nothing for a driver whom nobody has rated. */
function ratings({ hostRating: host, driverRating: driver }: Me): readonly Stat[] {
  const value = ({ isNew, rating }: Me["driverRating"]) =>
    isNew || rating === null ? "New" : `★ ${rating.toFixed(1)}`;
  if (host === null)
    return driver.reviewCount === 0
      ? []
      : [
          { value: value(driver), label: "As a driver" },
          { value: driver.reviewCount, label: driver.reviewCount === 1 ? "Review" : "Reviews" },
        ];
  return [
    { value: value(host), label: `Host · ${reviews(host.reviewCount)}` },
    { value: value(driver), label: `Driver · ${reviews(driver.reviewCount)}` },
  ];
}

const styles = StyleSheet.create({
  // As wide as the charger in the row above, so that both rows' words start at one edge.
  plus: {
    width: 44,
    height: 44,
    borderRadius: radius.full,
    backgroundColor: color.card2,
    alignItems: "center",
    justifyContent: "center",
  },
  // The sheet has the margin already.
  inSheet: { marginHorizontal: 0, marginBottom: 10 },
  me: { flexDirection: "row", alignItems: "center", gap: 16, padding: 20 },
  name: { flex: 1, minWidth: 0, gap: 2 },
});
