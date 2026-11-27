// GET /api/team/readings/[proposalId]/[file]: one import file of a staff
// list's or a student list's reading, made again from the list's own file
// for a member of the Rahat team only. Anyone else is told the page doesn't
// exist. What is sent is what the reading's fingerprints say was checked, or
// nothing: a stored file that changed, or a list Rahat now reads differently,
// sends plain words instead. The case is read through the team's functions,
// never from a table, and the secret key only fetches the bytes.

import { createHash } from "node:crypto";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createMockSupabase, type CallRecord } from "@/lib/test-utils/supabase-mock";

const { mockResolveApiSession, mockDownload, mockBucket, mockAdmin } = vi.hoisted(() => ({
  mockResolveApiSession: vi.fn(),
  mockDownload: vi.fn(),
  mockBucket: vi.fn(),
  mockAdmin: vi.fn(),
}));
vi.mock("@/lib/supabase/api-session", () => ({ resolveApiSession: mockResolveApiSession }));
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: mockAdmin }));

import { CASE_COPY } from "@/app/team/[school]/case-view";
import { LIST_COPY } from "@/app/team/[school]/list-copy";
import { csvText, SESSION_ASK, STAFF_ROWS, STUDENT_ROWS } from "@/lib/adapting/list-fixtures";
import { cleanStaffAsk, cleanStudentAsk, type ListProposal } from "@/lib/adapting/list-proposals";
import { proposeList } from "@/lib/adapting/propose-lists";
import { calendarProposal } from "@/lib/adapting/proposals";
import { WORKSPACE_BUCKET } from "@/lib/documents/rules";
import { GET } from "./route";

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const SCHOOL = id(1);
const CASE = id(3);
const SOURCE = id(5);
const FILE = id(6);
const PROPOSAL = id(7);
const PATH = `${SCHOOL}/case/${CASE}/${FILE}.csv`;
const w = LIST_COPY.download;

const STAFF = Buffer.from(csvText(STAFF_ROWS), "utf8");
const STUDENTS = Buffer.from(csvText(STUDENT_ROWS), "utf8");
const sha = (bytes: Uint8Array | string) => createHash("sha256").update(bytes).digest("hex");

/** The reading the case kept of a list, made by the real reader, with the import files it made then. */
async function readings() {
  const staffAsk = cleanStaffAsk({ kinds: [{ key: "art craft", kind: "teacher" }] });
  const studentAsk = cleanStudentAsk({ ...SESSION_ASK, admittedOn: "2026-04-06" });
  if (!staffAsk.ok || !studentAsk.ok) throw new Error("the answers should be taken");
  const staff = await proposeList({ reader: "staff_list", file: { name: "file.csv", type: "text/csv", bytes: STAFF }, ask: staffAsk.ask });
  const students = await proposeList({ reader: "student_list", file: { name: "file.csv", type: "text/csv", bytes: STUDENTS }, ask: studentAsk.ask });
  if (!staff.ok || !students.ok) throw new Error("the lists should read");
  return { staff, students };
}

type Answer = { data?: unknown; error?: unknown };
type Rows = { proposals?: Answer; sources?: Answer; files?: Answer; onTeam?: Answer };

const proposalRow = (body: unknown, over: Record<string, unknown> = {}) => ({ id: PROPOSAL, case_id: CASE, source_id: SOURCE, kind: (body as { kind: string }).kind, body: JSON.parse(JSON.stringify(body)), checked_at: null, added_at: "2026-11-24T05:00:00+00:00", removed_at: null, ...over });
const fileRow = (bytes: Uint8Array, over: Record<string, unknown> = {}) => ({ file_id: FILE, case_id: CASE, source_id: SOURCE, part_no: 1, proposal_id: null, role: null, storage_path: PATH, content_type: "text/csv", size_bytes: bytes.byteLength, sha256: sha(bytes), ...over });

