// GET /api/team/readings/[proposalId]: a staff list's or a student list's
// records, as one .zip of the import format's .jsonl files, for a member of
// the Rahat team only. A staff list's come from its reading; a student list's
// are made again from the file the case keeps whole, and served only when
// they carry the fingerprint the reading kept. Anyone else is told the page
// doesn't exist. The case is read through the team's functions, never a table.

import { unzipSync, strFromU8 } from "fflate";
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
// The lists are read by code; Anthropic's client is mocked so nothing paid can run.
vi.mock("@anthropic-ai/sdk", () => {
  class Anthropic {
    messages = { parse: vi.fn(), create: vi.fn() };
  }
  return { default: Anthropic, AnthropicError: Error };
});

import { CASE_COPY } from "@/app/team/[school]/case-view";
import { READ_COPY } from "@/app/team/[school]/reading-copy";
import { staffListFiles } from "@/lib/adapting/list-proposals";
import { readList } from "@/lib/adapting/propose";
import { WORKSPACE_BUCKET } from "@/lib/documents/rules";
import { GET } from "./route";

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const SCHOOL = id(1);
const CASE = id(3);
const SOURCE = id(5);
const FILE = id(6);
const READING = id(7);
const PATH = `${SCHOOL}/case/${CASE}/${FILE}.csv`;
const SESSION = { name: "2026-27", startsOn: "2026-04-01", endsOn: "2027-03-31" };
const words = READ_COPY.download;
const sha = (bytes: Uint8Array) => createHash("sha256").update(bytes).digest("hex");

const STAFF_CSV = Buffer.from("Name,Designation,Email\nSara Khan,PRT,sara@sunrise.test\nAsha Rao,TGT,\n");
const STUDENT_CSV = Buffer.from(
  ["Adm No,Student Name,Class,Section,Father Name,Father Mobile,Date of Admission", "101,Aarav Sharma,VIII,B,Rajesh Sharma,9810000101,2019-04-01", "102,Diya Verma,IV,A,Sunil Verma,9810000102,2020-04-01"].join("\n"),
);
const staff = await readList({ reader: "staff_list", file: { name: "s.csv", type: "text/csv", bytes: STAFF_CSV }, answers: { headingsRow: null, columns: null, kinds: [] } });
const students = await readList({
  reader: "student_list",
  session: SESSION,
  file: { name: "c.csv", type: "text/csv", bytes: STUDENT_CSV },
  answers: { headingsRow: null, columns: null, admittedOn: null, classes: [], under: null, classWord: null },
});
if (!staff.ok || !students.ok || staff.proposal.kind !== "staff_list") throw new Error("the lists should read");
const STAFF = staff.proposal;
const STUDENTS = students.proposal;

type Answer = { data?: unknown; error?: unknown };
type Rows = { proposals?: unknown[]; sources?: unknown[]; files?: unknown[] };

const reading = (over: Record<string, unknown> = {}) => ({ id: READING, case_id: CASE, source_id: SOURCE, kind: "student_list", body: STUDENTS, checked_at: null, added_at: "2026-11-24T05:00:00+00:00", removed_at: null, ...over });
const source = (over: Record<string, unknown> = {}) => ({ id: SOURCE, case_id: CASE, kind: "document", removed_at: null, ...over });
const page = (over: Record<string, unknown> = {}) => ({ file_id: FILE, case_id: CASE, source_id: SOURCE, part_no: 1, proposal_id: null, role: null, storage_path: PATH, content_type: "text/csv", size_bytes: STUDENT_CSV.byteLength, sha256: sha(STUDENT_CSV), ...over });

function signedIn(rows: Rows = {}, opts: { onTeam?: Answer; error?: string; userId?: string; aal?: "aal1" | "aal2" } = {}) {
  const userId = opts.userId ?? `u-${Math.random()}`;
  const tables: Record<string, unknown[]> = { case_proposals: rows.proposals ?? [reading()], case_sources: rows.sources ?? [source()], case_files: rows.files ?? [page()] };
  const supabase = createMockSupabase({
    user: { id: userId },
    aal: opts.aal,
    responses: {
      "rpc.is_rahat_team": opts.onTeam ?? { data: true },
      "rpc.case_rows": (chain: CallRecord[]) => {
        const sent = chain[0]!.args[0] as { p_table: string };
        return opts.error === sent.p_table ? { error: { message: "down" } } : { data: tables[sent.p_table] ?? [] };
      },
    },
  });
  mockResolveApiSession.mockResolvedValue({ supabase, user: { id: userId }, via: "cookie" });
  return supabase;
}

