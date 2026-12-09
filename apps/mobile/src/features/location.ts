import type { NdClient } from "../data/client.ts";

export interface LatLng {
  readonly lat: number;
  readonly lng: number;
}

/**
 * Where the app looks for chargers before it knows where the device is: a
 * spot in Ranelagh, Dublin 6 (the demo data's centre). The demo person always
 * stands here.
 */
export const DEFAULT_CENTRE: LatLng = { lat: 53.3256, lng: -6.2569 };

/**
 * Where the driver is looking for a charger. It starts at the default centre
 * and moves to the device's position once the app has found it. Every screen
 * reads the same spot, so the homes, the map and the walking times agree.
 */
let centre: LatLng = DEFAULT_CENTRE;
const listeners = new Set<() => void>();

function setCentre(next: LatLng): void {
  if (next.lat === centre.lat && next.lng === centre.lng) return;
  centre = next;
  for (const listener of listeners) listener();
}

/** The spot to search around, as it is now. */
export function searchCentre(): LatLng {
  return centre;
}

/** Calls `listener` whenever the search centre moves. */
export function onSearchCentre(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** Why the device's position could not be read. Its message is written to be shown. */
export class LocationError extends Error {
  readonly reason: "denied" | "unavailable";

  constructor(reason: "denied" | "unavailable") {
    super(
      reason === "denied"
        ? "NightDock isn't allowed to use your location. Turn it on in Settings to see chargers near you."
        : "Couldn't find where you are. Check that Location Services is on, then try again.",
    );
    this.name = "LocationError";
    this.reason = reason;
  }
}

/**
 * The device's position. With `ask`, the phone asks the person for permission
 * if it has not yet; without it, the position is read only when permission
 * was already given, and nothing is shown. The mock's demo person stands at
 * the default centre. The location module is loaded only on the API, so the
 * mock never needs it.
 */
export async function deviceLocation(
  client: Pick<NdClient, "kind">,
  { ask }: { readonly ask: boolean } = { ask: true },
): Promise<LatLng> {
  if (client.kind === "mock") return DEFAULT_CENTRE;
  const Location = await import("expo-location");
  const permission = ask
    ? await Location.requestForegroundPermissionsAsync()
    : await Location.getForegroundPermissionsAsync();
  if (!permission.granted) throw new LocationError("denied");
  try {
    // A recent fix is enough to choose a neighbourhood, and it answers at once.
    const position =
      (await Location.getLastKnownPositionAsync({ maxAge: 5 * 60_000 })) ??
      (await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced }));
    const found = { lat: position.coords.latitude, lng: position.coords.longitude };
    setCentre(found);
    return found;
  } catch {
    throw new LocationError("unavailable");
  }
}
