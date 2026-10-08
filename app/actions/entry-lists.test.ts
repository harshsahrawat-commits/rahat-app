import { beforeEach, describe, expect, it, vi } from "vitest";
import { defaultKind } from "@/lib/permissions/catalogue";
import { createMockSupabase, type MockResponses } from "@/lib/test-utils/supabase-mock";

/**
 * The lists' actions (docs/admissions.md, step 16), with the staff check and
 * the database mocked: who may, what is checked first, what is sent, and the
 * database's refusals in words. The database's own rules are proven in the
 * tenant-isolation suite.
 */

const { mockStaffForAction, mockRevalidatePath, mockSendListNotice } = vi.hoisted(() => ({
  mockStaffForAction: vi.fn(),
  mockRevalidatePath: vi.fn(),
  mockSendListNotice: vi.fn(),
}));
vi.mock("@/lib/school/staff-actor", () => ({ staffForAction: mockStaffForAction }));
vi.mock("next/cache", () => ({ revalidatePath: mockRevalidatePath }));
vi.mock("@/lib/email/list-notice", () => ({ sendListNotice: mockSendListNotice }));

import { buildList, confirmTwins, emailListFamilies, publishList, separateTwins } from "./entry-lists";

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const SCHOOL = id(1);
const SCHEME = id(2);
const NURSERY = id(3);
const LIST = id(4);

function as(kind: "office" | "teacher" | "admin", responses: MockResponses = {}) {
  const supabase = createMockSupabase({ user: { id: "u" }, responses });
  const role = kind === "admin" ? "admin" : kind;
  mockStaffForAction.mockResolvedValue({
    ok: true,
    actor: { supabase, schoolId: SCHOOL, slug: "sunrise", staffId: id(9), role, codes: defaultKind(kind === "admin" ? "admin" : kind)?.codes ?? [] },
  });
  return supabase;
}
const sent = (supabase: ReturnType<typeof createMockSupabase>, fn: string) => supabase.callsFor(`rpc.${fn}`)[0]?.args[0];

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
  mockSendListNotice.mockResolvedValue({ ok: true });
});

describe("who builds and publishes the lists", () => {
  it("whoever admits children; not the admin, who only sees, and not a teacher", async () => {
    for (const kind of ["admin", "teacher"] as const) {
      const supabase = as(kind);
      expect(await buildList("sunrise", SCHEME, NURSERY), kind).toEqual({ ok: false, error: "Only the staff who admit children build and publish the lists." });
      expect(supabase.callsFor("rpc.build_entry_list")).toHaveLength(0);
    }
    const supabase = as("office");
    expect(await buildList("sunrise", SCHEME, NURSERY)).toEqual({ ok: true });
    expect(sent(supabase, "build_entry_list")).toEqual({ p_scheme_id: SCHEME, p_class_level_id: NURSERY });
    expect(mockRevalidatePath).toHaveBeenCalledWith("/[school]", "layout");
  });
});

describe("what is sent", () => {
  it("publishes the draft the page showed; before the first list's day the families' email waits for it", async () => {
    const supabase = as("office", { "rpc.start_entry_list_notice": { error: { code: "23514", hint: "entry_list_not_public" } } });
    expect(await publishList("sunrise", LIST, "2026-10-07 10:00:00.123456+00")).toEqual({ ok: true, notice: "waiting" });
    expect(sent(supabase, "publish_entry_list")).toEqual({ p_list_id: LIST, p_seen: "2026-10-07 10:00:00.123456+00" });
    expect(sent(supabase, "start_entry_list_notice")).toEqual({ p_list_id: LIST });
    expect(mockSendListNotice).not.toHaveBeenCalled();
    expect(supabase.callsFor("rpc.note_entry_list_notice")).toHaveLength(0);
  });

  it("confirms two to four applications as twins, and separates a set; refusing what can't be twins first", async () => {
    const supabase = as("office");
    expect(await confirmTwins("sunrise", [id(5), id(6)])).toEqual({ ok: true });
    expect(sent(supabase, "confirm_entry_twins")).toEqual({ p_application_ids: [id(5), id(6)] });
    expect(await separateTwins("sunrise", id(7))).toEqual({ ok: true });
    expect(sent(supabase, "separate_entry_twins")).toEqual({ p_twin_set: id(7) });
    mockStaffForAction.mockClear();
    expect((await confirmTwins("sunrise", [id(5)])).ok).toBe(false);
    expect((await confirmTwins("sunrise", [id(5), "not-an-id"])).ok).toBe(false);
    expect(mockStaffForAction).not.toHaveBeenCalled();
  });
});

