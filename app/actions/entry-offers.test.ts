import { beforeEach, describe, expect, it, vi } from "vitest";
import { defaultKind } from "@/lib/permissions/catalogue";
import { createMockSupabase, type MockResponses } from "@/lib/test-utils/supabase-mock";

/**
 * Ending an offered seat (docs/admissions.md, steps 21a and 21b), with the staff
 * check, the database and the email mocked: who may, what is checked first,
 * what is sent, who is emailed, and the database's refusals in words. The
 * rules themselves are the database's, proven in the tenant-isolation suite.
 */

const { mockStaffForAction, mockRevalidatePath, mockSend } = vi.hoisted(() => ({
  mockStaffForAction: vi.fn(),
  mockRevalidatePath: vi.fn(),
  mockSend: vi.fn(),
}));
vi.mock("@/lib/school/staff-actor", () => ({ staffForAction: mockStaffForAction }));
vi.mock("next/cache", () => ({ revalidatePath: mockRevalidatePath }));
vi.mock("@/lib/email/offer-ended", () => ({ sendOfferEnded: mockSend }));

import { endOffer, lapseOffers } from "./entry-offers";

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const [TARA, TARUN] = [id(11), id(12)];

function as(kind: "office" | "teacher" | "admin", responses: MockResponses = {}) {
  const supabase = createMockSupabase({ user: { id: "u" }, responses });
  mockStaffForAction.mockResolvedValue({ ok: true, actor: { supabase, schoolId: id(1), slug: "sunrise", staffId: id(9), role: kind, codes: defaultKind(kind)?.codes ?? [] } });
  return supabase;
}

const family: MockResponses = {
  "rpc.end_entry_offer": { data: [TARA, TARUN] },
  "admission_applications.select": {
    data: [
      { id: TARA, reference: "ADM-1", first_name: "Tara", last_name: "Rao", entry_scheme_id: id(2), class_level_id: id(3), class_levels: { name: "Nursery" } },
      { id: TARUN, reference: "ADM-2", first_name: "Tarun", last_name: "Rao", entry_scheme_id: id(2), class_level_id: id(3), class_levels: { name: "Nursery" } },
    ],
  },
  "admission_application_people.select": { data: [{ application_id: TARA, full_name: "Neha Rao", email: "neha@example.test" }] },
  "schools.select": { data: { name: "Sunrise School" } },
  // The list the offer was on, as its ending names it.
  "entry_offer_ends.select": { data: { list_id: id(4), entry_lists: { round: "first" } } },
  "entry_scheme_steps.select": {
    data: [
      { step: "first_list", starts_on: "2027-01-23" },
      { step: "second_list", starts_on: "2027-02-09" },
    ],
  },
  "entry_criterion_kinds.select": { data: [{ code: "distance", label: "Distance from home", hint: null, answer: "bands", choices: null, minority_only: false }] },
  "entry_list_entries.select": { data: { seat_group: "general" } },
};

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
  mockSend.mockResolvedValue({ ok: true });
});

