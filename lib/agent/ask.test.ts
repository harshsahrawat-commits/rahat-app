import { describe, expect, it, vi } from "vitest";
import { createMockSupabase } from "@/lib/test-utils/supabase-mock";

// The real records are written with the service role; nothing here writes.
vi.mock("./records", () => ({ supabaseRecords: () => ({}) }));
vi.mock("./card-records", () => ({ supabaseCardStore: () => ({}) }));

import { awayAsker, parentAsker, presentAsker } from "./ask";

const SCHOOL = "aaaaaaaa-0000-4000-8000-000000000001";

function session(open: { data: unknown; error: unknown }) {
  const supabase = createMockSupabase({ user: { id: "u-neha" }, responses: { "rpc.memory_side_open": open } });
  return { supabase, user: { id: "u-neha" }, via: "cookie" } as never;
}

describe("a parent asking Rahat", () => {
  it("asks on the parent side, as the parent, at a school where they have a confirmed child, with the parent's reads, diary card and Messages cards", async () => {
    const s = session({ data: true, error: null });
    const found = await parentAsker(s, SCHOOL);
    expect(found.ok).toBe(true);
    if (!found.ok) return;
    expect(found.asker).toEqual({ userId: "u-neha", schoolId: SCHOOL, side: "parent", staffId: null });
    expect(found.tools.map((t) => t.name)).toEqual([
      "add_note_to_diary",
      "child_attendance",
      "child_attendance_rules",
      "child_details",
      "child_documents",
      "child_house_clubs_teams",
      "child_leave",
      "child_remarks",
      "child_results",
      "family_calendar",
      "family_conversation",
      "family_messages",
      "family_notices",
      "kept_answer",
      "message_school",
      "my_notes",
      "reply_to_school",
      "welcome_guide",
    ]);
    // Reads, and cards for the parent's own diary and their Messages (R11): no other change.
    expect(found.tools.filter((t) => t.does !== "read").map((t) => [t.name, t.does])).toEqual([
      ["add_note_to_diary", "draft"],
      ["message_school", "draft"],
      ["reply_to_school", "draft"],
    ]);
    expect(found.deps.pages).toBeUndefined();
    expect((s as { supabase: ReturnType<typeof createMockSupabase> }).supabase.callsFor("rpc.memory_side_open")[0].args).toEqual([
      { s: SCHOOL, p_side: "parent" },
    ]);
  });

  it("reads under the parent's own session, about their own children at this school only", async () => {
    const supabase = createMockSupabase({
      user: { id: "u-neha" },
      responses: {
        "rpc.memory_side_open": { data: true, error: null },
        "rpc.parent_children_display": {
          data: [
            { student_id: "s-aarav", school_id: SCHOOL, school_name: "Dev School", class_label: "3-A" },
            { student_id: "s-kabir", school_id: "other-school", school_name: "Other School", class_label: "1-A" },
          ],
          error: null,
        },
        "students.select": { data: [{ id: "s-aarav", full_name: "Aarav Mehta" }], error: null },
        "rpc.parent_child_results": {
          data: [{ test_id: "t1", test_name: "Sample test 1", subject: "Mathematics", component: null, conducted_on: "2026-10-28", max_marks: 50, obtained_marks: 35, status: "marked", class_average: null, first_shared_at: "2026-10-30T06:00:00Z", corrected_at: null, session_name: "2026-27", term_name: null }],
          error: null,
        },
      },
    });
    const found = await parentAsker({ supabase, user: { id: "u-neha" }, via: "cookie" } as never, SCHOOL);
    if (!found.ok) throw new Error("refused");
    const results = found.tools.find((t) => t.name === "child_results")!;
    const out = await results.run(results.input.parse({ child: "Aarav", subject: "maths" }), undefined);
    expect(out.output).toMatchObject({ child: "Aarav Mehta", tests: [{ test: "Sample test 1", mark: "35 out of 50 (70%)" }] });
    expect(supabase.callsFor("rpc.parent_child_results")[0].args).toEqual([{ stu: "s-aarav" }]);
    expect(JSON.stringify(supabase.callsFor("students"))).not.toContain("s-kabir");
  });

  it("refuses a school where they have no confirmed child, and says try again when the check fails", async () => {
    expect(await parentAsker(session({ data: false, error: null }), SCHOOL)).toEqual({ ok: false, refusal: "not_parent" });
    expect(await parentAsker(session({ data: null, error: { message: "down" } }), SCHOOL)).toEqual({ ok: false, refusal: "try_again" });
  });
});

