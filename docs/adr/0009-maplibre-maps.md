# 0009. Maps: MapLibre with open vector tiles on every platform

- Status: Accepted
- Date: 2026-12-07
- Supersedes: [0008](0008-one-expo-app.md) in part (the map in "Native where it matters"). The rest of 0008 stands.

## Context

[ADR 0008](0008-one-expo-app.md) chose Apple Maps on iOS through react-native-maps. On Android the same library draws Google Maps, which needs an API key in every build and is billed by use once past a free allowance. The app also builds for the web as a way to check its screens without a phone, and there react-native-maps draws nothing, so the screen that matters most for a driver could not be checked there at all.

The map in the design is quiet: a dark street plan in the app's own colours, with each charger as a black price label at an approximate position. It needs no traffic, transit, businesses or satellite imagery.

## Decision

- **MapLibre on iOS, Android and the web.** The phones use MapLibre Native through `@maplibre/maplibre-react-native` and its Expo config plugin. The web build uses MapLibre GL JS. Both are open source (BSD) and take no key and no fee.
- **Our own style, shipped in the app.** One style document (`apps/mobile/src/ui/map/style.json`) draws the map in the app's tokens on every platform. It has no points of interest, and its labels use Noto Sans glyphs from the tile host.
- **Open vector tiles, behind one setting.** The tiles are OpenStreetMap data in the OpenMapTiles schema. They come from OpenFreeMap's public servers for now. `EXPO_PUBLIC_ND_MAP_TILES` names the tile host when the app is built, so a host of our own replaces it without a code change.
- **The licences' credit on every map.** OpenStreetMap's data (ODbL) and the OpenMapTiles schema (CC BY) must be credited where the map is shown. Each map carries a small grey credit that links to OpenStreetMap's copyright page. (Until the redesign of December 2026, a map too small to hold it showed the credit beside it. No map is that small now.)

## Consequences

- No Google key, no billing account and no fee for the map, on any platform.
- One renderer and one style mean that the map looks the same on iOS, Android and the web, and a screenshot of the web build shows the real map. The screens with a map can now be checked in a browser.
- Every map that the app draws asks the tile host for the tiles of the area on screen, so the host sees the device's IP address and the area that it looks at. That matters most on the booking screen. There the exact map shows the street of a host's home at close zoom, so the tile host can tie the driver's IP address to the home address of the charger that they booked.
- Hosting the tiles and fonts ourselves is therefore required before launch, not optional. A free public tile service also promises nothing about uptime or capacity. We point `EXPO_PUBLIC_ND_MAP_TILES` at our own host, which keeps those requests within our own service. OpenFreeMap's own server software is open source and serves the same layout, so it is the simplest way to do that. Until then a tile outage leaves the map a plain dark surface with the price labels still in place, and nothing else breaks.
- The app no longer runs in Expo Go, which does not include MapLibre's native module. Development builds were already the way to run it on a phone.
- MapLibre Native adds its own native library to each app, so the download grows. The growth has not been measured yet.
- The look is ours to maintain. A change to the tile schema, or a new kind of feature in the data, may need a change to the style.
