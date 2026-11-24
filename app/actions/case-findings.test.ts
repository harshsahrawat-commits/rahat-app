import { createHash } from "node:crypto";
import { PDFDocument } from "@cantoo/pdf-lib";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { createMockSupabase, type CallRecord } from "@/lib/test-utils/supabase-mock";

/**
 * Reading a file of a school's case into findings, and the Rahat team's
 * corrections, with Supabase and the model mocked (the reader is tested in
 * lib/adapting/document-reader.test.ts; the file is made into the reader's
 * document for real). Each action asks who is signed in and whether they
 * are on the Rahat team before anything else, reads and writes the case
 * only through the team's functions as the member, touches storage alone
 * with the secret key, reads only the file the case recorded, records every
 * reading, keeps each finding as read and changes nothing at the school.
 */

const { mockCreateClient, mockRevalidatePath, mockAdmin, mockRead } = vi.hoisted(() => ({
  mockCreateClient: vi.fn(),
  mockRevalidatePath: vi.fn(),
  mockAdmin: vi.fn(),
  mockRead: vi.fn(),
}));
vi.mock("@/lib/supabase/server", () => ({ createClient: mockCreateClient }));
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: mockAdmin }));
vi.mock("next/cache", () => ({ revalidatePath: mockRevalidatePath }));
vi.mock("@/lib/adapting/document-reader", () => ({ readCaseDocument: mockRead }));

import { CASE_COPY } from "@/app/team/[school]/case-view";
import { READ_COPY } from "@/app/team/[school]/reading-copy";
import { WORKSPACE_BUCKET } from "@/lib/documents/rules";
import { correctCaseFinding, markCaseFinding, readCaseFindings } from "./case-findings";

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const SCHOOL = id(1);
const USER = id(2);
const CASE = id(3);
const SOURCE = id(5);
const FILE = id(6);
const w = READ_COPY;
const f = READ_COPY.findings;
const sha = (bytes: Uint8Array) => createHash("sha256").update(bytes).digest("hex");

let PDF: Uint8Array;
let LOCKED: Uint8Array;
beforeAll(async () => {
  const doc = await PDFDocument.create();
  doc.addPage([200, 200]);
  doc.addPage([200, 200]);
  PDF = await doc.save();
  const locked = await PDFDocument.create();
  locked.addPage([200, 200]);
  locked.encrypt({ userPassword: "secret", ownerPassword: "owner" });
  LOCKED = await locked.save();
});

const schools = (caseId: string | null = CASE) => [{ school_id: SCHOOL, slug: "sunrise", name: "Sunrise School", case_id: caseId, case_opened_at: caseId ? "2026-11-20T04:00:00+00:00" : null }];
const source = (over: Record<string, unknown> = {}) => ({ id: SOURCE, case_id: CASE, kind: "document", via: "document", removed_at: null, ...over });
const fileRow = (bytes: Uint8Array, type: string, over: Record<string, unknown> = {}) => ({
  file_id: FILE,
  case_id: CASE,
  source_id: SOURCE,
  part_no: 1,
  proposal_id: null,
  role: null,
  storage_path: `${SCHOOL}/case/${CASE}/${FILE}.pdf`,
  content_type: type,
  size_bytes: bytes.byteLength,
  sha256: sha(bytes),
  ...over,
});
const findingRow = (over: Record<string, unknown> = {}) => ({
  id: id(40),
  case_id: CASE,
  source_id: SOURCE,
  page: 1,
  kind: "written_policy",
  sentence: "Fees are due by the 10th of each month.",
  words: "Fees are payable by the 10th",
  unsure: null,
  read_sentence: "Fees are due by the 10th of each month.",
  read_kind: "written_policy",
  corrected_at: null,
  struck_at: null,
  added_at: "2026-11-20T00:00:00+00:00",
  ...over,
});

type Sent = { p_table: string; p_case?: string; p_id?: string; p_row?: Record<string, unknown>; p_change?: Record<string, unknown> };
type Answer = { data?: unknown; error?: unknown };
type Fn = "case_rows" | "case_add" | "case_change";
let last: ReturnType<typeof createMockSupabase> | null = null;

/**
 * A member of the Rahat team, signed in, at a school whose case is open and
 * holds one document with one file, unless told otherwise. `answers` says
 * what the database answers by function and table ("case_rows:case_files");
 * `addFinding` answers each finding added, by its place among them.
 */
