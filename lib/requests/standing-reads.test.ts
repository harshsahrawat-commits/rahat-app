import { describe, expect, it } from "vitest";
import { createMockSupabase, type CallRecord } from "@/lib/test-utils/supabase-mock";
import { addToKeptCount, countNotWhatAsked, readAddressedTeachers, readKeptAnswers } from "./standing-reads";

/**
 * The reads and counts behind a parent's Rahat looking first for a kept
 * answer, with the database mocked: what is asked for, what is kept to one
 * school and the child's Sections and groups, and that a count is never
 * lost to a second parent counting at the same moment. Who may read and
 * change request_standing_answers is proven in the tenant-isolation suite.
 */

const SCHOOL = "00000000-0000-4000-8000-000000000001";
const CHILD = "00000000-0000-4000-8000-0000000000a1";
const SEC = "00000000-0000-4000-8000-0000000004a0";
const GRP = "00000000-0000-4000-8000-0000000000f1";
const RITU = "00000000-0000-4000-8000-0000000000b1";
const KEPT = "00000000-0000-4000-8000-0000000000c1";
const NOW = new Date("2026-11-11T09:00:00Z");

const PEOPLE = {
  data: [
    { kind: "staff", via: "class_teacher", label: "Class teacher of 4-A", via_section_id: SEC, via_teaching_group_id: null },
    { kind: "staff", via: "subject_teacher", label: "Hindi teacher", via_section_id: null, via_teaching_group_id: GRP },
    { kind: "office", via: null, label: "The office", via_section_id: null, via_teaching_group_id: null },
  ],
};

const db = (responses = {}) => createMockSupabase({ user: { id: "parent" }, responses });
const as = (m: ReturnType<typeof db>) => m as never;
const method = (calls: CallRecord[], name: string) => calls.filter((c) => c.method === name).map((c) => c.args);

describe("the child's teachers", () => {
  it("are the staff in the child's address book, under the parent's own sign-in, with the Section or group each is reached through", async () => {
    const m = db({ "rpc.request_people": PEOPLE });
    expect(await readAddressedTeachers(as(m), SCHOOL, CHILD)).toEqual([
      { via: "class_teacher", label: "Class teacher of 4-A", viaSectionId: SEC, viaGroupId: null },
      { via: "subject_teacher", label: "Hindi teacher", viaSectionId: null, viaGroupId: GRP },
    ]);
    expect(m.callsFor("rpc.request_people")[0]?.args[0]).toEqual({ s: SCHOOL, p_side: "parent", p_student: CHILD });
  });
});

describe("reading kept answers", () => {
  it("reads only the school's answers for the child's Sections and groups still inside their window, the newest first", async () => {
    const m = db({
      "request_standing_answers.select": {
        data: [
          {
            id: KEPT,
            author_staff_id: RITU,
            author_name: "Ritu Sharma",
            audience: "section",
            section_id: SEC,
            teaching_group_id: null,
            question: "What chapters are in next week's Hindi test?",
            answer: "Chapters 4 to 7.",
            answered_at: "2026-11-11T04:00:00Z",
            until_at: "2026-11-12T16:00:00Z",
            reuse_count: 2,
          },
        ],
      },
    });
    const rows = await readKeptAnswers(as(m), SCHOOL, [SEC], [GRP], NOW);
    expect(rows).toEqual([
      {
        id: KEPT,
        authorStaffId: RITU,
        authorName: "Ritu Sharma",
        audience: "section",
        sectionId: SEC,
        groupId: null,
        question: "What chapters are in next week's Hindi test?",
        answer: "Chapters 4 to 7.",
        answeredAt: "2026-11-11T04:00:00Z",
        untilAt: "2026-11-12T16:00:00Z",
        reuseCount: 2,
      },
    ]);
    const calls = m.callsFor("request_standing_answers");
    expect(method(calls, "eq")).toEqual([["school_id", SCHOOL]]);
    expect(method(calls, "gt")).toEqual([["until_at", NOW.toISOString()]]);
    expect(method(calls, "or")).toEqual([[`section_id.in.(${SEC}),teaching_group_id.in.(${GRP})`]]);
    expect(method(calls, "order")).toEqual([["answered_at", { ascending: false }]]);
    expect(method(calls, "limit")).toEqual([[10]]);
  });

  it("reads nothing when the child has no Section or group, or none that is an id, and fails loudly on a failed read", async () => {
    const m = db();
    expect(await readKeptAnswers(as(m), SCHOOL, [], [], NOW)).toEqual([]);
    expect(await readKeptAnswers(as(m), SCHOOL, ["4-A),school_id.neq.(x"], [], NOW)).toEqual([]);
    expect(m.callsFor("request_standing_answers")).toEqual([]);

    const down = db({ "request_standing_answers.select": { error: { message: "down" } } });
    await expect(readKeptAnswers(as(down), SCHOOL, [SEC], [], NOW)).rejects.toThrow();
  });
});

