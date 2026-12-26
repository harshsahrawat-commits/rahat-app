import { beforeEach, describe, expect, it, vi } from "vitest";
import { createMockSupabase, type MockResponses } from "@/lib/test-utils/supabase-mock";
import type { StaffActor } from "@/lib/school/staff-actor";
import type { MarkGroup } from "../marks/read";

/**
 * The class lists of the remarks flow, with the database mocked: how many
 * open remarks each child has, read a page at a time. A teacher may write
 * several remarks in one subject through the term (Harsh, 5 December 2026,
 * audit F-267), so a Section's open remarks can pass the 1,000 rows one
 * request answers (supabase/config.toml, max_rows); a list that read only
 * the first page would count too few and share fewer than it says.
 */

vi.mock("@/lib/memory/operations", () => ({ aboutChild: vi.fn(async () => []) }));

import { readChildRemarks, readGroupRoster, readSectionRemarkCounts, readSectionRoster, readWritePage } from "./read";
import type { CallRecord } from "@/lib/test-utils/supabase-mock";

const SCHOOL = "aaaaaaaa-0000-4000-8000-000000000001";
const SECTION = "bbbbbbbb-0000-4000-8000-000000000001";
const ENGLISH = "eeeeeeee-0000-4000-8000-000000000001";
const ME = "ssssssss-0000-4000-8000-000000000001";
const AARAV = "c0000000-0000-4000-8000-000000000001";
const DIYA = "c0000000-0000-4000-8000-000000000002";

function actor(responses: MockResponses) {
  const supabase = createMockSupabase({ user: { id: "x" }, responses });
  return {
    actor: { supabase, schoolId: SCHOOL, slug: "sunrise", staffId: ME, role: "teacher", fullName: "Meena Sharma", codes: ["remarks.write"] } as unknown as StaffActor,
    supabase,
  };
}

const places = {
  "enrollments.select": { data: [{ student_id: AARAV, roll_no: "1" }, { student_id: DIYA, roll_no: "2" }] },
  "students.select": { data: [{ id: AARAV, full_name: "Aarav Sharma" }, { id: DIYA, full_name: "Diya Kapoor" }] },
  "subjects.select": { data: [{ id: ENGLISH, name: "English" }] },
  "subject_enrollments.select": { data: [{ student_id: AARAV, subject_id: ENGLISH }, { student_id: DIYA, subject_id: ENGLISH }] },
};

/** A first page of 1,000 open remarks by other teachers about Aarav, then one more page: Mrs Sharma's own about Diya. */
function twoPages() {
  let pages = 0;
  const full = Array.from({ length: 1000 }, (_, i) => ({ id: `r${i}`, student_id: AARAV, writer_staff_id: "other", writer_name: "Ravi Kumar", subject_id: ENGLISH }));
  return {
    pages: () => pages,
    response: () => {
      pages += 1;
      return { data: pages === 1 ? full : [{ id: "last", student_id: DIYA, writer_staff_id: ME, writer_name: "Meena Sharma", subject_id: null }] };
    },
  };
}

