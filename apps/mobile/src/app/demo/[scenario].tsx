import { router, useLocalSearchParams } from "expo-router";
import { useEffect } from "react";

import { type Scenario, SCENARIOS } from "../../data/client.ts";
import { useClient } from "../../data/DataProvider.tsx";

function isScenario(value: unknown): value is Scenario {
  return (SCENARIOS as readonly unknown[]).includes(value);
}

/**
 * `nightdock://demo/<new|booked|host>`: starts the demo data over as one of
 * the mock-ups' three people and opens their home. Mock data only; the device
 * harness (e2e/device) uses it to begin each journey from a known state.
 */
export default function DemoScenario() {
  const { scenario } = useLocalSearchParams<{ scenario: string }>();
  const { demo } = useClient();
  useEffect(() => {
    if (demo !== undefined && isScenario(scenario)) demo.setScenario(scenario);
    router.replace("/");
  }, [demo, scenario]);
  return null;
}
