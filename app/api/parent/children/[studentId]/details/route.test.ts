import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createMockSupabase, type MockResponses } from "@/lib/test-utils/supabase-mock";

const { mockResolveApiSession } = vi.hoisted(() => ({ mockResolveApiSession: vi.fn() }));
vi.mock("@/lib/supabase/api-session", () => ({ resolveApiSession: mockResolveApiSession }));

import { GET, POST } from "./route";

/**
 * The family's page reading and changing a child's details (the
 * families-own-details plan, P2), with the session and the database mocked:
 * what the page is sent, what family_change_detail(),
 * family_set_emergency_contact() and family_change_health() are asked, and
 * their refusals in words. Who
 * may change what, and every value's rule, is proven in the tenant-isolation
 * suite (20261222110000, 20261222130000).
 */

const SCHOOL = "00000000-0000-4000-8000-000000000001";
const KABIR = "11111111-2222-4333-8444-555555555555";
const RIYA = "11111111-2222-4333-8444-666666666666";
const SUNITA = "00000000-0000-4000-8000-0000000000a1"; // mother, no sign-in of her own
const RAJESH = "00000000-0000-4000-8000-0000000000a2"; // father, holds the family's sign-in
const OTHER = "00000000-0000-4000-8000-0000000000a3"; // a parent who signs in separately
// Sunday 3 January 2027, 10:30 am in India.
const NOW = new Date("2027-01-03T05:00:00Z");

const responses = (over: MockResponses = {}): MockResponses => ({
  "rpc.parent_children_display": { data: [{ student_id: KABIR, school_id: SCHOOL, school_name: "Dev School", class_label: "4-A" }] },
  "students.select": { data: { id: KABIR, full_name: "Kabir Mehta" } },
  "rpc.child_record": {
    data: [
      {
        student_id: KABIR,
        sees_details: true,
        date_of_birth: "2018-03-21",
        sees_family: true,
        father_name: "Rajesh Mehta",
        mother_name: "Sunita Mehta",
        aadhaar: "234567890123",
        address: "14 Civil Lines,\nJaipur 302006",
        sees_gender_and_category: true,
        gender: "boy",
        social_category: "obc",
      },
    ],
  },
  "rpc.child_family_contacts": {
    data: [
      { guardian_id: SUNITA, full_name: "Sunita Mehta", relation: "mother", phone: "9800000001", email: null, is_primary_contact: true, pan: "ABCDE1234F", blood_group: "B+", holds_sign_in: false },
      { guardian_id: RAJESH, full_name: "Rajesh Mehta", relation: "father", phone: "9876543210", email: "mehta@example.com", is_primary_contact: false, pan: null, blood_group: null, holds_sign_in: true, contact_email: "rajesh.office@mehta.test" },
      { guardian_id: OTHER, full_name: "Asha Rao", relation: "mother", phone: null, email: "asha@example.com", is_primary_contact: false, pan: null, blood_group: null, holds_sign_in: true },
    ],
  },
  "student_emergency_contacts.select": { data: [{ position: 2, full_name: "Meena Shah", relation: "aunt", phone: "9822222222" }, { position: 1, full_name: "Ramesh Mehta", relation: "uncle", phone: "9811111111" }] },
  "rpc.child_detail_changes": {
    data: [
      { id: "c2", field: "address", guardian_id: null, position: null, old_value: null, new_value: "14 Civil Lines,\nJaipur 302006", changed_by_name: "Sunita Mehta", changed_by_relation: "mother", changed_at: "2027-01-03T04:50:00Z" },
      { id: "c1", field: "date_of_birth", guardian_id: null, position: null, old_value: "2018-03-12", new_value: "2018-03-21", changed_by_name: "Sunita Mehta", changed_by_relation: "mother", changed_at: "2027-01-03T04:40:00Z" },
    ],
  },
  "guardians.select": { data: { id: RAJESH } },
  "rpc.family_change_detail": { data: null },
  "rpc.family_set_emergency_contact": { data: null },
  "rpc.family_child_health": { data: [{ blood_group: "B+", conditions: "Asthma", allergies: null, medicines: "Salbutamol inhaler when wheezy" }] },
  "rpc.family_change_health": { data: null },
  "rpc.child_details_confirmation": { data: [{ needed_since: "2026-03-31T18:30:00Z", reason: null, confirmed_at: null, confirmed_by_name: null, confirmed_by_relation: null }] },
  "rpc.child_detail_checks": { data: [{ id: "k1", field: "address", note: "The pin code looks wrong", asked_by_name: "Mrs Gupta", asked_at: "2027-01-02T05:00:00Z" }] },
  "rpc.family_confirm_details": { data: "2027-01-03T05:00:00Z" },
  ...over,
});

