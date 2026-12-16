import { beforeEach, describe, expect, it, vi } from "vitest";
import type { NightCase, NightResult, NightThought } from "./night";

// The nightly run on the clock: which evening a moment belongs to, the case
// as the night reads it, what is saved, and each call's steps with the
// batch, the direct call and the database faked. The thinking itself is
// night.test.ts and night-batch.test.ts; the saver is tried on a real
// database in supabase/rls.integration.test.ts.
const { mockStart, mockCollect, mockThink } = vi.hoisted(() => ({ mockStart: vi.fn(), mockCollect: vi.fn(), mockThink: vi.fn() }));
vi.mock("./night-batch", () => ({ startNights: mockStart, collectNights: mockCollect }));
vi.mock("./night", async (original) => ({ ...(await original<typeof import("./night")>()), thinkNight: mockThink }));

import { indiaClock, nightCaseFrom, runNightClock, saveArgs, type CaseRead } from "./night-run";

const CASE = "11111111-1111-1111-1111-111111111111";
const CASE2 = "22222222-2222-2222-2222-222222222222";
const SCHOOL = "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa";
const SCHOOL2 = "bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb";
const SHARMA = "33333333-3333-3333-3333-333333333333";
const VERMA = "44444444-4444-4444-4444-444444444444";

/** 9 PM in India on 25 November 2026. */
const EVENING = new Date("2026-11-25T15:30:00Z");

describe("indiaClock", () => {
  it("sends from 8 PM to 5 AM in India, finishes until 9 AM, and does nothing in the day, each for the evening the night belongs to", () => {
    expect(indiaClock(new Date("2026-11-25T14:29:00Z"))).toEqual({ nightOn: "2026-11-24", phase: "idle" });
    expect(indiaClock(new Date("2026-11-25T14:30:00Z"))).toEqual({ nightOn: "2026-11-25", phase: "send" });
    expect(indiaClock(new Date("2026-11-25T18:29:00Z"))).toEqual({ nightOn: "2026-11-25", phase: "send" });
    expect(indiaClock(new Date("2026-11-25T18:31:00Z"))).toEqual({ nightOn: "2026-11-25", phase: "send" });
    expect(indiaClock(new Date("2026-11-25T23:29:00Z"))).toEqual({ nightOn: "2026-11-25", phase: "send" });
    expect(indiaClock(new Date("2026-11-25T23:30:00Z"))).toEqual({ nightOn: "2026-11-25", phase: "late" });
    expect(indiaClock(new Date("2026-11-26T03:29:00Z"))).toEqual({ nightOn: "2026-11-25", phase: "late" });
    expect(indiaClock(new Date("2026-11-26T03:30:00Z"))).toEqual({ nightOn: "2026-11-25", phase: "idle" });
  });
});

/** A case as case_night_read() returns it: Mrs Sharma and Mr Verma, a handbook, Sharma's reply and an owner's note. */
function caseRead(over: Partial<CaseRead> = {}): CaseRead {
  return {
    people: [
      { id: SHARMA, name: "Mrs Sharma", role: "Class teacher", stopped: false },
      { id: VERMA, name: "Mr Verma", role: "Vice principal", stopped: true },
    ],
    sources: [
      { id: "s-hand", kind: "document", person_id: null, received_at: "2026-11-23T05:00:00Z", added_at: "2026-11-23T05:00:00Z", title: "Staff handbook", body: null, replies_to: [] },
      { id: "s-reply", kind: "email_answer", person_id: SHARMA, received_at: "2026-11-25T08:00:00Z", added_at: "2026-11-25T08:00:00Z", title: "Re: questions", body: "We sign the register at 7:40.", replies_to: ["q-asked", "q-gone"] },
      { id: "s-note", kind: "owner_note", person_id: null, received_at: "2026-11-24T10:00:00Z", added_at: "2026-11-24T10:00:00Z", title: null, body: "The gate opens at 7.", replies_to: [] },
    ],
    findings: [
      { id: "f-1", source_id: "s-hand", sentence: "Leave needs the VP's sign-off.", kind: "written_policy", page: 3, outcome: "fits", place: "leave", same_as: null, added_at: "2026-11-23T05:10:00Z", night_id: null },
      { id: "f-2", source_id: "s-hand", sentence: "The gate closes at 7:55.", kind: "written_policy", page: 4, outcome: null, place: null, same_as: "f-1", added_at: "2026-11-23T05:10:00Z", night_id: null },
    ],
    questions: [
      { id: "q-asked", person_id: SHARMA, body: "When is the register signed?", sent_at: "2026-11-24T20:00:00Z", answered: false, withdrawn: false },
      { id: "q-wait", person_id: SHARMA, body: "Who takes the first period?", sent_at: null, answered: false, withdrawn: false },
      { id: "q-done", person_id: VERMA, body: "Who signs leave?", sent_at: "2026-11-24T04:00:00Z", answered: true, withdrawn: false },
      { id: "q-gone", person_id: "removed-person", body: "Old question", sent_at: null, answered: false, withdrawn: false },
    ],
    contradictions: [{ about: "When the gate closes", finding_ids: ["f-1", "f-2"] }],
    ...over,
  };
}

