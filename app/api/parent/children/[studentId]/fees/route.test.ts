import { beforeEach, describe, expect, it, vi } from "vitest";
import { createMockSupabase, type MockResponses } from "@/lib/test-utils/supabase-mock";

/**
 * A child's fees for the family, with the session mocked: a stranger's child
 * and a malformed id get the same 404, a school with fees off answers no fees
 * (the family pays at the office), a failed read is a 502, and the answer
 * carries the months, the ways switched on and what the family said it paid.
 * Who may read what is the database's, proven in the tenant-isolation suite.
 */

const { mockResolveApiSession } = vi.hoisted(() => ({ mockResolveApiSession: vi.fn() }));
vi.mock("@/lib/supabase/api-session", () => ({ resolveApiSession: mockResolveApiSession }));

import { GET } from "./route";
import { GET as NOTE } from "./note/route";
import { POST as CLAIM } from "./claim/route";

const KABIR = "11111111-2222-3333-4444-555555555555";
const SCHOOL = "aaaaaaaa-2222-3333-4444-555555555555";
const SESSION = "bbbbbbbb-2222-3333-4444-555555555555";
const line = (month: string, head: string, due: number, paid = 0, waiting = 0) => ({
  month, head_id: `h-${head}`, head, choice: null, amount: due, concession: 0, due, due_on: `${month.slice(0, 8)}10`, paid, waiting,
});
const OWN: MockResponses = {
  "rpc.parent_children_display": { data: [{ student_id: KABIR, school_id: SCHOOL, school_name: "NextGen Public School", class_label: "4-A" }] },
  "students.select": { data: { id: KABIR, school_id: SCHOOL } },
  "rpc.fees_child_session": { data: [{ session_id: SESSION, name: "2026-27" }] },
  "rpc.fee_child_months": {
    data: [line("2026-11-01", "Tuition", 5000, 5000), line("2026-12-01", "Tuition", 5000), line("2026-12-01", "Transport", 2000)],
  },
};

