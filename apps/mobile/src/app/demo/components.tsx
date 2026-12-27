import { type } from "@nd/design";
import { Redirect } from "expo-router";
import { useState } from "react";
import { StyleSheet, View } from "react-native";

import { useClient } from "../../data/DataProvider.tsx";
import { color, pad, radius } from "../../theme/tokens.ts";
import { Avatar, Gap, Rating, SectionHeading, Stars, Tag } from "../../ui/Bits.tsx";
import { Button, stack } from "../../ui/Button.tsx";
import {
  Chip,
  Chips,
  CopyValue,
  Field,
  RadioList,
  Segmented,
  StarInput,
  Stepper,
  TextArea,
  Toggle,
} from "../../ui/Controls.tsx";
import { ActionCircle, Actions, ProgressBar, Stats } from "../../ui/Figures.tsx";
import { Card, Group, KV, Row, RowValue } from "../../ui/List.tsx";
import { LoadState, PageSkeleton } from "../../ui/LoadState.tsx";
import { Notice } from "../../ui/Notice.tsx";
import { Outcome } from "../../ui/Outcome.tsx";
import { Screen } from "../../ui/Screen.tsx";
import { Sheet } from "../../ui/Sheet.tsx";
import { SkeletonRow } from "../../ui/Skeleton.tsx";
import { StepBar, Steps } from "../../ui/Steps.tsx";
import { T, type TypeVariant } from "../../ui/T.tsx";
import { useToast } from "../../ui/Toast.tsx";
import { TopBar } from "../../ui/TopBar.tsx";
import { Zappi } from "../../ui/Zappi.tsx";

const SWATCHES = [
  "bg",
  "bg2",
  "card",
  "card2",
  "card3",
  "fg3",
  "fg2",
  "fg",
  "accent",
  "busy",
  "warn",
  "bad",
] as const;

const nothing = () => undefined;

/**
 * `nightdock://demo/components`: the design system on one page, every shared
 * component in every state. Demo data only; the screenshot walk photographs
 * it, so a change to a component is reviewed here before it is on a screen.
 */
