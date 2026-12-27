import { router } from "expo-router";
import { useState } from "react";
import { StyleSheet, View } from "react-native";

import { useClient, useData } from "../../data/DataProvider.tsx";
import { nightFrom } from "../../data/select.ts";
import { dateLabel, dayShort } from "../../lib/format.ts";
import { pad } from "../../theme/tokens.ts";
import { Gap, SectionHeading } from "../../ui/Bits.tsx";
import { Button } from "../../ui/Button.tsx";
import { Chip, Chips } from "../../ui/Controls.tsx";
import { Card } from "../../ui/List.tsx";
import { LoadState } from "../../ui/LoadState.tsx";
import { Logo } from "../../ui/Logo.tsx";
import { Screen } from "../../ui/Screen.tsx";
import { type StepItem, Steps } from "../../ui/Steps.tsx";
import { T } from "../../ui/T.tsx";
import { ScaledZappi } from "../journey2/ScaledZappi.tsx";
import { MapCard, NearbyGroup, SeeAll } from "../nearby.tsx";
import { useSearchCentre } from "../useSearchCentre.ts";
import { HomeSwitch } from "./HomeSwitch.tsx";

const HOW: readonly StepItem[] = [
  { title: "Pick a night and a charger", sub: "Up to 6 days ahead" },
  { title: "Book the hours you need", sub: "You pay after the session" },
  { title: "Park, plug in, charge", sub: "The address comes with your booking" },
];

/** Home for someone with no charger and nothing booked: find a charger for tonight. */
export function HomeNew() {
  const client = useClient();
  const centre = useSearchCentre();
  /** The night in view: 0 for tonight, up to 6 days ahead. */
  const [offset, setOffset] = useState(0);
  const {
    data: loaded,
    error,
    reload,
  } = useData(
    async (c) => {
      const night = nightFrom(c.now(), offset);
      const chargers = await c.searchChargers({
        lat: centre.lat,
        lng: centre.lng,
        from: night.start.toISOString(),
        to: night.end.toISOString(),
      });
      return { offset, night, chargers };
    },
    [centre, offset],
  );
  // A search for another night says nothing about this one.
  const data = loaded?.offset === offset ? loaded : undefined;
  const nights = [0, 1, 2, 3, 4, 5, 6].map((i) => nightFrom(client.now(), i).start);

  return (
    <Screen black testID="screen-home-new">
      <View style={styles.logo}>
        <Logo height={24} />
      </View>
      <View style={styles.ask}>
        <T v="xl" accessibilityRole="header">
          Charge when you're away from home
        </T>
        <T tone="fg2">Home chargers near you, by the hour.</T>
      </View>

      <Chips>
        {nights.map((start, i) => (
          <Chip
            key={start.toISOString()}
            label={i === 0 ? "Tonight" : (dayShort(start).split(" ")[0] ?? "")}
            sub={dateLabel(start)}
            pressed={i === offset}
            onPress={() => {
              setOffset(i);
            }}
            testID={`night-${dayShort(start)}`}
          />
        ))}
      </Chips>
      <SectionHeading
        title="Chargers nearby"
        {...(data === undefined ? {} : { note: `${String(data.chargers.length)} free` })}
      />
      {data === undefined ? (
        <LoadState error={error} onRetry={reload} />
      ) : (
        <>
          <MapCard chargers={data.chargers} offset={offset} />
          <NearbyGroup
            chargers={data.chargers.slice(0, 3)}
            night={offset === 0 ? undefined : data.night.start}
          />
          <SeeAll offset={offset} />
        </>
      )}

      <SectionHeading title="How it works" />
      <Steps items={HOW} />

      <Gap size={32} />
      <Card style={styles.share}>
        <View style={styles.shareText}>
          <T v="h">Share your charger</T>
          <T v="s">Have a Zappi? Earn from it while it sits idle.</T>
          <Button
            kind="fill"
            size="m"
            label="Get started"
            accessibilityLabel="Share your charger"
            testID="Share your charger"
            onPress={() => {
              router.push("/host/connect");
            }}
            style={styles.shareButton}
          />
        </View>
        <ScaledZappi model="glo" finish={null} state="available" width={96} />
      </Card>

      <HomeSwitch current="new" />
    </Screen>
  );
}

const styles = StyleSheet.create({
  logo: { minHeight: 56, justifyContent: "center", paddingHorizontal: pad },
  ask: { paddingTop: 16, paddingBottom: 24, paddingHorizontal: pad, gap: 8 },
  share: { flexDirection: "row", alignItems: "center", paddingVertical: 16, paddingRight: 8 },
  shareText: { flex: 1, minWidth: 0, gap: 4, paddingLeft: 20 },
  shareButton: { marginTop: 12, alignSelf: "flex-start" },
});