function setup(
  answers: Record<string, Answer> = {},
  opts: { user?: { id: string } | null; onTeam?: boolean; caseId?: string | null; files?: unknown[]; sources?: unknown[]; findings?: unknown[]; addFinding?: (n: number) => Answer } = {},
) {
  const rows: Record<string, unknown[]> = {
    case_sources: opts.sources ?? [source()],
    case_files: opts.files ?? [fileRow(PDF, "application/pdf")],
    case_findings: opts.findings ?? [],
  };
  let findingsAdded = 0;
  const forTable = (fn: Fn, saved: (sent: Sent) => unknown) => (chain: CallRecord[]) => {
    const sent = chain[0]!.args[0] as Sent;
    if (fn === "case_add" && sent.p_table === "case_findings") {
      const n = findingsAdded++;
      return opts.addFinding?.(n) ?? { data: { id: id(100 + n), ...sent.p_row } };
    }
    return answers[`${fn}:${sent.p_table}`] ?? { data: saved(sent) };
  };
  const supabase = createMockSupabase({
    user: opts.user === undefined ? { id: USER } : opts.user,
    responses: {
      "rpc.is_rahat_team": { data: opts.onTeam ?? true },
      "rpc.team_schools": { data: opts.onTeam === false ? [] : schools(opts.caseId === undefined ? CASE : opts.caseId) },
      "rpc.case_rows": forTable("case_rows", (sent) => rows[sent.p_table] ?? []),
      "rpc.case_add": forTable("case_add", (sent) => ({ id: id(99), ...sent.p_row })),
      "rpc.case_change": forTable("case_change", (sent) => ({ id: sent.p_id, ...sent.p_change })),
    },
  });
  mockCreateClient.mockResolvedValue(supabase);
  last = supabase;
  return supabase;
}

/** The secret-key client: storage, and nothing else. `files` answers each path with its bytes. */
function admin(files: Record<string, Uint8Array> = {}) {
  const download = vi.fn(async (path: string) => ({ data: new Blob([(files[path] ?? PDF) as BlobPart]), error: null }));
  const upload = vi.fn();
  const remove = vi.fn();
  const bucket = vi.fn();
  const rpc = vi.fn();
  const from = vi.fn();
  mockAdmin.mockReturnValue({ storage: { from: (name: string) => (bucket(name), { download, upload, remove }) }, rpc, from });
  return { download, upload, remove, bucket, rpc, from };
}

const sent = (supabase: ReturnType<typeof setup>, fn: Fn, table: string) =>
  supabase.callsFor(`rpc.${fn}`).map((c) => c.args[0] as Sent).filter((a) => a.p_table === table);
const added = (supabase: ReturnType<typeof setup>, table: string) => sent(supabase, "case_add", table).map((a) => a.p_row);
const changed = (supabase: ReturnType<typeof setup>, table: string) => sent(supabase, "case_change", table).map((a) => [a.p_id, a.p_change]);

const finding = (over: Record<string, unknown> = {}) => ({ page: 1, kind: "written_policy", sentence: "Half-day leave needs the vice principal's sign-off.", words: "half day leave", unsure: null, ...over });
const reading = (findings: unknown[] = [finding()], over: Record<string, unknown> = {}) => ({
  ok: true,
  reading: { isSchoolDocument: true, title: "Staff handbook 2026-27", findings, dropped: 0, cutShort: false, ...over },
  model: "claude-test",
  usage: { inputTokens: 5000, outputTokens: 800 },
});

// Nobody holds a right on a case table: no action ever asks for one, takes a row out, or writes outside these tables.
afterEach(() => {
  expect((last?.calls ?? []).filter((c) => !c.table.startsWith("rpc."))).toEqual([]);
  expect(last?.callsFor("rpc.case_unlink") ?? []).toEqual([]);
  const tables = new Set([...(last?.callsFor("rpc.case_add") ?? []), ...(last?.callsFor("rpc.case_change") ?? [])].map((c) => (c.args[0] as Sent).p_table));
  for (const t of tables) expect(["case_readings", "case_findings"]).toContain(t);
  last = null;
});

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
  mockAdmin.mockImplementation(() => {
    throw new Error("the secret key is not for this");
  });
  mockRead.mockResolvedValue(reading());
});

