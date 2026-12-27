import type { ConfigContext, ExpoConfig } from "expo/config";

// Personal signing values never live in the repository: pass them in the
// environment when building (see README.md). The bundle id must be unique to
// the Apple team that signs the build, so it can be overridden too.
// React Native's globals type process.env loosely; read it as plain strings.
const env = process.env as Partial<Record<string, string>>;
const teamId = env.ND_IOS_TEAM_ID;
const bundleIdentifier = env.ND_IOS_BUNDLE_ID ?? "dev.nightdock.app";

export default ({ config }: ConfigContext): ExpoConfig => ({
  ...config,
  name: "NightDock",
  slug: "nightdock",
  scheme: "nightdock",
  version: "0.1.0",
  // The web build is a development and verification tool, not a product (README.md).
  platforms: ["ios", "android", "web"],
  orientation: "portrait",
  // No over-the-air updates: every change ships as a build.
  updates: { enabled: false },
  userInterfaceStyle: "dark",
  backgroundColor: "#0e0f11",
  icon: "./assets/images/icon.png",
  ios: {
    bundleIdentifier,
    supportsTablet: false,
    ...(teamId === undefined ? {} : { appleTeamId: teamId }),
    infoPlist: {
      ITSAppUsesNonExemptEncryption: false,
      // Lets the sign-in page ask whether Mail is there to open.
      LSApplicationQueriesSchemes: ["message"],
    },
  },
  android: {
    package: bundleIdentifier.replaceAll("-", "_"),
    adaptiveIcon: {
      foregroundImage: "./assets/images/splash-mark.png",
      backgroundColor: "#0b0c0e",
    },
  },
  web: { bundler: "metro", output: "single", backgroundColor: "#0e0f11" },
  plugins: [
    "expo-router",
    // MapLibre's native map: wires its pod into the Podfile on iOS.
    "@maplibre/maplibre-react-native",
    // The device's position, asked for on the map and when a host places their charger.
    [
      "expo-location",
      {
        locationWhenInUsePermission:
          "NightDock uses your location to show chargers near you, and to put your own charger on the map.",
      },
    ],
    [
      "expo-splash-screen",
      { image: "./assets/images/splash-mark.png", imageWidth: 96, backgroundColor: "#0b0c0e" },
    ],
  ],
});