export default function Components() {
  const { demo } = useClient();
  const toast = useToast();
  const [on, setOn] = useState(true);
  const [hours, setHours] = useState(8);
  const [stars, setStars] = useState(4);
  const [model, setModel] = useState<"v2" | "glo">("v2");
  const [reason, setReason] = useState<"spam" | "rude" | undefined>("spam");
  const [plate, setPlate] = useState("261-D-4821");
  const [note, setNote] = useState("");
  const [open, setOpen] = useState(false);
  if (demo === undefined) return <Redirect href="/" />;
  return (
    <Screen
      testID="screen-components"
      dock={
        <Button
          label="Open a sheet"
          onPress={() => {
            setOpen(true);
          }}
        />
      }
    >
      <TopBar title="Components" />

      <SectionHeading title="Colour" />
      <View style={styles.swatches}>
        {SWATCHES.map((name) => (
          <View key={name} style={styles.swatch}>
            <View style={[styles.chip, { backgroundColor: color[name] }]} />
            <T v="xs">{name}</T>
          </View>
        ))}
      </View>

      <SectionHeading title="Type" />
      <View style={styles.block}>
        {(Object.keys(type) as TypeVariant[]).map((v) => (
          <T key={v} v={v} numberOfLines={1}>
            {v} {type[v].size}
          </T>
        ))}
      </View>

      <SectionHeading title="Buttons" />
      <View style={stack}>
        <Button label="Book tonight" trailing="€19.20" onPress={nothing} />
        <Button label="Directions" icon="directions" kind="fill" onPress={nothing} />
        <Button label="Cancel booking" kind="danger" onPress={nothing} />
        <Button label="Not now" kind="ghost" onPress={nothing} />
        <Button label="Start charging" disabled />
        <Button label="Booking" busy />
        <View style={styles.line}>
          <Button label="Rate" size="m" kind="fill" onPress={nothing} />
          <Button label="Review" size="m" onPress={nothing} />
        </View>
      </View>

      <SectionHeading title="Choices" />
      <Chips>
        <Chip label="Tonight" sub="26 Dec" pressed />
        <Chip label="Sun" sub="27 Dec" />
        <Chip label="Instant book" pressed />
        <Chip label="Tethered" />
      </Chips>
      <View style={styles.block}>
        <Segmented
          label="Model"
          options={[
            { key: "v2", label: "Zappi v2.1" },
            { key: "glo", label: "Zappi GLO" },
          ]}
          value={model}
          onChange={setModel}
        />
        <RadioList
          options={[
            { key: "spam", label: "It's false or spam" },
            { key: "rude", label: "It's offensive" },
          ]}
          value={reason}
          onChange={setReason}
        />
      </View>
      <Group>
        <Row label="Approve each booking" end={<Toggle value={on} onChange={setOn} label="On" />} />
        <Row
          label="Hours"
          end={
            <Stepper
              label="hours"
              value={`${String(hours)} h`}
              minusDisabled={hours <= 7}
              onMinus={() => {
                setHours(hours - 1);
              }}
              onPlus={() => {
                setHours(hours + 1);
              }}
            />
          }
        />
      </Group>
      <Gap />
      <StarInput value={stars} onChange={setStars} />

      <SectionHeading title="Fields" />
      <View style={styles.block}>
        <Field
          label="Number plate"
          value={plate}
          onChange={setPlate}
          maxLength={12}
          hint="So the host knows which car to expect"
        />
        <Field
          label="Serial number"
          value="2104"
          onChange={nothing}
          maxLength={8}
          error="A serial number has 8 digits"
        />
        <TextArea
          label="Your review"
          value={note}
          onChange={setNote}
          maxLength={500}
          placeholder="What should other drivers know?"
        />
      </View>

      <SectionHeading title="Rows" action="See all" onAction={nothing} />
      <Group>
        <Row
          lead={<Zappi model="glo" size="sm" />}
          label="Aoife's charger"
          sub="6 min walk"
          end={<RowValue value="€2.40" caption="per hour" />}
          onPress={nothing}
        />
        <Row
          lead={<Avatar name="Conor" />}
          label="Conor"
          sub="Thu 24 Dec · 8 h"
          chevron
          onPress={nothing}
        />
        <Row
          icon="card"
          label="Card •••• 4821"
          sub="Expires 09/28"
          end="Change"
          onPress={nothing}
        />
        <Row icon="trash" label="Delete account" tone="bad" onPress={nothing} />
        <CopyValue
          label="ChargeboxID"
          value="ND-7Q4K2M"
          onCopy={() => {
            toast("Copied", "check");
          }}
        />
      </Group>
      <Gap />
      <Card padded>
        <KV k="8 h at €2.50" v="€20.00" />
        <KV k="Card fee" v="−€0.55" />
        <KV k="To you" v="€19.45" total />
      </Card>

      <SectionHeading title="Small things" />
      <View style={[styles.block, styles.wrap]}>
        <Rating rating={4.9} />
        <Rating rating={null} />
        <Stars value={4} />
        <Tag tone="good" icon="check">
          Completed
        </Tag>
        <Tag tone="warn">Silent for 14 min</Tag>
        <Tag tone="bad">Fault</Tag>
        <Avatar name="Sinéad" large />
      </View>

      <SectionHeading title="Figures" />
      <Card>
        <Stats
          items={[
            { value: "18.6", label: "kWh so far" },
            { value: "7.2", label: "kW now" },
            { value: "5 h 24 m", label: "left" },
          ]}
        />
      </Card>
      <Gap />
      <View style={styles.block}>
        <ProgressBar value={0.4} />
        <ProgressBar value={0.7} tone="busy" />
      </View>
      <Gap />
      <Actions>
        <ActionCircle icon="pin" label="I'm here" main onPress={nothing} />
        <ActionCircle icon="directions" label="Directions" onPress={nothing} />
        <ActionCircle icon="inbox" label="Requests" badge={1} onPress={nothing} />
      </Actions>

      <SectionHeading title="Notices" />
      <View style={styles.notices}>
        <Notice icon="clock" title="Starts by itself at 23:00">
          Leave the car plugged in.
        </Notice>
        <Notice tone="warn" title="No word for 14 min">
          Last known: charging at 7.2 kW.
        </Notice>
        <Notice tone="bad" title="The charger hasn't started">
          Check that the cable is pushed fully in.
        </Notice>
        <Notice icon="star" title="Rate Ruairí's stay" action="Rate" onAction={nothing}>
          13 days left
        </Notice>
        <Notice busy title="Unlocking the charger">
          This can take 2 minutes.
        </Notice>
      </View>

      <SectionHeading title="Steps" />
      <StepBar labels={["Your charger", "Connect", "Price and hours"]} at={1} />
      <Gap />
      <Steps
        items={[
          { title: "You're here", sub: "Checked in at 19:12", state: "done" },
          { title: "Plug in", sub: "Push the cable in until it clicks", state: "now" },
          { title: "Start charging", state: "todo" },
        ]}
      />

      <SectionHeading title="Outcomes" />
      <Outcome
        icon="check"
        tone="good"
        title="Thanks"
        text="Aoife sees it once you've both rated."
      />
      <LoadState error={new Error("offline")} onRetry={nothing} />

      <SectionHeading title="Loading" />
      <SkeletonRow />
      <PageSkeleton />

      <Sheet
        open={open}
        onClose={() => {
          setOpen(false);
        }}
        title="Cancel tonight's booking?"
        text="Cancelling is free until 21:00. The €19.20 hold on your card is released."
      >
        <Button
          label="Cancel booking"
          testID="Confirm"
          kind="danger"
          onPress={() => {
            setOpen(false);
            toast("Booking cancelled", "check");
          }}
        />
        <Button
          label="Keep booking"
          kind="ghost"
          onPress={() => {
            setOpen(false);
          }}
        />
      </Sheet>
    </Screen>
  );
}

const styles = StyleSheet.create({
  swatches: { flexDirection: "row", flexWrap: "wrap", gap: 12, marginHorizontal: pad },
  swatch: { width: 48, gap: 4 },
  chip: { height: 40, borderRadius: radius.m, borderWidth: 1, borderColor: color.outline },
  block: { marginHorizontal: pad, gap: 16, marginVertical: 12 },
  line: { flexDirection: "row", gap: 10 },
  wrap: { flexDirection: "row", flexWrap: "wrap", alignItems: "center" },
  notices: { gap: 12 },
});
