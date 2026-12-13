import { beforeEach, describe, expect, it, vi } from "vitest";
import { createMockSupabase, type CallRecord } from "@/lib/test-utils/supabase-mock";

/**
 * What a class part of a leaver's handover holds, read as the person looking (contents-read.ts), with a stand-in
 * database that answers the remarks read by the filters it is given. Who may read which remark is the database's
 * rule (remarks_read), proven in the tenant-isolation suite; here: which remarks the page asks for and counts, and
 * who is told instead that they cannot see them.
 */

vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => ({}) }));
vi.mock("@/app/[school]/marks/read", () => ({
  readGroupTests: async () => [{ id: "t1", name: "Unit Test 1", conductedOn: "2026-07-20", publishedAt: "2026-07-30T10:00:00Z", sharedAt: null, counts: { marked: 5, absent: 0, missing: 0, total: 5 } }],
}));

import { contentsViewer, readClassPart } from "./contents-read";
import type { StaffActor } from "@/lib/school/staff-actor";

const VERMA = "staff-verma";
const GUPTA = "staff-gupta";
const HINDI = "subject-hindi";
const ENGLISH = "subject-english";
const TODAY = "2027-01-04";
const CHILDREN = ["c1", "c2", "c3", "c4", "c5"];
const GROUP = { id: "g6a", sessionId: "s", subjectId: HINDI, subject: "Hindi", label: "Hindi, 6-A", classLevelIds: [], sections: [], place: 0 };

// Remarks on 6-A's children: only c1's is Mr Verma's own, in Hindi, not yet shared.
const REMARKS = [
  { school_id: "school", student_id: "c1", subject_id: HINDI, writer_staff_id: VERMA, shared_at: null },
  { school_id: "school", student_id: "c2", subject_id: HINDI, writer_staff_id: GUPTA, shared_at: null },
  { school_id: "school", student_id: "c3", subject_id: HINDI, writer_staff_id: VERMA, shared_at: "2026-11-20T10:00:00Z" },
  { school_id: "school", student_id: "c4", subject_id: ENGLISH, writer_staff_id: VERMA, shared_at: null },
];

/** Applies the eq, is and in filters of a read to rows, as the database would. */
function filtered<T extends Record<string, unknown>>(rows: readonly T[], chain: CallRecord[]): T[] {
  return rows.filter((r) =>
    chain.every((c) => {
      const [col, value] = c.args as [string, unknown];
      if (c.method === "eq") return r[col] === value;
      if (c.method === "is") return r[col] === value;
      if (c.method === "in") return (value as unknown[]).includes(r[col]);
      return true;
    }),
  );
}

function actor(role: string, staffId: string, keeps: string[] = []): StaffActor {
  const supabase = createMockSupabase({
    responses: {
      "remarks.select": (chain) => ({ data: filtered(REMARKS, chain).map((r) => ({ student_id: r.student_id })), error: null }),
      "subject_enrollments.select": { data: CHILDREN.map((c) => ({ student_id: c })), error: null },
      "rpc.groups_i_mark": { data: keeps, error: null },
      // The admin's view of the class on Mrs Gupta's handover: her unpublished Unit Test 2 too.
      "rpc.handover_class_tests": {
        data: [
          { id: "t2", name: "Unit Test 2", conducted_on: "2026-12-18", published_at: null, shared_at: null, marked: 3, absent: 1, total: 5 },
          { id: "t1", name: "Unit Test 1", conducted_on: "2026-07-20", published_at: "2026-07-30T10:00:00Z", shared_at: null, marked: 5, absent: 0, total: 5 },
        ],
        error: null,
      },
    },
  });
  return { supabase, schoolId: "school", slug: "ngps", staffId, role, fullName: "", codes: [], userId: `user-${staffId}` } as unknown as StaffActor;
}

const remarksLine = async (viewer: ReturnType<typeof contentsViewer>) =>
  (await readClassPart(viewer, "ngps", GROUP as never, TODAY, GUPTA)).find((i) => i.key === "remarks")?.lines.map((l) => l.text);