beforeEach(() => {
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("a Class teacher's remarks list", () => {
  it("counts every open remark of the Section, page after page, so Share shares what it says (audit F-267)", async () => {
    const remarks = twoPages();
    const { actor: a, supabase } = actor({ ...places, "remarks.select": remarks.response });
    const roster = await readSectionRoster(a, SECTION);
    expect(remarks.pages()).toBe(2);
    expect(roster.open).toBe(1001);
    expect(roster.openChildren).toBe(2);
    expect(roster.rows.find((r) => r.studentId === DIYA)?.mine).toBe(1);
    const calls = supabase.callsFor("remarks");
    expect(calls).toContainEqual({ table: "remarks", method: "range", args: [0, 999] });
    expect(calls).toContainEqual({ table: "remarks", method: "range", args: [1000, 1999] });
  });

  it("counts Your Class's remarks page after page too", async () => {
    const remarks = twoPages();
    const { actor: a } = actor({ "remarks.select": remarks.response });
    expect(await readSectionRemarkCounts(a, [AARAV, DIYA])).toEqual({ mine: 1, others: 1000 });
    expect(remarks.pages()).toBe(2);
  });
});

describe("a teaching group's remarks list", () => {
  it("counts each child's remarks of the teacher's own page after page: 1,000 about Aarav and one about Diya", async () => {
    let pages = 0;
    const full = Array.from({ length: 1000 }, (_, i) => ({ id: `r${i}`, student_id: AARAV }));
    const { actor: a, supabase } = actor({
      ...places,
      "remarks.select": () => {
        pages += 1;
        return { data: pages === 1 ? full : [{ id: "last", student_id: DIYA }] };
      },
    });
    const rows = await readGroupRoster(a, { id: "g1", subjectId: ENGLISH } as unknown as MarkGroup);
    expect(pages).toBe(2);
    expect(rows.map((r) => [r.studentId, r.mine])).toEqual([
      [AARAV, 1000],
      [DIYA, 1],
    ]);
    expect(supabase.callsFor("remarks")).toContainEqual({ table: "remarks", method: "range", args: [0, 999] });
  });
});

describe("a child's remarks on the child's page", () => {
  it("lists every remark about Aarav, page after page: 1,000 shared after the November meeting and the one Mrs Sharma has not shared yet (audit F-267)", async () => {
    let pages = 0;
    const shared = Array.from({ length: 1000 }, (_, i) => ({
      id: `r${i}`,
      writer_staff_id: "other",
      writer_name: "Ravi Kumar",
      subject_id: ENGLISH,
      body: `Remark ${i}`,
      written_at: "2026-11-10T05:30:00Z",
      shared_at: "2026-11-21T10:00:00Z",
    }));
    const { actor: a, supabase } = actor({
      "subjects.select": { data: [{ id: ENGLISH, name: "English" }] },
      "remarks.select": () => {
        pages += 1;
        if (pages === 1) return { data: shared };
        return {
          data: pages === 2 ? [{ id: "mine", writer_staff_id: ME, writer_name: "Meena Sharma", subject_id: null, body: "Settles well.", written_at: "2026-12-10T05:30:00Z", shared_at: null }] : [],
        };
      },
    });
    const remarks = await readChildRemarks(a, AARAV);
    expect(remarks.shared.map((m) => [m.sharedAt, m.remarks.length])).toEqual([["2026-11-21T10:00:00Z", 1000]]);
    expect(remarks.open.map((r) => [r.id, r.mine])).toEqual([["mine", true]]);
    expect(supabase.callsFor("remarks")).toContainEqual({ table: "remarks", method: "range", args: [1000, 1999] });
  });
});

/**
 * Mrs Sharma (teacher; Class teacher of 3-A, and Aarav's English teacher):
 * one open remark about Aarav's English, one open remark about Aarav as a
 * whole, and three shared at two meetings, handed back out of order. The two
 * shared on 20 December have ids that sort the other way round from the days
 * they were written, as real (random) ids may.
 */
const TENTH = "f7c2-remark-10-dec";
const SEVENTEENTH = "0a91-remark-17-dec";
const SHARMA_ON_AARAV = [
  { id: "open-english", subject_id: ENGLISH, writer_staff_id: ME, student_id: AARAV, school_id: SCHOOL, body: "Reads aloud with confidence now.", written_at: "2026-12-10T05:00:00+00:00", shared_at: null },
  { id: "open-whole", subject_id: null, writer_staff_id: ME, student_id: AARAV, school_id: SCHOOL, body: "A kind friend to the new children.", written_at: "2026-12-12T05:00:00+00:00", shared_at: null },
  { id: SEVENTEENTH, subject_id: ENGLISH, writer_staff_id: ME, student_id: AARAV, school_id: SCHOOL, body: "His tenses are now right.", written_at: "2026-12-17T05:00:00+00:00", shared_at: "2026-12-20T06:00:00+00:00" },
  { id: "nov", subject_id: ENGLISH, writer_staff_id: ME, student_id: AARAV, school_id: SCHOOL, body: "Enjoys stories.", written_at: "2026-11-02T05:00:00+00:00", shared_at: "2026-11-15T06:00:00+00:00" },
  { id: TENTH, subject_id: ENGLISH, writer_staff_id: ME, student_id: AARAV, school_id: SCHOOL, body: "Aarav still mixes up his tenses.", written_at: "2026-12-10T04:00:00+00:00", shared_at: "2026-12-20T06:00:00+00:00" },
];

/** The remarks a query asks for, as the database would filter them: eq, is null and not is null. */
function remarksAsked(chain: CallRecord[]) {
  return {
    data: SHARMA_ON_AARAV.filter((row) =>
      chain.every((c) => {
        const r = row as Record<string, unknown>;
        if (c.method === "eq") return r[c.args[0] as string] === c.args[1];
        if (c.method === "is") return r[c.args[0] as string] === c.args[1];
        if (c.method === "not") return r[c.args[0] as string] !== null;
        return true;
      }),
    ),
  };
}

const AARAV_IN_3A = {
  "students.select": { data: { id: AARAV, full_name: "Aarav Sharma" } },
  "rpc.codes_for_child": { data: ["remarks.write"] },
  "enrollments.select": { data: { section_id: SECTION, sections: { name: "A", class_levels: { name: "Class 3", short_name: "3" } } } },
  "responsibility_assignments.select": {
    data: [{ section_id: SECTION, sections: { id: SECTION, name: "A", class_levels: { name: "Class 3", short_name: "3", sort_order: 3 } } }],
  },
  "rpc.groups_i_teach": { data: ["group-3a-english"] },
  "subject_enrollments.select": { data: [{ subject_id: ENGLISH, subjects: { name: "English" } }] },
  "rpc.remark_child_results": { data: [] },
  "rpc.remark_child_siblings": { data: [] },
  "subjects.select": { data: [{ id: ENGLISH, name: "English" }] },
  "remarks.select": remarksAsked,
};

describe("a child's remark page for the teacher writing", () => {
  it("under English, Mrs Sharma sees her open English remark about Aarav alone, not her remark about him as a whole (review of #1614)", async () => {
    const { actor: a } = actor(AARAV_IN_3A);
    const page = await readWritePage(a, AARAV, ENGLISH);
    if (page?.kind !== "write") throw new Error("expected the write page");
    expect(page.chosen).toEqual({ subjectId: ENGLISH, label: "English" });
    expect(page.mine.map((r) => r.id)).toEqual(["open-english"]);
    expect(page.remark).toBeNull();
  });

  it("an address naming her remark about Aarav as a whole while English is open leaves the box empty", async () => {
    const { actor: a } = actor(AARAV_IN_3A);
    const page = await readWritePage(a, AARAV, ENGLISH, "open-whole");
    if (page?.kind !== "write") throw new Error("expected the write page");
    expect(page.remark).toBeNull();
    expect(page.mine.map((r) => r.id)).toEqual(["open-english"]);
  });

  it("knows every remark of hers about Aarav not shared yet, in every subject, so words waiting for one shared since are let go (review of #1614)", async () => {
    const { actor: a } = actor(AARAV_IN_3A);
    const page = await readWritePage(a, AARAV, ENGLISH);
    if (page?.kind !== "write") throw new Error("expected the write page");
    expect([...page.openIds].sort()).toEqual(["open-english", "open-whole"]);
  });

  it("says when it read her open remarks about Aarav, taken before the read, so a page Back shows again never lets go of words typed since (#1647)", async () => {
    const { actor: a } = actor(AARAV_IN_3A);
    const before = Date.now();
    const page = await readWritePage(a, AARAV, ENGLISH);
    const after = Date.now();
    if (page?.kind !== "write") throw new Error("expected the write page");
    expect(page.drawnAt).toBeGreaterThanOrEqual(before);
    expect(page.drawnAt).toBeLessThanOrEqual(after);
  });

  it("opens her remark about Aarav as a whole under Overall, with Change", async () => {
    const { actor: a } = actor(AARAV_IN_3A);
    const page = await readWritePage(a, AARAV, "whole", "open-whole");
    if (page?.kind !== "write") throw new Error("expected the write page");
    expect(page.mine.map((r) => r.id)).toEqual(["open-whole"]);
    expect(page.remark).toEqual({ id: "open-whole", body: "A kind friend to the new children." });
  });

  it("What you wrote before lists the latest meeting first and its remarks in the order written, each with its day: 10 December's then 17 December's, then November's (audit F-267)", async () => {
    const { actor: a } = actor(AARAV_IN_3A);
    const page = await readWritePage(a, AARAV, ENGLISH);
    if (page?.kind !== "write") throw new Error("expected the write page");
    expect(page.about.earlier).toEqual([
      { id: TENTH, subject: "English", body: "Aarav still mixes up his tenses.", writtenAt: "2026-12-10T04:00:00+00:00", sharedAt: "2026-12-20T06:00:00+00:00" },
      { id: SEVENTEENTH, subject: "English", body: "His tenses are now right.", writtenAt: "2026-12-17T05:00:00+00:00", sharedAt: "2026-12-20T06:00:00+00:00" },
      { id: "nov", subject: "English", body: "Enjoys stories.", writtenAt: "2026-11-02T05:00:00+00:00", sharedAt: "2026-11-15T06:00:00+00:00" },
    ]);
  });
});
