-- Existing bookings take the default of 120 minutes, which is their host's cutoff: before this column, a host could not change theirs from 120.
ALTER TABLE "bookings" ADD COLUMN "cancellation_cutoff_minutes" smallint DEFAULT 120 NOT NULL;--> statement-breakpoint
ALTER TABLE "bookings" ADD CONSTRAINT "bookings_cancellation_cutoff_range" CHECK ("bookings"."cancellation_cutoff_minutes" between 0 and 1440);
