import { beforeEach, describe, expect, it, vi } from "vitest";
import { createMockSupabase, type MockResponses } from "@/lib/test-utils/supabase-mock";

/**
 * The Session and terms actions with Supabase mocked. The admin gate is mocked
 * too: its own rules (signed in, the admin of the school in the address) are
 * tested in lib/school/admin-action.test.ts, and the database's rules in the
 * RLS suite. Here: the checks that come first, what is written, the events
 * ledger, and how each refusal is put into words.
 */

const { mockGateAdmin, mockRevalidatePath, mockRecordEvent } = vi.hoisted(() => ({
  mockGateAdmin: vi.fn(),
  mockRevalidatePath: vi.fn(),
  mockRecordEvent: vi.fn(),
}));
vi.mock("@/app/[school]/admin/action-gate", () => ({ gateAdmin: mockGateAdmin }));
vi.mock("next/cache", () => ({ revalidatePath: mockRevalidatePath }));
vi.mock("@/lib/events", () => ({ recordEvent: mockRecordEvent }));

import {
  addSession,
  addTerm,
  makeSessionCurrent,
  removeSession,
  removeTerm,
  updateSession,
  updateTerm,
} from "./setup-sessions";

const SCHOOL = "school-1";
const STAFF = "staff-admin";
const SESSION = { name: "2026-27", startsOn: "2026-04-01", endsOn: "2027-03-31" };

