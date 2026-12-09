import { useEffect, useSyncExternalStore } from "react";

import { useClient } from "../data/DataProvider.tsx";
import { deviceLocation, type LatLng, onSearchCentre, searchCentre } from "./location.ts";

/**
 * The spot to search around. It moves to the device's position when the
 * person has already allowed location; with `ask`, the phone asks them the
 * first time. A refusal is not an error here: the search stays where it was.
 */
export function useSearchCentre({ ask }: { readonly ask: boolean } = { ask: false }): LatLng {
  const client = useClient();
  const at = useSyncExternalStore(onSearchCentre, searchCentre, searchCentre);
  useEffect(() => {
    deviceLocation(client, { ask }).catch(() => undefined);
  }, [client, ask]);
  return at;
}
