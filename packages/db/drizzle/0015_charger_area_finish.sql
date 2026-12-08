CREATE TYPE "public"."charger_finish" AS ENUM('white', 'black');--> statement-breakpoint
ALTER TABLE "chargers" ADD COLUMN "area" text;--> statement-breakpoint
ALTER TABLE "chargers" ADD COLUMN "finish" charger_finish;--> statement-breakpoint
ALTER TABLE "chargers" ADD CONSTRAINT "chargers_area_length" CHECK (char_length("chargers"."area") between 1 and 40);