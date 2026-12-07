// @ts-check

// pnpm resolves a package's optional peers from the rest of the workspace, so
// optional peers meant for an app's client code were resolved from the mobile
// app and pulled Expo, React Native and React into the API's production
// install, and so into its image. The API never uses that client code:
//
// - better-auth lists React as an optional peer for its client hooks.
// - @better-auth/expo lists Expo's modules as optional peers for its client;
//   the API uses only its server plugin, which needs nothing from Expo.
//
// Dropping those peers here keeps them out of the API. The mobile app depends
// on each of them directly, so its own code still finds them. An override set
// to "-" does not do this: on a peer it only widens the range.
const DROPPED_PEERS = {
  "better-auth": ["react", "react-dom"],
  "@better-auth/expo": [
    "expo-constants",
    "expo-linking",
    "expo-network",
    "expo-secure-store",
    "expo-web-browser",
  ],
};

/**
 * @param {{ name?: string, peerDependencies?: Record<string, string>, peerDependenciesMeta?: Record<string, unknown> }} pkg
 */
function readPackage(pkg) {
  const dropped = DROPPED_PEERS[/** @type {keyof typeof DROPPED_PEERS} */ (pkg.name ?? "")];
  for (const name of dropped ?? []) {
    delete pkg.peerDependencies?.[name];
    delete pkg.peerDependenciesMeta?.[name];
  }
  return pkg;
}

module.exports = { hooks: { readPackage } };
