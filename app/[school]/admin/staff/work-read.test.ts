import { describe, expect, it } from "vitest";
import { createMockSupabase } from "@/lib/test-utils/supabase-mock";
import { doesLine, readStaffWork, type StaffWork, type TeachingItem } from "./work-read";

/**
 * The one line of what a person does, on the Staff list and their own page
 * (#400): Sections in the school's order of Classes, as the teacher's home page
 * reads them, and nothing from a group the admin has closed.
 */
const words = {
  teaches: (what: string) => `Teaches ${what}`,
  classTeacherOf: (section: string) => `Class teacher of ${section}`,
};

function teaching(id: string, sections: [string, number][], extra: Partial<TeachingItem> = {}): TeachingItem {
  return {
    id,
    groupId: `g-${id}`,
    subject: "Mathematics",
    sections: sections.map(([label]) => label).join(" and "),
    sectionList: sections.map(([label, place]) => ({ label, place })),
    groupName: null,
    closedOn: null,
    from: "2026-06-01",
    to: null,
    ...extra,
  };
}

describe("The Staff line of what a teacher does", () => {
  const today = "2026-10-27";

  it("lists Mrs Rao's Sections 4-A then 8-A although 8-A was given to her later", () => {
    const work: StaffWork = {
      teaching: [teaching("new", [["8-A", 14]], { from: "2026-10-01" }), teaching("old", [["4-A", 6]])],
      duties: [],
    };
    expect(doesLine(work, words, today)).toBe("Teaches Mathematics to 4-A and 8-A");
  });

  it("leaves out a group the admin closed, even when its teacher's last day is later", () => {
    const work: StaffWork = {
      teaching: [teaching("open", [["4-A", 6]]), teaching("closed", [["5-B", 9]], { closedOn: "2026-10-27", to: "2026-10-31" })],
      duties: [],
    };
    expect(doesLine(work, words, today)).toBe("Teaches Mathematics to 4-A");
  });
});

describe("The clubs, houses and teams a teacher is in charge of", () => {
  const duty = (id: string, code: string, student_group_id: string | null) => ({
    id,
    staff_id: "iyer",
    code,
    section_id: null,
    class_level_id: null,
    subject_id: null,
    class_level_ids: null,
    student_group_id,
    valid_from: "2026-04-01",
    valid_to: null,
  });
  const read = (duties: ReturnType<typeof duty>[], groups: { data?: unknown; error?: unknown }) => {
    const supabase = createMockSupabase({
      responses: {
        "teaching_assignments.select": { data: [] },
        // The read goes on until a page comes back empty.
        "responsibility_assignments.select": (chain) => ({ data: chain.some((c) => c.method === "range" && c.args[0] === 0) ? duties : [] }),
        "class_levels.select": { data: [] },
        "subjects.select": { data: [] },
        "student_groups.select": groups,
      },
    });
    return { supabase, work: readStaffWork(supabase as never, "school-1", new Map([["club_in_charge", "Club or activity in-charge"]]), "iyer") };
  };
  const clubs = { data: [{ id: "chess", name: "Chess Club" }, { id: "nature", name: "Nature Club" }] };

  it("names Mr Iyer's two clubs, Chess Club and Nature Club, beside each time in charge", async () => {
    const { supabase, work } = read([duty("1", "club_in_charge", "chess"), duty("2", "club_in_charge", "nature")], clubs);
    expect((await work).get("iyer")!.duties.map((d) => [d.label, d.where, d.studentGroupId])).toEqual([
      ["Club or activity in-charge", "Chess Club", "chess"],
      ["Club or activity in-charge", "Nature Club", "nature"],
    ]);
    expect(supabase.callsFor("student_groups").filter((c) => c.method === "eq").map((c) => c.args)).toEqual([["school_id", "school-1"]]);
  });

  it("says which Football Mr Iyer has, the club or the team, when the school runs both", async () => {
    const both = { data: [{ id: "chess", kind: "club", name: "Chess Club" }, { id: "club", kind: "club", name: "Football" }, { id: "team", kind: "team", name: "Football" }] };
    const { work } = read([duty("1", "club_in_charge", "team"), duty("2", "club_in_charge", "chess")], both);
    expect((await work).get("iyer")!.duties.map((d) => d.where)).toEqual(["Football team", "Chess Club"]);
  });

  it("asks for no club's name when nobody is in charge of one, and a failed read is an error, never a nameless club", async () => {
    const { supabase, work } = read([duty("1", "club_in_charge", null)], clubs);
    expect((await work).get("iyer")!.duties[0]!.where).toBeNull();
    expect(supabase.callsFor("student_groups")).toEqual([]);
    await expect(read([duty("1", "club_in_charge", "chess")], { error: { message: "down" } }).work).rejects.toThrow();
  });
});
