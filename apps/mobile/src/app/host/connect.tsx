import { type ChargerCredentials, createChargerBodySchema } from "@nd/domain";
import * as Clipboard from "expo-clipboard";
import { router } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { ActivityIndicator, StyleSheet, View } from "react-native";

import { failureText } from "../../data/api/errors.ts";
import { useClient, useData, useNow } from "../../data/DataProvider.tsx";
import { CloseBar, Fact, Pulse } from "../../features/journey4/parts.tsx";
import { deviceLocation, type LatLng, LocationError } from "../../features/location.ts";
import { clockLabel } from "../../lib/format.ts";
import { color, font, pad, radius } from "../../theme/tokens.ts";
import { Button } from "../../ui/Button.tsx";
import { Chip, Field } from "../../ui/Controls.tsx";
import { DemoStrip } from "../../ui/DemoStrip.tsx";
import { Icon } from "../../ui/Icon.tsx";
import { ExactMap } from "../../ui/Maps.tsx";
import { Screen } from "../../ui/Screen.tsx";
import { T } from "../../ui/T.tsx";
import { useToast } from "../../ui/Toast.tsx";
import { IconButton } from "../../ui/TopBar.tsx";
import { Zappi } from "../../ui/Zappi.tsx";

type Pane = "details" | "form" | "waiting" | "connected" | "error";

interface Details {
  readonly serial: string;
  readonly model: "zappi" | "zappi_glo";
  readonly connectorType: "tethered" | "untethered";
  readonly address: string;
  readonly location: LatLng | undefined;
}

const EMPTY: Details = {
  serial: "",
  model: "zappi",
  connectorType: "tethered",
  address: "",
  location: undefined,
};

// The demo's charger, already filled in on the mock so the demo can be tapped through.
const DEMO_DETAILS: Details = {
  serial: "21048731",
  model: "zappi",
  connectorType: "tethered",
  address: "14 Larch Grove, Ranelagh, Dublin 6",
  location: { lat: 53.3247, lng: -6.2531 },
};

const STEPS = ["Your details", "Connect charger", "Price and hours"] as const;

/**
 * Becoming a host: say which charger it is and where, enter three values in
 * the charger maker's app, then wait for the charger to connect.
 */