function signedIn(responses: MockResponses = {}, userId = `p-${Math.random()}`) {
  const supabase = createMockSupabase({ user: { id: userId }, responses: { ...OWN, ...responses } });
  mockResolveApiSession.mockResolvedValue({ supabase, user: { id: userId }, via: "cookie" });
  return supabase;
}
const params = (studentId: string) => ({ params: Promise.resolve({ studentId }) });
const read = (studentId = KABIR) => GET(new Request(`http://localhost/api/parent/children/${studentId}/fees`), params(studentId));
const claim = (body: unknown, studentId = KABIR) =>
  CLAIM(new Request(`http://localhost/api/parent/children/${studentId}/fees/claim`, { method: "POST", body: JSON.stringify(body) }), params(studentId));

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("GET /api/parent/children/[studentId]/fees", () => {
  it("401s when signed out", async () => {
    mockResolveApiSession.mockResolvedValue(null);
    expect((await read()).status).toBe(401);
  });

  it("a stranger's child and a made-up id are the same 404", async () => {
    signedIn({ "students.select": { data: null } });
    const res = await read();
    expect(res.status).toBe(404);
    signedIn();
    const bad = await read("not-an-id");
    expect(bad.status).toBe(404);
    expect(await bad.json()).toEqual(await res.json());
  });

  it("Mr Arun (Accounts), who can read Kabir through the school, is not his family: the stranger's 404, on the fees, the note and I've paid, before any fees are read", async () => {
    signedIn({ "students.select": { data: null } });
    const stranger = await (await read()).json();
    const supabase = signedIn({ "rpc.parent_children_display": { data: [] } });
    const res = await read();
    expect(res.status).toBe(404);
    expect(await res.json()).toEqual(stranger);
    const note = await NOTE(new Request(`http://localhost/api/parent/children/${KABIR}/fees/note?months=2026-12-01`), params(KABIR));
    expect(note.status).toBe(404);
    const paid = await claim({ way: "upi", reference: "412345678901", paidOn: "2026-12-21", months: ["2026-12-01"], amount: "7000.00" });
    expect(paid.status).toBe(404);
    for (const call of ["rpc.fees_child_session", "rpc.fee_child_months", "rpc.fees_pay_ways", "fee_pay_claims.select", "rpc.fees_pay_note", "rpc.fees_claim_payment"]) {
      expect(supabase.callsFor(call), call).toHaveLength(0);
    }
  });

  it("a failed read of the family's own list is a 502, not a 404", async () => {
    signedIn({ "rpc.parent_children_display": { error: { message: "boom" } } });
    expect((await read()).status).toBe(502);
  });

  it("check 10: a school with fees off answers no fees, so the page says the family pays at the office", async () => {
    signedIn({ "rpc.fees_child_session": { error: { message: "not yours to see", hint: "fees_not_yours" } } });
    const res = await read();
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ ok: true, fees: null });
  });

  it("check 6: Kabir's December owes ₹7,000, NextGen takes UPI, and a waiting I've paid shows; private and never cached", async () => {
    signedIn({
      "rpc.fees_pay_ways": { data: [{ upi_on: true, upi_id: "nextgen.school@okaxis", upi_name: "NextGen Public School", upi_merchant_code: null, bank_on: false, bank_holder: null, bank_account: null, bank_ifsc: null, bank_name: null }] },
      "fee_pay_claims.select": { data: [{ id: "c1", way: "upi", reference: "412345678901", note: "NG4127-NOV", amount: 7000, paid_on: "2026-11-09", status: "waiting", status_note: null, claimed_at: "2026-11-09T10:00:00Z", fee_pay_claim_lines: [{ month: "2026-11-01" }] }] },
    });
    const res = await read();
    expect(res.headers.get("Cache-Control")).toBe("private, no-store");
    const body = await res.json();
    expect(body.fees.sessionName).toBe("2026-27");
    expect(body.fees.months.map((m: { month: string; state: string; owed: number }) => [m.month, m.state, m.owed])).toEqual([
      ["2026-11-01", "paid", 0],
      ["2026-12-01", "owed", 7000],
    ]);
    expect(body.fees.ways).toEqual({ upi: { upiId: "nextgen.school@okaxis", name: "NextGen Public School", merchantCode: null }, bank: null });
    expect(body.fees.claims).toHaveLength(1);
  });

  it("a failed read is a 502, never an empty page", async () => {
    signedIn({ "rpc.fee_child_months": { error: { message: "boom" } } });
    expect((await read()).status).toBe(502);
  });

  it("a failed read of what the family said it paid is a 502, never an empty Your payments", async () => {
    signedIn({
      "rpc.fees_pay_ways": { data: [] },
      "fee_pay_claims.select": { error: { message: "boom" } },
    });
    expect((await read()).status).toBe(502);
  });

  it("a failed read of the school's ways to pay is a 502", async () => {
    signedIn({ "rpc.fees_pay_ways": { error: { message: "boom" } }, "fee_pay_claims.select": { data: [] } });
    expect((await read()).status).toBe(502);
  });
});

describe("GET /api/parent/children/[studentId]/fees/note", () => {
  it("asks the database for the note of the months chosen", async () => {
    const supabase = signedIn({ "rpc.fees_pay_note": { data: "NG4127-DEC" } });
    const res = await NOTE(new Request(`http://localhost/api/parent/children/${KABIR}/fees/note?months=2026-12-01`), params(KABIR));
    expect(await res.json()).toEqual({ ok: true, note: "NG4127-DEC" });
    expect(supabase.callsFor("rpc.fees_pay_note")[0]?.args[0]).toEqual({ s: SCHOOL, stu: KABIR, p_months: ["2026-12-01"] });
  });

  it("refuses months that are not first days", async () => {
    signedIn();
    const res = await NOTE(new Request(`http://localhost/api/parent/children/${KABIR}/fees/note?months=2026-12-10`), params(KABIR));
    expect(res.status).toBe(400);
  });
});

