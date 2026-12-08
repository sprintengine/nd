import { describe, expect, it } from "vitest";

import { scriptedDb } from "../../test/fake-db.ts";
import { hostRatingCounts } from "./listing.ts";

const NOW = new Date("2027-01-12T12:00:00.000Z");

describe("hostRatingCounts", () => {
  it("counts the host's visible reviews from drivers by star, 5 first", async () => {
    // Rows are [rating, count], as drizzle reads them; stars with no review are missing.
    const { db, queries } = scriptedDb([
      [
        [5, 9],
        [4, 2],
        [1, 1],
      ],
    ]);
    await expect(hostRatingCounts(db, "user-aoife", NOW)).resolves.toEqual([9, 2, 0, 0, 1]);
    expect(queries[0]?.text).toMatch(/group by "reviews"\."rating"/);
    expect(queries[0]?.params).toEqual(["user-aoife", "driver", NOW.toISOString()]);
  });

  it("is all zeros for a host with no visible reviews", async () => {
    const { db } = scriptedDb();
    await expect(hostRatingCounts(db, "user-new", NOW)).resolves.toEqual([0, 0, 0, 0, 0]);
  });
});