describe("nightCaseFrom", () => {
  it("reads every row as N7 wants it, with what arrived since the last saved night marked new", () => {
    const night = nightCaseFrom(caseRead(), "Greenfield Public School", "2026-11-25", "2026-11-24T15:00:00Z");
    expect(night.schoolName).toBe("Greenfield Public School");
    expect(night.nightOf).toBe("2026-11-25");
    expect(night.people).toEqual([
      { id: SHARMA, name: "Mrs Sharma", role: "Class teacher", stopped: false },
      { id: VERMA, name: "Mr Verma", role: "Vice principal", stopped: true },
    ]);
    expect(night.sources.map((s) => [s.id, s.isNew])).toEqual([["s-hand", false], ["s-reply", true], ["s-note", false]]);
    const reply = night.sources[1]!;
    // A document's words are in its findings; an answer's and a note's are its own.
    expect(night.sources[0]!.text).toBeNull();
    expect(reply).toMatchObject({ kind: "email_answer", personId: SHARMA, receivedAt: "2026-11-25", title: "Re: questions", text: "We sign the register at 7:40." });
    // A question to someone no longer in the case is in nothing.
    expect(reply.repliesTo).toEqual(["q-asked"]);
    expect(night.questions.map((q) => [q.id, q.state, q.askedOn])).toEqual([
      ["q-asked", "asked", "2026-11-25"],
      ["q-wait", "waiting", null],
      ["q-done", "answered", "2026-11-24"],
    ]);
    expect(night.findings[1]).toEqual({ id: "f-2", sourceId: "s-hand", sentence: "The gate closes at 7:55.", kind: "written_policy", page: 4, outcome: null, place: null, sameAs: "f-1" });
    expect(night.contradictions).toEqual([{ about: "When the gate closes", findingIds: ["f-1", "f-2"] }]);
  });

  it("marks everything new before the first night", () => {
    const night = nightCaseFrom(caseRead(), "School", "2026-11-25", null);
    expect(night.sources.every((s) => s.isNew)).toBe(true);
  });

  it("marks a document new when a finding was read from it after the last night", () => {
    const read = caseRead();
    read.findings.push({ id: "f-3", source_id: "s-hand", sentence: "Assembly is at 8.", kind: "practice", page: 5, outcome: null, place: null, same_as: null, added_at: "2026-11-25T09:00:00Z", night_id: null });
    const night = nightCaseFrom(read, "School", "2026-11-25", "2026-11-24T15:00:00Z");
    expect(night.sources.find((s) => s.id === "s-hand")!.isNew).toBe(true);
  });

  it("marks new a note typed today about an earlier day, but not a source whose only new findings the last night wrote itself", () => {
    const read = caseRead();
    // Typed on the 25th about the 23rd's visit: received the 23rd, added the 25th.
    read.sources[2] = { ...read.sources[2]!, received_at: "2026-11-23T06:30:00Z", added_at: "2026-11-25T09:00:00Z" };
    // The night of the 24th read s-hand and saved a finding from it after it was sent.
    read.findings.push({ id: "f-3", source_id: "s-hand", sentence: "Assembly is at 8.", kind: "practice", page: 5, outcome: "fits", place: null, same_as: null, added_at: "2026-11-24T21:00:00Z", night_id: "night-24" });
    const night = nightCaseFrom(read, "School", "2026-11-25", "2026-11-24T15:00:00Z");
    expect(night.sources.map((s) => [s.id, s.isNew])).toEqual([["s-hand", false], ["s-reply", true], ["s-note", true]]);
  });

  it("leaves out what a removed person said, the findings resting on it, and links to anything left out", () => {
    const read = caseRead({
      sources: [
        ...caseRead().sources,
        { id: "s-old", kind: "email_answer", person_id: "removed-person", received_at: "2026-11-25T09:00:00Z", added_at: "2026-11-25T09:00:00Z", title: null, body: "Old words", replies_to: [] },
      ],
      findings: [
        ...caseRead().findings,
        { id: "f-old", source_id: "s-old", sentence: "Old finding.", kind: "practice", page: null, outcome: null, place: null, same_as: null, added_at: "2026-11-25T09:00:00Z", night_id: null },
        { id: "f-4", source_id: "s-note", sentence: "The gate opens at 7.", kind: "practice", page: null, outcome: null, place: null, same_as: "f-old", added_at: "2026-11-25T09:00:00Z", night_id: null },
      ],
      contradictions: [{ about: "Old and new", finding_ids: ["f-old", "f-4"] }],
    });
    const night = nightCaseFrom(read, "School", "2026-11-25", "2026-11-24T15:00:00Z");
    expect(night.sources.map((s) => s.id)).not.toContain("s-old");
    expect(night.findings.map((f) => f.id)).not.toContain("f-old");
    expect(night.findings.find((f) => f.id === "f-4")!.sameAs).toBeNull();
    expect(night.contradictions).toEqual([]);
  });
});