/** A member of the Rahat team at a case that holds one list with one file and one reading of it, unless told otherwise. */
function signedIn(proposal: ListProposal | object, bytes: Uint8Array, answers: Rows = {}, userId = `u-${Math.random()}`) {
  const tables: Record<string, Answer> = {
    case_proposals: answers.proposals ?? { data: [proposalRow(proposal)] },
    case_sources: answers.sources ?? { data: [{ id: SOURCE, case_id: CASE, kind: "document", removed_at: null }] },
    case_files: answers.files ?? { data: [fileRow(bytes)] },
  };
  const supabase = createMockSupabase({
    user: { id: userId },
    responses: {
      "rpc.is_rahat_team": answers.onTeam ?? { data: true },
      "rpc.case_rows": (chain: CallRecord[]) => tables[(chain[0]!.args[0] as { p_table: string }).p_table] ?? { data: [] },
    },
  });
  mockResolveApiSession.mockResolvedValue({ supabase, user: { id: userId }, via: "cookie" });
  mockDownload.mockResolvedValue({ data: new Blob([bytes as BlobPart]), error: null });
  return { supabase, userId };
}

const get = (name: string, proposal = PROPOSAL, query = `?case=${CASE}`) =>
  GET(new Request(`http://localhost/api/team/readings/${proposal}/${name}${query}`), { params: Promise.resolve({ proposalId: proposal, file: name }) });
/** What the member reads in the tab the link opened: plain words, never JSON, never kept by the browser. */
const said = async (res: Response) => {
  expect(res.headers.get("Content-Type")).toBe("text/plain; charset=utf-8");
  expect(res.headers.get("Cache-Control")).toBe("private, no-store");
  return res.text();
};

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
  mockAdmin.mockReturnValue({ storage: { from: (name: string) => (mockBucket(name), { download: mockDownload }) } });
});

