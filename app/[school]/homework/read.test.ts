/**
 * What a child's page and Your Class show of homework: who gets "Change" on a
 * piece, whose name stands under it, and what a family handed in for it. Who may read which piece is the
 * database's rule, tested on a real one (supabase/rls.integration.test.ts).
 */
import { describe, expect, it } from "vitest";
import { createMockSupabase, type MockResponses } from "@/lib/test-utils/supabase-mock";
import { readChildHomework, readHomeworkChildren, readSectionHomework } from "./read";

const HINDI = "g-hindi-4a";
const MATHS = "g-maths-4a";
const COMPUTER = "g-computer-4a";
const HINDI_8B = "g-hindi-8b";
const ROWS = [
  { homework_id: "h1", subject: "Hindi", body: "Write page 12 again.", due_on: "2027-01-07", set_by_name: "Mrs Rao", set_at: "2027-01-04T05:30:00Z", changed_at: null, files: [{ id: "w1", name: "Page 12.pdf", type: "application/pdf" }] },
  { homework_id: "m1", subject: "Mathematics", body: "Sums 1 to 5.", due_on: "2027-01-08", set_by_name: "Ravi Iyer", set_at: "2027-01-04T06:00:00Z", changed_at: null, files: [] },
];
const OWN = [
  { id: "h1", teaching_group_id: HINDI, set_by: "staff-rao" },
  { id: "m1", teaching_group_id: MATHS, set_by: "staff-iyer" },
];

function as(role: string, staffId: string, sets: string[], responses: MockResponses = {}) {
  const supabase = createMockSupabase({
    user: { id: "u" },
    responses: { "rpc.child_homework": { data: ROWS }, "rpc.groups_i_set_homework": { data: sets }, "homework.select": { data: OWN }, ...responses },
  });
  return { supabase, actor: { supabase, schoolId: "sch", staffId, role } as never };
}

describe("a child's homework on the staff side", () => {
  it("lets Mrs Rao change the Hindi she set and only read the Maths", async () => {
    const read = await readChildHomework(as("teacher", "staff-rao", [HINDI]).actor, "aarav");
    expect(read.map((p) => [p.title, p.setBy, p.mayChange])).toEqual([
      ["Hindi", null, true],
      ["Mathematics", "Ravi Iyer", false],
    ]);
  });

  it("lets the admin change every piece", async () => {
    const read = await readChildHomework(as("admin", "staff-admin", []).actor, "aarav");
    expect(read.map((p) => [p.title, p.setBy, p.mayChange])).toEqual([
      ["Hindi", "Mrs Rao", true],
      ["Mathematics", "Ravi Iyer", true],
    ]);
  });

  it("hands on each piece's worksheets to open", async () => {
    const read = await readChildHomework(as("teacher", "staff-rao", [HINDI]).actor, "aarav");
    expect(read.map((p) => p.files)).toEqual([[{ id: "w1", name: "Page 12.pdf" }], []]);
  });

  it("hands on the day a child was marked as not having done a piece", async () => {
    const marked = [{ ...ROWS[0], not_done_at: "2027-01-07T04:30:00Z" }, { ...ROWS[1], not_done_at: null }];
    const read = await readChildHomework(as("teacher", "staff-rao", [HINDI], { "rpc.child_homework": { data: marked } }).actor, "dev");
    expect(read.map((p) => p.notDoneAt)).toEqual(["2027-01-07T04:30:00Z", null]);
  });

  it("hands on what Aarav's family handed in and when, and says nothing of the piece they did not", async () => {
    const handedIn = [{ homework_id: "h1", handed_in_at: "2027-01-06T14:00:00Z", changed_at: null, files: [{ id: "g1", file: "u1", name: "Page 12.jpg", type: "image/jpeg" }] }];
    const { actor, supabase } = as("teacher", "staff-rao", [HINDI], { "rpc.child_handed_in": { data: handedIn } });
    const read = await readChildHomework(actor, "aarav");
    expect(read.map((p) => p.handedIn)).toEqual([{ at: "2027-01-06T14:00:00Z", changedAt: null, files: [{ id: "g1", name: "Page 12.jpg" }] }, null]);
    expect(supabase.callsFor("rpc.child_handed_in").map((c) => c.args[0])).toEqual([{ stu: "aarav" }]);
  });

  it("on 7 January Aarav's mother put another photo in place of the first: his page and the piece's own page tell Mrs Rao when", async () => {
    const changed = { handed_in_at: "2027-01-06T14:00:00Z", changed_at: "2027-01-07T02:00:00Z", files: [{ id: "g2", file: "u2", name: "Page 12 again.jpg", type: "image/jpeg" }] };
    const { actor } = as("teacher", "staff-rao", [HINDI], {
      "rpc.child_handed_in": { data: [{ homework_id: "h1", ...changed }] },
      "rpc.homework_class": { data: [{ student_id: "s-aarav", full_name: "Aarav Mehta", roll_no: "1", not_done_at: null }] },
      "rpc.homework_class_handed_in": { data: [{ student_id: "s-aarav", ...changed }] },
    });
    const shown = { at: "2027-01-06T14:00:00Z", changedAt: "2027-01-07T02:00:00Z", files: [{ id: "g2", name: "Page 12 again.jpg" }] };
    expect((await readChildHomework(actor, "aarav"))[0]!.handedIn).toEqual(shown);
    expect((await readHomeworkChildren(actor, "h1"))[0]!.handedIn).toEqual(shown);
  });

  it("lets the principal read and change nothing", async () => {
    const read = await readChildHomework(as("principal", "staff-principal", []).actor, "aarav");
    expect(read.map((p) => p.mayChange)).toEqual([false, false]);
  });

  it("reads 230 pieces, more than one address can name, and still knows which ones Mrs Rao set", async () => {
    const many = Array.from({ length: 230 }, (_, i) => ({ ...ROWS[0]!, homework_id: `h${i}` }));
    const { supabase, actor } = as("teacher", "staff-rao", [HINDI], {
      "rpc.child_homework": { data: many },
      // As the address does: a read that names too many ids is refused.
      "homework.select": (chain) => {
        const ids = chain.find((c) => c.method === "in")!.args[1] as string[];
        return ids.length > 200
          ? { data: null, error: { message: "URI too long" } }
          : { data: ids.map((id) => ({ id, teaching_group_id: HINDI, set_by: "staff-rao" })) };
      },
    });
    const read = await readChildHomework(actor, "aarav");
    expect(read).toHaveLength(230);
    expect(read.every((p) => p.mayChange && p.setBy === null)).toBe(true);
    expect(supabase.callsFor("homework").filter((c) => c.method === "in").flatMap((c) => c.args[1])).toEqual(many.map((r) => r.homework_id));
  });

  it("says a failed read is a failure, never an empty list", async () => {
    for (const broken of ["rpc.child_homework", "rpc.child_handed_in"]) {
      const { actor } = as("teacher", "staff-rao", [HINDI], { [broken]: { data: null, error: { message: "boom" } } });
      await expect(readChildHomework(actor, "aarav"), broken).rejects.toThrow();
    }
  });
});

