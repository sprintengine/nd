/**
 * Where the driver is looking for a charger. Phase 1 uses a fixed spot in
 * Ranelagh, Dublin 6 (the demo data's centre); phase 2 asks for the device's
 * location (expo-location) or a place the driver searched for.
 */
export const SEARCH_CENTRE = { lat: 53.3256, lng: -6.2569 } as const;