describe("POST /api/parent/children/[studentId]/fees/claim", () => {
  it("check 6: I've paid for December pays each head still owed of December, with Sunita's UTR and day, and no receipt is made here", async () => {
    let sent: Record<string, unknown> | null = null;
    signedIn({
      "rpc.fees_claim_payment": (chain) => {
        sent = (chain.find((c) => c.method === "rpc")?.args[0] ?? null) as Record<string, unknown> | null;
        return { data: [{ claim_id: "c2", note: "NG4127-DEC" }] };
      },
    });
    const res = await claim({ way: "upi", reference: "4123 4567 8901", paidOn: "2026-12-21", months: ["2026-12-01"], amount: "7000.00" });
    expect(await res.json()).toEqual({ ok: true, id: "c2", note: "NG4127-DEC" });
    expect(sent).toEqual({
      p_school: SCHOOL, p_student: KABIR, p_session: SESSION, p_way: "upi", p_reference: "4123 4567 8901", p_paid_on: "2026-12-21",
      p_lines: [
        { head_id: "h-Tuition", month: "2026-12-01", amount: "5000.00" },
        { head_id: "h-Transport", month: "2026-12-01", amount: "2000.00" },
      ],
    });
  });

  it("a month already paid or waiting is refused in words before the database is asked", async () => {
    signedIn();
    const res = await claim({ way: "upi", reference: "412345678901", paidOn: "2026-12-21", months: ["2026-11-01"], amount: "7000.00" });
    expect(res.status).toBe(409);
    expect((await res.json()).error).toMatch(/changed while you were paying/);
  });

  it("refuses rather than record less than the family paid when another guardian paid one of the months meanwhile", async () => {
    // Sunita's QR showed November and December, ₹14,000; November now waits
    // on her husband's claim, so what is still owed comes to ₹7,000.
    const supabase = signedIn();
    const res = await claim({ way: "upi", reference: "412345678901", paidOn: "2026-12-21", months: ["2026-11-01", "2026-12-01"], amount: "14000.00" });
    expect(res.status).toBe(409);
    expect((await res.json()).error).toMatch(/tell the school's office your bank reference/);
    expect(supabase.callsFor("rpc.fees_claim_payment")).toHaveLength(0);
  });

  it("refuses a claim with no amount", async () => {
    signedIn();
    const res = await claim({ way: "upi", reference: "412345678901", paidOn: "2026-12-21", months: ["2026-12-01"] });
    expect(res.status).toBe(400);
  });

  it("tells a family that ticked more than one payment carries to choose fewer months, not to choose a month", async () => {
    const heads = Array.from({ length: 6 }, (_, i) => `Head ${i + 1}`);
    const months = Array.from({ length: 11 }, (_, i) => `${2026 + Math.floor((i + 4) / 13)}-${String(((i + 3) % 12) + 1).padStart(2, "0")}-01`);
    const rows = months.flatMap((m) => heads.map((h) => line(m, h, 100)));
    const supabase = signedIn({ "rpc.fee_child_months": { data: rows } });
    const res = await claim({ way: "upi", reference: "412345678901", paidOn: "2026-12-21", months, amount: String(66 * 100) });
    expect(res.status).toBe(409);
    expect((await res.json()).error).toBe("That is too many months for one payment. Choose fewer.");
    expect(supabase.callsFor("rpc.fees_claim_payment")).toHaveLength(0);
  });

  it("the database's refusals come back in the family's words", async () => {
    signedIn({ "rpc.fees_claim_payment": { error: { message: "used", hint: "fees_claim_used" } } });
    const res = await claim({ way: "upi", reference: "412345678901", paidOn: "2026-12-21", months: ["2026-12-01"], amount: "7000.00" });
    expect(res.status).toBe(409);
    expect((await res.json()).error).toBe("This bank reference was already given for a payment. Check it and try again.");
  });

  it("check 8: a school with fees off takes no I've paid, and a way that is neither UPI nor bank transfer is refused", async () => {
    signedIn({ "rpc.fees_child_session": { error: { message: "no", hint: "fees_not_yours" } } });
    expect((await claim({ way: "upi", reference: "412345678901", paidOn: "2026-12-21", months: ["2026-12-01"], amount: "7000.00" })).status).toBe(409);
    signedIn();
    expect((await claim({ way: "cash", reference: "412345678901", paidOn: "2026-12-21", months: ["2026-12-01"], amount: "7000.00" })).status).toBe(400);
  });
});
