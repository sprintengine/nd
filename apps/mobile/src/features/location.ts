import { ApiError } from "../data/api/errors.ts";
import type { NdClient } from "../data/client.ts";

/**
 * Where the driver is looking for a charger. For now this is a fixed spot in
 * Ranelagh, Dublin 6 (the demo data's centre), on the mock and on the API
 * alike. A later stage asks for the device's location (expo-location) or a
 * place the driver searched for.
 */
export const SEARCH_CENTRE = { lat: 53.3256, lng: -6.2569 } as const;

/**
 * The device's position. The mock's demo person stands at the search centre.
 * On the API this is a seam for the stage that adds location: it fails
 * plainly rather than pretend to know where the device is.
 */
export function deviceLocation(client: Pick<NdClient, "kind">): Promise<{
  lat: number;
  lng: number;
}> {
  return client.kind === "mock"
    ? Promise.resolve(SEARCH_CENTRE)
    : Promise.reject(ApiError.notAvailableYet("device-location"));
}