describe("a piece's children, for its own teacher", () => {
  it("lists them as the attendance register is called: by roll number, those without one last", async () => {
    const { actor } = as("teacher", "staff-rao", [HINDI], {
      "rpc.homework_class": {
        data: [
          { student_id: "s-aarav", full_name: "Aarav Mehta", roll_no: "10", not_done_at: null },
          { student_id: "s-dev", full_name: "Dev Kumar", roll_no: "2", not_done_at: "2027-01-07T04:30:00Z" },
          { student_id: "s-new", full_name: "Anya Bose", roll_no: null, not_done_at: null },
        ],
      },
    });
    expect(await readHomeworkChildren(actor, "h1")).toEqual([
      { id: "s-dev", name: "Dev Kumar", rollNo: "2", notDone: true, handedIn: null },
      { id: "s-aarav", name: "Aarav Mehta", rollNo: "10", notDone: false, handedIn: null },
      { id: "s-new", name: "Anya Bose", rollNo: null, notDone: false, handedIn: null },
    ]);
  });

  it("puts what Aarav's family handed in under his name, and nothing under Dev's, who handed his in on paper", async () => {
    const responses = {
      "rpc.homework_class": { data: [{ student_id: "s-aarav", full_name: "Aarav Mehta", roll_no: "1", not_done_at: null }, { student_id: "s-dev", full_name: "Dev Kumar", roll_no: "2", not_done_at: null }] },
      "rpc.homework_class_handed_in": { data: [{ student_id: "s-aarav", handed_in_at: "2027-01-06T14:00:00Z", changed_at: null, files: [{ id: "g1", file: "u1", name: "Page 12.jpg", type: "image/jpeg" }] }] },
    };
    const { actor, supabase } = as("teacher", "staff-rao", [HINDI], responses);
    expect((await readHomeworkChildren(actor, "h1")).map((c) => [c.name, c.handedIn])).toEqual([
      ["Aarav Mehta", { at: "2027-01-06T14:00:00Z", changedAt: null, files: [{ id: "g1", name: "Page 12.jpg" }] }],
      ["Dev Kumar", null],
    ]);
    expect(supabase.callsFor("rpc.homework_class_handed_in").map((c) => c.args[0])).toEqual([{ p_homework: "h1" }]);
  });
});

