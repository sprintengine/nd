import { type ChargerCredentials, createChargerBodySchema } from "@nd/domain";
import * as Clipboard from "expo-clipboard";
import { router } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { ActivityIndicator, StyleSheet, View } from "react-native";

import { failureText } from "../../data/api/errors.ts";
import { useClient, useData, useNow } from "../../data/DataProvider.tsx";
import { ScaledZappi } from "../../features/journey2/ScaledZappi.tsx";
import { Pulse } from "../../features/journey4/parts.tsx";
import { deviceLocation, type LatLng, LocationError } from "../../features/location.ts";
import { clockLabel } from "../../lib/format.ts";
import { color, pad } from "../../theme/tokens.ts";
import { Gap, SectionHeading } from "../../ui/Bits.tsx";
import { Button } from "../../ui/Button.tsx";
import { CopyValue, Field, Segmented } from "../../ui/Controls.tsx";
import { DemoStrip } from "../../ui/DemoStrip.tsx";
import { useBreath } from "../../ui/Lamp.tsx";
import { Card, Group, Hairline, Row } from "../../ui/List.tsx";
import { ExactMap } from "../../ui/Maps";
import { Notice } from "../../ui/Notice.tsx";
import { Outcome } from "../../ui/Outcome.tsx";
import { Screen } from "../../ui/Screen.tsx";
import { StepBar, Steps } from "../../ui/Steps.tsx";
import { T } from "../../ui/T.tsx";
import { useToast } from "../../ui/Toast.tsx";
import { TopBar } from "../../ui/TopBar.tsx";
import { Zappi } from "../../ui/Zappi.tsx";

type Pane = "details" | "form" | "waiting" | "connected" | "error";

/** Why the charger did not connect, as far as anyone can tell. */
type Trouble =
  /** Another service holds the charger's one connection. */
  | { readonly kind: "taken" }
  /** It has not reported in yet. */
  | { readonly kind: "silent" }
  /** The app could not ask. */
  | { readonly kind: "unknown"; readonly text: string };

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

const STEPS = ["Your charger", "Connect", "Price and hours"] as const;

const MODELS = [
  { key: "zappi", label: "Zappi v2.1" },
  { key: "zappi_glo", label: "Zappi GLO" },
] as const;

const CABLES = [
  { key: "tethered", label: "Tethered" },
  { key: "untethered", label: "Untethered" },
] as const;

/** What is still missing from the details, one message for each part. */
function gaps(details: Details) {
  return {
    serial: /^\d{8}$/.test(details.serial.trim()) ? undefined : "The serial number has 8 digits",
    address: details.address.trim() === "" ? "Add the address of the charger" : undefined,
    location:
      details.location === undefined ? "Stand beside your charger and set its spot" : undefined,
  };
}

/**
 * Becoming a host: say which charger it is and where, enter three values in
 * the charger maker's app, then wait for the charger to connect.
 */
