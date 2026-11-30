import type { Scenario } from "../../data/client.ts";
import { DemoStrip } from "../../ui/DemoStrip.tsx";

const OPTIONS: readonly { readonly scenario: Scenario; readonly label: string }[] = [
  { scenario: "host", label: "You own a charger" },
  { scenario: "booked", label: "You booked a charger tonight" },
  { scenario: "new", label: "New user, nothing booked" },
];

/** The mock-ups' "switch which home you see" strip, at the foot of every home. */
export function HomeSwitch({ current }: { readonly current: Scenario }) {
  return (
    <DemoStrip
      caption="switch which home you see"
      options={OPTIONS.map((o) => ({
        label: o.label,
        active: o.scenario === current,
        onPress: (demo) => {
          demo.setScenario(o.scenario);
        },
      }))}
    />
  );
}