/** A night N7 kept, with one of each part. */
function thought(over: Partial<NightThought> = {}): NightThought {
  return {
    newFindings: [
      { sourceId: "s-reply", kind: "practice", sentence: "The register is signed at 7:40.", words: "We sign the register at 7:40.", outcome: "fits", place: "attendance", gapWhy: null, sameAs: null, unsure: null },
      { sourceId: "s-reply", kind: "practice", sentence: "Teachers sign in on paper.", words: "", outcome: "gap", place: null, gapWhy: "Rahat has no paper register.", sameAs: { kind: "new", index: 0 }, unsure: "Only one teacher said so." },
    ],
    sorted: [{ findingId: "f-2", outcome: "written_down", place: null, gapWhy: null, sameAs: { kind: "case", id: "f-1" }, unsure: "The page is hard to read." }],
    contradictions: [{ findings: [{ kind: "case", id: "f-2" }, { kind: "new", index: 0 }], about: "When the day starts" }],
    answered: [{ questionId: "q-asked", sourceId: "s-reply" }],
    withdrawn: [{ questionId: "q-wait", why: "The handbook answers it." }],
    questions: [{ personId: SHARMA, text: "Who signs the register when you are away?", why: "To set up substitutions.", about: [{ kind: "new", index: 1 }], unsure: null }],
    brief: { learned: ["The register is signed at 7:40."], contradicted: ["When the day starts."], stillOpen: ["Who covers the register."], cannotDo: ["A paper register."] },
    dropped: { newFindings: 1, sorted: 0, contradictions: 0, answered: 0, withdrawn: 0, questions: 2 },
    ...over,
  };
}

describe("saveArgs", () => {
  it("gives the saver each part, with findings named by id or by their place among tonight's new ones", () => {
    const { brief, thought: t } = saveArgs(thought());
    expect(brief).toEqual({
      learned: ["The register is signed at 7:40."],
      contradicted: ["When the day starts."],
      stillOpen: ["Who covers the register."],
      cannotDo: ["A paper register."],
      toLookAt: [{ findingId: "f-2", unsure: "The page is hard to read." }],
      dropped: { newFindings: 1, sorted: 0, contradictions: 0, answered: 0, withdrawn: 0, questions: 2 },
    });
    expect(t).toEqual({
      new_findings: [
        { source_id: "s-reply", kind: "practice", sentence: "The register is signed at 7:40.", words: "We sign the register at 7:40.", unsure: null, outcome: "fits", place: "attendance", gap_why: null, same_as: null },
        { source_id: "s-reply", kind: "practice", sentence: "Teachers sign in on paper.", words: "", unsure: "Only one teacher said so.", outcome: "gap", place: null, gap_why: "Rahat has no paper register.", same_as: { new: 0 } },
      ],
      sorted: [{ finding_id: "f-2", outcome: "written_down", place: null, gap_why: null, same_as: { id: "f-1" } }],
      contradictions: [{ about: "When the day starts", findings: [{ id: "f-2" }, { new: 0 }] }],
      answered: [{ question_id: "q-asked", source_id: "s-reply" }],
      withdrawn: [{ question_id: "q-wait", why: "The handbook answers it." }],
      questions: [{ person_id: SHARMA, body: "Who signs the register when you are away?", why: "To set up substitutions.", unsure: null, about: [{ new: 1 }] }],
    });
  });

  it("cuts every text to what the case keeps, so one long sentence never fails a night", () => {
    const long = "ब".repeat(3000);
    const { brief, thought: t } = saveArgs(
      thought({
        newFindings: [{ ...thought().newFindings[0]!, sentence: long, words: long.repeat(3), unsure: long }],
        withdrawn: [{ questionId: "q-wait", why: long }],
        questions: [{ ...thought().questions[0]!, text: long, why: long, unsure: long }],
        brief: { learned: [long], contradicted: [], stillOpen: [], cannotDo: [] },
      }),
    );
    const f = (t.new_findings as Record<string, string>[])[0]!;
    expect([...f.sentence!].length).toBe(2000);
    expect([...f.words!].length).toBe(8000);
    expect([...f.unsure!].length).toBe(2000);
    expect([...(t.withdrawn as { why: string }[])[0]!.why].length).toBe(500);
    const q = (t.questions as Record<string, string>[])[0]!;
    expect([[...q.body!].length, [...q.why!].length, [...q.unsure!].length]).toEqual([2000, 500, 1000]);
    expect([...(brief.learned as string[])[0]!].length).toBe(500);
  });

  it("keeps a place only where a finding fits and a reason only for a gap, and keeps the place of a finding left empty", () => {
    const { thought: t } = saveArgs(
      thought({
        newFindings: [
          { ...thought().newFindings[0]!, sentence: "   " },
          { ...thought().newFindings[0]!, outcome: "written_down", place: "attendance", gapWhy: "no" },
        ],
        withdrawn: [{ questionId: "q-wait", why: "  " }],
        questions: [{ ...thought().questions[0]!, text: " " }],
      }),
    );
    const found = t.new_findings as Record<string, unknown>[];
    expect(found[0]).toMatchObject({ source_id: null, sentence: "" });
    expect(found[1]).toMatchObject({ outcome: "written_down", place: null, gap_why: null });
    expect(t.withdrawn).toEqual([{ question_id: "q-wait", why: null }]);
    expect(t.questions).toEqual([]);
  });
});