function setup(responses: MockResponses = {}) {
  const supabase = createMockSupabase({ user: { id: "admin-user" }, responses });
  mockGateAdmin.mockResolvedValue({
    ok: true,
    actor: { supabase, schoolId: SCHOOL, slug: "sunrise", staffId: STAFF },
  });
  return supabase;
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("addSession", () => {
  it("checks the name and dates before asking the database anything", async () => {
    setup();
    expect(await addSession("sunrise", { ...SESSION, name: "  " })).toMatchObject({ ok: false, field: "name" });
    expect(await addSession("sunrise", { ...SESSION, name: "x".repeat(41) })).toMatchObject({
      ok: false,
      error: "That name is too long.",
    });
    expect(await addSession("sunrise", { ...SESSION, endsOn: "" })).toMatchObject({ ok: false, field: "dates" });
    expect(await addSession("sunrise", { ...SESSION, endsOn: "2026-04-01" })).toMatchObject({
      ok: false,
      error: "The session must end after it starts.",
    });
    expect(mockGateAdmin).not.toHaveBeenCalled();
  });

  it("passes on the gate's refusal and writes nothing", async () => {
    const supabase = setup();
    mockGateAdmin.mockResolvedValue({ ok: false, error: "Only your school's admin can change this." });
    expect(await addSession("sunrise", SESSION)).toEqual({ ok: false, error: "Only your school's admin can change this." });
    expect(supabase.calls).toHaveLength(0);
    expect(mockRevalidatePath).not.toHaveBeenCalled();
  });

  it("names the session it would overlap, before the database refuses", async () => {
    const supabase = setup({
      "academic_sessions.select": {
        data: [{ id: "s0", name: "2025-26", starts_on: "2025-04-01", ends_on: "2026-04-30" }],
      },
    });
    expect(await addSession("sunrise", SESSION)).toEqual({
      ok: false,
      error: "These dates overlap 2025-26 (1 April 2025 to 30 April 2026). Sessions cannot overlap.",
      field: "dates",
    });
    expect(supabase.callsFor("academic_sessions").some((c) => c.method === "insert")).toBe(false);
  });

  it("refuses a second session with the same name, whatever its case", async () => {
    setup({
      "academic_sessions.select": { data: [{ id: "s0", name: "2026-27", starts_on: "2030-04-01", ends_on: "2031-03-31" }] },
    });
    expect(await addSession("sunrise", { ...SESSION, name: "2026-27 " })).toMatchObject({
      ok: false,
      error: "There is already a session called 2026-27.",
      field: "name",
    });
  });

  it("adds the session, records it in the ledger and redraws the school's pages", async () => {
    const supabase = setup({
      "academic_sessions.select": { data: [] },
      "academic_sessions.insert": { data: { id: "new-session" } },
    });
    expect(await addSession("sunrise", { ...SESSION, name: " 2026-27  " })).toEqual({ ok: true, id: "new-session" });
    const insert = supabase.callsFor("academic_sessions").find((c) => c.method === "insert");
    expect(insert?.args[0]).toEqual({
      school_id: SCHOOL,
      name: "2026-27",
      starts_on: "2026-04-01",
      ends_on: "2027-03-31",
    });
    expect(mockRecordEvent.mock.calls[0]![1]).toMatchObject({
      schoolId: SCHOOL,
      actorId: STAFF,
      entityType: "academic_session",
      entityId: "new-session",
      action: "academic_session.created",
    });
    expect(mockRevalidatePath).toHaveBeenCalledWith("/[school]", "layout");
  });

  it("puts the database's own refusal into words", async () => {
    setup({
      "academic_sessions.select": { data: [] },
      "academic_sessions.insert": { error: { code: "23514", message: "sessions of one school cannot overlap", hint: "session_overlap" } },
    });
    expect(await addSession("sunrise", SESSION)).toMatchObject({
      ok: false,
      error: "These dates overlap another session. Sessions cannot overlap.",
    });
    expect(mockRecordEvent).not.toHaveBeenCalled();
  });

  it("says try again, and logs, when the database fails for another reason", async () => {
    setup({
      "academic_sessions.select": { data: [] },
      "academic_sessions.insert": { error: { code: "08006", message: "connection failure" } },
    });
    expect(await addSession("sunrise", SESSION)).toEqual({ ok: false, error: "Couldn't save. Try again in a moment." });
    expect(console.error).toHaveBeenCalled();
  });
});

describe("updateSession", () => {
  it("refuses dates that would leave a term outside the session", async () => {
    setup({
      "academic_sessions.select": { data: [] },
      "session_terms.select": { data: [{ name: "Term I", starts_on: "2026-04-01", ends_on: "2026-09-30" }] },
    });
    expect(await updateSession("sunrise", "s1", { ...SESSION, startsOn: "2026-05-01" })).toMatchObject({
      ok: false,
      field: "dates",
    });
  });

  it("says when children's places, attendance or tests would fall outside the new dates (step 5a)", async () => {
    setup({
      "academic_sessions.select": { data: [] },
      "session_terms.select": { data: [] },
      "academic_sessions.update": {
        error: { code: "23514", message: "records of this session would fall outside its dates", hint: "session_would_strand_records" },
      },
    });
    expect(await updateSession("sunrise", "s1", { ...SESSION, endsOn: "2027-02-28" })).toEqual({
      ok: false,
      error: "Children's places, attendance or tests already fall outside these dates, so the session cannot be made shorter.",
      field: "dates",
    });
  });

  it("does not count the session against itself when checking for overlaps", async () => {
    const supabase = setup({
      "academic_sessions.select": { data: [{ id: "s1", name: "2026-27", starts_on: "2026-04-01", ends_on: "2027-03-31" }] },
      "session_terms.select": { data: [] },
      "academic_sessions.update": { data: [{ id: "s1" }] },
    });
    expect(await updateSession("sunrise", "s1", { ...SESSION, endsOn: "2027-03-30" })).toEqual({ ok: true, id: "s1" });
    const update = supabase.callsFor("academic_sessions").find((c) => c.method === "update");
    expect(update?.args[0]).toEqual({ name: "2026-27", starts_on: "2026-04-01", ends_on: "2027-03-30" });
    const scoped = supabase.callsFor("academic_sessions").filter((c) => c.method === "eq").map((c) => c.args);
    expect(scoped).toContainEqual(["school_id", SCHOOL]);
  });

  it("says so when the session has gone", async () => {
    setup({
      "academic_sessions.select": { data: [] },
      "session_terms.select": { data: [] },
      "academic_sessions.update": { data: [] },
    });
    expect(await updateSession("sunrise", "s1", SESSION)).toEqual({ ok: false, error: "That session no longer exists." });
    expect(mockRecordEvent).not.toHaveBeenCalled();
  });
});

describe("makeSessionCurrent", () => {
  it("points the school at the session and records it", async () => {
    const supabase = setup({ "schools.update": { data: [{ id: SCHOOL }] } });
    expect(await makeSessionCurrent("sunrise", "s2")).toEqual({ ok: true, id: "s2" });
    expect(supabase.callsFor("schools").find((c) => c.method === "update")?.args[0]).toEqual({
      current_session_id: "s2",
    });
    expect(mockRecordEvent.mock.calls[0]![1]).toMatchObject({ action: "academic_session.made_current", entityId: "s2" });
  });

  it("says the session has gone when it is not one of the school's", async () => {
    setup({ "schools.update": { error: { code: "23503", message: "violates foreign key constraint" } } });
    expect(await makeSessionCurrent("sunrise", "elsewhere")).toEqual({ ok: false, error: "That session no longer exists." });
  });
});

describe("removeSession", () => {
  it("will not remove the current session", async () => {
    const supabase = setup({ "schools.select": { data: { current_session_id: "s1" } } });
    expect(await removeSession("sunrise", "s1")).toEqual({
      ok: false,
      error: "The current session cannot be removed. Make another session current first.",
    });
    expect(supabase.callsFor("academic_sessions")).toHaveLength(0);
  });

  it("explains, in the school's own words, that its Sections hold it", async () => {
    setup({
      "schools.select": { data: { current_session_id: "s1" } },
      "academic_sessions.delete": {
        error: { code: "23503", message: 'violates foreign key constraint "sections_session_id_school_id_fkey"' },
      },
      "school_settings.select": { data: [{ key: "term_for_section", value: "Division" }] },
    });
    expect(await removeSession("sunrise", "s0")).toEqual({
      ok: false,
      error: "This session has Divisions. Remove them in Classes and Divisions first.",
    });
  });

  it("says parents have applied when their applications hold it (docs/admissions.md, step 3)", async () => {
    setup({
      "schools.select": { data: { current_session_id: "s1" } },
      "academic_sessions.delete": {
        error: {
          code: "23503",
          message: 'violates foreign key constraint "admission_applications_session_id_school_id_fkey" on table "admission_applications"',
        },
      },
    });
    expect(await removeSession("sunrise", "s0")).toEqual({
      ok: false,
      error: "Parents have applied for this session, so it can't be removed.",
    });
  });

  it("removes an empty session and records its name", async () => {
    setup({
      "schools.select": { data: { current_session_id: "s1" } },
      "academic_sessions.delete": { data: [{ id: "s0", name: "2025-26" }] },
    });
    expect(await removeSession("sunrise", "s0")).toEqual({ ok: true });
    expect(mockRecordEvent.mock.calls[0]![1]).toMatchObject({
      action: "academic_session.removed",
      payload: { name: "2025-26" },
    });
  });
});

describe("terms", () => {
  const TERM = { name: "Term I", startsOn: "2026-04-01", endsOn: "2026-09-30" };
  const SESSION_ROW = { id: "s1", starts_on: "2026-04-01", ends_on: "2027-03-31" };

  it("keeps a term inside its session, and says the session's dates", async () => {
    setup({ "academic_sessions.select": { data: SESSION_ROW } });
    expect(await addTerm("sunrise", "s1", { ...TERM, endsOn: "2027-04-30" })).toEqual({
      ok: false,
      error: "A term must fall inside its session (1 April 2026 to 31 March 2027).",
      field: "dates",
    });
  });

  it("names the term it would overlap", async () => {
    setup({
      "academic_sessions.select": { data: SESSION_ROW },
      "session_terms.select": { data: [{ id: "t1", name: "Term I", starts_on: "2026-04-01", ends_on: "2026-09-30" }] },
    });
    expect(await addTerm("sunrise", "s1", { name: "Term II", startsOn: "2026-09-30", endsOn: "2027-03-31" })).toMatchObject({
      ok: false,
      error: "These dates overlap Term I. Terms cannot overlap.",
    });
  });

  it("lets a term be a single day", async () => {
    setup({
      "academic_sessions.select": { data: SESSION_ROW },
      "session_terms.select": { data: [] },
      "session_terms.insert": { data: { id: "t9" } },
    });
    expect(await addTerm("sunrise", "s1", { name: "Exam day", startsOn: "2026-06-01", endsOn: "2026-06-01" })).toEqual({
      ok: true,
      id: "t9",
    });
  });

  it("adds a term to the session, in the school, and records it", async () => {
    const supabase = setup({
      "academic_sessions.select": { data: SESSION_ROW },
      "session_terms.select": { data: [] },
      "session_terms.insert": { data: { id: "t1" } },
    });
    expect(await addTerm("sunrise", "s1", TERM)).toEqual({ ok: true, id: "t1" });
    expect(supabase.callsFor("session_terms").find((c) => c.method === "insert")?.args[0]).toEqual({
      school_id: SCHOOL,
      session_id: "s1",
      name: "Term I",
      starts_on: "2026-04-01",
      ends_on: "2026-09-30",
    });
    expect(mockRecordEvent.mock.calls[0]![1]).toMatchObject({ entityType: "session_term", action: "session_term.created" });
  });

  it("changes a term, not counting it against itself", async () => {
    setup({
      "session_terms.select": (chain) =>
        chain.some((c) => c.method === "maybeSingle")
          ? { data: { session_id: "s1" } }
          : { data: [{ id: "t1", name: "Term I", starts_on: "2026-04-01", ends_on: "2026-09-30" }] },
      "academic_sessions.select": { data: SESSION_ROW },
      "session_terms.update": { data: [{ id: "t1" }] },
    });
    expect(await updateTerm("sunrise", "t1", { ...TERM, endsOn: "2026-10-15" })).toEqual({ ok: true, id: "t1" });
  });

  it("removes a term, or says it has gone", async () => {
    setup({ "session_terms.delete": { data: [{ id: "t1", name: "Term I" }] } });
    expect(await removeTerm("sunrise", "t1")).toEqual({ ok: true });
    setup({ "session_terms.delete": { data: [] } });
    expect(await removeTerm("sunrise", "t1")).toEqual({ ok: false, error: "That term no longer exists." });
  });
});
