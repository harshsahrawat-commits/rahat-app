import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createMockSupabase, type CallRecord } from "@/lib/test-utils/supabase-mock";

/**
 * The morning's questions and the emails that carry them (A9), with Supabase
 * and Resend mocked: every action reads the member again and asks whether
 * they are on the team, writes only through the team's functions, writes an
 * email down with its questions before it is sent, sends it with its own
 * reply address, and records how it went. What the database refuses is
 * proven in the tenant-isolation suite.
 */

const { mockCreateClient, mockRevalidatePath, mockSend } = vi.hoisted(() => ({
  mockCreateClient: vi.fn(),
  mockRevalidatePath: vi.fn(),
  mockSend: vi.fn(),
}));
vi.mock("@/lib/supabase/server", () => ({ createClient: mockCreateClient }));
vi.mock("next/cache", () => ({ revalidatePath: mockRevalidatePath }));
vi.mock("@/lib/email/resend", () => ({ sendTrackedEmail: mockSend }));

import { CASE_COPY } from "@/app/team/[school]/case-view";
import { EMAIL_COPY } from "@/app/team/[school]/emails-view";
import { approveCaseQuestion, changeCaseQuestion, sendCaseEmail, withdrawCaseQuestion } from "./case-emails";

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const SCHOOL = id(1);
const CASE = id(3);
const PERSON = id(4);
const Q1 = id(5);
const Q2 = id(6);
const EMAIL = id(7);
const TOKEN = "a".repeat(32);
const w = EMAIL_COPY;

type Sent = { p_table: string; p_case?: string; p_id?: string; p_row?: Record<string, unknown>; p_change?: Record<string, unknown> };
type Answer = { data?: unknown; error?: unknown };
let last: ReturnType<typeof createMockSupabase> | null = null;

const verma = { id: PERSON, full_name: "Mr Verma", role: "Vice principal", email: "verma@school.test", stopped_at: null, removed_at: null };
const question = (qid: string, at: string) => ({
  id: qid, person_id: PERSON, body: `Question ${qid.slice(-1)}?`, via: "email", approved_at: "2026-11-28T02:00:00Z", sent_at: null, withdrawn_at: null, answered_by_source_id: null, added_at: at,
});

function setup(answers: Record<string, Answer> = {}, opts: { onTeam?: boolean } = {}) {
  const forTable = (fn: string, saved: (sent: Sent) => unknown) => (chain: CallRecord[]) => {
    const sent = chain[0]!.args[0] as Sent;
    return answers[`${fn}:${sent.p_table}`] ?? { data: saved(sent) };
  };
  const rows: Record<string, unknown[]> = {
    case_people: [verma],
    case_questions: [question(Q2, "2026-11-27T05:00:00Z"), question(Q1, "2026-11-27T04:00:00Z")],
    case_emails: [],
    case_email_questions: [],
  };
  const supabase = createMockSupabase({
    user: { id: id(2) },
    responses: {
      "rpc.is_rahat_team": { data: opts.onTeam ?? true },
      "rpc.team_schools": { data: opts.onTeam === false ? [] : [{ school_id: SCHOOL, slug: "sunrise", name: "Sunrise School", case_id: CASE, case_opened_at: "2026-11-20T04:00:00+00:00" }] },
      "rpc.case_rows": forTable("case_rows", (sent) => rows[sent.p_table] ?? []),
      "rpc.case_add": forTable("case_add", (sent) => (sent.p_table === "case_emails" ? { id: EMAIL, reply_token: TOKEN, ...sent.p_row } : { ...sent.p_row })),
      "rpc.case_change": forTable("case_change", (sent) => ({ id: sent.p_id, ...sent.p_change })),
    },
  });
  mockCreateClient.mockResolvedValue(supabase);
  last = supabase;
  return supabase;
}
const sent = (s: ReturnType<typeof setup>, fn: string, table: string) => s.callsFor(`rpc.${fn}`).map((c) => c.args[0] as Sent).filter((a) => a.p_table === table);

afterEach(() => {
  expect((last?.calls ?? []).filter((c) => !c.table.startsWith("rpc."))).toEqual([]);
  last = null;
  vi.unstubAllEnvs();
});
beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.stubEnv("RAHAT_REPLY_DOMAIN", "reply.userahat.com");
  mockSend.mockResolvedValue({ ok: true, id: "re_49a3" });
});

describe("who may work on the questions", () => {
  it.each([
    ["approveCaseQuestion", () => approveCaseQuestion("sunrise", { questionId: Q1, approved: true })],
    ["changeCaseQuestion", () => changeCaseQuestion("sunrise", { questionId: Q1, body: "Who signs leave?" })],
    ["withdrawCaseQuestion", () => withdrawCaseQuestion("sunrise", { questionId: Q1 })],
    ["sendCaseEmail", () => sendCaseEmail("sunrise", { personId: PERSON, askedBy: "Mrs Rao" })],
  ] as const)("%s tells anyone not on the team the page doesn't exist, and writes nothing", async (_n, act) => {
    const s = setup({}, { onTeam: false });
    expect(await act()).toEqual({ ok: false, error: CASE_COPY.refusals.notFound });
    expect(s.callsFor("rpc.case_add")).toEqual([]);
    expect(s.callsFor("rpc.case_change")).toEqual([]);
    expect(mockSend).not.toHaveBeenCalled();
  });
});

