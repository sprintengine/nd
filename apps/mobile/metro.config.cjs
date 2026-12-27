// @ts-check
const { getDefaultConfig } = require("expo/metro-config");

const config = getDefaultConfig(__dirname);

// Workspace packages (@nd/design, @nd/domain) export their TypeScript source under the
// "@nd/source" condition; Metro bundles it directly, so nothing needs building.
config.resolver.unstable_conditionNames = [
  "@nd/source",
  ...(config.resolver.unstable_conditionNames ?? []),
];

module.exports = config;
