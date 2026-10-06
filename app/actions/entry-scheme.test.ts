import { beforeEach, describe, expect, it, vi } from "vitest";
import { defaultKind } from "@/lib/permissions/catalogue";
import { createMockSupabase, type MockResponses } from "@/lib/test-utils/supabase-mock";

/**
 * Entry-level set-up's actions (docs/admissions.md, step 13), with the staff
 * check and the database mocked: who may, what is checked first, what is
 * sent, and the database's refusals in words. The database's own rules are
 * proven in the tenant-isolation suite.
 */

const { mockStaffForAction, mockRevalidatePath } = vi.hoisted(() => ({
  mockStaffForAction: vi.fn(),
  mockRevalidatePath: vi.fn(),
}));
vi.mock("@/lib/school/staff-actor", () => ({ staffForAction: mockStaffForAction }));
vi.mock("next/cache", () => ({ revalidatePath: mockRevalidatePath }));

import { publishEntryScheme, saveEntryCriteria, saveEntrySchedule, saveEntrySeats } from "./entry-scheme";

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const SCHOOL = id(1);
const SESSION = id(2);
const NURSERY = id(3);
const SCHEME = id(4);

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
});

describe("who sets entry level up", () => {
  it("the office and the admin; not a teacher", async () => {
    as("teacher");
    expect(await saveEntrySeats("sunrise", SESSION, [{ classLevelId: NURSERY, seats: 40 }])).toEqual({
      ok: false,
      error: "Only the school's admin, or whoever admits children, sets up entry-level admissions.",
    });
    as("office");
    expect(await saveEntrySeats("sunrise", SESSION, [{ classLevelId: NURSERY, seats: 40 }])).toEqual({ ok: true });
    as("admin");
    expect(await saveEntrySeats("sunrise", SESSION, [{ classLevelId: NURSERY, seats: 40 }])).toEqual({ ok: true });
    expect(mockRevalidatePath).toHaveBeenCalledWith("/[school]", "layout");
  });
});

