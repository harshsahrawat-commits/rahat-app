import { beforeEach, describe, expect, it, vi } from "vitest";
import { createMockSupabase, type MockResponses } from "@/lib/test-utils/supabase-mock";
import { TEST_WORDS_EN } from "@/lib/test-utils/consent-words";

/**
 * The consent page's endpoint, with the session, the family's email address
 * and the sender mocked. Whom an answer counts for is the database's
 * (supabase/rls.integration.test.ts, "Each parent answers whether the school
 * may keep their child's record"); these cases hold the contract: what is
 * read, what is passed on, each refusal in words, and the emailed copy.
 */
const { mockResolveApiSession, afterWork, sendConsentCopy, familyEmailFor } = vi.hoisted(() => ({
  mockResolveApiSession: vi.fn(),
  afterWork: [] as Array<() => unknown>,
  sendConsentCopy: vi.fn(),
  familyEmailFor: vi.fn(),
}));
vi.mock("@/lib/supabase/api-session", () => ({ resolveApiSession: mockResolveApiSession }));
vi.mock("next/server", async (original) => ({ ...(await original<typeof import("next/server")>()), after: (work: () => unknown) => afterWork.push(work) }));
vi.mock("@/lib/email/consent-copy", () => ({ sendConsentCopy }));
vi.mock("@/lib/parent/contact-email", () => ({ familyEmailFor }));

import { GET, POST } from "./route";

const SCHOOL = "11111111-1111-4111-8111-111111111111";
const KABIR = "22222222-2222-4222-8222-222222222222";
const RIYA = "33333333-3333-4333-8333-333333333333";
const SUNITA = "44444444-4444-4444-8444-444444444444";
const VIKRAM = "55555555-5555-4555-8555-555555555555";
const AT = "2027-05-14T05:00:00Z";
const LATER = "2027-06-03T05:00:00Z";

const row = (over: Record<string, unknown> = {}) => ({
  school_id: SCHOOL, school_name: "Sunrise Public School", student_id: KABIR, student_name: "Kabir Mehta",
  people: [{ id: SUNITA, name: "Sunita Mehta", relation: "mother" }], contact: { name: "Mr Verma", phone: "98100 00000", email: null },
  needs_answer: true, agreed: null, answered_at: null, answered_by_name: null, answered_by_relation: null, ...over,
});
const riya = (over: Record<string, unknown> = {}) => row({ student_id: RIYA, student_name: "Riya Mehta", ...over });
const answered = (agreed: boolean) => ({ needs_answer: false, agreed, answered_at: AT, answered_by_name: "Sunita Mehta", answered_by_relation: "mother" });
const WORDS = { version: 1, language: "en", revision: 2, words: TEST_WORDS_EN };

function signedIn(responses: MockResponses = {}) {
  const user = { id: `p-${Math.random()}`, email: "sunita@mail.test" };
  const supabase = createMockSupabase({
    user,
    responses: { "rpc.parent_consents": { data: [row(), riya()] }, "rpc.consent_words": { data: [WORDS] }, "rpc.answer_consent": { data: AT }, ...responses },
  });
  mockResolveApiSession.mockResolvedValue({ supabase, user, via: "cookie" });
  return supabase;
}
const get = (query = "") => GET(new Request(`http://localhost/api/parent/consent${query}`));
const names = (child: string) => ({ school: "Sunrise Public School", child, contact: { name: "Mr Verma", phone: "98100 00000", email: null }, parent: "Sunita Mehta", relation: "mother" });
const SHOWN = { [KABIR]: names("Kabir Mehta"), [RIYA]: names("Riya Mehta") };
const asked = { children: [KABIR, RIYA], who: SUNITA, agree: true, adult: true, version: 1, language: "en", revision: 2, shown: SHOWN };
const post = (body: unknown) => POST(new Request("http://localhost/api/parent/consent", { method: "POST", body: JSON.stringify(body) }));
const answerCalls = (supabase: ReturnType<typeof signedIn>) => supabase.callsFor("rpc.answer_consent").map((c) => c.args[0]);

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
  afterWork.length = 0;
  familyEmailFor.mockResolvedValue("sunita.work@mail.test");
  sendConsentCopy.mockResolvedValue({ ok: true });
});