// ─── The clock's steps, with the database faked ─────────────────────────────

type Run = Record<string, unknown> & { id: string; case_id: string; night_on: string; state: string; attempts: number };

/** A fake service-role client: case_night_runs in memory, the three functions answered from the case given. */
function fakeDb(opts: { runs?: Run[]; reads?: Record<string, CaseRead>; saveError?: boolean; since2?: string | null; refuse?: string } = {}) {
  const runs: Run[] = opts.runs ?? [];
  const rpc = vi.fn(async (name: string, args?: Record<string, unknown>) => {
    if (name === "case_night_cases") {
      return {
        data: [
          { case_id: CASE, school_id: SCHOOL, school_name: "Greenfield", since: "2026-11-24T15:00:00Z" },
          { case_id: CASE2, school_id: SCHOOL2, school_name: "Riverside", since: opts.since2 === undefined ? "2026-11-25T12:00:00Z" : opts.since2 },
        ],
        error: null,
      };
    }
    if (name === "case_night_read") return { data: opts.reads?.[args!.p_case as string] ?? caseRead(), error: null };
    if (name === "case_night_save") {
      if (opts.saveError) return { data: null, error: { code: "23514", message: "check" } };
      const run = runs.find((r) => r.id === args!.p_run)!;
      Object.assign(run, { state: "saved", night_id: "night-1" });
      return { data: "night-1", error: null };
    }
    throw new Error(`unexpected rpc ${name}`);
  });
  let next = 0;
  const from = vi.fn((table: string) => {
    expect(table).toBe("case_night_runs");
    const filters: ((r: Run) => boolean)[] = [];
    let action: { kind: "select" } | { kind: "update"; set: Record<string, unknown> } | { kind: "insert"; rows: Record<string, unknown>[] } = { kind: "select" };
    let limit = Infinity;
    let single = false;
    const run = () => {
      if (action.kind === "insert") {
        // The table refuses the night of the case named, as a check would.
        if (action.rows.some((r) => r.case_id === opts.refuse)) return { data: null, error: { code: "23514", message: "check" } };
        const added = action.rows.map((r) => ({ id: `run-${++next}`, attempts: 0, batch_id: null, ...r }) as unknown as Run);
        runs.push(...added);
        const ids = added.map((r) => ({ id: r.id }));
        return { data: single ? ids[0] : ids, error: null };
      }
      const hit = runs.filter((r) => filters.every((f) => f(r))).slice(0, limit);
      if (action.kind === "update") {
        for (const r of hit) Object.assign(r, action.set);
        return { data: hit.map((r) => ({ id: r.id })), error: null };
      }
      return { data: hit.map((r) => ({ ...r })), error: null };
    };
    const q = {
      select: () => q,
      insert: (rows: Record<string, unknown> | Record<string, unknown>[]) => ((action = { kind: "insert", rows: Array.isArray(rows) ? rows : [rows] }), q),
      single: () => ((single = true), q),
      is: (col: string, v: unknown) => (filters.push((r) => (r[col] ?? null) === v), q),
      update: (set: Record<string, unknown>) => ((action = { kind: "update", set }), q),
      eq: (col: string, v: unknown) => (filters.push((r) => r[col] === v), q),
      lt: (col: string, v: string) => (filters.push((r) => String(r[col]) < v), q),
      in: (col: string, vs: unknown[]) => (filters.push((r) => vs.includes(r[col])), q),
      order: () => q,
      limit: (n: number) => ((limit = n), q),
      then: (resolve: (v: unknown) => unknown, reject: (e: unknown) => unknown) => Promise.resolve(run()).then(resolve, reject),
    };
    return q;
  });
  return { db: { rpc, from } as never, runs, rpc };
}