export default function Connect() {
  const client = useClient();
  const toast = useToast();
  const [pane, setPane] = useState<Pane>("details");
  const [details, setDetails] = useState<Details>(client.kind === "mock" ? DEMO_DETAILS : EMPTY);
  const [tried, setTried] = useState(false);
  const [busy, setBusy] = useState(false);
  const [locating, setLocating] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [trouble, setTrouble] = useState<Trouble>({ kind: "silent" });
  const [waitStart, setWaitStart] = useState(() => client.now());
  const attempt = useRef(0);
  const now = useNow(1000);
  const glow = useBreath(pane === "connected" ? "green" : undefined);

  const [creds, setCreds] = useState<ChargerCredentials | undefined>();
  const [registered, setRegistered] = useState<Details | undefined>();
  const { data: outcome } = useData((c) => Promise.resolve(c.demo?.onboardingOutcome), []);

  useEffect(() => {
    const attempts = attempt;
    return () => {
      attempts.current += 1;
    };
  }, []);

  const change = (part: Partial<Details>) => {
    setDetails((d) => ({ ...d, ...part }));
  };
  const missing = gaps(details);
  // Nothing is marked wrong before the first try.
  const wrong = tried ? missing : { serial: undefined, address: undefined, location: undefined };

  // The home's exact position is where the host is standing: by their charger.
  function locate() {
    setLocating(true);
    deviceLocation(client).then(
      (location) => {
        setLocating(false);
        change({ location });
      },
      (error: unknown) => {
        setLocating(false);
        toast(
          error instanceof LocationError ? error.message : "Couldn't find where you are.",
          "warn",
        );
      },
    );
  }

  // Creating the charger issues its OCPP password, which is shown only once.
  function register() {
    // Coming back without a change keeps the password: asking again would replace it.
    if (creds !== undefined && registered === details) {
      setPane("form");
      return;
    }
    setTried(true);
    const first = missing.serial ?? missing.address ?? missing.location;
    if (first !== undefined) {
      toast(first, "warn");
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
      toast("Check the details and try again.", "warn");
      return;
    }
    setBusy(true);
    client.createCharger(body.data).then(
      (created) => {
        setBusy(false);
        setCreds(created);
        setRegistered(details);
        setPane("form");
      },
      (error: unknown) => {
        setBusy(false);
        toast(failureText(error, "Couldn't set up the charger. Try again."), "warn");
      },
    );
  }

  function connect() {
    if (creds === undefined) return;
    const mine = ++attempt.current;
    setWaitStart(client.now());
    setPane("waiting");
    client.chargerOnboarding(creds.chargerId, 30).then(
      (result) => {
        if (mine !== attempt.current) return;
        setNotice(result.notice);
        // A charger that did not connect comes with a notice only when another service has it.
        setTrouble({ kind: result.notice === null ? "silent" : "taken" });
        setPane(result.connected ? "connected" : "error");
      },
      (error: unknown) => {
        if (mine !== attempt.current) return;
        setTrouble({ kind: "unknown", text: failureText(error, "Try again in a moment.") });
        setPane("error");
      },
    );
  }

  function backToForm() {
    attempt.current += 1;
    setPane("form");
  }

  const values =
    creds === undefined ? (
      <ActivityIndicator color={color.fg2} style={styles.loading} />
    ) : (
      <Group>
        {(
          [
            ["Server URL", creds.wssUrl],
            ["ChargeboxID", creds.chargeboxId],
            ["Password", creds.secret],
          ] as const
        ).map(([label, value]) => (
          <CopyValue
            key={label}
            label={label}
            value={value}
            onCopy={() => {
              void Clipboard.setStringAsync(value).then(() => {
                toast(`${label} copied`, "check");
              });
            }}
          />
        ))}
      </Group>
    );

  const model = details.model === "zappi" ? "v2" : "glo";
  const tethered = details.connectorType === "tethered";
  const getHelp = (
    <Button
      label="Get help"
      kind="ghost"
      onPress={() => {
        router.push("/help");
      }}
    />
  );

  const dock =
    pane === "details" ? (
      <Button label="Next" testID="Next: connect charger" busy={busy} onPress={register} />
    ) : pane === "form" ? (
      <Button
        label="I've entered them"
        testID="I've entered them"
        disabled={creds === undefined}
        onPress={connect}
      />
    ) : pane === "waiting" ? (
      <>
        <Button label="Check the values again" kind="fill" onPress={backToForm} />
        {getHelp}
      </>
    ) : pane === "connected" ? (
      <Button
        label="Set price and hours"
        onPress={() => {
          router.replace("/host/settings");
        }}
      />
    ) : (
      <>
        <Button label="Try again" onPress={connect} />
        {getHelp}
      </>
    );

  return (
    // Each part starts at its top, wherever the last one was scrolled to.
    <Screen key={pane} testID="screen-connect" dock={dock}>
      {pane === "form" ? (
        <TopBar
          title="Share your charger"
          onLeave={() => {
            setPane("details");
          }}
        />
      ) : (
        <TopBar title="Share your charger" leave="close" />
      )}
      <StepBar labels={STEPS} at={pane === "details" ? 0 : 1} />

      {pane === "details" ? (
        <>
          <T v="xl" accessibilityRole="header" style={styles.heading}>
            Which charger is it?
          </T>
          <View style={styles.fields}>
            <Field
              label="Serial number"
              value={details.serial}
              onChange={(serial) => {
                change({ serial });
              }}
              placeholder="8 digits"
              hint="On the front of your Zappi, and in the myenergi app"
              error={wrong.serial}
              maxLength={8}
              kind="digits"
            />
            <Segmented
              label="Model"
              options={MODELS}
              value={details.model}
              onChange={(model) => {
                change({ model });
              }}
            />
            <Segmented
              label="Cable"
              options={CABLES}
              value={details.connectorType}
              onChange={(connectorType) => {
                change({ connectorType });
              }}
            />
          </View>

          <SectionHeading title="Where is it?" />
          <View style={styles.fields}>
            <Field
              label="Address"
              value={details.address}
              onChange={(address) => {
                change({ address });
              }}
              placeholder="House, street and town"
              hint="Drivers see it only once they've booked"
              error={wrong.address}
              maxLength={300}
              capitals="words"
            />
          </View>
          <Gap size={20} />
          <Card>
            {details.location === undefined ? null : (
              <>
                <ExactMap location={details.location} label="your charger" height={160} />
                <Hairline />
              </>
            )}
            <Row
              icon="locate"
              label="Use my location"
              testID="Use where I am now"
              sub={
                <T v="s" {...(wrong.location === undefined ? {} : { tone: "bad" as const })}>
                  {wrong.location ?? "Stand beside your charger first"}
                </T>
              }
              end={locating ? <ActivityIndicator color={color.fg2} /> : null}
              onPress={() => {
                if (!locating) locate();
              }}
            />
          </Card>
        </>
      ) : null}

      {pane === "form" ? (
        <>
          <T v="xl" accessibilityRole="header" style={styles.heading}>
            Connect your Zappi
          </T>
          <Steps
            items={[
              {
                title: "Open the myenergi app",
                sub: "Zappi firmware 5.794 or later",
              },
              {
                title: "Go to your Zappi's OCPP settings",
                sub: "We replace any service it already uses",
              },
              { title: "Enter these values and save", sub: "Tap one to copy it" },
            ]}
          />
          <Gap size={20} />
          {values}
          <DemoStrip
            caption="what happens after “I've entered them”"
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
        </>
      ) : null}

      {pane === "waiting" ? (
        <View accessibilityLiveRegion="polite">
          <Outcome
            art={
              <View style={styles.beacon}>
                <Pulse />
                <Zappi model={model} finish="white" state="offline" tethered={tethered} />
              </View>
            }
            title="Waiting for your Zappi"
            text="It usually connects a minute or two after you save the values."
          />
          <Group>
            <Row
              lead={<ActivityIndicator color={color.fg} />}
              label="Listening for it"
              end={
                <T v="s" num testID="elapsed">
                  {clockLabel((now.getTime() - waitStart.getTime()) / 1000)}
                </T>
              }
            />
          </Group>
        </View>
      ) : null}

      {pane === "connected" ? (
        <View accessibilityLiveRegion="polite">
          <Outcome
            art={
              <ScaledZappi
                model={model}
                finish="white"
                state="available"
                tethered={tethered}
                width={160}
                lamp={glow}
              />
            }
            title="Your Zappi is connected"
            text="It stays locked until a booking starts."
          />
          {notice === null ? null : (
            <>
              <Notice tone="warn">{notice}</Notice>
              <Gap size={12} />
            </>
          )}
          <Group>
            <Row icon="euro" label="Set your price" sub="What an hour costs" />
            <Row icon="moon" label="Pick your nights" sub="And the hours drivers can book" />
          </Group>
        </View>
      ) : null}

      {pane === "error" ? (
        <View accessibilityLiveRegion="polite">
          <T v="xl" accessibilityRole="header" style={styles.heading}>
            {trouble.kind === "taken"
              ? "Another service is using your Zappi"
              : trouble.kind === "silent"
                ? "Your Zappi hasn't connected yet"
                : "We couldn't check your Zappi"}
          </T>
          <Notice
            tone={trouble.kind === "unknown" ? "bad" : "warn"}
            {...(trouble.kind === "taken" ? { title: "One service at a time" } : {})}
          >
            {trouble.kind === "taken"
              ? "The other one stops working once you switch."
              : trouble.kind === "silent"
                ? "It can take a few minutes. Check that it's online in the myenergi app."
                : trouble.text}
          </Notice>
          {trouble.kind === "unknown" ? null : (
            <>
              <Gap size={24} />
              <Steps
                items={[
                  { title: "Go to your Zappi's OCPP settings", sub: "In the myenergi app" },
                  trouble.kind === "taken"
                    ? { title: "Replace what's there with these", sub: "Then save" }
                    : { title: "Check them against these", sub: "They should match exactly" },
                ]}
              />
              <Gap size={20} />
              {values}
            </>
          )}
        </View>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  heading: { marginTop: 28, marginBottom: 24, marginHorizontal: pad },
  fields: { marginHorizontal: pad, gap: 20 },
  loading: { minHeight: 204 },
  beacon: { width: 220, height: 220, alignItems: "center", justifyContent: "center" },
});