describe("ending an offered seat", () => {
  it("an original that didn't match: sent with its claim, and the family told once, twins together", async () => {
    const supabase = as("office", family);
    expect(await endOffer("sunrise", TARA, "original_mismatch", "distance", " Bill in another name ")).toEqual({ ok: true, emailedTo: "neha@example.test", emailFailed: false });
    expect(supabase.callsFor("rpc.end_entry_offer")[0]?.args[0]).toEqual({ p_application_id: TARA, p_reason: "original_mismatch", p_claim_kind: "distance", p_note: "Bill in another name" });
    expect(mockSend).toHaveBeenCalledTimes(1);
    expect(mockSend).toHaveBeenCalledWith({
      to: "neha@example.test",
      parentName: "Neha Rao",
      children: [
        { name: "Tara Rao", reference: "ADM-1" },
        { name: "Tarun Rao", reference: "ADM-2" },
      ],
      school: "Sunrise School",
      className: "Nursery",
      seats: "the general seats",
      reason: "original_mismatch",
      claim: "Distance from home",
    });
    expect(mockRevalidatePath).toHaveBeenCalledWith("/[school]", "layout");
  });

  it("lapsed: the family is told the day it had until", async () => {
    as("office", { ...family, "rpc.end_entry_offer": { data: [TARA] } });
    await endOffer("sunrise", TARA, "lapsed", null, "");
    expect(mockSend).toHaveBeenCalledWith(expect.objectContaining({ reason: "lapsed", deadline: "2027-02-08" }));
  });

  it("lapsed on the second list: the family had until the day before the later list", async () => {
    as("office", {
      ...family,
      "rpc.end_entry_offer": { data: [TARA] },
      "entry_offer_ends.select": { data: { list_id: id(5), entry_lists: { round: "second" } } },
      "entry_scheme_steps.select": {
        data: [
          { step: "first_list", starts_on: "2027-01-23" },
          { step: "second_list", starts_on: "2027-02-09" },
          { step: "later_list", starts_on: "2027-03-05" },
          { step: "closing", starts_on: "2027-03-19" },
        ],
      },
    });
    await endOffer("sunrise", TARA, "lapsed", null, "");
    expect(mockSend).toHaveBeenCalledWith(expect.objectContaining({ reason: "lapsed", deadline: "2027-03-04" }));
  });

  it("turned down: no email, the family told the school", async () => {
    const supabase = as("office", family);
    expect(await endOffer("sunrise", TARA, "turned_down", null, "")).toEqual({ ok: true, emailedTo: null, emailFailed: false });
    expect(supabase.callsFor("rpc.end_entry_offer")[0]?.args[0]).toEqual({ p_application_id: TARA, p_reason: "turned_down" });
    expect(mockSend).not.toHaveBeenCalled();
  });

  it("not the admin, who only sees, or a teacher; and checks before asking", async () => {
    for (const kind of ["admin", "teacher"] as const) {
      const supabase = as(kind, family);
      expect((await endOffer("sunrise", TARA, "turned_down", null, "")).ok, kind).toBe(false);
      expect(supabase.calls).toHaveLength(0);
    }
    mockStaffForAction.mockClear();
    expect((await endOffer("sunrise", TARA, "original_mismatch", null, "")).ok).toBe(false);
    expect((await endOffer("sunrise", TARA, "turned_down", "distance", "")).ok).toBe(false);
    expect((await endOffer("sunrise", "not-an-id", "turned_down", null, "")).ok).toBe(false);
    expect((await endOffer("sunrise", TARA, "turned_down", null, "x".repeat(301))).ok).toBe(false);
    expect(mockStaffForAction).not.toHaveBeenCalled();
  });

  it("puts the database's refusals into words, and says when the email couldn't go", async () => {
    for (const [hint, words] of [
      ["entry_offer_closed", "This offer isn't open any more. Reload the page."],
      ["entry_offer_not_lapsed", "The family still has time: mark it lapsed after its last day."],
      ["entry_offer_claim", "That claim didn't earn points, so its original isn't checked."],
    ]) {
      as("office", { "rpc.end_entry_offer": { error: { code: "23514", hint } } });
      expect(await endOffer("sunrise", TARA, "lapsed", null, ""), hint).toEqual({ ok: false, error: words });
    }
    mockSend.mockResolvedValue({ ok: false, skipped: true });
    as("office", family);
    expect(await endOffer("sunrise", TARA, "lapsed", null, "")).toEqual({ ok: true, emailedTo: null, emailFailed: true });
  });
});

describe("marking the offers past their last day lapsed, before a later list (step 21b)", () => {
  it("ends each, twins once, emails each family, and leaves the ones settled meanwhile", async () => {
    const supabase = as("office", family);
    const calls: string[] = [];
    supabase.rpc = vi.fn(async (_name: string, args: { p_application_id: string }) => {
      calls.push(args.p_application_id);
      if (args.p_application_id === id(13)) return { data: null, error: { code: "23514", hint: "entry_offer_closed" } };
      return { data: args.p_application_id === TARA ? [TARA, TARUN] : [args.p_application_id], error: null };
    }) as unknown as typeof supabase.rpc;
    expect(await lapseOffers("sunrise", [TARA, TARUN, id(13), id(14)])).toEqual({ ok: true, lapsed: 3, emailed: 2, notEmailed: 0 });
    // Tarun ended with Tara, so he is not asked again.
    expect(calls).toEqual([TARA, id(13), id(14)]);
    expect(mockSend).toHaveBeenCalledTimes(2);
  });

  it("only for whoever admits children, and only real applications", async () => {
    for (const kind of ["admin", "teacher"] as const) {
      as(kind, family);
      expect((await lapseOffers("sunrise", [TARA])).ok, kind).toBe(false);
    }
    mockStaffForAction.mockClear();
    expect((await lapseOffers("sunrise", [])).ok).toBe(false);
    expect((await lapseOffers("sunrise", ["not-an-id"])).ok).toBe(false);
    expect(mockStaffForAction).not.toHaveBeenCalled();
  });

  it("stops at a refusal it can't pass over, and says it", async () => {
    as("office", { "rpc.end_entry_offer": { error: { code: "42501" } } });
    expect(await lapseOffers("sunrise", [TARA])).toEqual({ ok: false, error: expect.any(String) });
  });
});
