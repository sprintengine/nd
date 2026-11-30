import { quote } from "@nd/domain";
import { router, useLocalSearchParams } from "expo-router";
import { type ReactNode, useState } from "react";
import { Pressable, ScrollView, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import type { NearbyCharger } from "../data/client.ts";
import { useData } from "../data/DataProvider.tsx";
import { nightFrom } from "../data/select.ts";
import { FloatButton } from "../features/journey1/parts.tsx";
import { SEARCH_CENTRE } from "../features/location.ts";
import { cableLabel, pinsFor, zappiModel } from "../features/nearby.tsx";
import { dayShort, hoursLabel, money, rangeLabel, walkMinutes } from "../lib/format.ts";
import { color, font, pad, radius } from "../theme/tokens.ts";
import { Rating } from "../ui/Bits.tsx";
import { Button } from "../ui/Button.tsx";
import { Chip } from "../ui/Controls.tsx";
import { Icon } from "../ui/Icon.tsx";
import { PriceMap } from "../ui/PriceMap.tsx";
import { Screen } from "../ui/Screen.tsx";
import { T } from "../ui/T.tsx";
import { useToast } from "../ui/Toast.tsx";
import { back, IconButton } from "../ui/TopBar.tsx";
import { Zappi } from "../ui/Zappi.tsx";

const FILTERS = [
  { key: "instant", label: "Instant book", test: (c: NearbyCharger) => c.instantBook },
  {
    key: "tethered",
    label: "Tethered",
    test: (c: NearbyCharger) => c.connectorType === "tethered",
  },
  { key: "cheap", label: "Under €2.50/h", test: (c: NearbyCharger) => c.pricePerHourCents < 250 },
] as const;
type FilterKey = (typeof FILTERS)[number]["key"];

/** The full map of chargers free for a night, with the list (or one charger) in a sheet. */
export default function Nearby() {
  const params = useLocalSearchParams<{ night?: string }>();
  const offset = Math.max(0, Math.min(6, Number(params.night ?? "0") || 0));
  const insets = useSafeAreaInsets();
  const toast = useToast();
  const [on, setOn] = useState<readonly FilterKey[]>([]);
  const [picked, setPicked] = useState<string | undefined>();
  const [sheetHeight, setSheetHeight] = useState(0);

  const { data } = useData(
    async (client) => {
      const night = nightFrom(client.now(), offset);
      const chargers = await client.searchChargers({
        lat: SEARCH_CENTRE.lat,
        lng: SEARCH_CENTRE.lng,
        from: night.start.toISOString(),
        to: night.end.toISOString(),
      });
      return { night, chargers };
    },
    [offset],
  );

  const all = data?.chargers ?? [];
  const shown = all.filter((c) =>
    on.every((key) => FILTERS.find((f) => f.key === key)?.test(c) ?? true),
  );
  const chosen = all.find((c) => c.id === picked);
  const range = data === undefined ? "23:00–07:00" : rangeLabel(data.night.start, data.night.end);
  const nightName = offset === 0 || data === undefined ? "Tonight" : dayShort(data.night.start);
  const minutes =
    data === undefined ? 480 : (data.night.end.getTime() - data.night.start.getTime()) / 60_000;
  const top = insets.top + 12;

  return (
    <Screen fixed testID="screen-nearby">
      <View style={StyleSheet.absoluteFill}>
        {data === undefined ? null : (
          <PriceMap
            pins={pinsFor(shown)}
            selectedId={picked}
            onSelect={setPicked}
            you={SEARCH_CENTRE}
            bottomInset={sheetHeight}
          />
        )}
      </View>

      <FloatButton
        icon="back"
        label="Back"
        onPress={() => {
          back("/");
        }}
        style={{ ...styles.floatAt, top, left: 16 }}
      />
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Change night and hours"
        testID="Change night and hours"
        onPress={() => {
          toast("Pick a night up to 6 days ahead, and the hours");
        }}
        style={[styles.floatTitle, { top }]}
      >
        <Icon name="moon" size={18} color={color.fg2} />
        <T style={styles.floatTitleText} numberOfLines={1}>
          {nightName} · {range}
        </T>
      </Pressable>
      <FloatButton
        icon="locate"
        label="Show my location"
        onPress={() => {
          toast("Centred on you");
        }}
        style={{ ...styles.floatAt, top, right: 16 }}
      />

      <View
        style={[
          styles.sheet,
          chosen === undefined ? styles.sheetList : null,
          { paddingBottom: chosen === undefined ? 0 : insets.bottom + 20 },
        ]}
        onLayout={(e) => {
          setSheetHeight(e.nativeEvent.layout.height);
        }}
      >
        <View style={styles.grabber} />
        {chosen === undefined ? (
          <>
            <View style={styles.close}>
              <IconButton
                icon="close"
                label="Close"
                onPress={() => {
                  back("/");
                }}
              />
            </View>
            <View style={styles.head}>
              <T v="l" accessibilityRole="header">
                Chargers nearby
              </T>
              <T v="s" style={styles.headSub}>
                {shown.length} free for all of{" "}
                {offset === 0 ? "tonight" : `the night of ${nightName}`}, {range}
              </T>
            </View>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              style={styles.chipsWrap}
              contentContainerStyle={styles.chips}
            >
              {FILTERS.map((f) => (
                <Chip
                  key={f.key}
                  label={f.label}
                  pressed={on.includes(f.key)}
                  onPress={() => {
                    setOn((now) =>
                      now.includes(f.key) ? now.filter((k) => k !== f.key) : [...now, f.key],
                    );
                  }}
                />
              ))}
            </ScrollView>
            <ScrollView
              style={styles.list}
              contentContainerStyle={{ paddingBottom: insets.bottom + 12 }}
            >
              {shown.map((c, i) => (
                <ListRow
                  key={c.id}
                  charger={c}
                  first={i === 0}
                  onPress={() => {
                    router.push(`/charger/${c.id}`);
                  }}
                />
              ))}
              {shown.length === 0 && data !== undefined ? (
                <T v="s" style={styles.empty}>
                  No chargers match all of these. Try removing a filter.
                </T>
              ) : null}
              <T v="xs" style={styles.foot}>
                Pins are approximate. You get the exact address when you book.
              </T>
            </ScrollView>
          </>
        ) : (
          <View testID="charger-peek">
            <View style={styles.close}>
              <IconButton
                icon="close"
                label="Back to the list"
                onPress={() => {
                  setPicked(undefined);
                }}
              />
            </View>
            <View style={styles.pkTop}>
              <View style={styles.pkZappi}>
                <Zappi
                  model={zappiModel(chosen.model)}
                  finish={chosen.finish}
                  size="sm"
                  tethered={chosen.connectorType === "tethered"}
                />
              </View>
              <View style={styles.flex}>
                <T style={styles.pkName}>{chosen.hostFirstName}'s charger</T>
                <View style={styles.pkRating}>
                  <Rating rating={chosen.rating} />
                  <T v="s">
                    {" "}
                    · {chosen.reviewCount} reviews{chosen.isNew ? " so far" : ""}
                  </T>
                </View>
              </View>
            </View>
            <View style={styles.pkPrice}>
              <T num style={styles.pkRate}>
                {money(chosen.pricePerHourCents, chosen.currency)}
              </T>
              <T style={styles.pkPer}>per hour</T>
            </View>
            <View style={styles.pkLines}>
              <PeekLine icon="clock">
                {hoursLabel(minutes)} {offset === 0 ? "tonight" : nightName}:{" "}
                {money(
                  quote(
                    data?.night ?? { start: new Date(0), end: new Date(0) },
                    chosen.pricePerHourCents,
                  ),
                  chosen.currency,
                )}
              </PeekLine>
              <PeekLine icon="plug">
                {chosen.model} · {cableLabel(chosen.connectorType)} ·{" "}
                {walkMinutes(chosen.approximateDistanceM)} min walk
              </PeekLine>
              <PeekLine icon="pin">Approximate location · exact address after booking</PeekLine>
            </View>
            <Button
              label="View charger"
              onPress={() => {
                router.push(`/charger/${chosen.id}`);
              }}
            />
          </View>
        )}
      </View>
    </Screen>
  );
}

function PeekLine({
  icon,
  children,
}: {
  readonly icon: "clock" | "plug" | "pin";
  readonly children: ReactNode;
}) {
  return (
    <View style={styles.pkLine}>
      <Icon name={icon} size={18} color={color.fg2} />
      <T v="s" style={styles.flex}>
        {children}
      </T>
    </View>
  );
}

function ListRow({
  charger,
  first,
  onPress,
}: {
  readonly charger: NearbyCharger;
  readonly first: boolean;
  readonly onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${charger.hostFirstName}, ${money(charger.pricePerHourCents)} per hour`}
      testID={`charger-${charger.hostFirstName}`}
      onPress={onPress}
      style={({ pressed }) => [
        styles.row,
        !first && styles.rowDivided,
        pressed && styles.rowPressed,
      ]}
    >
      <View style={styles.rowZappi}>
        <Zappi
          model={zappiModel(charger.model)}
          finish={charger.finish}
          size="sm"
          tethered={charger.connectorType === "tethered"}
        />
      </View>
      <View style={styles.flex}>
        <T style={styles.rowLabel}>{charger.hostFirstName}</T>
        <View style={styles.rowSubLine}>
          <Rating rating={charger.rating} size={14} />
          <T style={styles.rowSub}> · {walkMinutes(charger.approximateDistanceM)} min walk</T>
        </View>
        <T style={styles.rowSub}>
          {charger.instantBook ? "Instant book" : "Request"} · {cableLabel(charger.connectorType)}
        </T>
      </View>
      <View style={styles.price}>
        <T num style={styles.priceB}>
          {money(charger.pricePerHourCents, charger.currency)}
        </T>
        <T style={styles.priceS}>per hour</T>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  floatAt: { position: "absolute" },
  floatTitle: {
    position: "absolute",
    alignSelf: "center",
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    height: 52,
    maxWidth: "62%",
    paddingHorizontal: 16,
    borderRadius: radius.s,
    backgroundColor: "#000000",
  },
  floatTitleText: { fontFamily: font.semibold, fontSize: 16, color: color.fg, flexShrink: 1 },
  sheet: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: color.sheet,
    borderTopLeftRadius: radius.l,
    borderTopRightRadius: radius.l,
    paddingTop: 14,
    paddingHorizontal: pad,
    shadowColor: "#000000",
    shadowOpacity: 0.4,
    shadowRadius: 20,
    shadowOffset: { width: 0, height: -10 },
  },
  sheetList: { maxHeight: "50%" },
  grabber: {
    width: 64,
    height: 5,
    borderRadius: 3,
    backgroundColor: color.outlineStrong,
    alignSelf: "center",
    marginBottom: 18,
  },
  close: { position: "absolute", top: 22, right: 16, zIndex: 1 },
  head: { paddingRight: 44 },
  headSub: { marginTop: 4 },
  chipsWrap: { flexGrow: 0, marginHorizontal: -pad, marginTop: 14 },
  chips: { gap: 8, paddingHorizontal: pad, paddingBottom: 12 },
  list: { marginHorizontal: -pad, borderTopWidth: 1, borderTopColor: color.line },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 14,
    minHeight: 84,
    paddingVertical: 12,
    paddingHorizontal: pad,
  },
  rowDivided: { borderTopWidth: 1, borderTopColor: color.line },
  rowPressed: { backgroundColor: color.card },
  rowZappi: { marginVertical: -6 },
  rowLabel: { fontFamily: font.medium, fontSize: 18, lineHeight: 23, color: color.fg },
  rowSubLine: { flexDirection: "row", alignItems: "center", marginTop: 2 },
  rowSub: { fontFamily: font.regular, fontSize: 14, lineHeight: 19, color: color.fg2 },
  price: { alignItems: "flex-end" },
  priceB: { fontFamily: font.semibold, fontSize: 19, letterSpacing: -0.2, color: color.fg },
  priceS: { fontFamily: font.regular, fontSize: 13, color: color.fg2 },
  empty: { paddingVertical: 24, paddingHorizontal: pad },
  foot: { paddingTop: 12, paddingBottom: 8, paddingHorizontal: pad, color: color.fg3 },
  pkTop: { flexDirection: "row", alignItems: "center", gap: 14, paddingRight: 44 },
  pkZappi: { marginVertical: -6 },
  pkName: { fontFamily: font.serif, fontSize: 24, lineHeight: 29, color: color.fg },
  pkRating: { flexDirection: "row", alignItems: "center", marginTop: 2 },
  pkPrice: { flexDirection: "row", alignItems: "baseline", gap: 6, marginTop: 16 },
  pkRate: { fontFamily: font.semibold, fontSize: 30, letterSpacing: -0.6, color: color.fg },
  pkPer: { fontFamily: font.regular, fontSize: 16, color: color.fg2 },
  pkLines: { marginTop: 8, marginBottom: 18 },
  pkLine: { flexDirection: "row", gap: 10, alignItems: "flex-start", paddingVertical: 4 },
});
