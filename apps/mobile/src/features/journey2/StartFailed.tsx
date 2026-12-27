import type { Booking, ChargerListing, SessionState } from "@nd/domain";
import { router } from "expo-router";
import { type ReactNode, useState } from "react";
import { StyleSheet, useWindowDimensions, View } from "react-native";

import { failureText } from "../../data/api/errors.ts";
import { useClient } from "../../data/DataProvider.tsx";
import { money, rangeLabel } from "../../lib/format.ts";
import { pad } from "../../theme/tokens.ts";
import { Gap } from "../../ui/Bits.tsx";
import { Button } from "../../ui/Button.tsx";
import { Notice } from "../../ui/Notice.tsx";
import { Screen } from "../../ui/Screen.tsx";
import { Sheet } from "../../ui/Sheet.tsx";
import { T } from "../../ui/T.tsx";
import { useToast } from "../../ui/Toast.tsx";
import { TopBar } from "../../ui/TopBar.tsx";
import { zappiModel } from "../nearby.tsx";
import { streetOf } from "./booking-view.ts";
import { ScaledZappi } from "./ScaledZappi.tsx";

/**
 * The page for a charger that didn't start, the same wherever the driver finds
 * out: what to check, that nothing is paid, and the three ways on.
 */
export function StartFailed({
  booking,
  listing,
  failure,
  busy,
  onRetry,
  testID,
  children,
}: {
  readonly booking: Booking;
  readonly listing: ChargerListing;
  readonly failure: SessionState["failure"];
  readonly busy: boolean;
  readonly onRetry: () => void;
  readonly testID: string;
  /** The demo strip of the screen it stands in for. */
  readonly children?: ReactNode;
}) {
  const client = useClient();
  const toast = useToast();
  const tall = useWindowDimensions().height > 800;
  const [asking, setAsking] = useState(false);
  const [ending, setEnding] = useState(false);
  const host = booking.hostFirstName;
  const hold = money(booking.quotedAmountCents, booking.currency);

  const end = () => {
    setEnding(true);
    client
      .stopCharging(booking.id)
      .then(() => {
        setAsking(false);
        router.replace(`/booking/${booking.id}/receipt`);
      })
      .catch((error: unknown) => {
        toast(failureText(error, "That didn't work. Try again in a moment."), "warn");
      })
      .finally(() => {
        setEnding(false);
      });
  };

  return (
    <Screen
      black
      testID={testID}
      dock={
        <>
          <Button label="Try again" icon="retry" busy={busy} onPress={onRetry} />
          <View style={styles.others}>
            <Button
              label="Get help"
              kind="fill"
              style={styles.other}
              onPress={() => {
                router.push("/help");
              }}
            />
            <Button
              label="End booking"
              kind="fill"
              style={styles.other}
              onPress={() => {
                setAsking(true);
              }}
            />
          </View>
        </>
      }
    >
      <TopBar title={streetOf(booking.address) ?? `${host}'s charger`} fallback="/" />
      <View style={styles.render}>
        <ScaledZappi
          model={zappiModel(listing.model)}
          finish={listing.finish}
          state="fault"
          tethered={listing.connectorType === "tethered"}
          width={tall ? 184 : 132}
        />
      </View>
      <View style={styles.head}>
        <T v="l" accessibilityRole="header">
          The charger didn't start
        </T>
        <T tone="fg2">
          {rangeLabel(new Date(booking.start), new Date(booking.end), booking.timezone)} · {host}'s
          charger
        </T>
      </View>
      <Notice tone="bad">
        <T>{failure?.message ?? "Push the cable fully into your car, then try again."}</T>
      </Notice>
      <Gap size={12} />
      <Notice icon="shield" title="You haven't paid anything">
        {`The ${hold} is only a hold`}
      </Notice>
      {children}
      <Sheet
        open={asking}
        onClose={() => {
          setAsking(false);
        }}
        title="End this booking?"
        text={`You pay nothing, and the ${hold} hold on your card is released.`}
        testID="sheet-end"
      >
        <Button
          label="End booking"
          kind="danger"
          busy={ending}
          onPress={end}
          testID="Confirm end"
        />
        <Button
          label="Keep booking"
          kind="ghost"
          onPress={() => {
            setAsking(false);
          }}
        />
      </Sheet>
    </Screen>
  );
}

const styles = StyleSheet.create({
  render: { alignItems: "center", paddingTop: 4 },
  head: { paddingTop: 20, paddingBottom: 24, paddingHorizontal: pad, gap: 6 },
  others: { flexDirection: "row", gap: 10 },
  other: { flex: 1, paddingHorizontal: 8 },
});