describe("a member of staff who is away, for Rahat's clock", () => {
  /** A client that speaks as the person through a one-minute pass: it cannot ask Supabase Auth who it is. */
  function passClient(staff: { data: unknown; error?: unknown }) {
    const db = createMockSupabase({
      user: null,
      responses: {
        "schools.select": { data: { id: SCHOOL, slug: "dev-school" }, error: null },
        "staff.select": staff,
        "rpc.my_codes": { data: ["sec-4a"], error: null },
      },
    });
    vi.spyOn(db.auth, "getUser").mockImplementation(() => {
      throw new Error("a pass's client cannot ask who is signed in");
    });
    return db;
  }

  it("asks on the staff side as the person the clock names, at the school named by its id, with their tools and no page moves", async () => {
    const db = passClient({ data: { id: "staff-sharma", role: "teacher", full_name: "Neeta Sharma" }, error: null });
    const found = await awayAsker(db as never, { userId: "user-sharma", schoolId: SCHOOL });
    expect(found.ok).toBe(true);
    if (!found.ok) return;
    expect(found.asker).toEqual({ userId: "user-sharma", schoolId: SCHOOL, side: "staff", staffId: "staff-sharma" });
    expect(found.deps.pages).toBeUndefined();
    // A reminder that goes off once waits for their Approve while they are away.
    expect(found.deps.setAtOnce).toBeUndefined();
    // Nothing is on their screen while they are away.
    expect(found.deps.screen).toBeUndefined();
    expect(found.deps.skills).toBeDefined();
    expect(found.tools.map((t) => t.name)).toContain("my_scheduled_tasks");
    expect(found.db).toBe(db);
    expect(db.callsFor("schools").find((c) => c.method === "eq")?.args).toEqual(["id", SCHOOL]);
    expect(db.callsFor("staff").filter((c) => c.method === "eq").map((c) => c.args)).toEqual([
      ["school_id", SCHOOL],
      ["user_id", "user-sharma"],
    ]);
  });

  it("refuses a person who is no longer on that school's staff, and says try again when a read fails", async () => {
    expect(await awayAsker(passClient({ data: null, error: null }) as never, { userId: "user-sharma", schoolId: SCHOOL })).toEqual({ ok: false, refusal: "not_staff" });
    expect(await awayAsker(passClient({ data: null, error: { message: "down" } }) as never, { userId: "user-sharma", schoolId: SCHOOL })).toEqual({ ok: false, refusal: "try_again" });
  });
});

describe("a member of staff asking themselves, named by id (the spoken bank's run)", () => {
  function signedIn(as: string | null) {
    return createMockSupabase({
      user: as ? { id: as } : null,
      responses: {
        "schools.select": { data: { id: SCHOOL, slug: "dev-school" }, error: null },
        "staff.select": { data: { id: "staff-sharma", role: "teacher", full_name: "Neeta Sharma" }, error: null },
        "rpc.my_codes": { data: ["sec-4a"], error: null },
      },
    });
  }

  it("asks as the person present, so a short request may open its page", async () => {
    const found = await presentAsker(signedIn("user-sharma") as never, { userId: "user-sharma", schoolId: SCHOOL });
    expect(found.ok).toBe(true);
    if (!found.ok) return;
    expect(found.asker).toEqual({ userId: "user-sharma", schoolId: SCHOOL, side: "staff", staffId: "staff-sharma" });
    expect(found.deps.pages).toBeDefined();
  });

  it("asks Sunita (teacher), who takes 4-A's and 8-B's attendance registers of three, which Section for \"open the register\", and opens 8-B's for her reply \"8-B\" (#1583)", async () => {
    // The person's own Sections and the register's own check (registers_i_keep, as the register asks), read through the asker.
    const db = createMockSupabase({
      user: { id: "user-sharma" },
      responses: {
        "schools.select": { data: { id: SCHOOL, slug: "dev-school", current_session_id: "session-1" }, error: null },
        "staff.select": { data: { id: "staff-sharma", role: "teacher", full_name: "Neeta Sharma" }, error: null },
        "rpc.my_codes": { data: ["sec-4a"], error: null },
        "sections.select": {
          data: [
            { id: "s-4a", name: "A", class_levels: { name: "Class 4", short_name: "4" } },
            { id: "s-8b", name: "B", class_levels: { name: "Class 8", short_name: "8" } },
            { id: "s-9a", name: "A", class_levels: { name: "Class 9", short_name: "9" } },
          ],
          error: null,
        },
        "rpc.registers_i_keep": { data: ["s-4a", "s-8b"], error: null },
        "rpc.registers_i_cover": { data: [], error: null },
      },
    });
    const found = await presentAsker(db as never, { userId: "user-sharma", schoolId: SCHOOL });
    if (!found.ok) throw new Error("refused");
    expect(await found.deps.pages!("Rahat, open the register.", null)).toEqual({
      ask: "Which Section?",
      links: [
        { href: "/dev-school/sections/s-4a/attendance", title: "4-A register" },
        { href: "/dev-school/sections/s-8b/attendance", title: "8-B register" },
      ],
    });
    expect(await found.deps.pages!("8-B", "Rahat, open the register.")).toEqual({ screen: "/sections/[sectionId]/attendance", href: "/dev-school/sections/s-8b/attendance", title: "8-B register" });
  });

  it("refuses a client signed in as someone else, or as nobody", async () => {
    expect(await presentAsker(signedIn("user-principal") as never, { userId: "user-sharma", schoolId: SCHOOL })).toEqual({ ok: false, refusal: "sign_in" });
    expect(await presentAsker(signedIn(null) as never, { userId: "user-sharma", schoolId: SCHOOL })).toEqual({ ok: false, refusal: "sign_in" });
  });
});