describe("the database's refusals, in words", () => {
  it.each([
    ["build_entry_list", "entry_list_unchecked", "Some claims in this Class are still to check. Settle them in Checking claims, then build the list."],
    ["build_entry_list", "entry_list_twins_apart", "Twins are placed in different seats, because one's claim to a group was refused. Check their claims, or separate them."],
    ["build_entry_list", "entry_list_published", "This list is published and fixed. Reload the page."],
    ["publish_entry_list", "entry_list_forms_open", "Forms are still open. Publish the list once they have closed."],
    ["publish_entry_list", "entry_list_draw_pending", "This list needs a draw of lots before it can be published."],
    ["publish_entry_list", "entry_list_stale", "The applications or their claims changed since the list was built. Build it again, then publish."],
    ["publish_entry_list", "entry_list_changed", "The list was built again a moment ago. Reload the page to see it."],
  ])("%s: %s", async (fn, hint, words) => {
    as("office", { [`rpc.${fn}`]: { error: { code: "23514", hint } } });
    const result = fn === "build_entry_list" ? await buildList("sunrise", SCHEME, NURSERY) : await publishList("sunrise", LIST, "2026-10-07");
    expect(result).toEqual({ ok: false, error: words });
  });

  it("twins already drawn (step 19) can't be confirmed or separated", async () => {
    const words = "These children have been in a draw of lots already, so whether they are twins can't be changed now.";
    as("office", { "rpc.confirm_entry_twins": { error: { code: "23514", hint: "entry_twins_drawn" } } });
    expect(await confirmTwins("sunrise", [id(5), id(6)])).toEqual({ ok: false, error: words });
    as("office", { "rpc.separate_entry_twins": { error: { code: "23514", hint: "entry_twins_drawn" } } });
    expect(await separateTwins("sunrise", id(7))).toEqual({ ok: false, error: words });
  });

  it("an unexpected failure says to try again", async () => {
    as("office", { "rpc.build_entry_list": { error: { code: "08006" } } });
    expect(await buildList("sunrise", SCHEME, NURSERY)).toEqual({ ok: false, error: "Couldn't save. Try again in a moment." });
  });
});

