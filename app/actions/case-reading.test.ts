import { createHash } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createMockSupabase, type CallRecord } from "@/lib/test-utils/supabase-mock";

/**
 * Reading a file of a school's case with a set-up reader, with Supabase and
 * the readers mocked (the readers are tested in lib/adapting/propose.test.ts;
 * one test here runs the real timetable reader on a CSV to prove the wiring).
 * Each action asks who is signed in and whether they are on the Rahat team
 * before anything else, reads and writes the case only through the team's
 * functions as the member, touches storage alone with the secret key, reads
 * only the file the case recorded, records every reading, keeps a reading as
 * a proposal and changes nothing at the school.
 */

const { mockCreateClient, mockRevalidatePath, mockAdmin, mockPropose } = vi.hoisted(() => ({
  mockCreateClient: vi.fn(),
  mockRevalidatePath: vi.fn(),
  mockAdmin: vi.fn(),
  mockPropose: vi.fn(),
}));
vi.mock("@/lib/supabase/server", () => ({ createClient: mockCreateClient }));
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: mockAdmin }));
vi.mock("next/cache", () => ({ revalidatePath: mockRevalidatePath }));
vi.mock("@/lib/adapting/propose", () => ({ proposeSetUp: mockPropose }));

import { CASE_COPY } from "@/app/team/[school]/case-view";
import { READ_COPY } from "@/app/team/[school]/reading-copy";
import { calendarProposal } from "@/lib/adapting/proposals";
import { WORKSPACE_BUCKET } from "@/lib/documents/rules";
import { markCaseProposal, readCaseSource } from "./case-reading";

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const SCHOOL = id(1);
const USER = id(2);
const CASE = id(3);
const SOURCE = id(5);
const FILE = id(6);
const PROPOSAL = id(7);
const OLDER = id(8);
const w = READ_COPY;
const sha = (bytes: Uint8Array) => createHash("sha256").update(bytes).digest("hex");

const CSV = new TextEncoder().encode("Day,Period,Section,Subject,Teacher\nMonday,1,4-A,Maths,Sara Khan\nMonday,2,4-A,English,Asha Rao\n");
const PDF = new TextEncoder().encode("%PDF-1.7 the year planner");
const SESSION = { name: "2026-27", startsOn: "2026-04-01", endsOn: "2027-03-31" };
const PLANNER = calendarProposal({ saturdays: "all", days: [] }, SESSION, []);
const asPlanner = { sourceId: SOURCE, reader: "planner", sessionName: "2026-27", sessionStartsOn: "2026-04-01", sessionEndsOn: "2027-03-31" };

const schools = (caseId: string | null = CASE) => [{ school_id: SCHOOL, slug: "sunrise", name: "Sunrise School", case_id: caseId, case_opened_at: caseId ? "2026-11-20T04:00:00+00:00" : null }];
const source = (over: Record<string, unknown> = {}) => ({ id: SOURCE, case_id: CASE, kind: "document", via: "document", removed_at: null, ...over });
const fileRow = (bytes: Uint8Array, type: string, over: Record<string, unknown> = {}) => ({
  file_id: FILE,
  case_id: CASE,
  source_id: SOURCE,
  part_no: 1,
  proposal_id: null,
  role: null,
  storage_path: `${SCHOOL}/case/${CASE}/${FILE}.bin`,
  content_type: type,
  size_bytes: bytes.byteLength,
  sha256: sha(bytes),
  original_name: "Class lists.csv",
  ...over,
});
const READ_AT = "2026-11-24T05:00:00+00:00";
const proposalRow = (over: Record<string, unknown> = {}) => ({ id: OLDER, case_id: CASE, source_id: SOURCE, kind: "calendar", body: PLANNER, checked_at: null, added_at: "2026-11-21T00:00:00+00:00", removed_at: null, ...over });

type Sent = { p_table: string; p_case?: string; p_id?: string; p_row?: Record<string, unknown>; p_change?: Record<string, unknown> };
type Answer = { data?: unknown; error?: unknown };
type Fn = "case_rows" | "case_add" | "case_change";
let last: ReturnType<typeof createMockSupabase> | null = null;

/**
 * A member of the Rahat team, signed in, at a school whose case is open and
 * holds one document with one file, unless told otherwise. `answers` says
 * what the database answers by function and table ("case_rows:case_files").
 */