describe("approving, changing and withdrawing a question", () => {
  it("approves, takes back, and withdraws with a moment and no who", async () => {
    const s = setup();
    expect(await approveCaseQuestion("sunrise", { questionId: Q1, approved: true })).toEqual({ ok: true, value: undefined });
    expect(await approveCaseQuestion("sunrise", { questionId: Q1, approved: false })).toEqual({ ok: true, value: undefined });
    expect(await withdrawCaseQuestion("sunrise", { questionId: Q1 })).toEqual({ ok: true, value: undefined });
    const changes = sent(s, "case_change", "case_questions");
    expect(changes.map((c) => [c.p_case, c.p_id])).toEqual([[CASE, Q1], [CASE, Q1], [CASE, Q1]]);
    expect(changes.map((c) => Object.keys(c.p_change!))).toEqual([["approved_at"], ["approved_at"], ["withdrawn_at"]]);
    expect(changes[1]!.p_change).toEqual({ approved_at: null });
  });

  it("changes the words with the approval taken back first and given again after", async () => {
    const s = setup();
    expect(await changeCaseQuestion("sunrise", { questionId: Q1, body: "  Who signs leave?  " })).toEqual({ ok: true, value: undefined });
    const changes = sent(s, "case_change", "case_questions").map((c) => c.p_change);
    expect(changes).toEqual([{ approved_at: null }, { body: "Who signs leave?" }, { approved_at: expect.any(String) }]);
    expect(await changeCaseQuestion("sunrise", { questionId: Q1, body: " " })).toEqual({ ok: false, error: w.errors.words, field: "words" });
  });
});

describe("sending a person their questions", () => {
  it("writes the email down with its questions, sends it with its own reply address, and records it sent", async () => {
    const s = setup();
    expect(await sendCaseEmail("sunrise", { personId: PERSON, askedBy: " Mrs Rao, the principal " })).toEqual({ ok: true, value: undefined });
    const [email] = sent(s, "case_add", "case_emails").map((a) => a.p_row!);
    expect(email).toMatchObject({ case_id: CASE, school_id: SCHOOL, person_id: PERSON, to_address: "verma@school.test", first: true, asked_by: "Mrs Rao, the principal" });
    expect(email!.body).toContain("Mrs Rao, the principal, asked me to learn how things are really done at Sunrise School");
    expect(email!.body).toMatch(/1\. Question 5\?\n2\. Question 6\?/);
    expect(email!.body).toContain("Harsh from Rahat's team");
    expect(sent(s, "case_add", "case_email_questions").map((a) => a.p_row)).toEqual([
      { email_id: EMAIL, question_id: Q1, case_id: CASE, school_id: SCHOOL },
      { email_id: EMAIL, question_id: Q2, case_id: CASE, school_id: SCHOOL },
    ]);
    expect(mockSend).toHaveBeenCalledWith({ to: "verma@school.test", subject: email!.subject, text: email!.body, replyTo: `reply+${TOKEN}@reply.userahat.com` });
    expect(sent(s, "case_change", "case_emails").map((c) => [c.p_id, c.p_change])).toEqual([[EMAIL, { sent_at: expect.any(String), provider_id: "re_49a3" }]]);
    // Written down before it was sent.
    const order = s.calls.map((c) => c.table);
    expect(order.lastIndexOf("rpc.case_add")).toBeLessThan(order.lastIndexOf("rpc.case_change"));
  });

  it("asks who at the school asked Rahat to learn for a first email, before writing anything", async () => {
    const s = setup();
    expect(await sendCaseEmail("sunrise", { personId: PERSON })).toEqual({ ok: false, error: w.errors.askedBy, field: "askedBy" });
    expect(s.callsFor("rpc.case_add")).toEqual([]);
    expect(mockSend).not.toHaveBeenCalled();
  });

  it("writes and sends nothing with no receiving domain", async () => {
    vi.stubEnv("RAHAT_REPLY_DOMAIN", "");
    const s = setup();
    expect(await sendCaseEmail("sunrise", { personId: PERSON, askedBy: "Mrs Rao" })).toEqual({ ok: false, error: w.errors.noReplies });
    expect(s.calls).toEqual([]);
  });

  it("records an email that could not be sent as failed, leaving its questions for the next", async () => {
    mockSend.mockResolvedValue({ ok: false, skipped: false, error: "resend_422" });
    const s = setup();
    expect(await sendCaseEmail("sunrise", { personId: PERSON, askedBy: "Mrs Rao" })).toEqual({ ok: false, error: w.errors.notSent });
    expect(sent(s, "case_change", "case_emails").map((c) => c.p_change)).toEqual([{ failed_at: expect.any(String), failed_why: "refused" }]);
  });

  it("sends nothing when the case moved underneath: a question taken by another email", async () => {
    const s = setup({ "case_add:case_email_questions": { data: null, error: { message: "x", code: "23514", hint: "case_email_question_taken" } } });
    expect(await sendCaseEmail("sunrise", { personId: PERSON, askedBy: "Mrs Rao" })).toEqual({ ok: false, error: w.errors.changed });
    expect(mockSend).not.toHaveBeenCalled();
    expect(sent(s, "case_change", "case_emails").map((c) => c.p_change)).toEqual([{ failed_at: expect.any(String), failed_why: "not_sent" }]);
  });

  it("says plainly when there is nothing to send", async () => {
    setup({ "case_rows:case_people": { data: [{ ...verma, stopped_at: "2026-11-28T01:00:00Z" }] } });
    expect(await sendCaseEmail("sunrise", { personId: PERSON, askedBy: "Mrs Rao" })).toEqual({ ok: false, error: w.cannotSend.stopped });
    expect(mockSend).not.toHaveBeenCalled();
  });
});