describe("who may read and correct a case's findings", () => {
  const every: [string, () => Promise<{ ok: boolean; error?: string }>][] = [
    ["readCaseFindings", () => readCaseFindings("sunrise", { sourceId: SOURCE })],
    ["correctCaseFinding", () => correctCaseFinding("sunrise", { findingId: id(40), sentence: "Fees are due by the 15th.", kind: "written_policy" })],
    ["markCaseFinding", () => markCaseFinding("sunrise", { findingId: id(40), struck: true })],
  ];

  it.each(every)("%s asks a signed-out person to sign in, and reads and writes nothing", async (_name, act) => {
    const supabase = setup({}, { user: null });
    expect(await act()).toEqual({ ok: false, error: CASE_COPY.refusals.signIn });
    expect(supabase.calls).toEqual([]);
    expect(mockAdmin).not.toHaveBeenCalled();
    expect(mockRead).not.toHaveBeenCalled();
  });

  it.each(every)("%s tells anyone not on the Rahat team the page doesn't exist, and fetches no file", async (_name, act) => {
    const supabase = setup({}, { onTeam: false });
    expect(await act()).toEqual({ ok: false, error: CASE_COPY.refusals.notFound });
    expect(supabase.calls.map((c) => c.table)).toEqual(["rpc.is_rahat_team"]);
    expect(mockAdmin).not.toHaveBeenCalled();
    expect(mockRead).not.toHaveBeenCalled();
    expect(mockRevalidatePath).not.toHaveBeenCalled();
  });

  it.each(every)("%s needs the school's case to be open", async (_name, act) => {
    setup({}, { caseId: null });
    expect(await act()).toEqual({ ok: false, error: CASE_COPY.refusals.noCase });
    expect(mockRead).not.toHaveBeenCalled();
  });
});