function setup(answers: Record<string, Answer> = {}, opts: { user?: { id: string } | null; onTeam?: boolean; caseId?: string | null; bytes?: Uint8Array; type?: string } = {}) {
  const bytes = opts.bytes ?? PDF;
  const type = opts.type ?? "application/pdf";
  const rows: Record<string, unknown[]> = { case_sources: [source()], case_files: [fileRow(bytes, type)], case_proposals: [] };
  const forTable = (fn: Fn, saved: (sent: Sent) => unknown) => (chain: CallRecord[]) => {
    const sent = chain[0]!.args[0] as Sent;
    return answers[`${fn}:${sent.p_table}`] ?? { data: saved(sent) };
  };
  const supabase = createMockSupabase({
    user: opts.user === undefined ? { id: USER } : opts.user,
    responses: {
      "rpc.is_rahat_team": answers["rpc.is_rahat_team"] ?? { data: opts.onTeam ?? true },
      "rpc.team_schools": { data: opts.onTeam === false ? [] : schools(opts.caseId === undefined ? CASE : opts.caseId) },
      "rpc.case_rows": forTable("case_rows", (sent) => rows[sent.p_table] ?? []),
      "rpc.case_add": forTable("case_add", (sent) => ({ id: PROPOSAL, added_at: READ_AT, ...sent.p_row })),
      "rpc.case_change": forTable("case_change", (sent) => ({ id: sent.p_id, ...sent.p_change })),
    },
  });
  mockCreateClient.mockResolvedValue(supabase);
  last = supabase;
  return supabase;
}

/** The secret-key client: storage, and nothing else. */
function admin(over: { download?: unknown; upload?: unknown; bytes?: Uint8Array } = {}) {
  const download = vi.fn(async () => over.download ?? { data: new Blob([(over.bytes ?? PDF) as BlobPart]), error: null });
  const upload = vi.fn(async () => over.upload ?? { data: { path: "x" }, error: null });
  const remove = vi.fn(async () => ({ data: [], error: null }));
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

const read = (proposal: unknown = PLANNER, over: Record<string, unknown> = {}) => ({ ok: true, proposal, pictures: [], model: "claude-test", usage: { inputTokens: 1200, outputTokens: 340 }, ...over });

// Nobody holds a right on a case table: no action ever asks for one, takes a row out, or writes outside the case's own tables.
afterEach(() => {
  expect((last?.calls ?? []).filter((c) => !c.table.startsWith("rpc."))).toEqual([]);
  expect(last?.callsFor("rpc.case_unlink") ?? []).toEqual([]);
  const tables = new Set([...(last?.callsFor("rpc.case_add") ?? []), ...(last?.callsFor("rpc.case_change") ?? [])].map((c) => (c.args[0] as Sent).p_table));
  for (const t of tables) expect(["case_readings", "case_proposals", "case_files"]).toContain(t);
  last = null;
});

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
  mockAdmin.mockImplementation(() => {
    throw new Error("the secret key is not for this");
  });
  mockPropose.mockResolvedValue(read());
});

describe("who may read a case's file", () => {
  const every: [string, () => Promise<{ ok: boolean; error?: string }>][] = [
    ["readCaseSource", () => readCaseSource("sunrise", asPlanner)],
    ["markCaseProposal", () => markCaseProposal("sunrise", { proposalId: PROPOSAL, mark: "checked", on: true })],
  ];

  it.each(every)("%s asks a signed-out person to sign in, and reads and writes nothing", async (_name, act) => {
    const supabase = setup({}, { user: null });
    expect(await act()).toEqual({ ok: false, error: CASE_COPY.refusals.signIn });
    expect(supabase.calls).toEqual([]);
    expect(mockAdmin).not.toHaveBeenCalled();
    expect(mockPropose).not.toHaveBeenCalled();
  });

  it.each(every)("%s tells anyone not on the Rahat team the page doesn't exist, and fetches no file", async (_name, act) => {
    const supabase = setup({}, { onTeam: false });
    expect(await act()).toEqual({ ok: false, error: CASE_COPY.refusals.notFound });
    expect(supabase.calls.map((c) => c.table)).toEqual(["rpc.is_rahat_team"]);
    expect(mockAdmin).not.toHaveBeenCalled();
    expect(mockPropose).not.toHaveBeenCalled();
    expect(mockRevalidatePath).not.toHaveBeenCalled();
  });

  it.each(every)("%s needs the school's case to be open", async (_name, act) => {
    setup({}, { caseId: null });
    expect(await act()).toEqual({ ok: false, error: CASE_COPY.refusals.noCase });
    expect(mockPropose).not.toHaveBeenCalled();
  });
});