/** A read night as night-batch.ts and thinkNight return it. */
const READ: NightResult = { ok: true, thought: thought(), model: "claude-opus-5-5", usage: { inputTokens: 5000, outputTokens: 900 } };
const FUTURE = () => Date.now() + 60_000;

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv("ANTHROPIC_API_KEY", "test-key");
  vi.spyOn(console, "error").mockImplementation(() => {});
  mockStart.mockImplementation(async (requests: { customId: string }[]) => ({ ok: true, batchId: "msgbatch_1", sent: requests.map((r) => r.customId), skipped: [] }));
  mockCollect.mockResolvedValue({ state: "running" });
  mockThink.mockResolvedValue(READ);
});

describe("runNightClock: sending", () => {
  it("sends each case with something new as one batch, and keeps each night as sent, from the moment the database read it", async () => {
    // Riverside's last night was saved after everything it holds arrived.
    const readAt = "2026-11-25T15:30:02.000Z";
    const { db, runs } = fakeDb({ reads: { [CASE]: { ...caseRead(), read_at: readAt } } });
    const out = await runNightClock(db, EVENING, FUTURE());
    expect(mockStart).toHaveBeenCalledTimes(1);
    const sent = mockStart.mock.calls[0]![0] as { customId: string; night: NightCase }[];
    expect(sent.map((r) => r.customId)).toEqual([CASE]);
    expect(sent[0]!.night.schoolName).toBe("Greenfield");
    expect(runs).toEqual([
      expect.objectContaining({ case_id: CASE, school_id: SCHOOL, night_on: "2026-11-25", batch_id: "msgbatch_1", state: "sent", sent_at: readAt, night: sent[0]!.night }),
    ]);
    expect(out).toMatchObject({ phase: "send", nightOn: "2026-11-25", sent: 1, errors: 0, noKey: false });
  });

  it("does not read again a case already sent tonight, and sends nothing when no case is left", async () => {
    const { db, rpc } = fakeDb({ runs: [{ id: "r1", case_id: CASE, night_on: "2026-11-25", state: "sent", attempts: 0, batch_id: "msgbatch_0", night: {} }] });
    await runNightClock(db, EVENING, FUTURE());
    expect(rpc.mock.calls.filter(([name]) => name === "case_night_read").map(([, a]) => a)).toEqual([{ p_case: CASE2 }]);
    expect(mockStart).not.toHaveBeenCalled();
  });

  it("records a case too long to read as failed, so the team sees it", async () => {
    mockStart.mockResolvedValue({ ok: false, reason: "nothing_to_send", skipped: [{ customId: CASE, reason: "too_big" }] });
    const { db, runs } = fakeDb();
    const out = await runNightClock(db, EVENING, FUTURE());
    expect(runs).toEqual([expect.objectContaining({ case_id: CASE, state: "failed", reason: "too_big" })]);
    expect(runs[0]!.ended_at).toEqual(expect.any(String));
    expect(out).toMatchObject({ sent: 0, failed: 1, errors: 0 });
  });

  it("keeps a night whose batch could not be sent and sends it with the next call, without reading the case again", async () => {
    mockStart.mockResolvedValueOnce({ ok: false, reason: "failed", skipped: [] });
    const { db, runs, rpc } = fakeDb();
    const first = await runNightClock(db, EVENING, FUTURE());
    expect(runs).toEqual([expect.objectContaining({ case_id: CASE, state: "sent", batch_id: null })]);
    expect(first).toMatchObject({ sent: 0, errors: 1 });
    const night = runs[0]!.night;
    rpc.mockClear();
    const second = await runNightClock(db, new Date(EVENING.getTime() + 15 * 60_000), FUTURE());
    // Sent in a batch of its own, which first looks for the batch the lost reply may have made (#1100).
    expect(mockStart).toHaveBeenLastCalledWith([{ customId: CASE, night }], undefined, undefined, { since: runs[0]!.sent_at, known: [] });
    expect(rpc.mock.calls.filter(([name]) => name === "case_night_read").map(([, a]) => a)).toEqual([{ p_case: CASE2 }]);
    expect(runs).toEqual([expect.objectContaining({ case_id: CASE, state: "sent", batch_id: "msgbatch_1" })]);
    expect(second).toMatchObject({ sent: 1, errors: 0 });
  });

  it("a night whose batch reply was lost goes first in a batch of its own, keeps the batch Anthropic already made, and a new night goes in the next batch (#1100)", async () => {
    const lost = "2026-11-25T15:30:02.000Z";
    const { db, runs } = fakeDb({
      since2: null,
      runs: [{ id: "r1", case_id: CASE, night_on: "2026-11-25", state: "sent", attempts: 0, batch_id: null, sent_at: lost, night: { schoolName: "Greenfield" } } as never],
    });
    mockStart
      .mockResolvedValueOnce({ ok: true, batchId: "msgbatch_made", sent: [CASE], skipped: [], found: true })
      .mockResolvedValueOnce({ ok: true, batchId: "msgbatch_2", sent: [CASE2], skipped: [] });
    const out = await runNightClock(db, new Date(EVENING.getTime() + 15 * 60_000), FUTURE());
    expect(mockStart.mock.calls[0]).toEqual([[{ customId: CASE, night: { schoolName: "Greenfield" } }], undefined, undefined, { since: lost, known: [] }]);
    expect(mockStart.mock.calls[1]![0].map((r: { customId: string }) => r.customId)).toEqual([CASE2]);
    // The batch just found is known, so a failed send of the new night never takes it as its own.
    expect(mockStart.mock.calls[1]!.slice(1)).toEqual([undefined, undefined, { known: ["msgbatch_made"] }]);
    expect(runs.map((r) => [r.case_id, r.batch_id])).toEqual([
      [CASE, "msgbatch_made"],
      [CASE2, "msgbatch_2"],
    ]);
    expect(out).toMatchObject({ sent: 2, errors: 0 });
  });

  it("asks directly from 5 AM a night kept but never sent in a batch", async () => {
    const { db, runs } = fakeDb({ runs: [{ id: "r1", case_id: CASE, night_on: "2026-11-25", state: "sent", attempts: 0, batch_id: null, night: { schoolName: "Greenfield" } }] });
    const out = await runNightClock(db, new Date("2026-11-26T00:00:00Z"), FUTURE());
    expect(mockCollect).not.toHaveBeenCalled();
    expect(mockThink).toHaveBeenCalledWith({ schoolName: "Greenfield" });
    expect(runs[0]).toMatchObject({ state: "saved", attempts: 1 });
    expect(out).toMatchObject({ toAsk: 1, asked: 1, saved: 1 });
  });

  it("sends the other cases when the table refuses one night, and never sends the night it refused", async () => {
    const { db, runs } = fakeDb({ since2: null, refuse: CASE });
    const out = await runNightClock(db, EVENING, FUTURE());
    expect((mockStart.mock.calls[0]![0] as { customId: string }[]).map((r) => r.customId)).toEqual([CASE2]);
    expect(runs).toEqual([expect.objectContaining({ case_id: CASE2, state: "sent", batch_id: "msgbatch_1" })]);
    expect(out).toMatchObject({ sent: 1, errors: 1 });
  });

  it("sends, reads and asks nothing without a model key", async () => {
    vi.stubEnv("ANTHROPIC_API_KEY", "");
    const { db, rpc } = fakeDb({ runs: [{ id: "r1", case_id: CASE, night_on: "2026-11-25", state: "to_ask", attempts: 0, night: {} }] });
    const out = await runNightClock(db, EVENING, FUTURE());
    expect(rpc).not.toHaveBeenCalled();
    expect([mockStart, mockCollect, mockThink].every((m) => m.mock.calls.length === 0)).toBe(true);
    expect(out.noKey).toBe(true);
  });

  it("sends nothing from 5 AM, and does nothing at all in the day but end an earlier night", async () => {
    const { db } = fakeDb({ runs: [{ id: "r0", case_id: CASE, night_on: "2026-11-24", state: "sent", attempts: 0, batch_id: "b", night: {} }] });
    const late = await runNightClock(db, new Date("2026-11-26T00:00:00Z"), FUTURE());
    expect(late).toMatchObject({ phase: "late", nightOn: "2026-11-25", sent: 0, failed: 1 });
    expect(mockStart).not.toHaveBeenCalled();
    const day = await runNightClock(db, new Date("2026-11-26T06:00:00Z"), FUTURE());
    expect(day).toMatchObject({ phase: "idle", sent: 0, failed: 0 });
    expect(mockCollect).not.toHaveBeenCalled();
  });
});

