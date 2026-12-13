import { describe, expect, it } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/database.types";
import { createMockSupabase, type CallRecord } from "@/lib/test-utils/supabase-mock";
import { entersTimetableAt, sectionsIEnterTimetable } from "./access";

// Who enters which week: the database's answer (sections_i_timetable()) is
// asked for every school the person works at, so it is narrowed to this
// school's Sections here. The stand-in database below answers a Sections read
// the way the real one does, by the school and the ids asked for.

const SUNRISE = "aaaaaaaa-0000-4000-8000-000000000001";
const OTHER = "aaaaaaaa-0000-4000-8000-000000000002";
const SECTIONS = [
  { id: "7-A", school_id: SUNRISE },
  { id: "3-A", school_id: SUNRISE },
  { id: "other-school-section", school_id: OTHER },
];

function sectionsAnswer(chain: CallRecord[]) {
  const school = chain.find((c) => c.method === "eq" && c.args[0] === "school_id")?.args[1];
  const ids = chain.find((c) => c.method === "in" && c.args[0] === "id")?.args[1] as string[] | undefined;
  return { data: SECTIONS.filter((s) => (!school || s.school_id === school) && (!ids || ids.includes(s.id))).map((s) => ({ id: s.id })), error: null };
}

function asking(sectionsIHold: string[]) {
  const mock = createMockSupabase({
    user: { id: "t-1" },
    responses: { "rpc.sections_i_timetable": { data: sectionsIHold, error: null }, "sections.select": sectionsAnswer },
  });
  return mock as unknown as SupabaseClient<Database>;
}

describe("sectionsIEnterTimetable", () => {
  it("gives Mr Dev, Timetable in Charge for Class 7 here and a Class at another school, only his Sections at this school", async () => {
    const found = await sectionsIEnterTimetable(asking(["7-A", "other-school-section"]), SUNRISE);
    expect([...found]).toEqual(["7-A"]);
    expect(found.has("3-A")).toBe(false);
  });

  it("gives someone who holds nothing an empty set", async () => {
    expect((await sectionsIEnterTimetable(asking([]), SUNRISE)).size).toBe(0);
  });
});

describe("entersTimetableAt", () => {
  it("is true for Mr Dev at the school where he is Timetable in Charge", async () => {
    expect(await entersTimetableAt(asking(["7-A"]), SUNRISE)).toBe(true);
  });

  it("is false at a school where none of his Sections is, though he holds one at another school", async () => {
    expect(await entersTimetableAt(asking(["other-school-section"]), SUNRISE)).toBe(false);
  });

  it("is false for someone who holds nothing", async () => {
    expect(await entersTimetableAt(asking([]), SUNRISE)).toBe(false);
  });
});