describe("reading a file of the case", () => {
  it("fetches the file the case recorded, runs the reader on it and keeps the reading as a proposal", async () => {
    const supabase = setup();
    const store = admin();
    const result = await readCaseSource("sunrise", asPlanner);
    expect(result).toEqual({ ok: true, value: { proposalId: PROPOSAL } });
    expect(store.bucket).toHaveBeenCalledWith(WORKSPACE_BUCKET);
    expect(store.download).toHaveBeenCalledExactlyOnceWith(`${SCHOOL}/case/${CASE}/${FILE}.bin`);
    expect(mockPropose).toHaveBeenCalledExactlyOnceWith({ reader: "planner", session: SESSION, files: [{ name: "file.pdf", type: "application/pdf", bytes: Buffer.from(PDF) }] });
    expect(added(supabase, "case_readings")).toEqual([{ case_id: CASE, school_id: SCHOOL, source_id: SOURCE, reader: "calendar", outcome: "read", model: "claude-test", input_tokens: 1200, output_tokens: 340 }]);
    expect(added(supabase, "case_proposals")).toEqual([{ case_id: CASE, school_id: SCHOOL, source_id: SOURCE, kind: "calendar", body: PLANNER }]);
    expect(mockRevalidatePath).toHaveBeenCalledWith("/team/sunrise");
    expect(mockRevalidatePath).toHaveBeenCalledWith(`/team/sunrise/sources/${SOURCE}`);
    // The secret key touched storage alone, and nothing was written to it.
    expect(store.rpc).not.toHaveBeenCalled();
    expect(store.from).not.toHaveBeenCalled();
    expect(store.upload).not.toHaveBeenCalled();
    expect(store.remove).not.toHaveBeenCalled();
  });

  it("passes no 'who': the database stamps who read and who kept", async () => {
    const supabase = setup();
    admin();
    await readCaseSource("sunrise", asPlanner);
    for (const row of [...added(supabase, "case_readings"), ...added(supabase, "case_proposals")]) {
      expect(Object.keys(row ?? {}).filter((k) => k.endsWith("_by"))).toEqual([]);
    }
  });

  it("runs the real timetable reader on a CSV from the case, with no model", async () => {
    const actual = await vi.importActual<typeof import("@/lib/adapting/propose")>("@/lib/adapting/propose");
    mockPropose.mockImplementation(actual.proposeSetUp);
    const supabase = setup({}, { bytes: CSV, type: "text/csv" });
    admin({ bytes: CSV });
    expect(await readCaseSource("sunrise", { sourceId: SOURCE, reader: "timetable" })).toEqual({ ok: true, value: { proposalId: PROPOSAL } });
    expect(added(supabase, "case_readings")).toEqual([{ case_id: CASE, school_id: SCHOOL, source_id: SOURCE, reader: "timetable", outcome: "read", model: null, input_tokens: null, output_tokens: null }]);
    expect(added(supabase, "case_proposals")[0]).toMatchObject({ kind: "timetable", body: { kind: "timetable", sections: ["4-A"], subjects: ["Maths", "English"], periods: ["1", "2"] } });
  });

  it("sets the earlier reading of the same kind from the same file aside, and leaves other kinds, other files and a reading made after it alone", async () => {
    const supabase = setup({
      "case_rows:case_proposals": {
        data: [
          proposalRow(),
          proposalRow({ id: id(20), kind: "report_card" }),
          proposalRow({ id: id(21), source_id: id(50) }),
          proposalRow({ id: id(22), removed_at: "2026-11-20T00:00:00+00:00" }),
          // Another member's reading of the same file, kept a moment later: it is the one in use, and sets this one aside itself.
          proposalRow({ id: id(23), added_at: "2026-11-24T05:00:01+00:00" }),
          // Kept at the very same moment: the one with the later id stays.
          proposalRow({ id: id(900), added_at: READ_AT }),
          proposalRow({ id: PROPOSAL, added_at: READ_AT }),
        ],
      },
    });
    admin();
    expect((await readCaseSource("sunrise", asPlanner)).ok).toBe(true);
    const changes = changed(supabase, "case_proposals");
    expect(changes).toHaveLength(1);
    expect(changes[0]![0]).toBe(OLDER);
    expect(Object.keys(changes[0]![1] as object)).toEqual(["removed_at"]);
  });

  it("keeps a letterhead's logos in the case's own folder, as the proposal's pictures", async () => {
    const png = new TextEncoder().encode("\x89PNG the logo");
    const picture = { role: "logo", bytes: Buffer.from(png), contentType: "image/png" };
    const letterhead = { kind: "letterhead", preset: "centred", name: "Sunrise School", lines: [], font: "tinos", logo: true, boardLogo: false };
    mockPropose.mockResolvedValue(read(letterhead, { pictures: [picture] }));
    const jpeg = new Uint8Array([0xff, 0xd8, 0xff, 1, 2, 3]);
    const supabase = setup({}, { bytes: jpeg, type: "image/jpeg" });
    const store = admin({ bytes: jpeg });
    expect((await readCaseSource("sunrise", { sourceId: SOURCE, reader: "letterhead" })).ok).toBe(true);
    expect(store.upload).toHaveBeenCalledTimes(1);
    const [path, bytes, options] = store.upload.mock.calls[0] as unknown as [string, Buffer, { contentType: string; upsert: boolean }];
    expect(path).toMatch(new RegExp(`^${SCHOOL}/case/${CASE}/[0-9a-f-]{36}[.]png$`));
    expect(bytes).toEqual(Buffer.from(png));
    expect(options).toEqual({ contentType: "image/png", upsert: false });
    const [file] = added(supabase, "case_files");
    expect(file).toMatchObject({ case_id: CASE, school_id: SCHOOL, proposal_id: PROPOSAL, role: "logo", storage_path: path, content_type: "image/png", size_bytes: png.byteLength, sha256: sha(png), original_name: "logo.png" });
    expect(path).toContain(String(file!.file_id));
    expect(file).not.toHaveProperty("source_id");
  });

  it("sets a letterhead aside when its logo cannot be kept, takes the bytes back, and asks to read again", async () => {
    const picture = { role: "logo", bytes: Buffer.from("logo"), contentType: "image/png" };
    mockPropose.mockResolvedValue(read({ kind: "letterhead", preset: "centred", name: "Sunrise", lines: [], font: "tinos", logo: true, boardLogo: false }, { pictures: [picture] }));
    const jpeg = new Uint8Array([0xff, 0xd8, 0xff]);
    const supabase = setup({ "case_add:case_files": { error: { message: "refused", code: "23514" } } }, { bytes: jpeg, type: "image/jpeg" });
    const store = admin({ bytes: jpeg });
    expect(await readCaseSource("sunrise", { sourceId: SOURCE, reader: "letterhead" })).toEqual({ ok: false, error: w.refusals.keep, field: "reader" });
    expect(store.remove).toHaveBeenCalledTimes(1);
    const changes = changed(supabase, "case_proposals");
    expect(changes.map((c) => c[0])).toEqual([PROPOSAL]);
    expect(Object.keys(changes[0]![1] as object)).toEqual(["removed_at"]);
  });
});