const testLines = async (viewer: ReturnType<typeof contentsViewer>) =>
  (await readClassPart(viewer, "ngps", GROUP as never, TODAY, GUPTA)).find((i) => i.key === "tests")?.lines.map((l) => [l.text, l.href ?? null]);

beforeEach(() => {
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("the remarks still to write in a class part", () => {
  it("count only Mr Verma's own Hindi remarks not yet shared: Mrs Gupta's, a shared one and an English one do not count", async () => {
    expect(await remarksLine(contentsViewer(actor("teacher", VERMA), GUPTA))).toEqual(["4 of 5 children have no remark from you yet for the next parents' meeting."]);
  });

  it("tell the admin, who cannot read remarks not yet shared, who sees them instead of counting every child as missing one", async () => {
    expect(contentsViewer(actor("admin", "staff-rao"), GUPTA).seesOpenRemarks).toBe(false);
    expect(await remarksLine(contentsViewer(actor("admin", "staff-rao"), GUPTA))).toEqual(["Remarks not yet shared are seen only by the teacher who writes them."]);
  });

  it("count them for an admin who is the leaver herself, and for every teacher", async () => {
    expect(contentsViewer(actor("admin", GUPTA), GUPTA).seesOpenRemarks).toBe(true);
    expect(contentsViewer(actor("admin", GUPTA), "staff-nair").seesOpenRemarks).toBe(false);
    expect(contentsViewer(actor("teacher", VERMA), GUPTA).seesOpenRemarks).toBe(true);
    // Mrs Gupta, an admin who is the leaver, counts her own remark on c2.
    expect(await remarksLine(contentsViewer(actor("admin", GUPTA), GUPTA))).toEqual(["4 of 5 children have no remark from you yet for the next parents' meeting."]);
  });

  it("count her own for an admin who keeps the class's marks, because she writes its remarks too", async () => {
    expect(await remarksLine(contentsViewer(actor("admin", "staff-rao", ["g6a"]), GUPTA))).toEqual(["5 of 5 children have no remark from you yet for the next parents' meeting."]);
  });
});

describe("the tests in a class part", () => {
  it("are read for Mrs Rao, the admin, from Mrs Gupta's handover, so her unpublished Unit Test 2 is named with how far its marks have got, unlinked", async () => {
    const rao = actor("admin", "staff-rao");
    expect(await testLines(contentsViewer(rao, GUPTA))).toEqual([
      ["Unit Test 2, held Friday, 18 December 2026: marks entered for 4 of 5", null],
      ["Unit Test 1, held Monday, 20 July 2026: published", "/ngps/marks/tests/t1"],
    ]);
    const call = (rao.supabase as unknown as { callsFor: (t: string) => CallRecord[] }).callsFor("rpc.handover_class_tests")[0];
    expect(call?.args[0]).toEqual({ p_school: "school", p_leaver: GUPTA, p_group: "g6a" });
  });

  it("are read by the table rules, each linked, for an admin who keeps the class's marks, never from the handover", async () => {
    const rao = actor("admin", "staff-rao", ["g6a"]);
    expect(await testLines(contentsViewer(rao, GUPTA))).toEqual([["Unit Test 1, held Monday, 20 July 2026: published", "/ngps/marks/tests/t1"]]);
    expect((rao.supabase as unknown as { callsFor: (t: string) => CallRecord[] }).callsFor("rpc.handover_class_tests")).toEqual([]);
  });

  it("are read for Mr Verma, a teacher, by the table rules, never from the handover", async () => {
    const verma = actor("teacher", VERMA);
    expect(await testLines(contentsViewer(verma, GUPTA))).toEqual([["Unit Test 1, held Monday, 20 July 2026: published", "/ngps/marks/tests/t1"]]);
    expect((verma.supabase as unknown as { callsFor: (t: string) => CallRecord[] }).callsFor("rpc.handover_class_tests")).toEqual([]);
  });
});