describe("the email to the families once the list is up (step 17)", () => {
  const [TARA, TARUN, CHEN, DEV] = [id(11), id(12), id(13), id(14)];
  /** A published Nursery list: twins Tara and Tarun offered, Chen waiting first, Dev with no sign-in email. */
  const up: MockResponses = {
    "rpc.start_entry_list_notice": { data: true },
    "entry_lists.select": { data: { scheme_id: SCHEME, class_level_id: NURSERY, round: "first" } },
    "entry_schemes.select": { data: { academic_sessions: { name: "2027-28" } } },
    "entry_scheme_steps.select": {
      data: [
        { step: "first_list", starts_on: "2027-01-23", ends_on: null },
        { step: "first_queries", starts_on: "2027-01-24", ends_on: "2027-02-03" },
        { step: "second_list", starts_on: "2027-02-09", ends_on: null },
      ],
    },
    "class_levels.select": { data: { name: "Nursery" } },
    "schools.select": { data: { name: "Sunrise School" } },
    "entry_criteria.select": { data: [{ kind: "distance" }, { kind: "girl_child" }] },
    "entry_criterion_kinds.select": { data: [{ code: "distance", label: "Distance from home", hint: null, answer: "bands", choices: null, minority_only: false }] },
    "entry_list_entries.select": {
      data: [
        { application_id: TARA, seat_group: "general", points: 75, breakdown: [{ kind: "distance", points: 70 }, { kind: "girl_child", points: 5 }], outcome: "offered", place: 1 },
        { application_id: TARUN, seat_group: "general", points: 70, breakdown: [{ kind: "distance", points: 70 }], outcome: "offered", place: 2 },
        { application_id: CHEN, seat_group: "general", points: 70, breakdown: [{ kind: "distance", points: 70 }, { kind: "sibling", points: 0 }], outcome: "waiting", place: 1 },
        { application_id: DEV, seat_group: "general", points: 50, breakdown: [{ kind: "distance", points: 50 }], outcome: "waiting", place: 2 },
      ],
    },
    "admission_applications.select": {
      data: [
        { id: TARA, reference: "ADM-1", first_name: "Tara", last_name: "Rao" },
        { id: TARUN, reference: "ADM-2", first_name: "Tarun", last_name: "Rao" },
        { id: CHEN, reference: "ADM-3", first_name: "Chen", last_name: null },
        { id: DEV, reference: "ADM-4", first_name: "Dev", last_name: "Rao" },
      ],
    },
    "admission_application_people.select": {
      data: [
        { application_id: TARA, full_name: "Neha Rao", email: "Neha@Example.test" },
        { application_id: TARUN, full_name: "Neha Rao", email: "neha@example.test" },
        { application_id: CHEN, full_name: "Li Chen", email: "li@example.test" },
      ],
    },
  };

  it("on the list's day, publishing emails each family once, twins together, with places and points; and records the counts", async () => {
    const supabase = as("office", up);
    expect(await publishList("sunrise", LIST, "2026-10-07")).toEqual({ ok: true, notice: { sent: 2, failed: 1 } });
    expect(mockSendListNotice).toHaveBeenCalledTimes(2);
    expect(mockSendListNotice).toHaveBeenCalledWith({
      to: "neha@example.test",
      round: "first",
      // Waiting families hear when the next list goes up (step 21b).
      nextListOn: "2027-02-09",
      parentName: "Neha Rao",
      children: [
        {
          name: "Tara Rao",
          reference: "ADM-1",
          place: { kind: "offered" },
          seats: "the general seats",
          points: 75,
          breakdown: [
            { label: "Distance", points: 70 },
            { label: "Girl child", points: 5 },
          ],
        },
        { name: "Tarun Rao", reference: "ADM-2", place: { kind: "offered" }, seats: "the general seats", points: 70, breakdown: [{ label: "Distance", points: 70 }] },
      ],
      school: "Sunrise School",
      className: "Nursery",
      sessionName: "2027-28",
      queries: { from: "2027-01-24", until: "2027-02-03" },
      // The day before the second list (step 21a).
      admitBy: "2027-02-08",
    });
    // Chen's claim to a criterion the scheme doesn't have is left out of the points.
    expect(mockSendListNotice).toHaveBeenCalledWith(
      expect.objectContaining({ to: "li@example.test", children: [expect.objectContaining({ place: { kind: "waiting", place: 1 }, breakdown: [{ label: "Distance", points: 70 }] })] }),
    );
    // Dev's family has no sign-in email: counted as not emailed, for the office to tell another way.
    expect(sent(supabase, "note_entry_list_notice")).toEqual({ p_list_id: LIST, p_sent: 2, p_failed: 1 });
  });

  it("a second list names itself, takes questions in its own window, and gives until the day before the later list (step 21b)", async () => {
    const steps = [
      { step: "first_list", starts_on: "2027-01-23", ends_on: null },
      { step: "first_queries", starts_on: "2027-01-24", ends_on: "2027-02-03" },
      { step: "second_list", starts_on: "2027-02-09", ends_on: null },
      { step: "second_queries", starts_on: "2027-02-10", ends_on: "2027-02-16" },
      { step: "later_list", starts_on: "2027-03-05", ends_on: null },
      { step: "closing", starts_on: "2027-03-19", ends_on: null },
    ];
    as("office", { ...up, "entry_lists.select": { data: { scheme_id: SCHEME, class_level_id: NURSERY, round: "second" } }, "entry_scheme_steps.select": { data: steps } });
    await publishList("sunrise", LIST, "2026-10-07");
    expect(mockSendListNotice).toHaveBeenCalledWith(
      expect.objectContaining({ round: "second", queries: { from: "2027-02-10", until: "2027-02-16" }, admitBy: "2027-03-04", nextListOn: "2027-03-05" }),
    );
    mockSendListNotice.mockClear();
    // The later list is the last: no window for questions, until closing, and no next list.
    as("office", { ...up, "entry_lists.select": { data: { scheme_id: SCHEME, class_level_id: NURSERY, round: "later" } }, "entry_scheme_steps.select": { data: steps } });
    await publishList("sunrise", LIST, "2026-10-07");
    expect(mockSendListNotice).toHaveBeenCalledWith(expect.objectContaining({ round: "later", queries: null, admitBy: "2027-03-19", nextListOn: null }));
  });

  it("from the Lists page: sends once; a second press finds it gone already", async () => {
    as("office", up);
    expect(await emailListFamilies("sunrise", LIST)).toEqual({ ok: true, notice: { sent: 2, failed: 1 } });
    const supabase = as("office", { ...up, "rpc.start_entry_list_notice": { data: false } });
    mockSendListNotice.mockClear();
    expect(await emailListFamilies("sunrise", LIST)).toEqual({ ok: true, notice: "done" });
    expect(mockSendListNotice).not.toHaveBeenCalled();
    expect(supabase.callsFor("rpc.note_entry_list_notice")).toHaveLength(0);
  });

  it("refuses before the day, an unpublished list, and anyone who doesn't admit children", async () => {
    as("office", { "rpc.start_entry_list_notice": { error: { code: "23514", hint: "entry_list_not_public" } } });
    expect(await emailListFamilies("sunrise", LIST)).toEqual({ ok: false, error: "The list is not up until its day. Email the families then." });
    as("office", { "rpc.start_entry_list_notice": { error: { code: "23514", hint: "entry_list_not_published" } } });
    expect(await emailListFamilies("sunrise", LIST)).toEqual({ ok: false, error: "Publish the list before emailing the families." });
    for (const kind of ["admin", "teacher"] as const) {
      const supabase = as(kind, up);
      expect((await emailListFamilies("sunrise", LIST)).ok, kind).toBe(false);
      expect(supabase.calls).toHaveLength(0);
    }
    expect(mockSendListNotice).not.toHaveBeenCalled();
  });

  it("an email that fails is counted, and a read that fails still records the attempt; the list stays published", async () => {
    mockSendListNotice.mockResolvedValueOnce({ ok: false, skipped: false, error: "resend_500" });
    let supabase = as("office", up);
    expect(await emailListFamilies("sunrise", LIST)).toEqual({ ok: true, notice: { sent: 1, failed: 2 } });
    supabase = as("office", { ...up, "schools.select": { error: { code: "08006" } } });
    expect(await emailListFamilies("sunrise", LIST)).toEqual({ ok: true, notice: { sent: 0, failed: 1 } });
    expect(sent(supabase, "note_entry_list_notice")).toEqual({ p_list_id: LIST, p_sent: 0, p_failed: 1 });
  });
});