describe("reading a staff list or a student list of the case", () => {
  const STAFF = new TextEncoder().encode("Name,Designation,Email\nSara Khan,PRT,sara@sunrise.test\nAsha Rao,TGT,\n");
  const real = async () => {
    const actual = await vi.importActual<typeof import("@/lib/adapting/propose")>("@/lib/adapting/propose");
    mockPropose.mockImplementation(actual.proposeSetUp);
    return actual;
  };

  it("runs the real staff list reader on a CSV from the case, with no model, and keeps its records", async () => {
    await real();
    const supabase = setup({}, { bytes: STAFF, type: "text/csv" });
    admin({ bytes: STAFF });
    expect(await readCaseSource("sunrise", { sourceId: SOURCE, reader: "staff_list" })).toEqual({ ok: true, value: { proposalId: PROPOSAL } });
    expect(added(supabase, "case_readings")).toEqual([{ case_id: CASE, school_id: SCHOOL, source_id: SOURCE, reader: "staff_list", outcome: "read", model: null, input_tokens: null, output_tokens: null }]);
    const body = added(supabase, "case_proposals")[0]!.body as { kind: string; records: { full_name: string; email?: string }[] };
    expect(body.kind).toBe("staff_list");
    expect(body.records.map((r) => [r.full_name, r.email ?? null])).toEqual([
      ["Sara Khan", "sara@sunrise.test"],
      ["Asha Rao", null],
    ]);
  });

  it("hands the reader the member's answers, checked", async () => {
    setup({}, { bytes: STAFF, type: "text/csv" });
    admin({ bytes: STAFF });
    mockPropose.mockResolvedValue({ ok: false, reason: "empty", pictures: [], model: null, usage: null });
    await readCaseSource("sunrise", { sourceId: SOURCE, reader: "staff_list", headingsRow: "1", listColumns: ["name", "post", "skip"], postKinds: [{ key: "prt", kind: "teacher" }] });
    expect(mockPropose).toHaveBeenCalledExactlyOnceWith({
      reader: "staff_list",
      file: { name: "file.csv", type: "text/csv", bytes: Buffer.from(STAFF) },
      answers: { headingsRow: 1, columns: ["name", "post", "skip"], kinds: [{ key: "prt", kind: "teacher" }] },
    });
    mockPropose.mockClear();
    await readCaseSource("sunrise", {
      sourceId: SOURCE,
      reader: "student_list",
      sessionName: "2026-27",
      sessionStartsOn: "2026-04-01",
      sessionEndsOn: "2027-03-31",
      admittedOn: "2026-04-01",
      classAnswers: [{ key: "prep ii", words: "Prep-II", choice: { kind: "numbered", level: 1 } }],
    });
    expect(mockPropose).toHaveBeenCalledExactlyOnceWith({
      reader: "student_list",
      file: { name: "file.csv", type: "text/csv", bytes: Buffer.from(STAFF) },
      session: SESSION,
      answers: { headingsRow: null, columns: null, admittedOn: "2026-04-01", classes: [{ key: "prep ii", words: "Prep-II", choice: { kind: "numbered", level: 1 } }], under: null, classWord: null },
      // The Rahat team's reading lets a model read the layout where the code leaves something unread,
      // told the name the file was uploaded under; the parser goes by the kind the case recorded.
      layout: true,
      fileName: "Class lists.csv",
    });
  });

  it("refuses answers that are not answers beside their field, before fetching the file", async () => {
    const supabase = setup({}, { bytes: STAFF, type: "text/csv" });
    expect(await readCaseSource("sunrise", { sourceId: SOURCE, reader: "staff_list", headingsRow: "0" })).toEqual({ ok: false, error: w.ask.errors.headingsRow, field: "headingsRow" });
    expect(await readCaseSource("sunrise", { sourceId: SOURCE, reader: "staff_list", listColumns: ["fatherName"] })).toEqual({ ok: false, error: w.ask.errors.listColumns, field: "answers" });
    expect(await readCaseSource("sunrise", { sourceId: SOURCE, reader: "student_list", sessionName: "2026-27", sessionStartsOn: "2026-04-01", sessionEndsOn: "2027-03-31", admittedOn: "31-03-2026" })).toEqual({
      ok: false,
      error: w.ask.errors.admittedOn,
      field: "admittedOn",
    });
    expect(await readCaseSource("sunrise", { sourceId: SOURCE, reader: "student_list" })).toEqual({ ok: false, error: w.ask.errors.sessionName, field: "sessionName" });
    expect(supabase.calls).toEqual([]);
  });

  it("asks for the headings' row, beside its field, when Rahat cannot find the headings, and records the reading", async () => {
    await real();
    const NUMBERS = new TextEncoder().encode("1,2,3\n4,5,6\n");
    const supabase = setup({}, { bytes: NUMBERS, type: "text/csv" });
    admin({ bytes: NUMBERS });
    expect(await readCaseSource("sunrise", { sourceId: SOURCE, reader: "staff_list" })).toEqual({ ok: false, error: w.noListHeadings, field: "headingsRow" });
    expect(added(supabase, "case_readings")).toEqual([expect.objectContaining({ reader: "staff_list", outcome: "no_headings" })]);
    expect(added(supabase, "case_proposals")).toEqual([]);
    // A row the member named that holds nothing is said as such.
    setup({}, { bytes: STAFF, type: "text/csv" });
    admin({ bytes: STAFF });
    expect(await readCaseSource("sunrise", { sourceId: SOURCE, reader: "staff_list", headingsRow: "40" })).toEqual({ ok: false, error: w.noListHeadingsAt(40), field: "headingsRow" });
  });

  it("tells a timetable the staff, and a planner the Classes, of the lists in use in the case", async () => {
    const actual = await vi.importActual<typeof import("@/lib/adapting/propose")>("@/lib/adapting/propose");
    const staff = await actual.readList({ reader: "staff_list", file: { name: "s.csv", type: "text/csv", bytes: Buffer.from(STAFF) }, answers: { headingsRow: null, columns: null, kinds: [] } });
    const students = await actual.readList({
      reader: "student_list",
      session: SESSION,
      file: { name: "c.csv", type: "text/csv", bytes: Buffer.from("Adm No,Student Name,Class,Section,Date of Admission\n101,Aarav Sharma,VIII,B,2019-04-01\n") },
      answers: { headingsRow: null, columns: null, admittedOn: null, classes: [], under: null, classWord: null },
    });
    if (!staff.ok || !students.ok) throw new Error("the lists should read");
    const lists = {
      "case_rows:case_proposals": {
        data: [
          proposalRow({ id: id(40), kind: "staff_list", body: staff.proposal }),
          proposalRow({ id: id(41), kind: "student_list", body: students.proposal }),
        ],
      },
    };
    setup(lists, { bytes: CSV, type: "text/csv" });
    admin({ bytes: CSV });
    await readCaseSource("sunrise", { sourceId: SOURCE, reader: "timetable" });
    expect(mockPropose.mock.calls[0]![0]).toEqual({
      reader: "timetable",
      file: { name: "file.csv", type: "text/csv", bytes: Buffer.from(CSV) },
      staff: [
        { id: expect.any(String), name: "Sara Khan", email: "sara@sunrise.test" },
        { id: expect.any(String), name: "Asha Rao", email: null },
      ],
    });
    mockPropose.mockClear();
    setup(lists);
    admin();
    await readCaseSource("sunrise", asPlanner);
    expect(mockPropose.mock.calls[0]![0]).toMatchObject({ reader: "planner", session: SESSION, classes: [{ id: "class-8", name: "Class VIII" }] });
  });

  it("does not guess the case's lists when its readings cannot be read", async () => {
    setup({ "case_rows:case_proposals": { error: { message: "down" } } }, { bytes: CSV, type: "text/csv" });
    admin({ bytes: CSV });
    expect(await readCaseSource("sunrise", { sourceId: SOURCE, reader: "timetable" })).toEqual({ ok: false, error: CASE_COPY.refusals.tryAgain });
    expect(mockPropose).not.toHaveBeenCalled();
  });
});