export default function Connect() {
  const client = useClient();
  const toast = useToast();
  const [pane, setPane] = useState<Pane>("details");
  const [details, setDetails] = useState<Details>(client.kind === "mock" ? DEMO_DETAILS : EMPTY);
  const [busy, setBusy] = useState(false);
  const [locating, setLocating] = useState(false);
  const [firmware, setFirmware] = useState<string | null>(null);
  const [waitStart, setWaitStart] = useState(() => client.now());
  const attempt = useRef(0);
  const now = useNow(1000);

  const [creds, setCreds] = useState<ChargerCredentials | undefined>();
  const { data: outcome } = useData((c) => Promise.resolve(c.demo?.onboardingOutcome), []);

  useEffect(() => {
    const attempts = attempt;
    return () => {
      attempts.current += 1;
    };
  }, []);

  // The home's exact position is where the host is standing: by their charger.
  function locate() {
    setLocating(true);
    deviceLocation(client).then(
      (location) => {
        setLocating(false);
        setDetails((d) => ({ ...d, location }));
      },
      (error: unknown) => {
        setLocating(false);
        toast(error instanceof LocationError ? error.message : "Couldn't find where you are.");
      },
    );
  }

  // Creating the charger issues its OCPP password, which is shown only once.
  function register() {
    if (!/^\d{8}$/.test(details.serial.trim())) {
      toast("The serial number is 8 digits. It's on the Zappi's front, and in the myenergi app.");
      return;
    }
    if (details.address.trim() === "") {
      toast("Add the address where the charger is.");
      return;
    }
    if (details.location === undefined) {
      toast("Stand by your charger and tap “Use where I am now”.");
      return;
    }
    const body = createChargerBodySchema.safeParse({
      serial: details.serial.trim(),
      model: details.model,
      connectorType: details.connectorType,
      address: details.address,
      location: details.location,
    });
    if (!body.success) {
      toast("Check the details and try again.");
      return;
    }
    setBusy(true);
    client.createCharger(body.data).then(
      (created) => {
        setBusy(false);
        setCreds(created);
        setPane("form");
      },
      (error: unknown) => {
        setBusy(false);
        toast(failureText(error, "Couldn't set up the charger. Try again."));
      },
    );
  }

  function connect(credentials: ChargerCredentials) {
    const mine = ++attempt.current;
    setWaitStart(client.now());
    setPane("waiting");
    client.chargerOnboarding(credentials.chargerId, 30).then(
      (result) => {
        if (mine !== attempt.current) return;
        setFirmware(result.firmware);
        setPane(result.connected ? "connected" : "error");
      },
      () => {
        if (mine === attempt.current) setPane("error");
      },
    );
  }

  function backToForm() {
    attempt.current += 1;
    setPane("form");
  }

  const copy = (label: string, value: string) => {
    void Clipboard.setStringAsync(value).then(() => {
      toast(`${label} copied`);
    });
  };

  const dock =
    pane === "details" ? (
      <Button label="Next: connect charger" busy={busy} onPress={register} />
    ) : pane === "form" ? (
      <Button
        label="I’ve entered them"
        testID="I've entered them"
        disabled={creds === undefined}
        onPress={() => {
          if (creds !== undefined) connect(creds);
        }}
      />
    ) : pane === "waiting" ? (
      <Button label="Check the values again" kind="outline" onPress={backToForm} />
    ) : pane === "connected" ? (
      <Button
        label="Next: price and hours"
        onPress={() => {
          router.replace("/host/settings");
        }}
      />
    ) : (
      <View style={styles.stack}>
        <Button
          label="I’ve changed it, try again"
          testID="I've changed it, try again"
          onPress={() => {
            if (creds !== undefined) connect(creds);
          }}
        />
        <Button
          label="Get help"
          kind="outline"
          onPress={() => {
            router.push("/help");
          }}
        />
      </View>
    );

  return (
    <Screen testID="screen-connect" dock={dock}>
      <CloseBar title="Share your charger" />
      <Progress step={pane === "details" ? 0 : pane === "connected" ? 2 : 1} />

      {pane === "details" ? (
        <View>
          <View style={styles.intro}>
            <T v="l" accessibilityRole="header">
              Your charger
            </T>
            <T v="s" style={styles.introText}>
              Drivers see the address and the exact spot only once they have booked.
            </T>
          </View>
          <View style={styles.fields}>
            <Field
              value={details.serial}
              onChange={(serial) => {
                setDetails((d) => ({ ...d, serial }));
              }}
              placeholder="Serial number, 8 digits"
              testID="Serial number"
              maxLength={8}
              digits
            />
            <View style={styles.cable}>
              <Chip
                label="Zappi v2.1"
                pressed={details.model === "zappi"}
                onPress={() => {
                  setDetails((d) => ({ ...d, model: "zappi" }));
                }}
              />
              <Chip
                label="Zappi GLO"
                pressed={details.model === "zappi_glo"}
                onPress={() => {
                  setDetails((d) => ({ ...d, model: "zappi_glo" }));
                }}
              />
            </View>
            <View style={styles.cable}>
              <Chip
                label="Tethered"
                pressed={details.connectorType === "tethered"}
                onPress={() => {
                  setDetails((d) => ({ ...d, connectorType: "tethered" }));
                }}
              />
              <Chip
                label="Untethered"
                pressed={details.connectorType === "untethered"}
                onPress={() => {
                  setDetails((d) => ({ ...d, connectorType: "untethered" }));
                }}
              />
            </View>
            <Field
              value={details.address}
              onChange={(address) => {
                setDetails((d) => ({ ...d, address }));
              }}
              placeholder="Address"
              maxLength={300}
              capitals="words"
            />
            {details.location === undefined ? null : (
              <View style={styles.spot}>
                <ExactMap location={details.location} label="Your charger" height={150} />
              </View>
            )}
            <Button
              label={details.location === undefined ? "Use where I am now" : "Set the spot again"}
              testID="Use where I am now"
              kind="outline"
              busy={locating}
              onPress={locate}
            />
            <T v="s">Stand by your charger when you tap, so drivers are sent to the right spot.</T>
          </View>
        </View>
      ) : null}

      {pane === "form" ? (
        <View>
          <View style={styles.intro}>
            <T v="l" accessibilityRole="header">
              Connect your Zappi
            </T>
            <T v="s" style={styles.introText}>
              In the myenergi app, open your Zappi’s OCPP settings and enter these three values.
            </T>
          </View>
          <View style={styles.group}>
            {creds === undefined ? (
              <View style={styles.loading}>
                <ActivityIndicator color={color.fg2} />
              </View>
            ) : (
              <>
                <CopyRow k="OCPP server URL" v={creds.wssUrl} onCopy={copy} />
                <CopyRow k="ChargeboxID" v={creds.chargeboxId} onCopy={copy} divided />
                <CopyRow k="Password" v={creds.secret} onCopy={copy} divided />
              </>
            )}
          </View>
          <View style={styles.facts}>
            <Fact icon="check">myenergi Zappi v2.1 (the serial starts with 2) or Zappi GLO</Fact>
            <Fact icon="check">Firmware 5.794 or later</Fact>
            <Fact icon="check">Tethered or untethered. 3-pin sockets can’t be listed.</Fact>
            <Fact icon="info">
              A Zappi connects to one OCPP service at a time. Your charger reaches us through
              myenergi’s cloud.
            </Fact>
          </View>
          <DemoStrip
            caption="what happens after “I’ve entered them”"
            options={[
              {
                label: "It connects",
                active: outcome === "connects",
                onPress: (demo) => {
                  demo.setOnboardingOutcome("connects");
                },
              },
              {
                label: "Already used elsewhere",
                active: outcome === "taken",
                onPress: (demo) => {
                  demo.setOnboardingOutcome("taken");
                },
              },
            ]}
          />
        </View>
      ) : null}

      {pane === "waiting" ? (
        <View style={styles.mid} accessibilityLiveRegion="polite">
          <View style={styles.beacon}>
            <Pulse />
            <Zappi
              model={details.model === "zappi" ? "v2" : "glo"}
              finish="white"
              state="offline"
              size="md"
            />
          </View>
          <T v="l" center style={styles.midTitle}>
            Waiting for your Zappi…
          </T>
          <T v="s" center style={styles.midText}>
            This usually takes a minute or two, once the values are saved in the myenergi app.
          </T>
          <T num style={styles.elapsed} testID="elapsed">
            {clockLabel((now.getTime() - waitStart.getTime()) / 1000)}
          </T>
        </View>
      ) : null}

      {pane === "connected" ? (
        <View style={styles.mid} accessibilityLiveRegion="polite">
          <View style={styles.beacon}>
            <Zappi
              model={details.model === "zappi" ? "v2" : "glo"}
              finish="white"
              state="available"
              size="md"
            />
          </View>
          <T v="l" center style={styles.midTitle}>
            Connected
          </T>
          <T v="s" center style={styles.midText}>
            {details.model === "zappi" ? "Zappi v2.1" : "Zappi GLO"}
            {firmware === null ? "" : ` · firmware ${firmware}`}
          </T>
          <View style={styles.summary}>
            <SummaryRow k="Serial" v={details.serial} />
            <SummaryRow
              k="Cable"
              v={details.connectorType === "tethered" ? "Tethered" : "Untethered"}
              divided
            />
            <SummaryRow k="Now" v="Available · locked" ok divided />
          </View>
          <T v="xs" center style={styles.note}>
            It stays locked until a driver’s booking starts.
          </T>
        </View>
      ) : null}

      {pane === "error" ? (
        <View style={styles.mid} accessibilityLiveRegion="polite">
          <View style={styles.beacon}>
            <Zappi
              model={details.model === "zappi" ? "v2" : "glo"}
              finish="white"
              state="offline"
              size="md"
            />
          </View>
          <T v="l" center style={styles.midTitle}>
            This Zappi is connected to another service
          </T>
          <T v="s" center style={styles.midText}>
            A Zappi can only connect to one OCPP service at a time, and yours already has one. Setup
            has stopped here.
          </T>
          <T v="s" center style={styles.midText}>
            To use NightDock, replace the other service in your Zappi’s OCPP settings in the
            myenergi app with our values. That service will stop working with your Zappi.
          </T>
        </View>
      ) : null}
    </Screen>
  );
}

