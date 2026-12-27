import { TabList, Tabs, TabSlot, TabTrigger } from "expo-router/ui";
import { useEffect } from "react";
import { StyleSheet } from "react-native";

import { useData } from "../../data/DataProvider.tsx";
import { TabButton, useTabBarStyle } from "../../ui/TabBar.tsx";

/** How long to wait before asking again who the person is. */
const RETRY_MS = 5000;

/**
 * The places that a person goes back and forth between, on a bar at the
 * bottom. Everything else opens over them, without the bar. Earnings show
 * only for someone who hosts, but the router always knows the tab: a link to
 * it must not fall back to Home while the app is still finding out.
 */
export default function TabsLayout() {
  const { data: me, error, reload } = useData((client) => client.me(), []);
  // Nothing here shows a failure, so it asks again by itself.
  useEffect(() => {
    if (error === undefined) return;
    const timer = setTimeout(reload, RETRY_MS);
    return () => {
      clearTimeout(timer);
    };
  }, [error, reload]);
  const bar = useTabBarStyle();
  return (
    <Tabs>
      <TabSlot style={styles.slot} />
      <TabList style={bar}>
        <TabTrigger name="home" href="/" asChild>
          <TabButton label="Home" icon="home" />
        </TabTrigger>
        <TabTrigger name="bookings" href="/bookings" asChild>
          <TabButton label="Bookings" icon="calendar" />
        </TabTrigger>
        <TabTrigger name="earnings" href="/host/earnings" asChild>
          <TabButton label="Earnings" icon="chart" shown={me?.isHost === true} />
        </TabTrigger>
        <TabTrigger name="account" href="/account" asChild>
          <TabButton label="Account" icon="user" />
        </TabTrigger>
      </TabList>
    </Tabs>
  );
}

const styles = StyleSheet.create({
  // It gives way to the bar however tall its screen is; on the web it would otherwise grow with it.
  slot: { flex: 1, minHeight: 0, overflow: "hidden" },
});