describe("what is refused before a file is fetched", () => {
  it("refuses a reading that is not asked properly, beside its field, before asking who is signed in", async () => {
    const supabase = setup();
    expect(await readCaseSource("sunrise", { ...asPlanner, sessionName: "" })).toEqual({ ok: false, error: w.ask.errors.sessionName, field: "sessionName" });
    expect(await readCaseSource("sunrise", { ...asPlanner, sessionEndsOn: "2026-01-01" })).toEqual({ ok: false, error: w.ask.errors.sessionOrder, field: "sessionEndsOn" });
    expect(await readCaseSource("sunrise", { sourceId: SOURCE, reader: "document" })).toEqual({ ok: false, error: w.ask.errors.documentKind, field: "documentKind" });
    expect(await readCaseSource("sunrise", { sourceId: SOURCE, reader: "fees" })).toEqual({ ok: false, error: w.ask.errors.reader, field: "reader" });
    expect(await readCaseSource("sunrise", { sourceId: "not-an-id", reader: "timetable" })).toEqual({ ok: false, error: w.refusals.gone });
    expect(supabase.calls).toEqual([]);
  });

  it("refuses a source the case does not hold, one that was removed, and a note", async () => {
    setup({ "case_rows:case_sources": { data: [] } });
    expect(await readCaseSource("sunrise", asPlanner)).toEqual({ ok: false, error: w.refusals.gone });
    setup({ "case_rows:case_sources": { data: [source({ removed_at: "2026-11-21T00:00:00+00:00" })] } });
    expect(await readCaseSource("sunrise", asPlanner)).toEqual({ ok: false, error: w.refusals.removed });
    setup({ "case_rows:case_sources": { data: [source({ kind: "owner_note" })] } });
    expect(await readCaseSource("sunrise", asPlanner)).toEqual({ ok: false, error: w.refusals.note });
    expect(mockAdmin).not.toHaveBeenCalled();
    expect(mockPropose).not.toHaveBeenCalled();
  });

  it("refuses a reader that does not take the file, without fetching it or recording a reading", async () => {
    const supabase = setup();
    expect(await readCaseSource("sunrise", { sourceId: SOURCE, reader: "timetable" })).toEqual({ ok: false, error: w.misfit.type, field: "reader" });
    expect(await readCaseSource("sunrise", { sourceId: SOURCE, reader: "letterhead" })).toEqual({ ok: false, error: w.misfit.letterheadPdf, field: "reader" });
    expect(mockAdmin).not.toHaveBeenCalled();
    expect(mockPropose).not.toHaveBeenCalled();
    expect(added(supabase, "case_readings")).toEqual([]);
  });

  it("reads only this source's own files: another source's file and a proposal's picture are never fetched", async () => {
    setup({
      "case_rows:case_files": {
        data: [
          fileRow(PDF, "application/pdf", { file_id: id(30), source_id: id(31), storage_path: "other-source" }),
          fileRow(PDF, "application/pdf", { file_id: id(32), source_id: null, part_no: null, proposal_id: id(33), role: "logo", storage_path: "a-logo" }),
          fileRow(PDF, "application/pdf"),
        ],
      },
    });
    const store = admin();
    expect((await readCaseSource("sunrise", asPlanner)).ok).toBe(true);
    expect(store.download.mock.calls).toEqual([[`${SCHOOL}/case/${CASE}/${FILE}.bin`]]);
  });

  it("does not guess when the case cannot be read", async () => {
    setup({ "case_rows:case_files": { error: { message: "down" } } });
    expect(await readCaseSource("sunrise", asPlanner)).toEqual({ ok: false, error: CASE_COPY.refusals.tryAgain });
    expect(mockPropose).not.toHaveBeenCalled();
  });
});