describe("the parts", () => {
  it("sends the seats, leaving out a Class with none, and refuses a seat count out of range first", async () => {
    const supabase = as("office");
    await saveEntrySeats("sunrise", SESSION, [{ classLevelId: NURSERY, seats: 40 }, { classLevelId: id(5), seats: null }]);
    expect(sent(supabase, "save_entry_scheme")).toEqual({
      p_school_id: SCHOOL,
      p_session_id: SESSION,
      p_part: "classes",
      p_value: [{ class_level_id: NURSERY, seats: 40, general_fill: "points", groups: [] }],
    });
    expect(await saveEntrySeats("sunrise", SESSION, [{ classLevelId: NURSERY, seats: 1000 }])).toEqual({ ok: false, error: "Seats are a whole number from 1 to 999, or empty." });
  });

  it("sends each Class's set-aside seats and how its general seats are filled (step 13b), refusing groups the open seats can't hold", async () => {
    const supabase = as("office");
    const groups = [
      { kind: "management", seats: 30, fill: "discretion" },
      { kind: "sibling", seats: 22, fill: "lottery" },
    ] as const;
    expect(await saveEntrySeats("sunrise", SESSION, [{ classLevelId: NURSERY, seats: 150, generalFill: "lottery", groups: [...groups] }])).toEqual({ ok: true });
    expect(sent(supabase, "save_entry_scheme")).toMatchObject({
      p_part: "classes",
      p_value: [{ class_level_id: NURSERY, seats: 150, general_fill: "lottery", groups: [...groups] }],
    });
    expect(await saveEntrySeats("sunrise", SESSION, [{ classLevelId: NURSERY, seats: 40, groups: [{ kind: "sibling", seats: 31, fill: "lottery" }] }])).toEqual({
      ok: false,
      error: "Set-aside seats can't be more than the open seats, the three quarters left after the Directorate's lottery.",
    });
    expect(await saveEntrySeats("sunrise", SESSION, [{ classLevelId: NURSERY, seats: 40, groups: [{ kind: "management", seats: 5, fill: "points" }] }])).toEqual({
      ok: false,
      error: "Each group is listed once, filled by points or by lottery.",
    });
  });

  it("tidies the criteria as the database stores them, and refuses what it would refuse", async () => {
    const supabase = as("office");
    expect(
      await saveEntryCriteria("sunrise", SESSION, [
        { kind: "distance", answer: "bands", bands: [{ label: " Up to 2 km ", points: 80, localities: ["Pitampura", "pitampura ", "Rohini"] }] },
        { kind: "sibling", answer: "yes", points: 10 },
        { kind: "own_community", answer: "yes", points: 40, community: " Christian " },
        { kind: "birth_order", answer: "choice", choices: { first: 10, second: 5 } },
      ]),
    ).toEqual({ ok: true });
    expect(sent(supabase, "save_entry_scheme")).toMatchObject({
      p_part: "criteria",
      p_value: [
        { kind: "distance", bands: [{ label: "Up to 2 km", points: 80, localities: ["Pitampura", "Rohini"] }] },
        { kind: "sibling", points: 10 },
        { kind: "own_community", points: 40, community: "Christian" },
        { kind: "birth_order", choices: { first: 10, second: 5 } },
      ],
    });
    expect(await saveEntryCriteria("sunrise", SESSION, [{ kind: "sibling", answer: "yes", points: Number.NaN }])).toEqual({
      ok: false,
      error: "Points are a whole number from 0 to 1,000.",
    });
  });

  it("sends the dated steps only, and refuses a window that ends before it starts", async () => {
    const supabase = as("office");
    await saveEntrySchedule("sunrise", SESSION, [
      { step: "forms_open", startsOn: "2026-12-04", endsOn: null },
      { step: "later_list", startsOn: "", endsOn: null },
      { step: "first_queries", startsOn: "2027-01-24", endsOn: "2027-02-03" },
    ]);
    expect(sent(supabase, "save_entry_scheme")).toMatchObject({
      p_part: "steps",
      p_value: [
        { step: "forms_open", starts_on: "2026-12-04", ends_on: null },
        { step: "first_queries", starts_on: "2027-01-24", ends_on: "2027-02-03" },
      ],
    });
    expect(await saveEntrySchedule("sunrise", SESSION, [{ step: "first_queries", startsOn: "2027-02-03", endsOn: "2027-01-24" }])).toEqual({
      ok: false,
      error: "A date is missing, or a window ends before it starts.",
    });
  });
});

describe("publishing", () => {
  it("publishes the version the page showed", async () => {
    const supabase = as("office");
    expect(await publishEntryScheme("sunrise", SCHEME, "2026-10-06T10:00:00.123456+00:00")).toEqual({ ok: true });
    expect(sent(supabase, "publish_entry_scheme")).toEqual({ p_scheme_id: SCHEME, p_seen: "2026-10-06T10:00:00.123456+00:00" });
  });

  it("puts the database's refusals into words", async () => {
    for (const [hint, said] of [
      ["entry_scheme_changed", "Someone changed the scheme a moment ago. Reload the page, check it, then publish."],
      ["entry_scheme_incomplete", "The scheme isn't complete yet. See what is still needed."],
      ["entry_steps_order", "The schedule's dates are not in order."],
      ["entry_scheme_published", "This scheme is already published, so it can't change."],
    ] as const) {
      as("office", { "rpc.publish_entry_scheme": { error: { code: "23514", hint } } });
      expect(await publishEntryScheme("sunrise", SCHEME, "2026-10-06T10:00:00Z")).toEqual({ ok: false, error: said });
    }
    as("office", { "rpc.save_entry_scheme": { error: { code: "23514", hint: "entry_class_not_entry_level" } } });
    expect(await saveEntrySeats("sunrise", SESSION, [{ classLevelId: NURSERY, seats: 40 }])).toEqual({ ok: false, error: "Only Nursery, KG and Class I take entry-level admissions." });
    as("office", { "rpc.save_entry_scheme": { error: { code: "08006" } } });
    expect(await saveEntrySeats("sunrise", SESSION, [{ classLevelId: NURSERY, seats: 40 }])).toEqual({ ok: false, error: "Couldn't save. Try again in a moment." });
  });
});