describe("counting a kept answer", () => {
  it("adds one only if nobody changed the count in between, trying again when somebody did", async () => {
    let updates = 0;
    const m = db({
      "request_standing_answers.select": () => ({ data: { reuse_count: updates === 0 ? 2 : 3, not_what_asked_count: 0 } }),
      "request_standing_answers.update": () => (updates++ === 0 ? { data: [] } : { data: [{ id: KEPT }] }),
    });
    expect(await addToKeptCount(as(m), KEPT, "reuse_count")).toBe(true);
    const calls = m.callsFor("request_standing_answers");
    expect(method(calls, "update")).toEqual([[{ reuse_count: 3 }], [{ reuse_count: 4 }]]);
    expect(method(calls, "eq")).toContainEqual(["reuse_count", 3]);
  });

  it("says false for an answer that is gone, or a count still taken after three tries, and throws on a refused write", async () => {
    expect(await addToKeptCount(as(db()), KEPT, "not_what_asked_count")).toBe(false);

    const busy = db({
      "request_standing_answers.select": { data: { reuse_count: 0, not_what_asked_count: 1 } },
      "request_standing_answers.update": { data: [] },
    });
    expect(await addToKeptCount(as(busy), KEPT, "not_what_asked_count")).toBe(false);
    expect(method(busy.callsFor("request_standing_answers"), "update")).toHaveLength(3);

    const refused = db({
      "request_standing_answers.select": { data: { reuse_count: 0, not_what_asked_count: 0 } },
      "request_standing_answers.update": { error: { message: "permission denied" } },
    });
    await expect(addToKeptCount(as(refused), KEPT, "reuse_count")).rejects.toThrow(/couldn't count/);
  });
});

describe("\"Ask <author>\" on a kept answer counted", () => {
  const row = (over = {}) => ({ data: { school_id: SCHOOL, author_staff_id: RITU, audience: "section", section_id: SEC, teaching_group_id: null, reuse_count: 0, not_what_asked_count: 0, ...over } });
  const admin = (found: ReturnType<typeof row>) =>
    db({
      "request_standing_answers.select": found,
      "request_standing_answers.update": { data: [{ id: KEPT }] },
    });
  const at = { keptId: KEPT, schoolId: SCHOOL, childId: CHILD, toStaffId: RITU };

  it("counts when the answer is at the child's school, by the person written to, for the child's own Section or group", async () => {
    const parent = db({ "rpc.request_people": PEOPLE });
    const a = admin(row());
    expect(await countNotWhatAsked(as(parent), as(a), at)).toBe(true);
    expect(method(a.callsFor("request_standing_answers"), "update")).toEqual([[{ not_what_asked_count: 1 }]]);
    expect(await countNotWhatAsked(as(parent), as(admin(row({ audience: "group", section_id: null, teaching_group_id: GRP }))), at)).toBe(true);
  });

  it("counts nothing for a link copied elsewhere: another school, another author, a Section not the child's, or the office", async () => {
    const parent = db({ "rpc.request_people": PEOPLE });
    for (const found of [row({ school_id: "00000000-0000-4000-8000-000000000002" }), row({ author_staff_id: "someone-else" }), row({ section_id: "00000000-0000-4000-8000-0000000004b0" })]) {
      const a = admin(found);
      expect(await countNotWhatAsked(as(parent), as(a), at)).toBe(false);
      expect(method(a.callsFor("request_standing_answers"), "update")).toEqual([]);
    }
    const office = admin(row());
    expect(await countNotWhatAsked(as(parent), as(office), { ...at, toStaffId: null })).toBe(false);
    expect(office.callsFor("request_standing_answers")).toEqual([]);
  });
});
