import { useFonts } from "expo-font";
import { Stack } from "expo-router";
import * as SplashScreen from "expo-splash-screen";
import { StatusBar } from "expo-status-bar";
import { useEffect } from "react";

import interBold from "../../assets/fonts/Inter-Bold.ttf";
import interMedium from "../../assets/fonts/Inter-Medium.ttf";
import interRegular from "../../assets/fonts/Inter-Regular.ttf";
import interSemiBold from "../../assets/fonts/Inter-SemiBold.ttf";
import youngSerif from "../../assets/fonts/YoungSerif-Regular.ttf";
import { DataProvider } from "../data/DataProvider.tsx";
import { SessionGate } from "../features/session/SessionGate.tsx";
import { color } from "../theme/tokens.ts";
import { ShimmerDriver } from "../ui/Skeleton.tsx";
import { ToastProvider } from "../ui/Toast.tsx";

void SplashScreen.preventAutoHideAsync();

export default function RootLayout() {
  // Loaded at runtime rather than embedded, so every platform, the web included, loads them the same way.
  const [loaded, error] = useFonts({
    "Inter-Regular": interRegular,
    "Inter-Medium": interMedium,
    "Inter-SemiBold": interSemiBold,
    "Inter-Bold": interBold,
    "YoungSerif-Regular": youngSerif,
  });
  const ready = loaded || error !== null;
  useEffect(() => {
    if (ready) void SplashScreen.hideAsync();
  }, [ready]);
  if (!ready) return null;
  return (
    <DataProvider>
      <ToastProvider>
        <StatusBar style="light" />
        <ShimmerDriver />
        <SessionGate>
          <Stack
            screenOptions={{
              headerShown: false,
              contentStyle: { backgroundColor: color.bg2 },
              animation: "default",
            }}
          />
        </SessionGate>
      </ToastProvider>
    </DataProvider>
  );
}
