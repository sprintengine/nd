import { ActivityIndicator, StyleSheet, View } from "react-native";

import { useData } from "../../data/DataProvider.tsx";
import { homeKind } from "../../data/select.ts";
import { HomeDriver } from "../../features/homes/HomeDriver.tsx";
import { HomeNew } from "../../features/homes/HomeNew.tsx";
import { HostHome } from "../../features/homes/HostHome.tsx";
import { color } from "../../theme/tokens.ts";
import { LoadState } from "../../ui/LoadState.tsx";

/** One home, chosen by who the person is: a host, a driver with a booking soon, or someone new. */
export default function Home() {
  const { data, error, reload } = useData(async (client) => {
    const [me, bookings] = await Promise.all([client.me(), client.myBookings()]);
    return homeKind(me, bookings, client.now());
  }, []);
  switch (data) {
    case undefined:
      return (
        <View style={styles.wait}>
          {error === undefined ? (
            <ActivityIndicator color={color.fg2} />
          ) : (
            <LoadState error={error} onRetry={reload} />
          )}
        </View>
      );
    case "host":
      return <HostHome />;
    case "booked":
      return <HomeDriver />;
    case "new":
      return <HomeNew />;
  }
}

const styles = StyleSheet.create({
  wait: { flex: 1, backgroundColor: color.bg, alignItems: "center", justifyContent: "center" },
});