function signedIn(over: MockResponses = {}) {
  const userId = `p-${Math.random()}`;
  const supabase = createMockSupabase({ user: { id: userId }, responses: responses(over) });
  mockResolveApiSession.mockResolvedValue({ supabase, user: { id: userId }, via: "cookie" });
  return { supabase, userId };
}

const at = (studentId = KABIR) => ({ params: Promise.resolve({ studentId }) });
const get = () => new Request(`http://localhost/api/parent/children/${KABIR}/details`);
const post = (body: unknown) =>
  new Request(`http://localhost/api/parent/children/${KABIR}/details`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });

beforeEach(() => {
  vi.clearAllMocks();
  vi.useFakeTimers({ toFake: ["Date"], now: NOW });
  vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => {
  vi.useRealTimers();
});

describe("GET /api/parent/children/[studentId]/details", () => {
  it("401s when signed out", async () => {
    mockResolveApiSession.mockResolvedValue(null);
    expect((await GET(get(), at())).status).toBe(401);
  });

  it("sends Kabir's details, his parents, his two emergency contacts in order and every change, private and uncached", async () => {
    const { supabase, userId } = signedIn();
    const res = await GET(get(), at());
    expect(res.status).toBe(200);
    expect(res.headers.get("Cache-Control")).toBe("private, no-store");
    const body = await res.json();
    expect(body.today).toBe("2027-01-03");
    expect(body.signedIn).toBe(userId);
    expect(body.details).toMatchObject({
      fullName: "Kabir Mehta",
      dateOfBirth: "2018-03-21",
      fatherName: "Rajesh Mehta",
      motherName: "Sunita Mehta",
      aadhaar: "234567890123",
      gender: "boy",
      socialCategory: "obc",
      address: "14 Civil Lines,\nJaipur 302006",
      emergencyContacts: [
        { position: 1, name: "Ramesh Mehta", relation: "uncle", phone: "9811111111" },
        { position: 2, name: "Meena Shah", relation: "aunt", phone: "9822222222" },
      ],
      // His standing health facts (family_child_health()); the school's dated notes are never asked for.
      health: { blood_group: "B+", conditions: "Asthma", allergies: null, medicines: "Salbutamol inhaler when wheezy" },
    });
    expect(supabase.callsFor("student_health_notes")).toEqual([]);
    expect(body.details.changes.map((c: { field: string; oldValue: string | null; byName: string }) => [c.field, c.oldValue, c.byName])).toEqual([
      ["address", null, "Sunita Mehta"],
      ["date_of_birth", "2018-03-12", "Sunita Mehta"],
    ]);
    // The family's sign-in speaks for the mother with no sign-in and for the father who holds it, never for a parent who signs in separately.
    expect(body.details.parents.map((p: { name: string; speaksFor: boolean }) => [p.name, p.speaksFor])).toEqual([
      ["Sunita Mehta", true],
      ["Rajesh Mehta", true],
      ["Asha Rao", false],
    ]);
    // The father whose sign-in this is sees his contact email, which he alone sets here (reading 5; 20261222175000).
    expect(body.details.parents.map((p: { name: string; you: boolean; contactEmail: string | null }) => [p.name, p.you, p.contactEmail])).toEqual([
      ["Sunita Mehta", false, null],
      ["Rajesh Mehta", true, "rajesh.office@mehta.test"],
      ["Asha Rao", false, null],
    ]);
    // The family's page never carries a parent's sign-in email.
    expect(JSON.stringify(body)).not.toContain("example.com");
    // Its own record is found by the sign-in, at the child's school.
    const me = supabase.callsFor("guardians");
    expect(me).toContainEqual(expect.objectContaining({ method: "eq", args: ["user_id", userId] }));
    expect(me).toContainEqual(expect.objectContaining({ method: "eq", args: ["school_id", SCHOOL] }));
  });

  it("404s for a child the access rule lets a member of staff read but who is not their own, as for a made-up id", async () => {
    signedIn({ "rpc.parent_children_display": { data: [{ student_id: RIYA, school_id: SCHOOL, school_name: "Dev School", class_label: "2-B" }] } });
    const staff = await GET(get(), at());
    expect(staff.status).toBe(404);
    expect(await staff.json()).toEqual({ ok: false, error: "That child isn't on your list." });
    const { supabase } = signedIn();
    const madeUp = await GET(get(), at("not-an-id"));
    expect(madeUp.status).toBe(404);
    expect(supabase.calls).toEqual([]);
  });

  it("Kabir's details read Unconfirmed and carry Mrs Gupta's open check on his address, so the page can show both (checks 6 and 7)", async () => {
    signedIn();
    const body = await (await GET(get(), at())).json();
    expect(body.confirmation).toEqual({ neededSince: "2026-03-31T18:30:00Z", confirmedAt: null, byName: null, byRelation: null, reason: null });
    expect(body.checks).toEqual([{ id: "k1", field: "address", note: "The pin code looks wrong", askedBy: "Mrs Gupta", askedAt: "2027-01-02T05:00:00Z" }]);
  });

  it("502s when the confirmation cannot be read, never a page that says nothing is due", async () => {
    signedIn({ "rpc.child_details_confirmation": { error: { message: "down" } } });
    expect((await GET(get(), at())).status).toBe(502);
  });

  it("502s when the school's open checks cannot be read, never a page that says nothing was asked", async () => {
    signedIn({ "rpc.child_detail_checks": { error: { message: "down" } } });
    expect((await GET(get(), at())).status).toBe(502);
  });

  it("502s when a read fails, never an empty page", async () => {
    signedIn({ "rpc.child_detail_changes": { error: { message: "down" } } });
    const res = await GET(get(), at());
    expect(res.status).toBe(502);
    expect(await res.json()).toEqual({ ok: false, error: "Couldn't load right now. Try again in a moment." });
  });
});

describe("POST /api/parent/children/[studentId]/details", () => {
  it("Sunita confirms Kabir's details, naming herself (check 6)", async () => {
    const { supabase } = signedIn();
    const res = await POST(post({ kind: "confirm", who: SUNITA, seen: "2027-01-02T05:00:00.123456+00:00" }), at());
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ ok: true });
    // The latest ask her page showed goes with it as the database wrote it, so a later ask stays open.
    expect(supabase.callsFor("rpc.family_confirm_details").map((c) => c.args[0])).toEqual([{ p_student: KABIR, p_who: SUNITA, p_asks_seen: "2027-01-02T05:00:00.123456+00:00" }]);
  });

  it("A confirmation after Kabir's last day is told the details are closed; one naming nobody is refused before it reaches the database", async () => {
    signedIn({ "rpc.family_confirm_details": { error: { code: "42501", message: "only the family" } } });
    const late = await POST(post({ kind: "confirm", who: SUNITA }), at());
    expect(late.status).toBe(409);
    const { supabase } = signedIn();
    const nobody = await POST(post({ kind: "confirm" }), at());
    expect(nobody.status).toBe(400);
    expect((await POST(post({ kind: "confirm", who: SUNITA, seen: "yesterday-ish" }), at())).status).toBe(400);
    expect(supabase.callsFor("rpc.family_confirm_details")).toEqual([]);
  });

  it("Sunita corrects Kabir's date of birth to 21 March: the change is saved in her name, with no reason asked", async () => {
    const { supabase } = signedIn();
    const res = await POST(post({ kind: "detail", field: "date_of_birth", value: "2018-03-21", who: SUNITA }), at());
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ ok: true });
    expect(supabase.callsFor("rpc.family_change_detail")[0]?.args[0]).toEqual({ p_student: KABIR, p_field: "date_of_birth", p_value: "2018-03-21", p_who: SUNITA });
  });

  it("Kabir's father, on the family's sign-in, changes his own phone: the change names him as the parent it belongs to", async () => {
    const { supabase } = signedIn();
    const res = await POST(post({ kind: "detail", field: "parent_phone", value: "98765 43210", who: RAJESH, parent: RAJESH }), at());
    expect(res.status).toBe(200);
    expect(supabase.callsFor("rpc.family_change_detail")[0]?.args[0]).toEqual({
      p_student: KABIR,
      p_field: "parent_phone",
      p_value: "98765 43210",
      p_who: RAJESH,
      p_guardian: RAJESH,
    });
  });

  it("Aarav's mother adds his Aadhaar and her PAN later, and a blank value takes a detail away", async () => {
    const { supabase } = signedIn();
    await POST(post({ kind: "detail", field: "aadhaar", value: "2345 6789 0123", who: SUNITA }), at());
    await POST(post({ kind: "detail", field: "parent_pan", value: "abcde1234f", who: SUNITA, parent: SUNITA }), at());
    await POST(post({ kind: "detail", field: "aadhaar", value: null, who: SUNITA }), at());
    expect(supabase.callsFor("rpc.family_change_detail").map((c) => (c.args[0] as { p_field: string; p_value: string | null }).p_value)).toEqual([
      "2345 6789 0123",
      "abcde1234f",
      null,
    ]);
  });

  it("Sunita picks Kabir's category, and a value that is on no list comes back in words", async () => {
    const { supabase } = signedIn();
    expect((await POST(post({ kind: "detail", field: "social_category", value: "obc", who: SUNITA }), at())).status).toBe(200);
    expect(supabase.callsFor("rpc.family_change_detail")[0]?.args[0]).toEqual({ p_student: KABIR, p_field: "social_category", p_value: "obc", p_who: SUNITA });
    signedIn({ "rpc.family_change_detail": { error: { code: "22023", message: "a gender is one of girl, boy or transgender", hint: "gender" } } });
    const res = await POST(post({ kind: "detail", field: "gender", value: "lad", who: SUNITA }), at());
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ ok: false, error: "Pick a gender from the list.", field: "gender" });
  });

  it("Aarav's mother records his asthma and takes an allergy away: each is saved in her name (audit F-002 b)", async () => {
    const { supabase } = signedIn();
    await POST(post({ kind: "health", field: "conditions", value: "Asthma", who: SUNITA }), at());
    await POST(post({ kind: "health", field: "allergies", value: null, who: SUNITA }), at());
    expect(supabase.callsFor("rpc.family_change_health").map((c) => c.args[0])).toEqual([
      { p_student: KABIR, p_field: "conditions", p_value: "Asthma", p_who: SUNITA },
      { p_student: KABIR, p_field: "allergies", p_value: null, p_who: SUNITA },
    ]);
  });

  it("answers a saved change with the details as they now stand, so the page never offers the old value again (#1767)", async () => {
    signedIn();
    const res = await POST(post({ kind: "detail", field: "address", value: "14 Civil Lines, Jaipur", who: SUNITA }), at());
    expect(await res.json()).toMatchObject({ ok: true, now: { details: { address: "14 Civil Lines,\nJaipur 302006" }, signedIn: expect.any(String) } });
  });

  it("still says a change is saved when the read after it fails", async () => {
    signedIn({ "rpc.child_record": { data: null, error: { message: "timeout" } } });
    vi.spyOn(console, "error").mockImplementation(() => {});
    const res = await POST(post({ kind: "detail", field: "address", value: "14 Civil Lines, Jaipur", who: SUNITA }), at());
    expect(await res.json()).toMatchObject({ ok: true });
  });

  it("puts a refused blood group into words", async () => {
    signedIn({ "rpc.family_change_health": { error: { code: "22023", message: "a blood group is one of A+, A-, B+, B-, AB+, AB-, O+ or O-", hint: "blood_group" } } });
    const res = await POST(post({ kind: "health", field: "blood_group", value: "C+", who: SUNITA }), at());
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ ok: false, error: "Pick a blood group from the list.", field: "blood_group" });
  });

  it("sets and takes away an emergency contact", async () => {
    const { supabase } = signedIn();
    await POST(post({ kind: "emergency", position: 2, name: "Meena Shah", relation: "aunt", phone: "9822222222", who: SUNITA }), at());
    await POST(post({ kind: "emergency", position: 2, name: "", relation: null, phone: null, who: SUNITA }), at());
    expect(supabase.callsFor("rpc.family_set_emergency_contact").map((c) => c.args[0])).toEqual([
      { p_student: KABIR, p_position: 2, p_full_name: "Meena Shah", p_relation: "aunt", p_phone: "9822222222", p_who: SUNITA },
      { p_student: KABIR, p_position: 2, p_full_name: "", p_relation: null, p_phone: null, p_who: SUNITA },
    ]);
  });

  it("refuses before asking the database: no one named, a detail the school keeps, a parent's detail naming no parent, a third emergency contact, a giant value", async () => {
    const { supabase } = signedIn();
    const cases: Array<[unknown, string]> = [
      [{ kind: "detail", field: "address", value: "x" }, "who"],
      [{ kind: "detail", field: "admission_no", value: "DEV-9", who: SUNITA }, "field"],
      [{ kind: "detail", field: "parent_phone", value: "9811111111", who: SUNITA }, "guardian"],
      [{ kind: "emergency", position: 3, name: "Third", relation: "aunt", phone: "9833333333", who: SUNITA }, "position"],
      // Longer than any detail the database keeps (a health fact is at most 500 letters, 20261222130000).
      [{ kind: "detail", field: "address", value: "x".repeat(601), who: SUNITA }, "address"],
      [{ kind: "health", field: "allergies", value: "x".repeat(601), who: SUNITA }, "allergies"],
      // The medical room's own notes are not the family's to write.
      [{ kind: "health", field: "notes", value: "Anything", who: SUNITA }, "field"],
      [{ kind: "nothing", who: SUNITA }, "field"],
    ];
    for (const [body, field] of cases) {
      const res = await POST(post(body), at());
      expect(res.status, field).toBe(400);
      expect((await res.json()).field, field).toBe(field);
    }
    expect(supabase.callsFor("rpc.family_change_detail")).toEqual([]);
    expect(supabase.callsFor("rpc.family_set_emergency_contact")).toEqual([]);
    expect(supabase.callsFor("rpc.family_change_health")).toEqual([]);
  });

  it("puts the database's refusal into words and names the detail", async () => {
    signedIn({ "rpc.family_change_detail": { error: { code: "22023", message: "an Aadhaar number has 12 digits", hint: "aadhaar" } } });
    const res = await POST(post({ kind: "detail", field: "aadhaar", value: "1234", who: SUNITA }), at());
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ ok: false, error: "An Aadhaar number has 12 digits.", field: "aadhaar" });
  });

  it("After Kabir's last day his family is told his details are closed; another family's child stays a 404", async () => {
    const refusal = { "rpc.family_change_detail": { error: { code: "42501", message: "only the child's family changes his details" } } };
    signedIn(refusal);
    const own = await POST(post({ kind: "detail", field: "address", value: "Elsewhere", who: SUNITA }), at());
    expect(own.status).toBe(409);
    expect(await own.json()).toEqual({ ok: false, error: "These details can't be changed any more." });
    signedIn({ ...refusal, "rpc.parent_children_display": { data: [] } });
    const stranger = await POST(post({ kind: "detail", field: "address", value: "Elsewhere", who: SUNITA }), at());
    expect(stranger.status).toBe(404);
    expect(await stranger.json()).toEqual({ ok: false, error: "That child isn't on your list." });
  });

  it("502s when the save fails for no reason of the family's", async () => {
    signedIn({ "rpc.family_change_detail": { error: { code: "XX000", message: "down" } } });
    const res = await POST(post({ kind: "detail", field: "address", value: "Elsewhere", who: SUNITA }), at());
    expect(res.status).toBe(502);
    expect(await res.json()).toEqual({ ok: false, error: "Couldn't save right now. Try again in a moment." });
  });
});