describe("reading a file of the case into findings", () => {
  it("fetches the file the case recorded, reads it with its pages counted, keeps each finding as read and records the reading", async () => {
    const two = [finding(), finding({ page: 2, kind: "practice", sentence: "The Class teacher marks attendance.", words: "", unsure: "Rahat gave none of the document's words for this." })];
    mockRead.mockResolvedValue(reading(two, { cutShort: true }));
    const supabase = setup();
    const store = admin();
    expect(await readCaseFindings("sunrise", { sourceId: SOURCE })).toEqual({ ok: true, value: { added: 2, repeated: 0, schoolDocument: true } });
    expect(store.bucket).toHaveBeenCalledWith(WORKSPACE_BUCKET);
    expect(store.download).toHaveBeenCalledExactlyOnceWith(`${SCHOOL}/case/${CASE}/${FILE}.pdf`);
    expect(mockRead).toHaveBeenCalledExactlyOnceWith({ kind: "pdf", data: Buffer.from(PDF), pages: 2 });
    const base = { case_id: CASE, school_id: SCHOOL, source_id: SOURCE };
    expect(added(supabase, "case_findings")).toEqual([
      { ...base, page: 1, kind: "written_policy", sentence: two[0]!.sentence, words: "half day leave", unsure: null, read_sentence: two[0]!.sentence, read_kind: "written_policy" },
      { ...base, page: 2, kind: "practice", sentence: two[1]!.sentence, words: "", unsure: two[1]!.unsure, read_sentence: two[1]!.sentence, read_kind: "practice" },
    ]);
    expect(added(supabase, "case_readings")).toEqual([
      { ...base, reader: "findings", outcome: "read", title: "Staff handbook 2026-27", cut_short: true, model: "claude-test", input_tokens: 5000, output_tokens: 800 },
    ]);
    expect(mockRevalidatePath).toHaveBeenCalledWith("/team/sunrise");
    expect(mockRevalidatePath).toHaveBeenCalledWith(`/team/sunrise/sources/${SOURCE}`);
    // The secret key touched storage alone, and nothing was written to it.
    expect(store.rpc).not.toHaveBeenCalled();
    expect(store.from).not.toHaveBeenCalled();
    expect(store.upload).not.toHaveBeenCalled();
    expect(store.remove).not.toHaveBeenCalled();
  });

  it("passes no 'who' and no correction: the database stamps who read, and nothing is born corrected or struck", async () => {
    const supabase = setup();
    admin();
    await readCaseFindings("sunrise", { sourceId: SOURCE });
    for (const row of [...added(supabase, "case_readings"), ...added(supabase, "case_findings")]) {
      expect(Object.keys(row ?? {}).filter((k) => k.endsWith("_by") || k.endsWith("_at"))).toEqual([]);
    }
  });

  it("reads photos of one paper as the pages of one document, in the order the case keeps them", async () => {
    const one = new Uint8Array([0xff, 0xd8, 0xff, 1]);
    const two = new Uint8Array([0xff, 0xd8, 0xff, 2]);
    const files = [
      fileRow(two, "image/jpeg", { file_id: id(61), part_no: 2, storage_path: "p2.jpg" }),
      fileRow(one, "image/jpeg", { file_id: id(60), part_no: 1, storage_path: "p1.jpg" }),
    ];
    setup({}, { files, sources: [source({ kind: "photo" })] });
    admin({ "p1.jpg": one, "p2.jpg": two });
    expect((await readCaseFindings("sunrise", { sourceId: SOURCE })).ok).toBe(true);
    expect(mockRead).toHaveBeenCalledExactlyOnceWith({ kind: "photos", pages: [Buffer.from(one), Buffer.from(two)] });
  });

  it("strikes out the earlier findings nobody corrected once the new ones are kept, keeps a corrected one, and does not bring back what it corrected", async () => {
    const earlier = [
      findingRow({ id: id(40) }),
      findingRow({ id: id(41), sentence: "Leave needs the principal's sign-off.", read_sentence: "Half-day leave needs the vice principal's sign-off.", corrected_at: "2026-11-21T00:00:00+00:00" }),
      findingRow({ id: id(42), struck_at: "2026-11-21T00:00:00+00:00" }),
      findingRow({ id: id(43), source_id: id(50) }),
    ];
    mockRead.mockResolvedValue(reading([finding(), finding({ page: 3, sentence: "Fees are due by the 10th." })]));
    const supabase = setup({}, { findings: earlier });
    admin();
    expect(await readCaseFindings("sunrise", { sourceId: SOURCE })).toEqual({ ok: true, value: { added: 1, repeated: 1, schoolDocument: true } });
    expect(added(supabase, "case_findings").map((r) => r!.sentence)).toEqual(["Fees are due by the 10th."]);
    const strikes = changed(supabase, "case_findings");
    expect(strikes.map((c) => c[0])).toEqual([id(40)]);
    expect(Object.keys(strikes[0]![1] as object)).toEqual(["struck_at"]);
  });

  it("keeps a correction a member saved while Rahat was reading, and does not say again what it corrected", async () => {
    const standing: Record<string, unknown>[] = [findingRow({ id: id(40), sentence: "Half-day leave needs the vice principal's sign-off.", read_sentence: "Half-day leave needs the vice principal's sign-off." })];
    mockRead.mockImplementation(async () => {
      // A member corrects finding 40 in the minute the reading takes.
      standing[0] = { ...standing[0]!, sentence: "Half-day leave needs the principal's sign-off.", corrected_at: "2026-11-24T10:00:30+00:00" };
      return reading([finding()]);
    });
    const supabase = setup({}, { findings: standing });
    admin();
    expect(await readCaseFindings("sunrise", { sourceId: SOURCE })).toEqual({ ok: true, value: { added: 0, repeated: 1, schoolDocument: true } });
    expect(added(supabase, "case_findings")).toEqual([]);
    expect(changed(supabase, "case_findings")).toEqual([]);
  });

  it("strikes nothing and keeps nothing when the case's findings cannot be read after the model answers, and records that", async () => {
    const supabase = setup({ "case_rows:case_findings": { error: { message: "down", code: "57P01" } } }, { findings: [findingRow()] });
    admin();
    expect(await readCaseFindings("sunrise", { sourceId: SOURCE })).toEqual({ ok: false, error: f.errors.keep, field: "reader" });
    expect(added(supabase, "case_findings")).toEqual([]);
    expect(changed(supabase, "case_findings")).toEqual([]);
    expect(added(supabase, "case_readings")[0]).toMatchObject({ outcome: "not_kept" });
  });

  it("records a reading that failed with what it cost, keeps and strikes nothing, and says why", async () => {
    mockRead.mockResolvedValue({ ok: false, reason: "too_long", model: "claude-test", usage: { inputTokens: 9000, outputTokens: 20000 } });
    const supabase = setup({}, { findings: [findingRow()] });
    admin();
    expect(await readCaseFindings("sunrise", { sourceId: SOURCE })).toEqual({ ok: false, error: f.failures.too_long, field: "reader" });
    expect(added(supabase, "case_readings")).toEqual([
      { case_id: CASE, school_id: SCHOOL, source_id: SOURCE, reader: "findings", outcome: "too_long", model: "claude-test", input_tokens: 9000, output_tokens: 20000 },
    ]);
    expect(added(supabase, "case_findings")).toEqual([]);
    expect(changed(supabase, "case_findings")).toEqual([]);
  });

  it("records a file that is no school's document, and leaves what was found before standing", async () => {
    mockRead.mockResolvedValue(reading([], { isSchoolDocument: false, title: "A photo of a garden" }));
    const supabase = setup({}, { findings: [findingRow()] });
    admin();
    expect(await readCaseFindings("sunrise", { sourceId: SOURCE })).toEqual({ ok: true, value: { added: 0, repeated: 0, schoolDocument: false } });
    expect(added(supabase, "case_readings")).toEqual([
      { case_id: CASE, school_id: SCHOOL, source_id: SOURCE, reader: "findings", outcome: "not_school_document", title: "A photo of a garden", model: "claude-test", input_tokens: 5000, output_tokens: 800 },
    ]);
    expect(changed(supabase, "case_findings")).toEqual([]);
  });

  it("strikes out what it kept of a reading it could not keep whole, records that, and leaves the earlier findings standing", async () => {
    mockRead.mockResolvedValue(reading([finding(), finding({ page: 2 }), finding({ page: 3 })]));
    const supabase = setup({}, { findings: [findingRow()], addFinding: (n) => (n === 2 ? { error: { message: "refused", code: "23514" } } : undefined as unknown as Answer) });
    admin();
    expect(await readCaseFindings("sunrise", { sourceId: SOURCE })).toEqual({ ok: false, error: f.errors.keep, field: "reader" });
    expect(changed(supabase, "case_findings").map((c) => c[0])).toEqual([id(100), id(101)]);
    expect(added(supabase, "case_readings")[0]).toMatchObject({ outcome: "not_kept", title: "Staff handbook 2026-27" });
  });

  it("refuses a file whose bytes are not the ones the case recorded, before anything is read or recorded", async () => {
    const supabase = setup({}, { files: [fileRow(PDF, "application/pdf", { sha256: "0".repeat(64) })] });
    admin();
    expect(await readCaseFindings("sunrise", { sourceId: SOURCE })).toEqual({ ok: false, error: w.refusals.changed });
    expect(mockRead).not.toHaveBeenCalled();
    expect(added(supabase, "case_readings")).toEqual([]);
  });

  it("refuses a locked PDF for free: no model, no record", async () => {
    const supabase = setup({}, { files: [fileRow(LOCKED, "application/pdf")] });
    admin({ [`${SCHOOL}/case/${CASE}/${FILE}.pdf`]: LOCKED });
    expect(await readCaseFindings("sunrise", { sourceId: SOURCE })).toEqual({ ok: false, error: f.problems.locked, field: "reader" });
    expect(mockRead).not.toHaveBeenCalled();
    expect(added(supabase, "case_readings")).toEqual([]);
  });

  it("refuses a sheet, a note, a removed source and one that is gone, before fetching anything", async () => {
    setup({}, { files: [fileRow(PDF, "text/csv")] });
    expect(await readCaseFindings("sunrise", { sourceId: SOURCE })).toEqual({ ok: false, error: f.misfit.type, field: "reader" });
    setup({}, { sources: [source({ kind: "owner_note", via: "owner" })] });
    expect(await readCaseFindings("sunrise", { sourceId: SOURCE })).toEqual({ ok: false, error: w.refusals.note });
    setup({}, { sources: [source({ removed_at: "2026-11-21T00:00:00+00:00" })] });
    expect(await readCaseFindings("sunrise", { sourceId: SOURCE })).toEqual({ ok: false, error: w.refusals.removed });
    setup({}, { sources: [] });
    expect(await readCaseFindings("sunrise", { sourceId: SOURCE })).toEqual({ ok: false, error: w.refusals.gone });
    expect(await readCaseFindings("sunrise", { sourceId: "not-an-id" })).toEqual({ ok: false, error: w.refusals.gone });
    expect(mockAdmin).not.toHaveBeenCalled();
    expect(mockRead).not.toHaveBeenCalled();
  });
});

