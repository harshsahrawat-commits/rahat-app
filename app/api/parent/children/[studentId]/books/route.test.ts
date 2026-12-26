import { beforeEach, describe, expect, it, vi } from "vitest";
import { createMockSupabase, type MockResponses } from "@/lib/test-utils/supabase-mock";

/**
 * One child's library books for the family (docs/library.md, part 10; check
 * 7). Who may read them, the due day and the days late are the database's,
 * proven in the tenant-isolation suite; here: whose child it is, what is
 * passed on, and that a school without the library and a failed read never
 * look like "no books".
 */

const { mockResolveApiSession } = vi.hoisted(() => ({ mockResolveApiSession: vi.fn() }));
vi.mock("@/lib/supabase/api-session", () => ({ resolveApiSession: mockResolveApiSession }));

import { GET } from "./route";

const AARAV = "11111111-2222-3333-4444-555555555555";
const SCHOOL = "00000000-0000-4000-8000-000000000001";
const OWN: MockResponses = {
  "rpc.parent_children_display": { data: [{ student_id: AARAV }] },
  "students.select": { data: { id: AARAV, school_id: SCHOOL } },
};
const UMBRELLA = { loan_id: "l1", accession_no: "1041", title: "The Blue Umbrella", author: "Ruskin Bond", issued_on: "2027-01-04", due_on: "2027-01-18", days_late: 3, late_fee_charged: "day", late_fee_amount: 10, late_fee_most: 100, late_fee_so_far: 30, typed_on: "2027-01-04", due_set_on: "2027-01-04" };
const GODAAN = { fee_id: "f1", title: "Godaan", accession_no: null, ended_on: "2027-01-12", days: 5, amount: 50, owed: 50, standing: "owed", in_fees: true, waived_reason: null, kind: "late" };

function signedIn(responses: MockResponses) {
  const user = { id: `p-${Math.random()}` };
  const supabase = createMockSupabase({ user, responses });
  mockResolveApiSession.mockResolvedValue({ supabase, user, via: "bearer" });
  return supabase;
}
async function ask(studentId = AARAV) {
  const res = await GET(new Request(`http://localhost/api/parent/children/${studentId}/books`), { params: Promise.resolve({ studentId }) });
  return { status: res.status, body: await res.json(), cache: res.headers.get("Cache-Control") };
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("one child's library books for the family", () => {
  it("check 7: Aarav's mother sees The Blue Umbrella, due on 18 January and 3 days late", async () => {
    const supabase = signedIn({ ...OWN, "rpc.library_child_books": { data: [UMBRELLA] }, "rpc.library_child_late_fees": { data: [] } });
    expect(await ask()).toMatchObject({
      status: 200,
      body: {
        ok: true,
        books: [{ id: "l1", title: "The Blue Umbrella", author: "Ruskin Bond", number: "1041", due: "2027-01-18", daysLate: 3, lateFee: { charged: "day", amount: 10, most: 100 }, feeSoFar: 30 }],
        lateFees: [],
      },
      cache: expect.stringContaining("no-store"),
    });
    expect(supabase.callsFor("rpc.library_child_books")[0]!.args[0]).toEqual({ p_school: SCHOOL, p_student: AARAV });
  });

  it("the family sees the late fees still to be paid and where, and none that is paid or waived", async () => {
    const supabase = signedIn({
      ...OWN,
      "rpc.library_child_books": { data: [] },
      "rpc.library_child_late_fees": { data: [GODAAN, { ...GODAAN, fee_id: "f2", standing: "paid", owed: 0 }, { ...GODAAN, fee_id: "f3", standing: "waived", owed: 0 }, { ...GODAAN, fee_id: "f4", standing: "waiting" }] },
    });
    const { body } = await ask();
    expect(body.lateFees).toEqual([
      { id: "f1", kind: "late", title: "Godaan", days: 5, until: "2027-01-12", amount: 50, owed: 50, waiting: false, inFees: true },
      { id: "f4", kind: "late", title: "Godaan", days: 5, until: "2027-01-12", amount: 50, owed: 50, waiting: true, inFees: true },
    ]);
    expect(supabase.callsFor("rpc.library_child_late_fees")[0]!.args[0]).toEqual({ p_school: SCHOOL, p_student: AARAV });
  });

  it("Aarav loses Godaan: his family sees its MRP, with no days, beside the late fee (the owner, 26 December 2026)", async () => {
    signedIn({
      ...OWN,
      "rpc.library_child_books": { data: [] },
      "rpc.library_child_late_fees": { data: [GODAAN, { ...GODAAN, fee_id: "f5", kind: "lost", days: null, amount: 150, owed: 150 }] },
    });
    expect((await ask()).body.lateFees).toEqual([
      { id: "f1", kind: "late", title: "Godaan", days: 5, until: "2027-01-12", amount: 50, owed: 50, waiting: false, inFees: true },
      { id: "f5", kind: "lost", title: "Godaan", days: null, until: "2027-01-12", amount: 150, owed: 150, waiting: false, inFees: true },
    ]);
  });

  it("check 7: a teacher who can read the child but is not family is told it is not their child, and no book is read", async () => {
    const supabase = signedIn({ ...OWN, "rpc.parent_children_display": { data: [] } });
    expect(await ask()).toMatchObject({ status: 404, body: { ok: false, error: "That child isn't on your list." } });
    expect(supabase.callsFor("rpc.library_child_books")).toHaveLength(0);
    expect((await ask("not-an-id")).status).toBe(404);
  });

  it("a child with no book out has an empty list; a school that keeps its library elsewhere has none at all", async () => {
    signedIn({ ...OWN, "rpc.library_child_books": { data: [] }, "rpc.library_child_late_fees": { data: [] } });
    expect((await ask()).body).toEqual({ ok: true, books: [], lateFees: [] });
    signedIn({ ...OWN, "rpc.library_child_books": { error: { code: "42501", message: "no", hint: "library_not_yours" } } });
    expect((await ask()).body).toEqual({ ok: true, books: null, lateFees: [] });
  });

  it("a failed read says so, never that there is no book", async () => {
    signedIn({ ...OWN, "rpc.library_child_books": { error: { code: "57014", message: "timeout" } } });
    expect(await ask()).toMatchObject({ status: 502, body: { ok: false } });
    signedIn({ ...OWN, "rpc.library_child_books": { data: [] }, "rpc.library_child_late_fees": { error: { code: "57014", message: "timeout" } } });
    expect(await ask()).toMatchObject({ status: 502, body: { ok: false } });
  });

  it("someone signed out is asked to sign in", async () => {
    mockResolveApiSession.mockResolvedValue(null);
    expect((await ask()).status).toBe(401);
  });
});
