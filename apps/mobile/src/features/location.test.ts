import { beforeEach, describe, expect, it, vi } from "vitest";

import { DEFAULT_CENTRE, deviceLocation, LocationError, searchCentre } from "./location.ts";

const location = vi.hoisted(() => ({
  Accuracy: { Balanced: 3 },
  requestForegroundPermissionsAsync: vi.fn(),
  getForegroundPermissionsAsync: vi.fn(),
  getLastKnownPositionAsync: vi.fn(),
  getCurrentPositionAsync: vi.fn(),
}));
vi.mock("expo-location", () => location);

const at = (latitude: number, longitude: number) => ({ coords: { latitude, longitude } });

describe("deviceLocation", () => {
  beforeEach(() => {
    vi.resetAllMocks();
  });

  it("puts the mock's demo person at the default centre, and never asks the phone", async () => {
    await expect(deviceLocation({ kind: "mock" })).resolves.toEqual(DEFAULT_CENTRE);
    expect(location.requestForegroundPermissionsAsync).not.toHaveBeenCalled();
  });

  it("asks for permission on the API, and moves the search to where the device is", async () => {
    location.requestForegroundPermissionsAsync.mockResolvedValue({ granted: true });
    location.getLastKnownPositionAsync.mockResolvedValue(null);
    location.getCurrentPositionAsync.mockResolvedValue(at(51.5, -0.12));
    await expect(deviceLocation({ kind: "api" })).resolves.toEqual({ lat: 51.5, lng: -0.12 });
    expect(searchCentre()).toEqual({ lat: 51.5, lng: -0.12 });
  });

  it("uses a recent fix without waiting for a new one", async () => {
    location.requestForegroundPermissionsAsync.mockResolvedValue({ granted: true });
    location.getLastKnownPositionAsync.mockResolvedValue(at(53.35, -6.26));
    await expect(deviceLocation({ kind: "api" })).resolves.toEqual({ lat: 53.35, lng: -6.26 });
    expect(location.getCurrentPositionAsync).not.toHaveBeenCalled();
  });

  it("does not ask when told not to, and says so when permission was never given", async () => {
    location.getForegroundPermissionsAsync.mockResolvedValue({ granted: false });
    const failure = deviceLocation({ kind: "api" }, { ask: false });
    await expect(failure).rejects.toBeInstanceOf(LocationError);
    await expect(failure).rejects.toMatchObject({ reason: "denied" });
    expect(location.requestForegroundPermissionsAsync).not.toHaveBeenCalled();
  });

  it("says that the position could not be found when the phone has none", async () => {
    location.requestForegroundPermissionsAsync.mockResolvedValue({ granted: true });
    location.getLastKnownPositionAsync.mockResolvedValue(null);
    location.getCurrentPositionAsync.mockRejectedValue(new Error("no fix"));
    await expect(deviceLocation({ kind: "api" })).rejects.toMatchObject({ reason: "unavailable" });
  });
});