describe("correcting a finding", () => {
  it("changes its sentence and kind, and leaves the stamp and Rahat's own words to the database", async () => {
    const supabase = setup({}, { findings: [findingRow()] });
    expect(await correctCaseFinding("sunrise", { findingId: id(40), sentence: "  Fees are due by the 15th. ", kind: "practice" })).toEqual({ ok: true, value: undefined });
    expect(changed(supabase, "case_findings")).toEqual([[id(40), { sentence: "Fees are due by the 15th.", kind: "practice" }]]);
    expect(mockRevalidatePath).toHaveBeenCalledWith(`/team/sunrise/sources/${SOURCE}`);
  });

  it("changes nothing when what is saved is already there", async () => {
    const supabase = setup({}, { findings: [findingRow()] });
    expect((await correctCaseFinding("sunrise", { findingId: id(40), sentence: "Fees are due by the 10th of each month.", kind: "written_policy" })).ok).toBe(true);
    expect(changed(supabase, "case_findings")).toEqual([]);
  });

  it("says what to fix beside its field, before reading the case", async () => {
    const supabase = setup({}, { findings: [findingRow()] });
    expect(await correctCaseFinding("sunrise", { findingId: id(40), sentence: " ", kind: "practice" })).toEqual({ ok: false, error: f.errors.sentence, field: "sentence" });
    expect(await correctCaseFinding("sunrise", { findingId: id(40), sentence: "Fine.", kind: "rule" })).toEqual({ ok: false, error: f.errors.kind, field: "kind" });
    expect(supabase.calls).toEqual([]);
  });

  it("refuses one struck out, one from a removed source and one that is gone", async () => {
    setup({}, { findings: [findingRow({ struck_at: "2026-11-21T00:00:00+00:00" })] });
    expect(await correctCaseFinding("sunrise", { findingId: id(40), sentence: "Fine.", kind: "practice" })).toEqual({ ok: false, error: f.errors.struck });
    setup({}, { findings: [findingRow()], sources: [source({ removed_at: "2026-11-21T00:00:00+00:00" })] });
    expect(await correctCaseFinding("sunrise", { findingId: id(40), sentence: "Fine.", kind: "practice" })).toEqual({ ok: false, error: f.errors.sourceRemoved });
    const supabase = setup({}, { findings: [] });
    expect(await correctCaseFinding("sunrise", { findingId: id(40), sentence: "Fine.", kind: "practice" })).toEqual({ ok: false, error: f.errors.gone });
    expect(changed(supabase, "case_findings")).toEqual([]);
  });
});