describe("a file that cannot be read", () => {
  it("says so when the file cannot be fetched, and reads nothing", async () => {
    const supabase = setup();
    admin({ download: { data: null, error: { message: "gone" } } });
    expect(await readCaseSource("sunrise", asPlanner)).toEqual({ ok: false, error: w.refusals.fetch });
    expect(mockPropose).not.toHaveBeenCalled();
    expect(added(supabase, "case_readings")).toEqual([]);
  });

  it("does not read bytes that no longer carry the fingerprint the case recorded", async () => {
    const supabase = setup();
    admin({ bytes: new TextEncoder().encode("%PDF-1.7 another file") });
    expect(await readCaseSource("sunrise", asPlanner)).toEqual({ ok: false, error: w.refusals.changed });
    expect(mockPropose).not.toHaveBeenCalled();
    expect(added(supabase, "case_proposals")).toEqual([]);
  });

  it("records a reading that failed, with what the call used, and keeps no proposal", async () => {
    mockPropose.mockResolvedValue({ ok: false, reason: "not_this_kind", model: "claude-test", usage: { inputTokens: 900, outputTokens: 20 } });
    const supabase = setup();
    admin();
    expect(await readCaseSource("sunrise", { sourceId: SOURCE, reader: "report_card" })).toEqual({ ok: false, error: w.failures.not_this_kind, field: "reader" });
    expect(added(supabase, "case_readings")).toEqual([{ case_id: CASE, school_id: SCHOOL, source_id: SOURCE, reader: "report_card", outcome: "not_this_kind", model: "claude-test", input_tokens: 900, output_tokens: 20 }]);
    expect(added(supabase, "case_proposals")).toEqual([]);
    expect(mockRevalidatePath).not.toHaveBeenCalled();
  });

  it("records a refusal and a failure with no tokens, and a refusal made before reading not at all", async () => {
    const supabase = setup();
    admin();
    mockPropose.mockResolvedValueOnce({ ok: false, reason: "refused" });
    expect(await readCaseSource("sunrise", asPlanner)).toEqual({ ok: false, error: w.failures.refused, field: "reader" });
    mockPropose.mockResolvedValueOnce({ ok: false, reason: "unreadable" });
    expect(await readCaseSource("sunrise", asPlanner)).toEqual({ ok: false, error: w.failures.unreadable, field: "reader" });
    mockPropose.mockResolvedValueOnce({ ok: false, reason: "size" });
    expect(await readCaseSource("sunrise", asPlanner)).toEqual({ ok: false, error: w.failures.size, field: "reader" });
    expect(added(supabase, "case_readings").map((r) => [r!.outcome, r!.model, r!.input_tokens])).toEqual([
      ["refused", null, null],
      ["unreadable", null, null],
    ]);
  });

  it("does not keep a reading too large for the case, and records that it was", async () => {
    const days = Array.from({ length: 30_000 }, (_, i) => ({ kind: "closed", name: `Holiday ${i} ${"x".repeat(120)}`, startsOn: "2026-11-07", endsOn: "2026-11-07", wholeSchool: true, classes: [], flags: [], note: null, noClasses: false }));
    mockPropose.mockResolvedValue(read({ ...PLANNER, days }));
    const supabase = setup();
    admin();
    expect(await readCaseSource("sunrise", asPlanner)).toEqual({ ok: false, error: w.refusals.tooLarge, field: "reader" });
    expect(added(supabase, "case_readings").map((r) => r!.outcome)).toEqual(["too_large"]);
    expect(added(supabase, "case_proposals")).toEqual([]);
  });

  it("says the reading could not be kept when the case refuses the proposal", async () => {
    const supabase = setup({ "case_add:case_proposals": { error: { message: "refused" } } });
    admin();
    expect(await readCaseSource("sunrise", asPlanner)).toEqual({ ok: false, error: w.refusals.keep, field: "reader" });
    expect(added(supabase, "case_readings").map((r) => r!.outcome)).toEqual(["read"]);
  });
});