function Progress({ step }: { readonly step: 0 | 1 | 2 }) {
  const [width, setWidth] = useState(0);
  // The steps before the current one are done, and those after it are still to do.
  const states = [0, 1, 2].map((i) => (i < step ? "done" : i === step ? "now" : "todo"));
  const third = width / 3;
  return (
    <View
      style={styles.progress}
      accessibilityLabel="Setup steps"
      onLayout={(e) => {
        setWidth(e.nativeEvent.layout.width - 24);
      }}
    >
      {width > 0
        ? [0, 1].map((i) => (
            <View
              key={i}
              style={[
                styles.line,
                {
                  left: 12 + third * (i + 0.5) + 22,
                  width: third - 44,
                  backgroundColor: states[i] === "done" ? color.fg3 : "#34363b",
                },
              ]}
            />
          ))
        : null}
      {STEPS.map((label, i) => {
        const state = states[i] ?? "todo";
        return (
          <View key={label} style={styles.step} accessibilityState={{ selected: state === "now" }}>
            <View
              style={[styles.n, state === "done" && styles.nDone, state === "now" && styles.nNow]}
            >
              {state === "done" ? (
                <Icon name="check" size={16} strokeWidth={2.25} color={color.accent} />
              ) : (
                <T style={[styles.nText, state === "now" && { color: color.fg }]}>
                  {String(i + 1)}
                </T>
              )}
            </View>
            <T
              style={[
                styles.stepText,
                state === "done" && { color: color.fg2 },
                state === "now" && { color: color.fg },
              ]}
            >
              {label}
            </T>
          </View>
        );
      })}
    </View>
  );
}