describe("GET /api/parent/consent", () => {
  it("401s when signed out", async () => {
    mockResolveApiSession.mockResolvedValue(null);
    expect((await get()).status).toBe(401);
  });

  it("Sunita has not answered: her children and the page's words, never cached", async () => {
    signedIn();
    const res = await get();
    expect(res.headers.get("Cache-Control")).toBe("private, no-store");
    const body = await res.json();
    expect(body.languages).toEqual([{ version: 1, language: "en", revision: 2, words: TEST_WORDS_EN }]);
    expect(body.children.map((c: { studentName: string; needsAnswer: boolean }) => [c.studentName, c.needsAnswer])).toEqual([["Kabir Mehta", true], ["Riya Mehta", true]]);
  });

  it("once she agreed the long words stay behind, until she asks to change", async () => {
    const supabase = signedIn({ "rpc.parent_consents": { data: [row(answered(true))] } });
    expect((await (await get()).json()).languages).toEqual([]);
    expect(supabase.callsFor("rpc.consent_words")).toHaveLength(0);
    expect((await (await get("?change")).json()).languages).toHaveLength(1);
  });

  it("a no that stands brings the words, so the family is told what is closed", async () => {
    signedIn({ "rpc.parent_consents": { data: [row(answered(false))] } });
    expect((await (await get()).json()).languages).toHaveLength(1);
  });

  it("while no words are in force nobody is asked", async () => {
    signedIn({ "rpc.parent_consents": { data: [] } });
    expect(await (await get("?change")).json()).toEqual({ ok: true, languages: [], children: [] });
  });

  it("a failed read says so and is never 'nothing to answer'", async () => {
    signedIn({ "rpc.parent_consents": { error: { message: "down" } } });
    expect((await get()).status).toBe(502);
    signedIn({ "rpc.consent_words": { error: { message: "down" } } });
    expect((await get()).status).toBe(502);
  });
});