describe("striking a finding out, and putting it back", () => {
  it("marks it struck, and puts it back, leaving who to the database", async () => {
    let supabase = setup({}, { findings: [findingRow()] });
    expect((await markCaseFinding("sunrise", { findingId: id(40), struck: true })).ok).toBe(true);
    const [[which, change]] = changed(supabase, "case_findings") as [string, Record<string, unknown>][];
    expect(which).toBe(id(40));
    expect(Object.keys(change!)).toEqual(["struck_at"]);
    expect(typeof change!.struck_at).toBe("string");

    supabase = setup({}, { findings: [findingRow({ struck_at: "2026-11-21T00:00:00+00:00" })] });
    expect((await markCaseFinding("sunrise", { findingId: id(40), struck: false })).ok).toBe(true);
    expect(changed(supabase, "case_findings")).toEqual([[id(40), { struck_at: null }]]);
  });

  it("changes nothing when it is already so, and refuses a finding of a removed source", async () => {
    let supabase = setup({}, { findings: [findingRow()] });
    expect((await markCaseFinding("sunrise", { findingId: id(40), struck: false })).ok).toBe(true);
    expect(changed(supabase, "case_findings")).toEqual([]);
    supabase = setup({}, { findings: [findingRow()], sources: [source({ removed_at: "2026-11-21T00:00:00+00:00" })] });
    expect(await markCaseFinding("sunrise", { findingId: id(40), struck: true })).toEqual({ ok: false, error: f.errors.sourceRemoved });
    expect(await markCaseFinding("sunrise", { findingId: id(40), struck: "yes" })).toEqual({ ok: false, error: f.errors.gone });
  });
});