const get = (proposal = READING, query = `?case=${CASE}`) => GET(new Request(`http://localhost/api/team/readings/${proposal}${query}`), { params: Promise.resolve({ proposalId: proposal }) });
/** What the member reads in the tab the link opened: plain words, never JSON. */
const refusal = async (res: Response) => {
  expect(res.headers.get("Content-Type")).toBe("text/plain; charset=utf-8");
  expect(res.headers.get("Cache-Control")).toBe("private, no-store");
  return res.text();
};
const unzipped = async (res: Response) => Object.fromEntries(Object.entries(unzipSync(new Uint8Array(await res.arrayBuffer()))).map(([name, bytes]) => [name, strFromU8(bytes)]));

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
  mockDownload.mockImplementation(async () => ({ data: new Blob([STUDENT_CSV]), error: null }));
  mockAdmin.mockReturnValue({ storage: { from: (name: string) => (mockBucket(name), { download: mockDownload }) } });
});

describe("GET /api/team/readings/[proposalId]", () => {
  it("gives a staff list's records from its reading, as the import format's staff file, and asks nothing of storage", async () => {
    const supabase = signedIn({ proposals: [reading({ kind: "staff_list", body: STAFF })] });
    const res = await get(READING.toUpperCase(), `?case=${CASE.toUpperCase()}`);
    expect(res.status).toBe(200);
    expect(res.headers.get("Content-Type")).toBe("application/zip");
    expect(res.headers.get("Content-Disposition")).toBe('attachment; filename="staff-list-records.zip"');
    expect(res.headers.get("Cache-Control")).toBe("private, no-store");
    const files = await unzipped(res);
    expect(files).toEqual(staffListFiles(STAFF.records));
    expect(files["staff.jsonl"]!.trim().split("\n").map((line) => JSON.parse(line).full_name)).toEqual(["Sara Khan", "Asha Rao"]);
    expect(mockAdmin).not.toHaveBeenCalled();
    // The case, through the team's functions, and never a table.
    expect(supabase.calls.every((c) => c.table.startsWith("rpc."))).toBe(true);
    expect(supabase.callsFor("rpc.case_rows").map((c) => c.args[0])).toEqual([
      { p_table: "case_proposals", p_case: CASE },
      { p_table: "case_sources", p_case: CASE },
      { p_table: "case_files", p_case: CASE },
    ]);
  });

  it("makes a student list's records again from the file the case recorded, when they carry the reading's fingerprint", async () => {
    signedIn();
    const res = await get();
    expect(res.status).toBe(200);
    expect(res.headers.get("Content-Disposition")).toBe('attachment; filename="student-list-records-2026-27.zip"');
    expect(mockBucket).toHaveBeenCalledWith(WORKSPACE_BUCKET);
    expect(mockDownload).toHaveBeenCalledExactlyOnceWith(PATH);
    const files = await unzipped(res);
    expect(files).toEqual(students.ok ? students.files : {});
    expect(Object.keys(files)).toEqual(["sessions.jsonl", "classes.jsonl", "sections.jsonl", "children.jsonl", "places.jsonl", "guardians.jsonl", "guardian_links.jsonl"]);
    expect(files["children.jsonl"]).toContain("Aarav Sharma");
    expect(JSON.parse(files["sessions.jsonl"]!.trim())).toMatchObject({ name: "2026-27", starts_on: "2026-04-01", ends_on: "2027-03-31" });
  });

  it("gives nothing when the list would read differently now, or the stored file is not the one recorded", async () => {
    signedIn({ proposals: [reading({ body: { ...STUDENTS, fingerprint: "0".repeat(64) } })] });
    const changed = await get();
    expect(changed.status).toBe(409);
    expect(await refusal(changed)).toBe(words.changed);

    signedIn();
    mockDownload.mockResolvedValueOnce({ data: new Blob([Buffer.concat([STUDENT_CSV, Buffer.from("\n103,Rose Thomas,V,A,,,2021-04-01")])]), error: null });
    const swapped = await get();
    expect(swapped.status).toBe(409);
    expect(await refusal(swapped)).toBe(words.fileChanged);

    signedIn({ files: [page(), page({ file_id: id(9), part_no: 2, storage_path: "second" })] });
    expect((await get()).status).toBe(409);
    signedIn({ files: [] });
    expect((await get()).status).toBe(409);
  });

  it("asks a signed-out person to sign in", async () => {
    mockResolveApiSession.mockResolvedValue(null);
    const res = await get();
    expect(res.status).toBe(401);
    expect(await refusal(res)).toBe(CASE_COPY.refusals.signIn);
    expect(mockAdmin).not.toHaveBeenCalled();
  });

  it("tells anyone not on the Rahat team the page doesn't exist, before the case is read or storage asked", async () => {
    const supabase = signedIn({}, { onTeam: { data: false } });
    const res = await get();
    expect(res.status).toBe(404);
    expect(await refusal(res)).toBe(CASE_COPY.refusals.notFound);
    expect(supabase.calls.map((c) => c.table)).toEqual(["rpc.is_rahat_team"]);
    expect(mockAdmin).not.toHaveBeenCalled();
  });

  it("tells a Rahat team member who has not typed the authenticator app's code after the password that the page doesn't exist, and reads nothing of the case (#1003)", async () => {
    const supabase = signedIn({}, { aal: "aal1" });
    const res = await get();
    expect(res.status).toBe(404);
    expect(await refusal(res)).toBe(CASE_COPY.refusals.notFound);
    expect(supabase.callsFor("rpc.case_rows")).toEqual([]);
    expect(mockAdmin).not.toHaveBeenCalled();
  });

  it("gives the records to a Rahat team member who typed the code in and calls with their sign-in token, not a cookie (#1003)", async () => {
    const userId = `u-${Math.random()}`;
    const supabase = signedIn({ proposals: [reading({ kind: "staff_list", body: STAFF })] }, { userId });
    // A client made for a token holds no stored sign-in: its claims are read from the token it was given.
    supabase.auth.getClaims = vi.fn(async (jwt?: string) => (jwt === "the-token" ? { data: { claims: { aal: "aal2" } }, error: null } : { data: null, error: null })) as never;
    mockResolveApiSession.mockResolvedValue({ supabase, user: { id: userId }, via: "bearer", token: "the-token" });
    const res = await get();
    expect(res.status).toBe(200);
    expect(res.headers.get("Content-Type")).toBe("application/zip");
    expect(supabase.auth.getClaims).toHaveBeenCalledWith("the-token");
  });

  it("answers an address that names no reading or no case the same way, reading nothing", async () => {
    const supabase = signedIn();
    for (const [proposal, query] of [
      ["not-an-id", `?case=${CASE}`],
      [READING, ""],
      [READING, "?case=../other"],
    ] as const) {
      const res = await get(proposal, query);
      expect(res.status, `${proposal}${query}`).toBe(404);
      expect(await refusal(res)).toBe(CASE_COPY.refusals.notFound);
    }
    expect(supabase.calls).toEqual([]);
  });

  it("gives nothing for a reading the case does not hold, one that is not a list's, one set aside, or one from a removed file", async () => {
    const cases: [Rows, number, string][] = [
      [{ proposals: [] }, 404, words.gone],
      [{ proposals: [reading({ kind: "calendar", body: {} })] }, 404, words.notAList],
      [{ proposals: [reading({ removed_at: "2026-11-24T06:00:00+00:00" })] }, 409, words.setAside],
      [{ sources: [source({ removed_at: "2026-11-24T06:00:00+00:00" })] }, 409, words.removed],
      [{ sources: [] }, 404, words.gone],
      [{ proposals: [reading({ body: { kind: "student_list" } })] }, 502, words.failed],
    ];
    for (const [rows, status, text] of cases) {
      signedIn(rows);
      const res = await get();
      expect(res.status, text).toBe(status);
      expect(await refusal(res)).toBe(text);
    }
    expect(mockAdmin).not.toHaveBeenCalled();
  });

  it("says so when the database or storage cannot answer, and never guesses", async () => {
    signedIn({}, { error: "case_files" });
    const db = await get();
    expect(db.status).toBe(502);
    expect(await refusal(db)).toBe(words.failed);
    signedIn();
    mockDownload.mockResolvedValueOnce({ data: null, error: { message: "gone" } });
    const store = await get();
    expect(store.status).toBe(502);
    expect(await refusal(store)).toBe(words.failed);
  });

  it("keeps one member's downloads to twenty a minute", async () => {
    const userId = `u-steady-${Math.random()}`;
    signedIn({ proposals: [reading({ kind: "staff_list", body: STAFF })] }, { userId });
    for (let i = 0; i < 20; i++) expect((await get()).status).toBe(200);
    const res = await get();
    expect(res.status).toBe(429);
    expect(await refusal(res)).toBe(words.tooMany);
    expect(Number(res.headers.get("Retry-After"))).toBeGreaterThan(0);
  });
});