describe("runNightClock: collecting", () => {
  const sent = (over: Partial<Run> = {}): Run => ({
    id: "r1", case_id: CASE, night_on: "2026-11-25", state: "sent", attempts: 0, batch_id: "msgbatch_1", night: { schoolName: "Greenfield" }, ...over,
  });

  it("saves a night the batch answered into its case, at the batch price", async () => {
    mockCollect.mockResolvedValue({ state: "ended", nights: [{ customId: CASE, read: { ...READ, batch: true } }] });
    const { db, runs, rpc } = fakeDb({ runs: [sent()] });
    const out = await runNightClock(db, new Date("2026-11-25T22:00:00Z"), FUTURE());
    expect(mockCollect).toHaveBeenCalledWith("msgbatch_1", new Map([[CASE, { schoolName: "Greenfield" }]]), false);
    const save = rpc.mock.calls.find(([name]) => name === "case_night_save")![1] as Record<string, unknown>;
    expect(save).toMatchObject({ p_run: "r1", p_model: "claude-opus-5-5", p_input: 5000, p_output: 900, p_in_batch: true });
    expect(save.p_thought).toEqual(saveArgs(thought()).thought);
    expect(runs[0]!.state).toBe("saved");
    expect(out).toMatchObject({ saved: 1, errors: 0 });
  });

  it("records a night the model refused as failed, with what it cost; and one the batch lost as to be asked again", async () => {
    mockCollect.mockResolvedValue({
      state: "ended",
      nights: [
        { customId: CASE, read: { ok: false, reason: "refused", model: "claude-opus-5-5", usage: { inputTokens: 10, outputTokens: 2 }, batch: true } },
        { customId: CASE2, again: "errored" },
      ],
    });
    // Both answers come back to tonight's one batch; the direct call waits for a later call.
    const { db, runs } = fakeDb({ runs: [sent(), sent({ id: "r2", case_id: CASE2 })] });
    const out = await runNightClock(db, new Date("2026-11-25T22:00:00Z"), Date.now() - 1);
    expect(runs[0]).toMatchObject({ state: "failed", reason: "refused", model: "claude-opus-5-5", input_tokens: 10, output_tokens: 2, in_batch: true });
    expect(runs[1]).toMatchObject({ state: "to_ask", reason: "errored" });
    expect(out).toMatchObject({ failed: 1, toAsk: 1, asked: 0 });
  });

  it("asks a batch still running at 5 AM to stop", async () => {
    mockCollect.mockResolvedValue({ state: "canceling" });
    const { db } = fakeDb({ runs: [sent()] });
    await runNightClock(db, new Date("2026-11-26T00:00:00Z"), FUTURE());
    expect(mockCollect).toHaveBeenCalledWith("msgbatch_1", expect.any(Map), true);
  });

  it("records a night the case refused to save as failed", async () => {
    mockCollect.mockResolvedValue({ state: "ended", nights: [{ customId: CASE, read: { ...READ, batch: true } }] });
    const { db, runs } = fakeDb({ runs: [sent()], saveError: true });
    const out = await runNightClock(db, new Date("2026-11-25T22:00:00Z"), FUTURE());
    expect(runs[0]).toMatchObject({ state: "failed", reason: "not_saved", in_batch: true });
    expect(out).toMatchObject({ saved: 0, failed: 1 });
  });

  it("ends a night of an earlier evening still open as out of time", async () => {
    const { db, runs } = fakeDb({ runs: [sent({ night_on: "2026-11-24" })] });
    const out = await runNightClock(db, EVENING, FUTURE());
    expect(runs[0]).toMatchObject({ state: "failed", reason: "out_of_time" });
    expect(out.failed).toBe(1);
  });
});

