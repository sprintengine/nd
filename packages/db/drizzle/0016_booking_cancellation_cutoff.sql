ALTER TABLE "bookings" ADD COLUMN "cancellation_cutoff_minutes" smallint DEFAULT 120 NOT NULL;--> statement-breakpoint
-- Existing bookings take their host's current cutoff, which is the best record there is of what the driver was shown.
UPDATE "bookings" SET "cancellation_cutoff_minutes" = "hosts"."cancellation_cutoff_minutes" FROM "chargers", "hosts" WHERE "chargers"."id" = "bookings"."charger_id" AND "hosts"."id" = "chargers"."host_id";--> statement-breakpoint
ALTER TABLE "bookings" ADD CONSTRAINT "bookings_cancellation_cutoff_range" CHECK ("bookings"."cancellation_cutoff_minutes" between 0 and 1440);