function CopyRow({
  k,
  v,
  divided = false,
  onCopy,
}: {
  readonly k: string;
  readonly v: string;
  readonly divided?: boolean;
  readonly onCopy: (label: string, value: string) => void;
}) {
  const [done, setDone] = useState(false);
  useEffect(() => {
    if (!done) return;
    const timer = setTimeout(() => {
      setDone(false);
    }, 1600);
    return () => {
      clearTimeout(timer);
    };
  }, [done]);
  return (
    <View style={[styles.copyRow, divided && styles.divided]}>
      <View style={styles.flex}>
        <T style={styles.k}>{k}</T>
        <T style={styles.v} selectable testID={`value-${k}`}>
          {v}
        </T>
      </View>
      <IconButton
        icon={done ? "check" : "copy"}
        label={done ? "Copied" : `Copy ${k}`}
        testID={`Copy ${k}`}
        color={done ? color.accent : color.fg2}
        onPress={() => {
          setDone(true);
          onCopy(k, v);
        }}
      />
    </View>
  );
}

function SummaryRow({
  k,
  v,
  ok = false,
  divided = false,
}: {
  readonly k: string;
  readonly v: string;
  readonly ok?: boolean;
  readonly divided?: boolean;
}) {
  return (
    <View style={[styles.kv, divided && styles.divided]}>
      <T style={styles.kvK}>{k}</T>
      <T num style={[styles.kvV, ok && { color: color.accent }]}>
        {v}
      </T>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  stack: { gap: 12 },
  progress: { flexDirection: "row", paddingTop: 8, paddingBottom: 4, paddingHorizontal: 12 },
  line: { position: "absolute", top: 8 + 15, height: 2, borderRadius: 1 },
  step: { flex: 1, alignItems: "center", gap: 8 },
  n: {
    width: 32,
    height: 32,
    borderRadius: 16,
    borderWidth: 2,
    borderColor: color.outline,
    alignItems: "center",
    justifyContent: "center",
  },
  nDone: { backgroundColor: color.accentSoft, borderColor: "transparent" },
  nNow: { borderColor: color.fg },
  nText: { fontFamily: font.semibold, fontSize: 14, color: color.fg3 },
  stepText: {
    fontFamily: font.regular,
    fontSize: 12,
    lineHeight: 15,
    color: color.fg3,
    textAlign: "center",
  },
  fields: { paddingHorizontal: pad, gap: 14 },
  cable: { flexDirection: "row", gap: 10 },
  spot: { borderRadius: radius.m, overflow: "hidden" },
  intro: { paddingTop: 28, paddingBottom: 20, paddingHorizontal: pad },
  introText: { marginTop: 10, fontSize: 16, lineHeight: 24 },
  group: {
    marginHorizontal: 16,
    backgroundColor: color.card,
    borderRadius: radius.m,
    overflow: "hidden",
  },
  loading: { minHeight: 216, alignItems: "center", justifyContent: "center" },
  copyRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    minHeight: 72,
    paddingVertical: 12,
    paddingLeft: 20,
    paddingRight: 8,
  },
  divided: { borderTopWidth: 1, borderTopColor: color.line },
  k: { fontFamily: font.regular, fontSize: 13, color: color.fg2 },
  v: {
    fontFamily: font.mono,
    fontSize: 16,
    lineHeight: 21.6,
    letterSpacing: -0.16,
    color: color.fg,
    marginTop: 3,
  },
  facts: { marginTop: 20, marginHorizontal: pad, gap: 10 },
  mid: { alignItems: "center", paddingTop: 48, paddingBottom: 8, paddingHorizontal: pad },
  beacon: { width: 168, height: 168, alignItems: "center", justifyContent: "center" },
  midTitle: { marginTop: 28 },
  midText: { marginTop: 10, fontSize: 16, lineHeight: 24, maxWidth: 320 },
  elapsed: { marginTop: 18, fontFamily: font.regular, fontSize: 14, color: color.fg3 },
  summary: {
    alignSelf: "stretch",
    marginTop: 28,
    paddingVertical: 6,
    paddingHorizontal: 20,
    borderRadius: radius.m,
    backgroundColor: color.card,
  },
  kv: { flexDirection: "row", justifyContent: "space-between", paddingVertical: 11 },
  kvK: { fontFamily: font.regular, fontSize: 15, color: color.fg2 },
  kvV: { fontFamily: font.regular, fontSize: 15, color: color.fg },
  note: { marginTop: 14 },
});