describe("runNightClock: asking directly", () => {
  const toAsk = (over: Partial<Run> = {}): Run => ({
    id: "r1", case_id: CASE, night_on: "2026-11-25", state: "to_ask", attempts: 0, batch_id: "msgbatch_1", night: { schoolName: "Greenfield" }, sent_at: "2026-11-25T15:00:00Z", ...over,
  });

  it("asks a night again as a direct call, counted before it starts, and saves it at the full price", async () => {
    const { db, runs, rpc } = fakeDb({ runs: [toAsk()] });
    const out = await runNightClock(db, new Date("2026-11-26T00:30:00Z"), FUTURE());
    expect(mockThink).toHaveBeenCalledWith({ schoolName: "Greenfield" });
    expect(runs[0]).toMatchObject({ attempts: 1, state: "saved" });
    expect(rpc.mock.calls.find(([name]) => name === "case_night_save")![1]).toMatchObject({ p_in_batch: false });
    expect(out).toMatchObject({ asked: 1, saved: 1 });
  });

  it("gives up after two direct calls", async () => {
    const { db, runs } = fakeDb({ runs: [toAsk({ attempts: 2 })] });
    const out = await runNightClock(db, new Date("2026-11-26T00:30:00Z"), FUTURE());
    expect(mockThink).not.toHaveBeenCalled();
    expect(runs[0]).toMatchObject({ state: "failed", reason: "no_answer" });
    expect(out).toMatchObject({ asked: 0, failed: 1 });
  });

  it("starts no direct call late in the route's time", async () => {
    const { db, runs } = fakeDb({ runs: [toAsk()] });
    await runNightClock(db, new Date("2026-11-26T00:30:00Z"), Date.now() - 1);
    expect(mockThink).not.toHaveBeenCalled();
    expect(runs[0]).toMatchObject({ state: "to_ask", attempts: 0 });
  });

  it("keeps a night to ask again when its first direct call met an API error, and fails it only after the second", async () => {
    mockThink.mockResolvedValue({ ok: false, reason: "failed" });
    const { db, runs } = fakeDb({ runs: [toAsk()] });
    const first = await runNightClock(db, new Date("2026-11-26T00:30:00Z"), FUTURE());
    expect(runs[0]).toMatchObject({ state: "to_ask", reason: "failed", attempts: 1 });
    expect(first).toMatchObject({ asked: 1, failed: 0 });
    const second = await runNightClock(db, new Date("2026-11-26T00:45:00Z"), FUTURE());
    expect(mockThink).toHaveBeenCalledTimes(2);
    expect(runs[0]).toMatchObject({ state: "failed", reason: "failed", attempts: 2 });
    expect(second).toMatchObject({ asked: 1, failed: 1 });
  });

  it("records a direct call that failed, with what it cost", async () => {
    mockThink.mockResolvedValue({ ok: false, reason: "too_long", model: "claude-opus-5-5", usage: { inputTokens: 7, outputTokens: 64000 } });
    const { db, runs } = fakeDb({ runs: [toAsk()] });
    await runNightClock(db, new Date("2026-11-26T00:30:00Z"), FUTURE());
    expect(runs[0]).toMatchObject({ state: "failed", reason: "too_long", output_tokens: 64000, in_batch: false });
  });
});

