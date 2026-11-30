import { z } from "zod";

import { NOTIFICATION_CATEGORIES, type NotificationCategory } from "../notifications.ts";

/**
 * Hosts of the browsers' push services: Chromium browsers (FCM), Firefox
 * (autopush), Edge on Windows (WNS) and Safari (Apple). A subscription
 * elsewhere is refused, so the API never POSTs to an address a client chose.
 */
const WEB_PUSH_HOSTS = ["fcm.googleapis.com", "updates.push.services.mozilla.com"] as const;
const WEB_PUSH_HOST_SUFFIXES = [".notify.windows.com", ".push.apple.com"] as const;

/** Whether `endpoint` is an https URL on a known browser push service, on the default port. */
export function isWebPushEndpoint(endpoint: string): boolean {
  let url: URL;
  try {
    url = new URL(endpoint);
  } catch {
    return false;
  }
  if (url.protocol !== "https:" || url.port !== "" || url.username !== "" || url.password !== "") {
    return false;
  }
  const host = url.hostname;
  return (
    (WEB_PUSH_HOSTS as readonly string[]).includes(host) ||
    WEB_PUSH_HOST_SUFFIXES.some((suffix) => host.endsWith(suffix))
  );
}

/** A base64url value, as browsers give a push subscription's keys. */
const base64Url = (max: number) =>
  z
    .string()
    .min(1)
    .max(max)
    .regex(/^[A-Za-z0-9_-]+=*$/, "must be base64url");

const fcmDevice = z.object({
  platform: z.enum(["ios", "android"]),
  token: z
    .string()
    .min(1)
    .max(4096)
    .regex(/^\S+$/, "must not contain spaces")
    .describe("The FCM registration token (iOS devices register through FCM too)"),
});

const webDevice = z.object({
  platform: z.literal("web"),
  subscription: z
    .object({
      endpoint: z
        .url({ protocol: /^https$/ })
        .max(2048)
        .refine(isWebPushEndpoint, "must be on a browser push service")
        .describe(
          "On a browser push service: fcm.googleapis.com, updates.push.services.mozilla.com, *.notify.windows.com or *.push.apple.com",
        ),
      keys: z.object({ p256dh: base64Url(256), auth: base64Url(64) }),
    })
    .describe("The browser's PushSubscription, as `subscription.toJSON()` gives it"),
});

/** `POST /me/devices` body: an FCM token from iOS or Android, or a browser's push subscription. */
export const deviceRegistrationBodySchema = z.discriminatedUnion("platform", [
  fcmDevice,
  webDevice,
]);
export type DeviceRegistrationBody = z.input<typeof deviceRegistrationBodySchema>;

/** `POST /me/devices` (200 when known, 201 when new). */
export const deviceSchema = z
  .object({
    id: z.uuid(),
    platform: z.enum(["ios", "android", "web"]),
    createdAt: z.iso.datetime(),
  })
  .meta({ id: "Device" });
export type Device = z.infer<typeof deviceSchema>;

/** `GET` and `PATCH /me/notification-preferences`: every switch. */
export const notificationPreferencesSchema = z
  .object(
    Object.fromEntries(NOTIFICATION_CATEGORIES.map((name) => [name, z.boolean()])) as Record<
      NotificationCategory,
      z.ZodBoolean
    >,
  )
  .describe(
    "Hosts: bookingRequests (new requests and bookings, cancellations), guestArrivals, sessionUpdates (started; ended, with the amount billed and earned), chargerAlerts (offline, fault). Drivers: bookingUpdates (approved, declined, expired, cancelled) and chargingUpdates (started, stopped, failed to start).",
  )
  .meta({ id: "NotificationPreferences" });

/** `PATCH /me/notification-preferences` body: only the switches to change. */
export const notificationPreferencesPatchSchema = notificationPreferencesSchema
  .partial()
  .strict()
  .refine((patch) => Object.keys(patch).length > 0, "send at least one switch");
export type NotificationPreferencesPatch = z.input<typeof notificationPreferencesPatchSchema>;