describe("a Section's homework in Your Class", () => {
  it("names each piece's class and its teacher, by due day, keeps a closed class's homework, and leaves out 8-B, which Mrs Rao teaches too", async () => {
    // Mrs Rao (Class teacher of 4-A) teaches Hindi in 8-B too, so she may read both; the Computer class was closed in December, when it was regrouped.
    const places = [
      { teaching_group_id: HINDI, section_id: "s-4a" },
      { teaching_group_id: MATHS, section_id: "s-4a" },
      { teaching_group_id: COMPUTER, section_id: "s-4a" },
      { teaching_group_id: HINDI_8B, section_id: "s-8b" },
    ];
    const asked = (chain: readonly { method: string; args: unknown[] }[], column: string, method: string) =>
      chain.find((c) => c.method === method && c.args[0] === column)?.args[1];
    const classes = [
      { id: HINDI, name: null, kind: "subject", subject_id: "hi", session_id: "ses", closed_on: null },
      { id: MATHS, name: null, kind: "subject", subject_id: "ma", session_id: "ses", closed_on: null },
      { id: COMPUTER, name: null, kind: "subject", subject_id: "co", session_id: "ses", closed_on: "2026-12-21" },
      { id: HINDI_8B, name: null, kind: "subject", subject_id: "hi", session_id: "ses", closed_on: null },
    ];
    const pieces = [
      { id: "m1", teaching_group_id: MATHS, body: "Sums 1 to 5.", due_on: "2027-01-08", set_by: "staff-iyer", created_at: "2027-01-04T06:00:00Z", changed_at: null, setter: { full_name: "Ravi Iyer" }, files: [] },
      { id: "h1", teaching_group_id: HINDI, body: "Write page 12 again.", due_on: "2027-01-07", set_by: "staff-rao", created_at: "2027-01-04T05:30:00Z", changed_at: null, setter: { full_name: "Mrs Rao" }, files: [
        { id: "w2", file_id: "f2", name: "photo.jpg", position: 2 },
        { id: "w1", file_id: "f1", name: "Page 12.pdf", position: 1 },
      ] },
      { id: "c1", teaching_group_id: COMPUTER, body: "Name five parts of a computer.", due_on: "2026-12-18", set_by: "staff-iyer", created_at: "2026-12-15T06:00:00Z", changed_at: null, setter: { full_name: "Ravi Iyer" }, files: [] },
      { id: "h8", teaching_group_id: HINDI_8B, body: "Write an essay on Diwali.", due_on: "2027-01-07", set_by: "staff-rao", created_at: "2027-01-04T05:40:00Z", changed_at: null, setter: { full_name: "Mrs Rao" }, files: [] },
    ];
    const { actor } = as("teacher", "staff-rao", [HINDI, HINDI_8B], {
      // As the database does: the Sections asked for, or all she may read when none is named.
      "teaching_group_sections.select": (chain) => {
        const one = asked(chain, "section_id", "eq");
        return { data: places.filter((p) => one === undefined || p.section_id === one) };
      },
      "teaching_groups.select": (chain) => ({ data: classes.filter((g) => (asked(chain, "id", "in") as string[]).includes(g.id)) }),
      "class_levels.select": { data: [{ id: "c4", name: "Class 4", short_name: "4", sort_order: 4 }, { id: "c8", name: "Class 8", short_name: "8", sort_order: 8 }] },
      "subjects.select": { data: [{ id: "hi", name: "Hindi" }, { id: "ma", name: "Mathematics" }, { id: "co", name: "Computer" }] },
      "sections.select": { data: [{ id: "s-4a", name: "A", class_level_id: "c4" }, { id: "s-8b", name: "B", class_level_id: "c8" }] },
      "homework.select": (chain) => ({ data: pieces.filter((p) => (asked(chain, "teaching_group_id", "in") as string[]).includes(p.teaching_group_id)) }),
    });
    const read = await readSectionHomework(actor, "s-4a", "2027-01-05");
    expect(read.map((p) => [p.title, p.dueOn, p.setBy])).toEqual([
      ["Computer, 4-A", "2026-12-18", "Ravi Iyer"],
      ["Hindi, 4-A", "2027-01-07", null],
      ["Mathematics, 4-A", "2027-01-08", "Ravi Iyer"],
    ]);
    // In the order the teacher put them, whatever order the rows came in.
    // Each opens by the id of its row, which homework_file() looks up, and a change names it by its upload's.
    expect(read.find((p) => p.title === "Hindi, 4-A")!.files).toEqual([
      { id: "w1", name: "Page 12.pdf", fileId: "f1" },
      { id: "w2", name: "photo.jpg", fileId: "f2" },
    ]);
  });
});
