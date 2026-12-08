import type { RatingSummary } from "@nd/domain";
import { router } from "expo-router";
import { useState } from "react";
import { StyleSheet, View } from "react-native";

import { failureText } from "../data/api/errors.ts";
import { useClient, useData } from "../data/DataProvider.tsx";
import { streetOf } from "../features/journey2/booking-view.ts";
import { Sub } from "../features/journey4/parts.tsx";
import { monthYear, perHour } from "../lib/format.ts";
import { color, font, pad, radius } from "../theme/tokens.ts";
import { Avatar, SectionLabel } from "../ui/Bits.tsx";
import { Button } from "../ui/Button.tsx";
import { Icon } from "../ui/Icon.tsx";
import { Group, Row } from "../ui/List.tsx";
import { LoadFailed } from "../ui/LoadFailed.tsx";
import { Screen } from "../ui/Screen.tsx";
import { Sheet } from "../ui/Sheet.tsx";
import { T } from "../ui/T.tsx";
import { useToast } from "../ui/Toast.tsx";
import { TopBar } from "../ui/TopBar.tsx";
import { Zappi } from "../ui/Zappi.tsx";

const PILL_LABEL = {
  charging: "Charging",
  locked: "Available · locked",
  online: "Online",
  onboarding: "Connecting",
  offline: "Offline",
  faulted: "Fault",
} as const;

/** Profile, ratings, the host's chargers, the card, payouts and account actions. */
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
        <TopBar title="Account" />
        <LoadFailed error={error} onRetry={reload} />
      </Screen>
    );
  }
  const { me, cards, charger } = data;
  const card = cards.cards.find((c) => c.isDefault) ?? cards.cards[0];
  const host = me.hostRating;

  return (
    <Screen testID="screen-account">
      <TopBar title="Account" />
      <View style={styles.me}>
        <Avatar name={me.name} large />
        <View style={styles.flex}>
          <T v="l" accessibilityRole="header">
            {me.name}
          </T>
          <T v="s">Joined {monthYear(new Date(me.memberSince))}</T>
        </View>
      </View>

      <View style={styles.rates}>
        {host === null ? null : <RateCell summary={host} side="As a host" />}
        <RateCell summary={me.driverRating} side="As a driver" divided={host !== null} />
      </View>

      {charger === null ? (
        <Group style={styles.shareGroup}>
          <Row
            icon="plug"
            label="Share your charger"
            labelSize={17}
            sub={<Sub>Have a Zappi? Earn from it while it sits idle</Sub>}
            chevron
            onPress={() => {
              router.push("/host/connect");
            }}
          />
        </Group>
      ) : (
        <>
          <SectionLabel title="Your chargers" />
          <Group>
            <Row
              label={streetOf(charger.detail.address) ?? "Your charger"}
              labelSize={17}
              testID="Your charger"
              lead={
                <View style={styles.zappi}>
                  <Zappi
                    model={charger.detail.model.toLowerCase().includes("glo") ? "glo" : "v2"}
                    finish={charger.detail.finish}
                    state={
                      charger.card.pill === "charging"
                        ? "busy"
                        : charger.card.pill === "faulted"
                          ? "fault"
                          : charger.card.pill === "offline"
                            ? "offline"
                            : "available"
                    }
                    size="sm"
                  />
                </View>
              }
              sub={
                <T style={styles.sub14}>
                  {charger.detail.model}
                  {charger.detail.pricePerHourCents === null
                    ? ""
                    : ` · ${perHour(charger.detail.pricePerHourCents, charger.detail.currency)}`}
                  {" · "}
                  <T
                    style={[
                      styles.sub14,
                      charger.card.pill === "charging" && { color: color.busy },
                    ]}
                  >
                    {PILL_LABEL[charger.card.pill]}
                  </T>
                </T>
              }
              chevron
              onPress={() => {
                router.push("/host/settings");
              }}
            />
            <Row
              icon="plus"
              label="Add a charger"
              labelSize={17}
              chevron
              onPress={() => {
                router.push("/host/connect");
              }}
            />
          </Group>
        </>
      )}

      <SectionLabel title="Paying and getting paid" />
      <Group>
        {card === undefined ? (
          <Row
            icon="card"
            label="Add a card"
            labelSize={17}
            chevron
            onPress={() => {
              toast("Adding a card opens Stripe's secure card form in the next version");
            }}
          />
        ) : (
          <Row
            icon="card"
            label={`Card •••• ${card.last4}`}
            labelSize={17}
            testID="Card"
            sub={
              <Sub>
                Expires {String(card.expMonth).padStart(2, "0")}/
                {String(card.expYear % 100).padStart(2, "0")} · for your bookings
              </Sub>
            }
            end={<T style={styles.endStrong}>Change</T>}
            onPress={() => {
              toast("Changing your card opens Stripe's secure card form in the next version");
            }}
          />
        )}
        {me.isHost ? (
          <Row
            icon="chart"
            label="Earnings"
            labelSize={17}
            sub={<Sub>Paid to you by Stripe</Sub>}
            chevron
            onPress={() => {
              router.push("/host/earnings");
            }}
          />
        ) : null}
      </Group>

      <SectionLabel title="You" />
      <Group>
        <Row
          icon="phone"
          label={me.phoneNumber ?? "Add a phone number"}
          labelSize={17}
          testID="Phone"
          sub={me.phoneVerified ? <Sub>Verified · needed to book</Sub> : <Sub>Needed to book</Sub>}
          chevron
          onPress={() => {
            toast("Changing your phone number comes in the next version");
          }}
        />
        <Row
          icon="calendar"
          label="Bookings"
          labelSize={17}
          chevron
          onPress={() => {
            router.push("/bookings");
          }}
        />
        <Row
          icon="help"
          label="Help"
          labelSize={17}
          chevron
          onPress={() => {
            router.push("/help");
          }}
        />
      </Group>

      <Group style={styles.lastGroup}>
        <Row
          icon="signOut"
          label="Sign out"
          labelSize={17}
          onPress={() => {
            void client.signOut().then(() => {
              // On the API the app shows the signed-out page; the mock stays signed in.
              if (client.kind === "mock") toast("Signed out (demo: you stay signed in)");
            });
          }}
        />
        <Row
          lead={<Icon name="trash" color={color.bad} />}
          testID="Delete account"
          accessibilityLabel="Delete account"
          onPress={() => {
            setConfirmDelete(true);
          }}
        >
          <T style={styles.danger}>Delete account</T>
          <Sub>You can undo it for 7 days</Sub>
        </Row>
      </Group>

      <Sheet
        open={confirmDelete}
        onClose={() => {
          setConfirmDelete(false);
        }}
        title="Delete your account?"
        text={
          me.isHost
            ? "Your charger stops taking bookings and upcoming bookings on it are cancelled, with the drivers' holds released. You can undo this for 7 days; after that it's gone for good."
            : "Your upcoming bookings are cancelled and the holds on your card are released. You can undo this for 7 days; after that it's gone for good."
        }
        testID="sheet-delete"
      >
        <View style={styles.stack}>
          <Button
            label="Delete account"
            kind="danger"
            testID="Confirm delete account"
            onPress={() => {
              setConfirmDelete(false);
              client.deleteAccount().then(
                () => {
                  toast("Account deleted. You can undo it for 7 days.");
                },
                (error: unknown) => {
                  toast(failureText(error, "Couldn't delete your account. Try again in a moment."));
                },
              );
            }}
          />
          <Button
            label="Keep it"
            kind="outline"
            onPress={() => {
              setConfirmDelete(false);
            }}
          />
        </View>
      </Sheet>
    </Screen>
  );
}

