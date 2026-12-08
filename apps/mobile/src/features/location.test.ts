import { describe, expect, it } from "vitest";

import { deviceLocation, SEARCH_CENTRE } from "./location.ts";

describe("deviceLocation", () => {
  it("puts the mock's demo person at the search centre", async () => {
    await expect(deviceLocation({ kind: "mock" })).resolves.toEqual(SEARCH_CENTRE);
  });

  it("fails plainly on the API until a later stage asks the device", async () => {
    await expect(deviceLocation({ kind: "api" })).rejects.toMatchObject({
      kind: "not-available-yet",
      code: "not-available-yet:device-location",
    });
  });
});
