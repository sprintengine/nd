ALTER TYPE "public"."payment_status" ADD VALUE 'unpaid';--> statement-breakpoint
ALTER TABLE "payments" ALTER COLUMN "capture_method" SET DEFAULT 'manual';--> statement-breakpoint
ALTER TABLE "payments" ADD COLUMN "hold_action" text;--> statement-breakpoint
ALTER TABLE "payments" ADD COLUMN "hold_expires_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "payments" ADD CONSTRAINT "payments_hold_action" CHECK ("payments"."hold_action" in ('capture', 'release'));