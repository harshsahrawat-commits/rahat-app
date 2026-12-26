import { beforeEach, describe, expect, it, vi } from "vitest";
import { CERTIFICATE_REQUEST_WORDS } from "@/lib/documents/certificate-requests";
import { createMockSupabase, type MockResponses } from "@/lib/test-utils/supabase-mock";

/**
 * Given and Decline on a family's certificate request, as a server action
 * with Supabase and "who is asking" mocked: only whoever admits children, a
 * reason with every Decline, an open request of the school in the address,
 * and the database's refusals in words. Which requests may be closed is the
 * database's (migration 20261223100000, the tenant-isolation suite).
 */

const { mockStaffForAction, mockRevalidatePath } = vi.hoisted(() => ({ mockStaffForAction: vi.fn(), mockRevalidatePath: vi.fn() }));
vi.mock("@/lib/school/staff-actor", () => ({ staffForAction: mockStaffForAction }));
vi.mock("next/cache", () => ({ revalidatePath: mockRevalidatePath }));

import { answerCertificateRequest } from "./certificate-requests";

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const SCHOOL = id(1);
const REQUEST = id(4);
const CHILD = id(2);
const w = CERTIFICATE_REQUEST_WORDS.errors;

function setup(responses: MockResponses = {}, codes: string[] = ["pupils.admit"], user: { id: string } | null = { id: id(3) }) {
  const supabase = createMockSupabase({
    user,
    responses: { "rpc.certificate_requests_for_office": { data: [{ id: REQUEST, student_id: CHILD }], error: null }, ...responses },
  });
  mockStaffForAction.mockResolvedValue({ ok: true, actor: { supabase, schoolId: SCHOOL, slug: "sunrise", staffId: id(7), role: "office", fullName: "Meena Clerk", codes } });
  return supabase;
}
const answers = (db: ReturnType<typeof createMockSupabase>) => db.callsFor("rpc.answer_certificate_request").map((c) => c.args[0]);

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("the office closes a family's certificate request", () => {
  it("given on paper needs no reason, and refreshes the child's record", async () => {
    const db = setup();
    expect(await answerCertificateRequest("sunrise", { requestId: REQUEST, outcome: "given", reply: "ignored" })).toEqual({ ok: true });
    expect(db.callsFor("rpc.certificate_requests_for_office")[0]!.args[0]).toEqual({ p_school: SCHOOL, p_student: null });
    expect(answers(db)).toEqual([{ p_request: REQUEST, p_outcome: "given", p_reply: null }]);
    expect(mockRevalidatePath).toHaveBeenCalledWith(`/sunrise/students/${CHILD}`);
  });

  it("declining needs a reason of at most 500 characters, which the family reads", async () => {
    const db = setup();
    for (const reply of [null, "   ", "x".repeat(501)]) {
      expect(await answerCertificateRequest("sunrise", { requestId: REQUEST, outcome: "declined", reply })).toEqual({ ok: false, error: w.certificate_reply });
    }
    expect(answers(db)).toEqual([]);
    expect(await answerCertificateRequest("sunrise", { requestId: REQUEST, outcome: "declined", reply: " Please bring her birth certificate first. " })).toEqual({ ok: true });
    expect(answers(db)).toEqual([{ p_request: REQUEST, p_outcome: "declined", p_reply: "Please bring her birth certificate first." }]);
  });

  it("is only for whoever admits children, signed in", async () => {
    let db = setup({}, ["pupils.details"]);
    expect(await answerCertificateRequest("sunrise", { requestId: REQUEST, outcome: "given" })).toEqual({ ok: false, error: w.certificate_not_office });
    expect(answers(db)).toEqual([]);
    db = setup({}, ["pupils.admit"], null);
    expect(await answerCertificateRequest("sunrise", { requestId: REQUEST, outcome: "given" })).toEqual({ ok: false, error: w.signIn });
    expect(answers(db)).toEqual([]);
  });

  it("a request that is closed, or another school's, is never answered", async () => {
    const db = setup({ "rpc.certificate_requests_for_office": { data: [], error: null } });
    expect(await answerCertificateRequest("sunrise", { requestId: REQUEST, outcome: "given" })).toEqual({ ok: false, error: w.certificate_closed });
    expect(await answerCertificateRequest("sunrise", { requestId: "nope", outcome: "given" })).toEqual({ ok: false, error: w.certificate_closed });
    expect(answers(db)).toEqual([]);
  });

  it("says the database's refusal in words, and asks to try again when a read or the answer fails", async () => {
    const cases: [object, string][] = [
      [{ hint: "certificate_on_its_way" }, w.certificate_on_its_way],
      [{ hint: "certificate_closed" }, w.certificate_closed],
      [{ code: "08006" }, w.tryAgain],
    ];
    for (const [error, words] of cases) {
      setup({ "rpc.answer_certificate_request": { data: null, error: { message: "refused", ...error } } });
      expect(await answerCertificateRequest("sunrise", { requestId: REQUEST, outcome: "given" })).toEqual({ ok: false, error: words });
    }
    setup({ "rpc.certificate_requests_for_office": { data: null, error: { message: "down" } } });
    expect(await answerCertificateRequest("sunrise", { requestId: REQUEST, outcome: "given" })).toEqual({ ok: false, error: w.tryAgain });
  });
});