describe("marking a reading", () => {
  const withProposal = (over: Record<string, unknown> = {}, others: unknown[] = []) => setup({ "case_rows:case_proposals": { data: [proposalRow({ id: PROPOSAL, ...over }), ...others] } });

  it("records that it was checked against the file, and takes that back, passing only the moment", async () => {
    const supabase = withProposal();
    expect(await markCaseProposal("sunrise", { proposalId: PROPOSAL.toUpperCase(), mark: "checked", on: true })).toEqual({ ok: true, value: undefined });
    expect(await markCaseProposal("sunrise", { proposalId: PROPOSAL, mark: "checked", on: false })).toEqual({ ok: true, value: undefined });
    const changes = changed(supabase, "case_proposals");
    expect(changes.map((c) => c[0])).toEqual([PROPOSAL, PROPOSAL]);
    expect(Object.keys(changes[0]![1] as object)).toEqual(["checked_at"]);
    expect(typeof (changes[0]![1] as { checked_at: unknown }).checked_at).toBe("string");
    expect(changes[1]![1]).toEqual({ checked_at: null });
    expect(mockRevalidatePath).toHaveBeenCalledWith(`/team/sunrise/sources/${SOURCE}`);
    expect(mockAdmin).not.toHaveBeenCalled();
  });

  it("sets a reading aside without deleting it", async () => {
    const supabase = withProposal();
    expect((await markCaseProposal("sunrise", { proposalId: PROPOSAL, mark: "removed", on: true })).ok).toBe(true);
    const changes = changed(supabase, "case_proposals");
    expect(changes).toHaveLength(1);
    expect(Object.keys(changes[0]![1] as object)).toEqual(["removed_at"]);
  });

  it("puts a reading back as the one in use, and sets the other of its kind from the same file aside", async () => {
    // Put back, it is the reading in use whenever the others were made: the newer one is set aside too.
    const supabase = withProposal({ removed_at: "2026-11-21T00:00:00+00:00" }, [proposalRow({ added_at: "2026-11-23T00:00:00+00:00" }), proposalRow({ id: id(40), kind: "timetable" })]);
    expect((await markCaseProposal("sunrise", { proposalId: PROPOSAL, mark: "removed", on: false })).ok).toBe(true);
    const changes = changed(supabase, "case_proposals");
    expect(changes[0]).toEqual([PROPOSAL, { removed_at: null }]);
    expect(changes.slice(1).map((c) => c[0])).toEqual([OLDER]);
  });

  it("marks nothing read from a source that was removed, or that the case no longer holds", async () => {
    const removed = setup({ "case_rows:case_proposals": { data: [proposalRow({ id: PROPOSAL })] }, "case_rows:case_sources": { data: [source({ removed_at: "2026-11-22T00:00:00+00:00" })] } });
    for (const mark of ["checked", "removed"] as const) {
      expect(await markCaseProposal("sunrise", { proposalId: PROPOSAL, mark, on: true })).toEqual({ ok: false, error: w.marks.sourceRemoved });
    }
    expect(changed(removed, "case_proposals")).toEqual([]);
    const gone = setup({ "case_rows:case_proposals": { data: [proposalRow({ id: PROPOSAL })] }, "case_rows:case_sources": { data: [] } });
    expect(await markCaseProposal("sunrise", { proposalId: PROPOSAL, mark: "checked", on: true })).toEqual({ ok: false, error: w.marks.sourceRemoved });
    expect(changed(gone, "case_proposals")).toEqual([]);
  });

  it("does not put back a letterhead whose logo was never kept, and puts back one whose logo the case holds", async () => {
    const letterhead = { kind: "letterhead", preset: "centred", name: "Sunrise School", lines: [], font: "tinos", logo: true, boardLogo: false };
    const set = { id: PROPOSAL, kind: "letterhead", body: letterhead, removed_at: "2026-11-21T00:00:00+00:00" };
    const jpeg = new Uint8Array([0xff, 0xd8, 0xff]);
    const without = setup({ "case_rows:case_proposals": { data: [proposalRow(set)] } });
    expect(await markCaseProposal("sunrise", { proposalId: PROPOSAL, mark: "removed", on: false })).toEqual({ ok: false, error: w.marks.noPicture });
    expect(changed(without, "case_proposals")).toEqual([]);
    const logo = fileRow(jpeg, "image/png", { file_id: id(60), source_id: null, part_no: null, proposal_id: PROPOSAL, role: "logo" });
    const held = setup({ "case_rows:case_proposals": { data: [proposalRow(set)] }, "case_rows:case_files": { data: [fileRow(jpeg, "image/jpeg"), logo] } });
    expect((await markCaseProposal("sunrise", { proposalId: PROPOSAL, mark: "removed", on: false })).ok).toBe(true);
    expect(changed(held, "case_proposals")).toEqual([[PROPOSAL, { removed_at: null }]]);
  });

  it("does not record a check on a reading that was set aside", async () => {
    const supabase = withProposal({ removed_at: "2026-11-21T00:00:00+00:00" });
    expect(await markCaseProposal("sunrise", { proposalId: PROPOSAL, mark: "checked", on: true })).toEqual({ ok: false, error: w.marks.checkRemoved });
    expect(changed(supabase, "case_proposals")).toEqual([]);
  });

  it("refuses a reading the case does not hold, and a mark it does not know", async () => {
    const supabase = setup();
    expect(await markCaseProposal("sunrise", { proposalId: PROPOSAL, mark: "checked", on: true })).toEqual({ ok: false, error: w.marks.gone });
    expect(await markCaseProposal("sunrise", { proposalId: PROPOSAL, mark: "approved" as never, on: true })).toEqual({ ok: false, error: w.marks.gone });
    expect(await markCaseProposal("sunrise", { proposalId: "x", mark: "checked", on: true })).toEqual({ ok: false, error: w.marks.gone });
    expect(changed(supabase, "case_proposals")).toEqual([]);
  });
});