describe("runNightClock: the case's copy in Supermemory (A7)", () => {
  it("brings the copy up to date before the night is kept, and keeps the night with what a search found near each new source", async () => {
    const { createStandInCopy } = await import("@/lib/memory/stand-in-copy.mjs");
    const copy = createStandInCopy();
    const { db, runs } = fakeDb();
    await runNightClock(db, EVENING, FUTURE(), copy);
    const space = copy.namespaces.get(`school-${SCHOOL}-onboarding`)!;
    // The reply, the note, both findings and the questions still in the case; nothing of the removed person's.
    expect([...space.keys()].sort()).toEqual(["f-1", "f-2", "q-asked", "q-done", "q-wait", "s-note", "s-reply"]);
    const sent = mockStart.mock.calls[0]![0] as { night: NightCase }[];
    const reply = sent[0]!.night.sources.find((s) => s.id === "s-reply")!;
    // The stand-in finds by shared words: the handbook's "sign-off" line comes first. The question this
    // reply answers shares "register" too, but it is the reply's own, so it is no hint; nor is the reply itself.
    expect(reply.related![0]).toBe("f-1");
    expect(reply.related).toEqual(expect.arrayContaining(["f-1", "f-2", "s-note", "q-wait"]));
    expect(reply.related).not.toContain("q-asked");
    expect(reply.related).not.toContain("s-reply");
    // A source that is not new is searched for nothing.
    expect(sent[0]!.night.sources.find((s) => s.id === "s-hand")!.related).toBeUndefined();
    expect(runs[0]!.night).toEqual(sent[0]!.night);
  });

  it("keeps the night as it was read when the copy fails", async () => {
    const { createStandInCopy } = await import("@/lib/memory/stand-in-copy.mjs");
    const copy = createStandInCopy();
    copy.failing = true;
    const { db } = fakeDb();
    const out = await runNightClock(db, EVENING, FUTURE(), copy);
    const sent = mockStart.mock.calls[0]![0] as { night: NightCase }[];
    expect(sent[0]!.night.sources.every((s) => s.related === undefined)).toBe(true);
    expect(out).toMatchObject({ sent: 1, errors: 0 });
  });
});
