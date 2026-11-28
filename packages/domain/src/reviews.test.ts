import { describe, expect, it } from "vitest";

import {
  containsLink,
  containsPhoneNumber,
  firstNameOf,
  MIN_REVIEWS_FOR_AVERAGE,
  REVIEW_COMMENT_MAX_LENGTH,
  REVIEW_WINDOW_DAYS,
  reviewableStatuses,
  reviewEligibility,
  reviewerSideOf,
  reviewInputSchema,
  reviewWindowClosesAt,
  summarizeRating,
} from "./reviews.ts";
import type { BookingStatus } from "./status.ts";

const DAY = 24 * 60 * 60 * 1000;
const slotEnd = new Date("2027-01-13T07:00:00Z");

describe("review window", () => {
  it("closes 14 days after the slot ends", () => {
    expect(REVIEW_WINDOW_DAYS).toBe(14);
    expect(reviewWindowClosesAt(slotEnd)).toEqual(new Date("2027-01-27T07:00:00Z"));
  });
});

describe("reviewerSideOf", () => {
  const booking = { driverId: "driver-1", hostUserId: "host-1" };

  it("finds the caller's side, or none for a stranger", () => {
    expect(reviewerSideOf(booking, "driver-1")).toBe("driver");
    expect(reviewerSideOf(booking, "host-1")).toBe("host");
    expect(reviewerSideOf(booking, "someone-else")).toBeUndefined();
  });
});

describe("reviewEligibility", () => {
  const open = (side: "driver" | "host", status: BookingStatus, now = slotEnd) =>
    reviewEligibility({ side, status, slotEnd, now, alreadyReviewed: false });

  it("lets either side review a completed booking", () => {
    expect(open("driver", "completed")).toBe("open");
    expect(open("host", "completed")).toBe("open");
  });

  it("lets only the host review a no-show", () => {
    expect(open("host", "no_show")).toBe("open");
    expect(open("driver", "no_show")).toBe("not-reviewable");
  });

  it("never allows a review of a cancelled booking", () => {
    expect(open("driver", "cancelled")).toBe("not-reviewable");
    expect(open("host", "cancelled")).toBe("not-reviewable");
  });

  it("waits until the booking has finished", () => {
    for (const status of ["requested", "confirmed", "arrived", "active"] as const) {
      expect(open("driver", status)).toBe("not-finished");
      expect(open("host", status)).toBe("not-finished");
    }
  });

  it("closes the window 14 days after the slot, to the millisecond", () => {
    const closes = reviewWindowClosesAt(slotEnd).getTime();
    expect(open("driver", "completed", new Date(closes - 1))).toBe("open");
    expect(open("driver", "completed", new Date(closes))).toBe("window-closed");
    expect(open("host", "no_show", new Date(closes + DAY))).toBe("window-closed");
  });

  it("allows one review per side", () => {
    expect(
      reviewEligibility({
        side: "host",
        status: "completed",
        slotEnd,
        now: slotEnd,
        alreadyReviewed: true,
      }),
    ).toBe("already-reviewed");
  });

  it("lists the statuses each side may review", () => {
    expect(reviewableStatuses("driver")).toEqual(["completed"]);
    expect(reviewableStatuses("host")).toEqual(["completed", "no_show"]);
  });
});

describe("summarizeRating", () => {
  it('shows "New", not an average, below three reviews', () => {
    expect(MIN_REVIEWS_FOR_AVERAGE).toBe(3);
    expect(summarizeRating(null, 0)).toEqual({ rating: null, reviewCount: 0, isNew: true });
    expect(summarizeRating(5, 1)).toEqual({ rating: null, reviewCount: 1, isNew: true });
    expect(summarizeRating(4.5, 2)).toEqual({ rating: null, reviewCount: 2, isNew: true });
  });

  it("shows the average to one decimal place from three reviews", () => {
    expect(summarizeRating(14 / 3, 3)).toEqual({ rating: 4.7, reviewCount: 3, isNew: false });
    expect(summarizeRating(4.25, 4)).toEqual({ rating: 4.3, reviewCount: 4, isNew: false });
  });
});

describe("review content", () => {
  const parse = (comment: string | undefined, rating: unknown = 4) =>
    reviewInputSchema.safeParse({ rating, ...(comment === undefined ? {} : { comment }) });

  it("takes a rating of 1 to 5 with an optional comment", () => {
    expect(parse(undefined).success).toBe(true);
    expect(parse(undefined, 1).success).toBe(true);
    expect(parse(undefined, 5).success).toBe(true);
    for (const bad of [0, 6, 4.5, "5", null]) expect(parse(undefined, bad).success).toBe(false);
  });

  it("trims the comment and allows at most 500 characters after trimming", () => {
    const result = parse("  Cable reached easily.  ");
    expect(result.success && result.data.comment).toBe("Cable reached easily.");
    expect(parse(`  ${"a".repeat(REVIEW_COMMENT_MAX_LENGTH)}  `).success).toBe(true);
    expect(parse("a".repeat(REVIEW_COMMENT_MAX_LENGTH + 1)).success).toBe(false);
  });

  it("refuses links", () => {
    for (const text of [
      "See https://example.com for more",
      "book me at www.example.org",
      "find me on example.ie",
      "mail dev@example.com",
    ]) {
      expect(containsLink(text), text).toBe(true);
      expect(parse(text).success, text).toBe(false);
    }
  });

  it("refuses phone numbers in the usual formats", () => {
    for (const text of [
      "Text me on 087 123 4567",
      "call +353 87 123 4567",
      "ring (01) 234-5678",
      "07700900123",
      "+44 7700 900123 any time",
    ]) {
      expect(containsPhoneNumber(text), text).toBe(true);
      expect(parse(text).success, text).toBe(false);
    }
  });

  it("allows ordinary text with numbers, times and decimals", () => {
    for (const text of [
      "Charged 22.5 kWh between 22:00 and 07:00, 5 stars!",
      "Great host, e.g. left the gate open. Spot 12 of 40.",
      "Car was there at 2am, 7.4 kW the whole night.",
    ]) {
      expect(containsLink(text), text).toBe(false);
      expect(containsPhoneNumber(text), text).toBe(false);
      expect(parse(text).success, text).toBe(true);
    }
  });
});

describe("firstNameOf", () => {
  it("keeps only the first word of a name", () => {
    expect(firstNameOf("  Aoife   Murphy ")).toBe("Aoife");
    expect(firstNameOf("")).toBe("");
  });
});
