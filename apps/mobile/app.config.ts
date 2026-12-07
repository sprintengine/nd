import type { ConfigContext, ExpoConfig } from "expo/config";

// Personal signing values never live in the repository: pass them in the
// environment when building (see README.md). The bundle id must be unique to
// the Apple team that signs the build, so it can be overridden too.
// React Native's globals type process.env loosely; read it as plain strings.
const env = process.env as Partial<Record<string, string>>;
const teamId = env.ND_IOS_TEAM_ID;
const bundleIdentifier = env.ND_IOS_BUNDLE_ID ?? "dev.nightdock.app";
// Google Maps on Android needs an API key in the build. Without one the app
// shows a plain map instead of blank tiles (src/ui/Maps.tsx).
const androidMapsKey = env.ND_ANDROID_MAPS_KEY === "" ? undefined : env.ND_ANDROID_MAPS_KEY;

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
  backgroundColor: "#141517",
  icon: "./assets/images/icon.png",
  ios: {
    bundleIdentifier,
    supportsTablet: false,
    ...(teamId === undefined ? {} : { appleTeamId: teamId }),
    infoPlist: { ITSAppUsesNonExemptEncryption: false },
  },
  android: {
    package: bundleIdentifier.replaceAll("-", "_"),
    adaptiveIcon: {
      foregroundImage: "./assets/images/splash-mark.png",
      backgroundColor: "#0b0c0e",
    },
    ...(androidMapsKey === undefined ? {} : { config: { googleMaps: { apiKey: androidMapsKey } } }),
  },
  web: { bundler: "metro", output: "single", backgroundColor: "#141517" },
  // Tells the app whether this build has a Google Maps key, never the key itself.
  extra: { ...config.extra, googleMaps: androidMapsKey !== undefined },
  plugins: [
    "expo-router",
    [
      "expo-splash-screen",
      { image: "./assets/images/splash-mark.png", imageWidth: 96, backgroundColor: "#0b0c0e" },
    ],
  ],
});