function RateCell({
  summary,
  side,
  divided = false,
}: {
  readonly summary: RatingSummary;
  readonly side: string;
  readonly divided?: boolean;
}) {
  const count =
    summary.reviewCount === 0
      ? "no reviews yet"
      : `${String(summary.reviewCount)} review${summary.reviewCount === 1 ? "" : "s"}`;
  return (
    <View style={[styles.rate, divided && styles.rateDivided]}>
      <T num style={styles.rateB}>
        {summary.isNew || summary.rating === null ? "New" : `★ ${summary.rating.toFixed(1)}`}
      </T>
      <T style={styles.rateS}>
        {side} · {count}
      </T>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  stack: { gap: 12 },
  me: {
    flexDirection: "row",
    alignItems: "center",
    gap: 18,
    paddingVertical: 8,
    paddingHorizontal: pad,
  },
  rates: {
    flexDirection: "row",
    marginTop: 16,
    marginHorizontal: 16,
    borderRadius: radius.m,
    backgroundColor: color.card,
  },
  rate: { flex: 1, paddingVertical: 16, paddingHorizontal: 18 },
  rateDivided: { borderLeftWidth: 1, borderLeftColor: color.line },
  rateB: {
    fontFamily: font.semibold,
    fontSize: 22,
    lineHeight: 27,
    letterSpacing: -0.2,
    color: color.fg,
  },
  rateS: { fontFamily: font.regular, fontSize: 13, lineHeight: 17, color: color.fg2, marginTop: 3 },
  shareGroup: { marginTop: 16 },
  zappi: { marginVertical: -8 },
  sub14: { fontFamily: font.regular, fontSize: 14, lineHeight: 19, color: color.fg2, marginTop: 2 },
  endStrong: { fontFamily: font.semibold, fontSize: 15, color: color.fg },
  lastGroup: { marginTop: 28 },
  danger: { fontFamily: font.medium, fontSize: 17, lineHeight: 22, color: color.bad },
});
