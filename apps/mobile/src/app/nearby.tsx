import { type ChargerSearchResult, quote } from "@nd/domain";
import { router, useFocusEffect, useLocalSearchParams } from "expo-router";
import { useCallback, useState } from "react";
import { BackHandler, ScrollView, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { failureText } from "../data/api/errors.ts";
import { useClient, useData } from "../data/DataProvider.tsx";
import { nightFrom } from "../data/select.ts";
import { deviceLocation, LocationError } from "../features/location.ts";
import {
  CableAndBooking,
  chargerPath,
  ChargerRow,
  pinsFor,
  RatingWalk,
  zappiModel,
} from "../features/nearby.tsx";
import { useSearchCentre } from "../features/useSearchCentre.ts";
import { dayLabel, dayShort, hoursLabel, money, rangeLabel } from "../lib/format.ts";
import { color, pad, radius, smooth } from "../theme/tokens.ts";
import { Button } from "../ui/Button.tsx";
import { Chip, Chips, RadioList } from "../ui/Controls.tsx";
import { Icon } from "../ui/Icon.tsx";
import { Hairline, KV, RowValue } from "../ui/List.tsx";
import { LoadState } from "../ui/LoadState.tsx";
// No extension: Metro picks Maps.web.tsx for the web build.
import { PriceMap } from "../ui/Maps";
import { Screen } from "../ui/Screen.tsx";
import { Sheet } from "../ui/Sheet.tsx";
import { SkeletonRow } from "../ui/Skeleton.tsx";
import { T } from "../ui/T.tsx";
import { Tap } from "../ui/Tap.tsx";
import { useToast } from "../ui/Toast.tsx";
import { back, IconButton } from "../ui/TopBar.tsx";
import { Zappi } from "../ui/Zappi.tsx";

const FILTERS = [
  { key: "instant", label: "Instant", test: (c: ChargerSearchResult) => c.instantBook },
  {
    key: "tethered",
    label: "Tethered",
    test: (c: ChargerSearchResult) => c.connectorType === "tethered",
  },
  {
    key: "cheap",
    label: "Under €2.50",
    test: (c: ChargerSearchResult) => c.pricePerHourCents < 250,
  },
] as const;
type FilterKey = (typeof FILTERS)[number]["key"];

const NIGHTS = [0, 1, 2, 3, 4, 5, 6] as const;

/** The full map of chargers free for a night, with the list (or one charger) in a panel. */
export default function Nearby() {
  // The map is where the app asks for the device's location, the first time it opens.
  const centre = useSearchCentre({ ask: true });
  const params = useLocalSearchParams<{ night?: string }>();
  const [offset, setOffset] = useState(() =>
    Math.max(0, Math.min(6, Number(params.night ?? "0") || 0)),
  );
  const insets = useSafeAreaInsets();
  const toast = useToast();
  const client = useClient();
  const [on, setOn] = useState<readonly FilterKey[]>([]);
  const [picked, setPicked] = useState<string | undefined>();
  const [choosingNight, setChoosingNight] = useState(false);
  const [panelHeight, setPanelHeight] = useState(0);

  // Android's back button closes the charger's card before it leaves the map,
  // the way it closes a sheet. It listens only while the map is the screen in
  // front, so Back on a screen pushed over the map still goes back.
  useFocusEffect(
    useCallback(() => {
      if (picked === undefined) return;
      const sub = BackHandler.addEventListener("hardwareBackPress", () => {
        setPicked(undefined);
        return true;
      });
      return () => {
        sub.remove();
      };
    }, [picked]),
  );

  const {
    data: loaded,
    error,
    reload,
  } = useData(
    async (c) => {
      const { start, end } = nightFrom(c.now(), offset);
      const chargers = await c.searchChargers({
        lat: centre.lat,
        lng: centre.lng,
        from: start.toISOString(),
        to: end.toISOString(),
      });
      return { offset, chargers };
    },
    [offset, centre],
  );

  // A search for another night says nothing about this one.
  const data = loaded?.offset === offset ? loaded.chargers : undefined;

  const shown = (data ?? []).filter((c) =>
    on.every((key) => FILTERS.find((f) => f.key === key)?.test(c) ?? true),
  );
  const chosen = data?.find((c) => c.id === picked);
  const night = nightFrom(client.now(), offset);
  const nightName = offset === 0 ? "Tonight" : dayShort(night.start);
  // The listing opens on its first free night by itself.
  const listingNight = offset === 0 ? undefined : night.start;
  const top = insets.top + 12;

  const locate = () => {
    deviceLocation(client).then(
      () => {
        toast("Centred on you", "locate");
      },
      (error: unknown) => {
        toast(
          error instanceof LocationError
            ? error.message
            : failureText(error, "Couldn't find where you are."),
        );
      },
    );
  };

  return (
    <Screen fixed testID="screen-nearby">
      <View style={StyleSheet.absoluteFill}>
        {/* The map frames the pins once, so it waits until it knows the panel's height. */}
        {loaded === undefined || panelHeight === 0 ? null : (
          <PriceMap
            pins={pinsFor(shown)}
            selectedId={picked}
            onSelect={setPicked}
            you={centre}
            topInset={top + 52}
            bottomInset={panelHeight}
          />
        )}
      </View>

      <View style={[styles.top, { top }]} pointerEvents="box-none">
        <IconButton
          solid
          icon="back"
          label="Back"
          onPress={() => {
            back("/");
          }}
        />
        <Tap
          accessibilityRole="button"
          accessibilityLabel={`${nightName}, ${rangeLabel(night.start, night.end)}, change night`}
          testID="Change night"
          onPress={() => {
            setChoosingNight(true);
          }}
          style={styles.night}
        >
          <T v="s" w="semibold" tone="fg" num numberOfLines={1}>
            {nightName} · {rangeLabel(night.start, night.end)}
          </T>
          <Icon name="chevronDown" size={18} color={color.fg2} />
        </Tap>
        <IconButton solid icon="locate" label="Show my location" onPress={locate} />
      </View>

      <View
        style={[
          styles.panel,
          smooth,
          chosen === undefined ? styles.panelList : { paddingBottom: insets.bottom + 20 },
        ]}
        onLayout={(e) => {
          setPanelHeight(e.nativeEvent.layout.height);
        }}
      >
        {chosen === undefined ? (
          <>
            <T v="l" accessibilityRole="header" style={styles.head}>
              {data === undefined
                ? error === undefined
                  ? "Finding chargers"
                  : "Chargers nearby"
                : `${String(shown.length)} charger${shown.length === 1 ? "" : "s"} free`}
            </T>
            <View style={styles.filters}>
              <Chips>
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
              </Chips>
            </View>
            <Hairline />
            <ScrollView contentContainerStyle={{ paddingBottom: insets.bottom + 12 }}>
              {shown.map((c, i) => (
                <View key={c.id}>
                  {i === 0 ? null : <Hairline inset />}
                  <ChargerRow charger={c} night={listingNight} />
                </View>
              ))}
              {data !== undefined ? null : error === undefined ? (
                NIGHTS.slice(0, 3).map((i) => <SkeletonRow key={i} />)
              ) : (
                <LoadState error={error} onRetry={reload} />
              )}
              {data === undefined ? null : (
                <T v="xs" style={styles.foot}>
                  {shown.length === 0
                    ? "No chargers match. Remove a filter or pick another night."
                    : "Places on the map are approximate until you book."}
                </T>
              )}
            </ScrollView>
          </>
        ) : (
          <View style={styles.chosen}>
            <View style={styles.who}>
              <Zappi
                model={zappiModel(chosen.model)}
                finish={chosen.finish}
                size="sm"
                tethered={chosen.connectorType === "tethered"}
              />
              <View style={styles.whoText}>
                <T v="h" accessibilityRole="header">
                  {chosen.hostFirstName}'s charger
                </T>
                <RatingWalk charger={chosen} />
                <CableAndBooking charger={chosen} />
              </View>
              <View style={styles.close}>
                <IconButton
                  icon="close"
                  label="Back to the list"
                  color={color.fg2}
                  onPress={() => {
                    setPicked(undefined);
                  }}
                />
              </View>
            </View>
            <KV
              total
              k={
                <View>
                  <T v="b">{offset === 0 ? "Tonight" : nightName}</T>
                  <T v="s">
                    {hoursLabel((night.end.getTime() - night.start.getTime()) / 60_000)} at{" "}
                    {money(chosen.pricePerHourCents, chosen.currency)}
                  </T>
                </View>
              }
              v={
                <RowValue
                  value={money(quote(night, chosen.pricePerHourCents), chosen.currency)}
                  caption="total"
                />
              }
            />
            <Button
              label="View charger"
              accessibilityLabel={`View ${chosen.hostFirstName}'s charger`}
              onPress={() => {
                router.push(chargerPath(chosen.id, listingNight));
              }}
              style={styles.view}
            />
          </View>
        )}
      </View>

      <Sheet
        open={choosingNight}
        onClose={() => {
          setChoosingNight(false);
        }}
        title="Which night?"
      >
        <RadioList
          options={NIGHTS.map((i) => ({
            key: String(i),
            label: i === 0 ? "Tonight" : dayLabel(nightFrom(client.now(), i).start),
          }))}
          value={String(offset)}
          onChange={(key) => {
            setOffset(Number(key));
            setPicked(undefined);
            setChoosingNight(false);
          }}
        />
      </Sheet>
    </Screen>
  );
}

const styles = StyleSheet.create({
  top: {
    position: "absolute",
    left: pad,
    right: pad,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 4,
  },
  night: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 4,
    flexShrink: 1,
    height: 48,
    paddingLeft: 16,
    paddingRight: 10,
    borderRadius: radius.full,
    borderWidth: 1,
    borderColor: color.edge,
    backgroundColor: color.card,
    boxShadow: "0 6px 20px rgba(0,0,0,0.4)",
  },
  panel: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    overflow: "hidden",
    backgroundColor: color.sheet,
    borderTopLeftRadius: radius.xl,
    borderTopRightRadius: radius.xl,
    borderTopWidth: 1,
    borderColor: color.edge,
    boxShadow: "0 -10px 40px rgba(0,0,0,0.4)",
  },
  panelList: { height: "47%" },
  head: { paddingTop: 24, paddingHorizontal: pad },
  filters: { paddingVertical: 16 },
  foot: { paddingTop: 16, paddingHorizontal: pad },
  chosen: { paddingTop: 20, paddingHorizontal: pad },
  who: { flexDirection: "row", alignItems: "center", gap: 16, marginBottom: 16 },
  whoText: { flex: 1, minWidth: 0, gap: 2 },
  close: { alignSelf: "flex-start", marginRight: -10, marginTop: -8 },
  view: { marginTop: 20 },
});
