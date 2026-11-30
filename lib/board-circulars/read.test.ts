// Reading the person's board circulars (./read.ts), against the stand-in
// database: which reading is shown, and that a school whose own board is not
// CBSE shows none.
import { describe, expect, it } from "vitest";
import { createMockSupabase } from "@/lib/test-utils/supabase-mock";
import { readBoardCirculars, readSchoolBoardCirculars } from "./read";

const reading = (summary: string, actBy: string, readAt: string) => ({
  summary,
  action: "by_date",
  act_by: actBy,
  stages: [],
  every_class: true,
  about_assessment: false,
  read_at: readAt,
});
const ROW = {
  id: "c1",
  board: "cbse",
  title: "Board exam fees",
  published_on: "2026-12-01",
  found_at: "2026-12-01T00:10:00Z",
  file_path: "cbse/c1.pdf",
  board_circular_readings: [
    reading("Board exam fees.\nPay by 30 November.", "2026-11-30", "2026-12-01T00:40:00Z"),
    reading("Board exam fees.\nPay by 15 December.", "2026-12-15", "2026-12-02T00:40:00Z"),
  ],
};
type Db = Parameters<typeof readBoardCirculars>[0];

describe("the person's board circulars", () => {
  it("shows a circular's newest reading, so a correction replaces the first", async () => {
    const db = createMockSupabase({ responses: { "board_circulars.select": { data: [ROW], error: null } } as never });
    const [c] = await readBoardCirculars(db as unknown as Db);
    expect(c!.reading).toMatchObject({ actBy: "2026-12-15", summary: "Board exam fees.\nPay by 15 December.", readAt: "2026-12-02T00:40:00Z" });
    // ...while the first reading's time is kept, for when it first reached the person.
    expect(c!.firstReadAt).toBe("2026-12-01T00:40:00Z");
  });

  it("gives no circulars at a school whose own board is not CBSE, though the person follows CBSE through another school", async () => {
    const icse = createMockSupabase({
      responses: { "schools.select": { data: { board: "ICSE" }, error: null }, "board_circulars.select": { data: [ROW], error: null } } as never,
    });
    expect(await readSchoolBoardCirculars(icse as unknown as Db, "school-b")).toEqual([]);
    expect(icse.calls.some((c) => c.table === "board_circulars")).toBe(false);
    const cbse = createMockSupabase({
      responses: { "schools.select": { data: { board: "CBSE" }, error: null }, "board_circulars.select": { data: [ROW], error: null } } as never,
    });
    expect((await readSchoolBoardCirculars(cbse as unknown as Db, "school-a")).map((c) => c.id)).toEqual(["c1"]);
  });
});
