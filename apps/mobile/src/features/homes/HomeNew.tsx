import { router } from "expo-router";
import { Pressable, StyleSheet, View } from "react-native";

import { useData } from "../../data/DataProvider.tsx";
import { nightFrom } from "../../data/select.ts";
import { dayShort } from "../../lib/format.ts";
import { color, font, pad, radius } from "../../theme/tokens.ts";
import { SectionHeading } from "../../ui/Bits.tsx";
import { Chip, Chips } from "../../ui/Controls.tsx";
import { Icon } from "../../ui/Icon.tsx";
import type { IconName } from "../../ui/icons.ts";
import { Row } from "../../ui/List.tsx";
import { Logo } from "../../ui/Logo.tsx";
import { Screen } from "../../ui/Screen.tsx";
import { T } from "../../ui/T.tsx";
import { IconButton } from "../../ui/TopBar.tsx";
import { SEARCH_CENTRE } from "../location.ts";
import { MapCard, NearbyGroup, SeeAll } from "../nearby.tsx";
import { HomeSwitch } from "./HomeSwitch.tsx";

const HOW: readonly { readonly icon: IconName; readonly title: string; readonly sub: string }[] = [
  {
    icon: "moon",
    title: "Book the hours you need",
    sub: "Up to 6 days ahead. Hosts set a price per hour.",
  },
  {
    icon: "card",
    title: "Held at booking, charged after",
    sub: "The price is held on your card, and charged after the session. Nothing is charged if the charger doesn't charge your car.",
  },
  {
    icon: "pin",
    title: "Exact address after booking",
    sub: "Until then the map shows each charger roughly.",
  },
];

/** Home for someone with no charger and nothing booked: find a charger for tonight. */
export function HomeNew() {
  const { data } = useData(async (client) => {
    const now = client.now();
    const tonight = nightFrom(now);
    const chargers = await client.searchChargers({
      lat: SEARCH_CENTRE.lat,
      lng: SEARCH_CENTRE.lng,
      from: tonight.start.toISOString(),
      to: tonight.end.toISOString(),
    });
    return { now, chargers };
  }, []);
  const nights = data === undefined ? [] : [1, 2, 3, 4, 5, 6].map((i) => nightFrom(data.now, i));

  return (
    <Screen black testID="screen-home-new">
      <View style={styles.topbar}>
        <Logo height={24} />
        <IconButton
          icon="user"
          label="Account"
          onPress={() => {
            router.push("/account");
          }}
        />
      </View>
      <View style={styles.ask}>
        <T v="xl" accessibilityRole="header">
          Charge when you're away from home
        </T>
        <T v="s" style={styles.askSub}>
          Book a home charger near where you park, by the hour. Around Ranelagh and Dublin 6.
        </T>
      </View>

      <Pressable
        accessibilityRole="search"
        accessibilityLabel="Where are you parking tonight?"
        testID="Where are you parking tonight?"
        onPress={() => {
          router.push("/nearby");
        }}
        style={({ pressed }) => [styles.search, pressed && styles.searchPressed]}
      >
        <Icon name="search" />
        <T style={styles.searchText} numberOfLines={1}>
          Where are you parking tonight?
        </T>
      </Pressable>
      <View style={styles.when}>
        <Chips style={styles.chips}>
          <Chip
            label="Tonight"
            pressed
            onPress={() => {
              router.push("/nearby");
            }}
          />
          {nights.map((n, i) => (
            <Chip
              key={n.start.toISOString()}
              label={dayShort(n.start)}
              onPress={() => {
                router.push(`/nearby?night=${String(i + 1)}`);
              }}
            />
          ))}
        </Chips>
      </View>

      <SectionHeading title="Chargers nearby" note="Free tonight" />
      {data === undefined ? null : (
        <>
          <MapCard chargers={data.chargers} />
          <NearbyGroup chargers={data.chargers.slice(0, 3)} />
        </>
      )}
      <SeeAll />

      <Pressable
        accessibilityRole="button"
        testID="Share your charger"
        onPress={() => {
          router.push("/host/connect");
        }}
        style={({ pressed }) => [styles.share, pressed && styles.searchPressed]}
      >
        <Icon name="plug" />
        <View style={styles.flex}>
          <T style={styles.shareT}>Share your charger</T>
          <T v="s" style={styles.shareS}>
            Have a Zappi? Earn from it while it sits idle
          </T>
        </View>
        <Icon name="chevron" size={20} color={color.fg3} />
      </Pressable>

      <SectionHeading title="How it works" />
      <View style={styles.how}>
        {HOW.map((h) => (
          <View key={h.title} style={styles.howItem}>
            <Icon name={h.icon} color={color.fg2} />
            <View style={styles.flex}>
              <T style={styles.howB}>{h.title}</T>
              <T v="s" style={styles.howS}>
                {h.sub}
              </T>
            </View>
          </View>
        ))}
      </View>

      <View style={styles.plain}>
        <Row
          plain
          quiet
          icon="help"
          label="Help"
          chevron
          onPress={() => {
            router.push("/help");
          }}
        />
      </View>

      <HomeSwitch current="new" />
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  topbar: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    minHeight: 56,
    paddingTop: 8,
    paddingLeft: pad,
    paddingRight: 16,
  },
  ask: { paddingVertical: 20, paddingHorizontal: pad },
  askSub: { marginTop: 10 },
  search: {
    flexDirection: "row",
    alignItems: "center",
    gap: 14,
    minHeight: 60,
    marginHorizontal: 16,
    paddingHorizontal: 18,
    borderRadius: radius.s,
    backgroundColor: color.card,
  },
  searchPressed: { backgroundColor: color.card2 },
  searchText: { flex: 1, fontFamily: font.regular, fontSize: 18, color: color.fg2 },
  when: { paddingTop: 14 },
  chips: { paddingBottom: 0 },
  share: {
    flexDirection: "row",
    alignItems: "center",
    gap: 16,
    marginTop: 12,
    marginHorizontal: 16,
    paddingVertical: 18,
    paddingHorizontal: 20,
    borderRadius: radius.m,
    backgroundColor: color.card,
  },
  shareT: { fontFamily: font.medium, fontSize: 18, lineHeight: 23, color: color.fg },
  shareS: { marginTop: 2 },
  how: { paddingTop: 4, paddingHorizontal: pad },
  howItem: { flexDirection: "row", gap: 16, paddingVertical: 12 },
  howB: { fontFamily: font.medium, fontSize: 17, lineHeight: 23, color: color.fg },
  howS: { marginTop: 2 },
  plain: { marginTop: 12 },
});
