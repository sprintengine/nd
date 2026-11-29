CREATE TYPE "public"."review_report_reason" AS ENUM('offensive', 'personal_information', 'not_about_this_booking', 'spam', 'other');--> statement-breakpoint
CREATE TYPE "public"."review_side" AS ENUM('driver', 'host');--> statement-breakpoint
CREATE TABLE "review_reports" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"review_id" uuid NOT NULL,
	"reporter_id" text NOT NULL,
	"reason" "review_report_reason" NOT NULL,
	"details" text,
	"resolved_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "review_reports_review_reporter_unique" UNIQUE("review_id","reporter_id")
);
--> statement-breakpoint
DROP INDEX "reviews_reviewee_id_idx";--> statement-breakpoint
ALTER TABLE "reviews" ADD COLUMN "reviewer_side" "review_side";--> statement-breakpoint
ALTER TABLE "reviews" ADD COLUMN "visible_at" timestamp with time zone;--> statement-breakpoint
-- Hand edit: fill the new columns before they become NOT NULL. A review is the
-- driver's when its author drove the booking. Reviews written so far were shown
-- as soon as they were written, so they stay visible from then.
UPDATE "reviews" SET "reviewer_side" = CASE WHEN "reviews"."reviewer_id" = "bookings"."driver_id" THEN 'driver'::"review_side" ELSE 'host'::"review_side" END, "visible_at" = "reviews"."created_at" FROM "bookings" WHERE "bookings"."id" = "reviews"."booking_id";--> statement-breakpoint
ALTER TABLE "reviews" ALTER COLUMN "reviewer_side" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "reviews" ALTER COLUMN "visible_at" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "review_reports" ADD CONSTRAINT "review_reports_review_id_reviews_id_fk" FOREIGN KEY ("review_id") REFERENCES "public"."reviews"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "review_reports" ADD CONSTRAINT "review_reports_reporter_id_users_id_fk" FOREIGN KEY ("reporter_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "review_reports_unresolved_idx" ON "review_reports" USING btree ("created_at") WHERE "review_reports"."resolved_at" is null;--> statement-breakpoint
CREATE INDEX "reviews_reviewee_visible_idx" ON "reviews" USING btree ("reviewee_id","reviewer_side","visible_at");--> statement-breakpoint
ALTER TABLE "reviews" ADD CONSTRAINT "reviews_booking_side_unique" UNIQUE("booking_id","reviewer_side");--> statement-breakpoint
-- Hand edit: reviews are immutable once written. The only changes allowed are
-- revealing one sooner (the other side reviewed too) and removing its comment
-- (its author's account was deleted, or the person it is about). Support may
-- still delete a review; its reports go with it.
CREATE FUNCTION "reviews_reject_change"() RETURNS trigger
  LANGUAGE plpgsql
  SET search_path = pg_catalog
AS $$
BEGIN
  IF NEW.id IS DISTINCT FROM OLD.id
    OR NEW.booking_id IS DISTINCT FROM OLD.booking_id
    OR NEW.reviewer_id IS DISTINCT FROM OLD.reviewer_id
    OR NEW.reviewee_id IS DISTINCT FROM OLD.reviewee_id
    OR NEW.reviewer_side IS DISTINCT FROM OLD.reviewer_side
    OR NEW.rating IS DISTINCT FROM OLD.rating
    OR NEW.created_at IS DISTINCT FROM OLD.created_at
    OR (NEW.comment IS NOT NULL AND NEW.comment IS DISTINCT FROM OLD.comment)
    OR NEW.visible_at > OLD.visible_at
  THEN
    RAISE EXCEPTION 'reviews are immutable once written'
      USING ERRCODE = 'insufficient_privilege',
            HINT = 'Only revealing a review sooner or removing its comment is allowed.';
  END IF;
  RETURN NEW;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER "reviews_immutable"
  BEFORE UPDATE ON "reviews"
  FOR EACH ROW EXECUTE FUNCTION "reviews_reject_change"();
