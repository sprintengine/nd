import { describe, expect, it } from "vitest";

import { scriptedDb } from "../../test/fake-db.ts";
import { updateChargerLooks } from "./hosts.ts";

const CHARGER_ID = "22222222-2222-4222-8222-222222222222";

describe("updateChargerLooks", () => {
  it("sets only what it is given", async () => {
    const { db, queries } = scriptedDb();
    await updateChargerLooks(db, CHARGER_ID, { area: "Ranelagh" });
    expect(queries[0]?.text).toMatch(/^update "chargers" set "area" = \$1, "updated_at" = \$2/);
    expect(queries[0]?.text).not.toContain('"finish"');
    expect(queries[0]?.params).toContain(CHARGER_ID);
  });
});