describe("POST /api/parent/consent", () => {
  it("Sunita agrees for Kabir and Riya in one press, and a copy goes to the family's email", async () => {
    const supabase = signedIn();
    const res = await post(asked);
    expect(await res.json()).toEqual({ ok: true, at: AT });
    expect(answerCalls(supabase)).toEqual([{ p_students: [KABIR, RIYA], p_who: SUNITA, p_agree: true, p_adult: true, p_version: 1, p_language: "en", p_revision: 2, p_shown: SHOWN }]);
    expect(sendConsentCopy).not.toHaveBeenCalled();
    await afterWork[0]!();
    expect(familyEmailFor).toHaveBeenCalledWith(expect.any(String), SCHOOL, "sunita@mail.test");
    const [to, copy] = sendConsentCopy.mock.calls[0]!;
    expect(to).toBe("sunita.work@mail.test");
    expect(copy).toMatchObject({ who: SUNITA, agreed: true, at: AT, language: { revision: 2 } });
    expect(copy.group.children.map((c: { studentName: string }) => c.studentName)).toEqual(["Kabir Mehta", "Riya Mehta"]);
  });

  it("a yes without the tick is passed on as it is, and the database's refusal points at the tick", async () => {
    const supabase = signedIn({ "rpc.answer_consent": { error: { message: "no", hint: "adult" } } });
    const res = await post({ ...asked, adult: "yes" });
    expect(answerCalls(supabase)).toEqual([expect.objectContaining({ p_adult: false })]);
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ ok: false, error: "Tick that you are 18 or older to agree.", field: "adult" });
    expect(afterWork).toHaveLength(0);
  });

  it("a page opened before the words changed is never answered: 409, read it again", async () => {
    for (const old of [{ version: 9 }, { revision: 1 }, { language: "hi" }]) {
      const supabase = signedIn();
      const res = await post({ ...asked, ...old });
      expect(res.status).toBe(409);
      expect((await res.json()).field).toBe("changed");
      expect(answerCalls(supabase)).toEqual([]);
    }
  });

  it("whom to ask was changed while the page was open: the database refuses the names it showed, 409, read it again", async () => {
    signedIn({ "rpc.answer_consent": { error: { message: "no", hint: "words_changed" } } });
    const res = await post(asked);
    expect(res.status).toBe(409);
    expect((await res.json()).field).toBe("changed");
    expect(afterWork).toHaveLength(0);
  });

  it("a body that names no child, no parent or no answer is refused before the database", async () => {
    for (const [bad, status] of [[{ children: [] }, 404], [{ children: ["x"] }, 404], [{ who: "x" }, 400], [{ agree: "yes" }, 400], [{ version: "1" }, 409], [{ shown: undefined }, 409], [{ shown: [SHOWN] }, 409]] as const) {
      const supabase = signedIn();
      expect((await post({ ...asked, ...bad })).status, JSON.stringify(bad)).toBe(status);
      expect(supabase.calls).toEqual([]);
    }
  });

  it("someone else's child is refused in the same words as a child who does not exist", async () => {
    signedIn({ "rpc.answer_consent": { error: { message: "no", hint: "not_yours" } } });
    const res = await post(asked);
    expect(res.status).toBe(404);
    expect((await res.json()).error).toBe("That child isn't on your list.");
  });

  it("the office archives Riya's record while Sunita has the page open for Kabir and Riya: she is told the page has changed, so it is read again without Riya and Kabir's answer can be saved", async () => {
    signedIn({ "rpc.answer_consent": { error: { message: "no", hint: "not_yours" } } });
    expect((await (await post(asked)).json()).field).toBe("changed");
  });

  it("Vikram is given a sign-in of his own while his name is picked on Sunita's: the page is read again with the parents it may still name", async () => {
    signedIn({ "rpc.answer_consent": { error: { message: "no", hint: "who" } } });
    const res = await post({ ...asked, who: VIKRAM });
    expect(res.status).toBe(409);
    expect(await res.json()).toEqual({ ok: false, error: "This page has changed. Read it again, then answer.", field: "changed" });
  });

  it("the same answer pressed again sends no second copy; a changed one does", async () => {
    signedIn({ "rpc.parent_consents": { data: [row(answered(true))] } });
    await post({ ...asked, children: [KABIR] });
    expect(afterWork).toHaveLength(0);
    signedIn({ "rpc.parent_consents": { data: [row(answered(true))] }, "rpc.answer_consent": { data: LATER } });
    await post({ ...asked, children: [KABIR], agree: false });
    expect(afterWork).toHaveLength(1);
  });

  it("Sunita agreed on the English page and agrees again on the Hindi one: that is a new answer on the record, so a copy of the Hindi page goes to her", async () => {
    const hindi = { ...WORDS, language: "hi", revision: 1 };
    signedIn({ "rpc.parent_consents": { data: [row(answered(true))] }, "rpc.consent_words": { data: [WORDS, hindi] }, "rpc.answer_consent": { data: LATER } });
    expect((await post({ ...asked, children: [KABIR], language: "hi", revision: 1 })).status).toBe(200);
    expect(afterWork).toHaveLength(1);
    await afterWork[0]!();
    expect(sendConsentCopy.mock.calls[0]![1]).toMatchObject({ at: LATER, language: { language: "hi", revision: 1 } });
  });

  it("the same answer pressed again for two children she answered for on different days sends no second copy", async () => {
    signedIn({ "rpc.parent_consents": { data: [row({ ...answered(true), answered_at: "2027-05-10T05:00:00Z" }), riya(answered(true))] } });
    await post(asked);
    expect(afterWork).toHaveLength(0);
  });

  it("a save that fails says it was not saved, and an email that fails leaves the answer standing", async () => {
    signedIn({ "rpc.answer_consent": { error: { message: "down" } } });
    const failed = await post(asked);
    expect(failed.status).toBe(502);
    expect((await failed.json()).error).toBe("Couldn't save your answer. Try again in a moment.");
    signedIn();
    sendConsentCopy.mockResolvedValue({ ok: false, skipped: true });
    expect((await post(asked)).status).toBe(200);
    await afterWork[0]!();
  });
});