describe("GET /api/team/readings/[proposalId]/[file]", () => {
  it("makes a staff list's import file again from the case's own file, with the answers the reading was made with", async () => {
    const { staff } = await readings();
    const { supabase } = signedIn(staff.proposal, STAFF);
    const res = await get("staff", PROPOSAL.toUpperCase(), `?case=${CASE.toUpperCase()}`);
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("application/x-ndjson; charset=utf-8");
    expect(res.headers.get("content-disposition")).toBe('attachment; filename="staff.jsonl"');
    expect(res.headers.get("cache-control")).toBe("private, no-store");
    expect(res.headers.get("x-content-type-options")).toBe("nosniff");
    const text = await res.text();
    // The member's answer (Art & Craft is a teacher) is in what is made: four people, not three.
    expect(text.trimEnd().split("\n").map((line) => JSON.parse(line).id)).toEqual(["GV001", "GV002", "GV003", "GV004"]);
    expect(sha(text)).toBe(staff.proposal.files[0]!.sha256);
    expect(text).toBe(staff.files[0]!.text);
    // The case through the team's functions as the member, never a table; the secret key for the bytes alone, at the place the case recorded.
    expect(supabase.calls.map((c) => c.table)).toEqual(["rpc.is_rahat_team", "rpc.case_rows", "rpc.case_rows", "rpc.case_rows"]);
    expect(supabase.callsFor("rpc.case_rows").map((c) => (c.args[0] as { p_table: string; p_case: string }).p_case)).toEqual([CASE, CASE, CASE]);
    expect(mockBucket).toHaveBeenCalledWith(WORKSPACE_BUCKET);
    expect(mockDownload).toHaveBeenCalledWith(PATH);
  });

  it("makes each of a student list's six files, and no file of another name", async () => {
    const { students } = await readings();
    for (const [i, name] of ["classes", "sections", "children", "places", "guardians", "guardian_links"].entries()) {
      signedIn(students.proposal, STUDENTS);
      const res = await get(name);
      expect(res.status, name).toBe(200);
      expect(res.headers.get("content-disposition")).toBe(`attachment; filename="${name}.jsonl"`);
      expect(await res.text()).toBe(students.files[i]!.text);
    }
    for (const name of ["staff", "fees", "children.jsonl", "../children"]) {
      signedIn(students.proposal, STUDENTS);
      const res = await get(name);
      expect(res.status, name).toBe(404);
      expect(await said(res)).toBe(w.notAList);
    }
    expect(mockDownload).toHaveBeenCalledTimes(6);
  });

  it("asks a signed-out person to sign in", async () => {
    mockResolveApiSession.mockResolvedValue(null);
    const res = await get("staff");
    expect(res.status).toBe(401);
    expect(await said(res)).toBe(CASE_COPY.refusals.signIn);
    expect(mockAdmin).not.toHaveBeenCalled();
  });

  it("tells anyone not on the Rahat team the page doesn't exist, before the case is read or the file fetched", async () => {
    const { staff } = await readings();
    const { supabase } = signedIn(staff.proposal, STAFF, { onTeam: { data: false } });
    const res = await get("staff");
    expect(res.status).toBe(404);
    expect(await said(res)).toBe(CASE_COPY.refusals.notFound);
    expect(supabase.calls.map((c) => c.table)).toEqual(["rpc.is_rahat_team"]);
    expect(mockAdmin).not.toHaveBeenCalled();
  });

  it("answers an address that names no reading or no case the same way, reading nothing", async () => {
    const { staff } = await readings();
    const { supabase } = signedIn(staff.proposal, STAFF);
    for (const [proposal, query] of [
      ["not-an-id", `?case=${CASE}`],
      [PROPOSAL, ""],
      [PROPOSAL, "?case=../other"],
    ] as const) {
      const res = await get("staff", proposal, query);
      expect(res.status, `${proposal}${query}`).toBe(404);
      expect(await said(res)).toBe(CASE_COPY.refusals.notFound);
    }
    expect(supabase.calls).toEqual([]);
    expect(mockAdmin).not.toHaveBeenCalled();
  });

  it("makes nothing from a reading the case does not hold, one set aside, or one that is no list", async () => {
    const { staff } = await readings();
    signedIn(staff.proposal, STAFF, { proposals: { data: [proposalRow(staff.proposal, { id: id(70) })] } });
    const other = await get("staff");
    expect(other.status).toBe(404);
    expect(await said(other)).toBe(w.gone);

    signedIn(staff.proposal, STAFF, { proposals: { data: [proposalRow(staff.proposal, { removed_at: "2026-11-25T05:00:00+00:00" })] } });
    const aside = await get("staff");
    expect(aside.status).toBe(409);
    expect(await said(aside)).toBe(w.setAside);

    signedIn(calendarProposal({ saturdays: "all", days: [] }, { name: "2026-27", startsOn: "2026-04-01", endsOn: "2027-03-31" }, []), STAFF);
    const planner = await get("staff");
    expect(planner.status).toBe(404);
    expect(await said(planner)).toBe(w.notAList);

    // A body that is a list's only by its kind is not one a download trusts.
    signedIn({ kind: "staff_list" }, STAFF);
    expect(await said(await get("staff"))).toBe(w.notAList);
    expect(mockAdmin).not.toHaveBeenCalled();
  });

  it("makes nothing from a source that was removed, that the case no longer holds, or that has no one file", async () => {
    const { staff } = await readings();
    for (const answers of [
      { sources: { data: [{ id: SOURCE, case_id: CASE, kind: "document", removed_at: "2026-11-25T05:00:00+00:00" }] } },
      { sources: { data: [] } },
      { files: { data: [] } },
      { files: { data: [fileRow(STAFF), fileRow(STAFF, { file_id: id(60), part_no: 2 })] } },
      // Another source's file and a proposal's own picture are never this list's file.
      { files: { data: [fileRow(STAFF, { source_id: id(50) }), fileRow(STAFF, { source_id: null, proposal_id: PROPOSAL, role: "logo" })] } },
    ] as Rows[]) {
      signedIn(staff.proposal, STAFF, answers);
      const res = await get("staff");
      expect(res.status).toBe(404);
      expect(await said(res)).toBe(w.noFile);
    }
    expect(mockAdmin).not.toHaveBeenCalled();
  });

  it("sends nothing when the stored bytes no longer carry the fingerprint the case recorded", async () => {
    const { staff } = await readings();
    signedIn(staff.proposal, STAFF);
    mockDownload.mockResolvedValue({ data: new Blob([Buffer.concat([STAFF, Buffer.from('7,GV099,"Someone Else",Principal,,\n')]) as BlobPart]), error: null });
    const res = await get("staff");
    expect(res.status).toBe(409);
    expect(await said(res)).toBe(w.changed);
  });

  it("sends nothing when the list would now be read differently than the reading that was checked", async () => {
    const { staff, students } = await readings();
    // The reading says three people fit; the file read with its answers now makes four.
    signedIn({ ...staff.proposal, files: [{ ...staff.proposal.files[0]!, count: 3 }] }, STAFF);
    const count = await get("staff");
    expect(count.status).toBe(409);
    expect(await said(count)).toBe(w.differs);

    signedIn({ ...staff.proposal, files: [{ ...staff.proposal.files[0]!, sha256: "0".repeat(64) }] }, STAFF);
    expect(await said(await get("staff"))).toBe(w.differs);

    // One file of six that differs holds back every one of them: they are loaded together.
    const files = students.proposal.files.map((f) => (f.name === "guardians" ? { ...f, sha256: "0".repeat(64) } : f));
    signedIn({ ...students.proposal, files }, STUDENTS);
    const children = await get("children");
    expect(children.status).toBe(409);
    expect(await said(children)).toBe(w.differs);

    // Answers the case's JSON no longer holds as answers: nothing is read with them.
    signedIn({ ...students.proposal, asked: { ...(students.proposal as { asked: object }).asked, session: { id: "", startsOn: "2026-04-01" } } }, STUDENTS);
    expect(await said(await get("children"))).toBe(w.differs);
  });

  it("says so when the database or storage cannot answer, and never guesses", async () => {
    const { staff } = await readings();
    signedIn(staff.proposal, STAFF, { onTeam: { error: { message: "down" } } });
    const who = await get("staff");
    expect(who.status).toBe(502);
    expect(await said(who)).toBe(w.failed);

    for (const answers of [{ proposals: { error: { message: "down" } } }, { sources: { error: { message: "down" } } }, { files: { error: { code: "42501", hint: "case_team_only", message: "the case file is the Rahat team's" } } }] as Rows[]) {
      signedIn(staff.proposal, STAFF, answers);
      expect((await get("staff")).status).toBe(502);
    }
    expect(mockAdmin).not.toHaveBeenCalled();

    signedIn(staff.proposal, STAFF);
    mockDownload.mockResolvedValue({ data: null, error: { message: "no" } });
    const fetched = await get("staff");
    expect(fetched.status).toBe(502);
    expect(await said(fetched)).toBe(w.fetch);
  });

  it("keeps one member to a few downloads a minute, and does not count a read that failed against them", async () => {
    const { staff } = await readings();
    signedIn(staff.proposal, STAFF, {}, "steady-member");
    for (let i = 0; i < 20; i++) expect((await get("staff")).status).toBe(200);
    const over = await get("staff");
    expect(over.status).toBe(429);
    expect(await said(over)).toBe(w.tooMany);
    expect(Number(over.headers.get("retry-after"))).toBeGreaterThanOrEqual(1);

    signedIn(staff.proposal, STAFF, { files: { error: { message: "down" } } }, "unlucky-member");
    for (let i = 0; i < 30; i++) expect((await get("staff")).status).toBe(502);
  });
});
