import { createHash } from "node:crypto";
import { hasPlace, placedPhoto } from "@/lib/test-utils/placed-photo";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createMockSupabase, type CallRecord } from "@/lib/test-utils/supabase-mock";

/**
 * The case file's server actions, with Supabase mocked: each reads the
 * signed-in person again and asks the database whether they are on the Rahat
 * team before anything else, tells anyone else the page doesn't exist, reads
 * and writes the case only through the team's functions as the member (never
 * a table, on which nobody holds a right, and never with the secret key,
 * which touches storage alone), passes no "who", takes no row out (the one
 * thing ever removed is the bytes of an upload refused for what it is, of
 * which the case keeps no record), and refreshes the case's pages. Who may read and write a case is the
 * database's, proven table by table in the tenant-isolation suite.
 */

const { mockCreateClient, mockRevalidatePath, mockAdmin } = vi.hoisted(() => ({
  mockCreateClient: vi.fn(),
  mockRevalidatePath: vi.fn(),
  mockAdmin: vi.fn(),
}));
vi.mock("@/lib/supabase/server", () => ({ createClient: mockCreateClient }));
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: mockAdmin }));
vi.mock("next/cache", () => ({ revalidatePath: mockRevalidatePath }));

import { CASE_COPY } from "@/app/team/[school]/case-view";
import { WORKSPACE_BUCKET } from "@/lib/documents/rules";
import { addCaseNote, caseUploadLinks, markCasePerson, markCaseSourceRemoved, openCase, recordCaseUploads, renameCaseSource, saveCasePerson } from "./case-file";

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const SCHOOL = id(1);
/** A day three weeks back in India: the actions take a day up to five years back from the real today, so no fixed day lasts. */
const EARLIER = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date(Date.now() - 21 * 86_400_000));
const USER = id(2);
const CASE = id(3);
const PERSON = id(4);
const SOURCE = id(5);
const FILE = id(6);
const w = CASE_COPY;
const PDF = new TextEncoder().encode("%PDF-1.7 the staff handbook");

const schools = (caseId: string | null = CASE) => [
  { school_id: SCHOOL, slug: "sunrise", name: "Sunrise School", case_id: caseId, case_opened_at: caseId ? "2026-11-20T04:00:00+00:00" : null },
];

type Sent = { p_table: string; p_case?: string; p_id?: string; p_row?: Record<string, unknown>; p_change?: Record<string, unknown> };
type Answer = { data?: unknown; error?: unknown };
type Fn = "case_rows" | "case_add" | "case_change";
let last: ReturnType<typeof createMockSupabase> | null = null;

/**
 * A member of the Rahat team, signed in, at a school whose case is open
 * unless told otherwise. `answers` says what the database answers, by
 * function and table ("case_add:case_people"), or for a whole function
 * ("rpc.is_rahat_team"). Left alone, a read finds nothing, an added row comes
 * back with an id, and a change finds its row.
 */
function setup(answers: Record<string, Answer> = {}, opts: { user?: { id: string } | null; onTeam?: boolean; caseId?: string | null; aal?: "aal1" | "aal2" } = {}) {
  const forTable = (fn: Fn, saved: (sent: Sent) => unknown) => (chain: CallRecord[]) => {
    const sent = chain[0]!.args[0] as Sent;
    return answers[`${fn}:${sent.p_table}`] ?? { data: saved(sent) };
  };
  const supabase = createMockSupabase({
    user: opts.user === undefined ? { id: USER } : opts.user,
    aal: opts.aal,
    responses: {
      "rpc.is_rahat_team": answers["rpc.is_rahat_team"] ?? { data: opts.onTeam ?? true },
      "rpc.team_schools": { data: opts.onTeam === false ? [] : schools(opts.caseId === undefined ? CASE : opts.caseId) },
      "rpc.case_rows": forTable("case_rows", () => []),
      "rpc.case_add": forTable("case_add", (sent) => ({ id: SOURCE, ...sent.p_row })),
      "rpc.case_change": forTable("case_change", (sent) => ({ id: sent.p_id, ...sent.p_change })),
    },
  });
  mockCreateClient.mockResolvedValue(supabase);
  last = supabase;
  return supabase;
}

/** Taking out what came up, once it is kept or refused, is the shared step's own and not the case's: `remove` sees only the case's folder. */
const keptOnly = (remove: (paths: string[]) => unknown) => async (paths: string[]) => (paths[0]!.startsWith("arriving/") ? { data: [], error: null } : remove(paths));

/** The secret-key client: storage, and nothing else. */
function admin(over: { download?: unknown; link?: unknown; remove?: unknown } = {}) {
  const createSignedUploadUrl = vi.fn(async (path: string) => over.link ?? { data: { token: `token-for-${path}` }, error: null });
  const download = vi.fn(async () => over.download ?? { data: new Blob([PDF]), error: null });
  const remove = vi.fn(async () => over.remove ?? { data: [], error: null });
  const upload = vi.fn(async (_path: string, _bytes: Uint8Array, _options: unknown) => ({ data: {}, error: null }));
  const bucket = vi.fn();
  const rpc = vi.fn();
  const from = vi.fn();
  mockAdmin.mockReturnValue({ storage: { from: (name: string) => (bucket(name), { createSignedUploadUrl, download, remove: keptOnly(remove), upload }) }, rpc, from });
  return { createSignedUploadUrl, download, remove, upload, bucket, rpc, from };
}

/** What was asked of one of the team's functions about one table, in order. */
const sent = (supabase: ReturnType<typeof setup>, fn: Fn, table: string) =>
  supabase.callsFor(`rpc.${fn}`).map((c) => c.args[0] as Sent).filter((a) => a.p_table === table);
const added = (supabase: ReturnType<typeof setup>, table: string) => sent(supabase, "case_add", table).map((a) => a.p_row);
const changed = (supabase: ReturnType<typeof setup>, table: string) => sent(supabase, "case_change", table).map((a) => a.p_change);
/** Each change names its case and its row: never a row of another case. */
const whichRows = (supabase: ReturnType<typeof setup>, table: string) => sent(supabase, "case_change", table).map((a) => [a.p_case, a.p_id]);

// Nobody holds a right on a case table: no action ever asks for one, or takes a row out.
afterEach(() => {
  expect((last?.calls ?? []).filter((c) => !c.table.startsWith("rpc."))).toEqual([]);
  expect(last?.callsFor("rpc.case_unlink") ?? []).toEqual([]);
  last = null;
});

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
  mockAdmin.mockImplementation(() => {
    throw new Error("the secret key is not for this");
  });
});

describe("who may write a case file", () => {
  const every: [string, () => Promise<{ ok: boolean; error?: string }>][] = [
    ["openCase", () => openCase("sunrise")],
    ["saveCasePerson", () => saveCasePerson("sunrise", { fullName: "Asha Rao", role: "Teacher" })],
    ["markCasePerson", () => markCasePerson("sunrise", { personId: PERSON, mark: "stopped", on: true })],
    ["addCaseNote", () => addCaseNote("sunrise", { words: "The rota is on the wall.", from: "owner", day: EARLIER })],
    ["caseUploadLinks", () => caseUploadLinks("sunrise", { files: [{ type: "application/pdf", size: 10 }], from: "", day: EARLIER })],
    ["recordCaseUploads", () => recordCaseUploads("sunrise", { files: [{ fileId: FILE, type: "application/pdf", name: "a.pdf" }], from: "", day: EARLIER })],
    ["renameCaseSource", () => renameCaseSource("sunrise", { sourceId: SOURCE, title: "Handbook" })],
    ["markCaseSourceRemoved", () => markCaseSourceRemoved("sunrise", { sourceId: SOURCE, removed: true })],
  ];

  it.each(every)("%s asks a signed-out person to sign in, and reads and writes nothing", async (_name, act) => {
    const supabase = setup({}, { user: null });
    expect(await act()).toEqual({ ok: false, error: w.refusals.signIn });
    expect(supabase.calls).toEqual([]);
    expect(mockAdmin).not.toHaveBeenCalled();
  });

  it.each(every)("%s tells anyone not on the Rahat team the page doesn't exist, and writes nothing", async (_name, act) => {
    const supabase = setup({}, { onTeam: false });
    expect(await act()).toEqual({ ok: false, error: w.refusals.notFound });
    expect(supabase.calls.map((c) => c.table)).toEqual(["rpc.is_rahat_team"]);
    expect(mockAdmin).not.toHaveBeenCalled();
    expect(mockRevalidatePath).not.toHaveBeenCalled();
  });

  it.each(every)("%s tells a Rahat team member who has not typed the authenticator app's code after the password that the page doesn't exist, and writes nothing (#1003)", async (_name, act) => {
    const supabase = setup({}, { aal: "aal1" });
    expect(await act()).toEqual({ ok: false, error: w.refusals.notFound });
    expect(supabase.callsFor("rpc.team_schools")).toEqual([]);
    expect(mockAdmin).not.toHaveBeenCalled();
    expect(mockRevalidatePath).not.toHaveBeenCalled();
  });

  it("answers a school the address does not name the same way", async () => {
    setup();
    expect(await openCase("no-such-school")).toEqual({ ok: false, error: w.refusals.notFound });
    expect(await saveCasePerson("no-such-school", { fullName: "Asha Rao", role: "Teacher" })).toEqual({ ok: false, error: w.refusals.notFound });
  });

  it("does not guess when the database cannot say who is on the team", async () => {
    const supabase = setup({ "rpc.is_rahat_team": { error: { message: "down" } } });
    expect(await openCase("sunrise")).toEqual({ ok: false, error: w.refusals.tryAgain });
    expect(supabase.calls.map((c) => c.table)).toEqual(["rpc.is_rahat_team"]);
  });

  it.each(every.slice(1))("%s waits for the school's case file to be open", async (_name, act) => {
    const supabase = setup({}, { caseId: null });
    expect(await act()).toEqual({ ok: false, error: w.refusals.noCase });
    expect(supabase.calls.filter((c) => c.table.startsWith("rpc.case_"))).toEqual([]);
    expect(mockAdmin).not.toHaveBeenCalled();
  });
});

describe("openCase", () => {
  it("opens the school's case as the member, passing no who, and refreshes the team's pages", async () => {
    const supabase = setup({}, { caseId: null });
    expect(await openCase("Sunrise")).toEqual({ ok: true, value: undefined });
    expect(added(supabase, "onboarding_cases")).toEqual([{ school_id: SCHOOL }]);
    expect(mockRevalidatePath).toHaveBeenCalledWith("/team");
    expect(mockRevalidatePath).toHaveBeenCalledWith("/team/sunrise");
  });

  it("changes nothing when the case is already open, here or a moment ago by someone else", async () => {
    const open = setup();
    expect(await openCase("sunrise")).toEqual({ ok: true, value: undefined });
    expect(added(open, "onboarding_cases")).toEqual([]);
    setup({ "case_add:onboarding_cases": { error: { code: "23505" } } }, { caseId: null });
    expect(await openCase("sunrise")).toEqual({ ok: true, value: undefined });
  });

  it("says so when it could not be opened", async () => {
    setup({ "case_add:onboarding_cases": { error: { code: "42501", hint: "case_team_only" } } }, { caseId: null });
    expect(await openCase("sunrise")).toEqual({ ok: false, error: w.refusals.tryAgain });
    expect(mockRevalidatePath).not.toHaveBeenCalled();
  });
});

describe("saveCasePerson", () => {
  it("adds a person to this school's case, tidied, with no who", async () => {
    const supabase = setup();
    expect(await saveCasePerson("sunrise", { fullName: " Mrs  Kapoor ", role: "Principal", rolePlural: "", email: "Kapoor@Sunrise.in", isHead: true })).toEqual({ ok: true, value: undefined });
    expect(added(supabase, "case_people")).toEqual([
      { case_id: CASE, school_id: SCHOOL, full_name: "Mrs Kapoor", role: "Principal", role_plural: null, email: "kapoor@sunrise.in", is_head: true },
    ]);
    expect(mockRevalidatePath).toHaveBeenCalledWith("/team/sunrise");
  });

  it("refuses what is typed wrong before asking who is signed in, naming the field", async () => {
    const supabase = setup();
    expect(await saveCasePerson("sunrise", { fullName: "", role: "Principal" })).toEqual({ ok: false, error: w.people.errors.name, field: "name" });
    expect(await saveCasePerson("sunrise", { fullName: "Asha", role: "Teacher", email: "asha" })).toEqual({ ok: false, error: w.people.errors.email, field: "email" });
    expect(supabase.calls).toEqual([]);
  });

  it("changes a person only inside this school's case", async () => {
    const supabase = setup();
    expect(await saveCasePerson("sunrise", { personId: PERSON.toUpperCase(), fullName: "Asha Rao", role: "Teacher" })).toEqual({ ok: true, value: undefined });
    expect(changed(supabase, "case_people")).toEqual([{ full_name: "Asha Rao", role: "Teacher", role_plural: null, email: null, is_head: false }]);
    expect(whichRows(supabase, "case_people")).toEqual([[CASE, PERSON]]);
    expect(added(supabase, "case_people")).toEqual([]);
  });

  it("says the person is gone when no row of this case changed", async () => {
    setup({ "case_change:case_people": { data: null } });
    expect(await saveCasePerson("sunrise", { personId: PERSON, fullName: "Asha Rao", role: "Teacher" })).toEqual({ ok: false, error: w.people.errors.gone });
    expect(mockRevalidatePath).not.toHaveBeenCalled();
  });

  it("says an address is taken in the person's own words, never whose it is", async () => {
    setup({ "case_add:case_people": { error: { code: "23505", message: "case_people_email_uq" } } });
    expect(await saveCasePerson("sunrise", { fullName: "Asha Rao", role: "Teacher", email: "a@b.in" })).toEqual({ ok: false, error: w.people.errors.emailTaken, field: "email" });
  });
});

describe("markCasePerson", () => {
  it("records that a person said stop, or may be asked again, by the time alone", async () => {
    const supabase = setup();
    expect(await markCasePerson("sunrise", { personId: PERSON, mark: "stopped", on: true })).toEqual({ ok: true, value: undefined });
    expect(await markCasePerson("sunrise", { personId: PERSON, mark: "stopped", on: false })).toEqual({ ok: true, value: undefined });
    const [on, off] = changed(supabase, "case_people") as Record<string, unknown>[];
    expect(Object.keys(on!)).toEqual(["stopped_at"]);
    expect(typeof on!.stopped_at).toBe("string");
    expect(off).toEqual({ stopped_at: null });
  });

  it("takes a person off the list by marking them, and never deletes", async () => {
    const supabase = setup();
    expect(await markCasePerson("sunrise", { personId: PERSON, mark: "removed", on: true })).toEqual({ ok: true, value: undefined });
    expect(Object.keys((changed(supabase, "case_people") as Record<string, unknown>[])[0]!)).toEqual(["removed_at"]);
    expect(whichRows(supabase, "case_people")).toEqual([[CASE, PERSON]]);

    setup({ "case_change:case_people": { data: null } });
    expect(await markCasePerson("sunrise", { personId: PERSON, mark: "removed", on: true })).toEqual({ ok: false, error: w.people.errors.gone });
  });

  it("refuses a mark it does not know before reading anything", async () => {
    const supabase = setup();
    expect(await markCasePerson("sunrise", { personId: PERSON, mark: "deleted" as never, on: true })).toEqual({ ok: false, error: w.people.errors.gone });
    expect(await markCasePerson("sunrise", { personId: "x", mark: "removed", on: true })).toEqual({ ok: false, error: w.people.errors.gone });
    expect(supabase.calls).toEqual([]);
  });

  it("says so when someone put back would share an address with another on the list", async () => {
    setup({ "case_change:case_people": { error: { code: "23505" } } });
    expect(await markCasePerson("sunrise", { personId: PERSON, mark: "removed", on: false })).toEqual({ ok: false, error: w.people.errors.emailTaken, field: "email" });
  });
});

describe("addCaseNote", () => {
  it("saves the member's own observation as a note of this case, with nobody named and no who", async () => {
    const supabase = setup();
    expect(await addCaseNote("sunrise", { words: " Nobody follows the lunch rota.\n", heading: "Lunch duty", from: "owner", day: EARLIER })).toEqual({ ok: true, value: undefined });
    expect(added(supabase, "case_sources")).toEqual([
      { case_id: CASE, school_id: SCHOOL, kind: "owner_note", via: "owner", person_id: null, title: "Lunch duty", body: "Nobody follows the lunch rota.", received_at: `${EARLIER}T06:30:00.000Z` },
    ]);
    expect(sent(supabase, "case_rows", "case_people")).toEqual([]);
    expect(mockRevalidatePath).toHaveBeenCalledWith("/team/sunrise");
  });

  it("names a chosen person only when they are on this case's list today", async () => {
    const on = setup({ "case_rows:case_people": { data: [{ id: id(40), removed_at: null }, { id: PERSON, removed_at: null }] } });
    expect(await addCaseNote("sunrise", { words: "It is on the wall.", from: PERSON, day: EARLIER })).toEqual({ ok: true, value: undefined });
    expect((added(on, "case_sources") as { via: string; person_id: string }[])[0]).toMatchObject({ via: "in_person", person_id: PERSON });
    // The people of this case, and no other.
    expect(sent(on, "case_rows", "case_people")).toEqual([{ p_table: "case_people", p_case: CASE }]);

    for (const people of [[], [{ id: id(40), removed_at: null }], [{ id: PERSON, removed_at: "2026-11-02T00:00:00+00:00" }]]) {
      const off = setup({ "case_rows:case_people": { data: people } });
      expect(await addCaseNote("sunrise", { words: "It is on the wall.", from: PERSON, day: EARLIER })).toEqual({ ok: false, error: w.note.errors.person, field: "from" });
      expect(added(off, "case_sources")).toEqual([]);
    }
    // A list that could not be read is not an empty list.
    const down = setup({ "case_rows:case_people": { error: { message: "down" } } });
    expect(await addCaseNote("sunrise", { words: "It is on the wall.", from: PERSON, day: EARLIER })).toEqual({ ok: false, error: w.refusals.tryAgain });
    expect(added(down, "case_sources")).toEqual([]);
  });

  it("refuses an empty note and a day that has not come before asking who is signed in", async () => {
    const supabase = setup();
    expect(await addCaseNote("sunrise", { words: "  ", from: "owner", day: EARLIER })).toEqual({ ok: false, error: w.note.errors.words, field: "words" });
    expect(await addCaseNote("sunrise", { words: "x", from: "owner", day: "2999-01-01" })).toEqual({ ok: false, error: w.note.errors.day, field: "day" });
    expect(supabase.calls).toEqual([]);
  });
});

describe("caseUploadLinks", () => {
  /** Who gave the files (nobody in particular) and the day, as the form sends them with the files. */
  const given = { from: "", day: EARLIER };

  it("makes a one-time link into the case's own folder for each file, only after the member is checked", async () => {
    setup();
    const a = admin();
    const made = await caseUploadLinks("sunrise", { files: [{ type: "application/pdf", size: 1000 }, { type: "image/jpeg", size: 2000 }], ...given });
    expect(made.ok).toBe(true);
    if (!made.ok) return;
    expect(a.bucket).toHaveBeenCalledWith(WORKSPACE_BUCKET);
    expect(made.value).toHaveLength(2);
    expect(made.value[0]!.path).toBe(`arriving/${SCHOOL}/case/${CASE}/${made.value[0]!.fileId}.pdf`);
    expect(made.value[1]!.path).toBe(`arriving/${SCHOOL}/case/${CASE}/${made.value[1]!.fileId}.jpg`);
    expect(made.value[0]!.token).toBe(`token-for-${made.value[0]!.path}`);
    expect(made.value[0]!.fileId).not.toBe(made.value[1]!.fileId);
  });

  it("refuses a kind Rahat does not take, too many files and a file too big, before anything else", async () => {
    const supabase = setup();
    expect(await caseUploadLinks("sunrise", { files: [{ type: "application/x-msdownload", size: 10 }], ...given })).toEqual({ ok: false, error: w.upload.errors.type });
    expect(await caseUploadLinks("sunrise", { files: Array.from({ length: 11 }, () => ({ type: "application/pdf", size: 10 })), ...given })).toEqual({ ok: false, error: w.upload.errors.too_many });
    expect(await caseUploadLinks("sunrise", { files: [{ type: "application/pdf", size: 26_214_401 }], ...given })).toEqual({ ok: false, error: w.upload.errors.size });
    expect(await caseUploadLinks("sunrise", { files: [], ...given })).toEqual({ ok: false, error: w.upload.errors.none });
    expect(supabase.calls).toEqual([]);
    expect(mockAdmin).not.toHaveBeenCalled();
  });

  it("refuses a day to come, a day long past and a person off the list before any link is made, so no file travels for nothing", async () => {
    const supabase = setup({ "case_rows:case_people": { data: [{ id: PERSON, removed_at: "2026-11-02T00:00:00+00:00" }] } });
    const files = [{ type: "application/pdf", size: 10 }];
    expect(await caseUploadLinks("sunrise", { files, from: "", day: "2999-01-01" })).toEqual({ ok: false, error: w.upload.errors.day, field: "day" });
    expect(await caseUploadLinks("sunrise", { files, from: "", day: "0026-11-01" })).toEqual({ ok: false, error: w.upload.errors.day, field: "day" });
    expect(await caseUploadLinks("sunrise", { files, from: "", day: "" })).toEqual({ ok: false, error: w.upload.errors.day, field: "day" });
    expect(await caseUploadLinks("sunrise", { files, from: "the principal", day: given.day })).toEqual({ ok: false, error: w.upload.errors.person, field: "from" });
    expect(supabase.calls).toEqual([]);
    expect(await caseUploadLinks("sunrise", { files, from: PERSON, day: given.day })).toEqual({ ok: false, error: w.upload.errors.person, field: "from" });
    expect(mockAdmin).not.toHaveBeenCalled();
  });

  it("makes the links for files a person still on the list gave", async () => {
    setup({ "case_rows:case_people": { data: [{ id: PERSON, removed_at: null }] } });
    admin();
    const made = await caseUploadLinks("sunrise", { files: [{ type: "application/pdf", size: 10 }], from: PERSON.toUpperCase(), day: given.day });
    expect(made.ok && made.value).toHaveLength(1);
  });

  it("says so when storage gives no link", async () => {
    setup();
    admin({ link: { data: null, error: { message: "no" } } });
    expect(await caseUploadLinks("sunrise", { files: [{ type: "application/pdf", size: 10 }], ...given })).toEqual({ ok: false, error: w.upload.errors.start });
  });
});

describe("recordCaseUploads", () => {
  const one = { files: [{ fileId: FILE.toUpperCase(), type: "application/pdf", name: "Staff handbook 2026.pdf" }], from: "", day: EARLIER };

  it("checks the file that arrived, and adds it to the case as the member with its place, size, fingerprint and name", async () => {
    const supabase = setup();
    const a = admin();
    expect(await recordCaseUploads("sunrise", one)).toEqual({ ok: true, value: { added: [FILE], failed: [] } });

    const path = `${SCHOOL}/case/${CASE}/${FILE}.pdf`;
    expect(a.download).toHaveBeenCalledWith(`arriving/${path}`);
    // The secret key fetches the bytes and nothing else: the case's rows are the member's, through the team's functions.
    expect(a.rpc).not.toHaveBeenCalled();
    expect(a.from).not.toHaveBeenCalled();
    expect(added(supabase, "case_sources")).toEqual([
      { case_id: CASE, school_id: SCHOOL, kind: "document", via: "document", person_id: null, title: "Staff handbook 2026", received_at: `${EARLIER}T06:30:00.000Z` },
    ]);
    expect(added(supabase, "case_files")).toEqual([
      {
        file_id: FILE,
        case_id: CASE,
        school_id: SCHOOL,
        source_id: SOURCE,
        part_no: 1,
        storage_path: path,
        content_type: "application/pdf",
        size_bytes: PDF.byteLength,
        sha256: createHash("sha256").update(PDF).digest("hex"),
        original_name: "Staff handbook 2026.pdf",
      },
    ]);
    expect(mockRevalidatePath).toHaveBeenCalledWith("/team/sunrise");
  });

  it("keeps a picture as a photo, and names who gave it when they are on the list", async () => {
    const supabase = setup({ "case_rows:case_people": { data: [{ id: PERSON, removed_at: null }] } });
    admin({ download: { data: new Blob([new Uint8Array([0xff, 0xd8, 0xff, 0xda, 0, 2, 1, 2, 0xff, 0xd9])]), error: null } });
    const given = { files: [{ fileId: FILE, type: "image/jpeg", name: "IMG_2041.jpg" }], from: PERSON, day: EARLIER };
    expect(await recordCaseUploads("sunrise", given)).toEqual({ ok: true, value: { added: [FILE], failed: [] } });
    expect((added(supabase, "case_sources") as object[])[0]).toMatchObject({ kind: "photo", via: "document", person_id: PERSON, title: "IMG_2041" });
    expect((added(supabase, "case_files") as object[])[0]).toMatchObject({ storage_path: `${SCHOOL}/case/${CASE}/${FILE}.jpg`, content_type: "image/jpeg", size_bytes: 10 });
  });

  it("keeps a photo of a paper without the place it was taken, before the team or Rahat opens it (#1916)", async () => {
    const supabase = setup();
    const photo = await placedPhoto();
    const a = admin({ download: { data: new Blob([photo]), error: null } });
    expect(await recordCaseUploads("sunrise", { ...one, files: [{ fileId: FILE, type: "image/jpeg", name: "page.jpg" }] })).toEqual({ ok: true, value: { added: [FILE], failed: [] } });
    const kept = a.upload.mock.calls[0]![1];
    expect(await hasPlace(kept)).toBe(false);
    expect((added(supabase, "case_files") as object[])[0]).toMatchObject({ size_bytes: kept.length });
  });

  it("keeps a file once however often it is asked, in one go or on a second try", async () => {
    const again = setup({ "case_rows:case_files": { data: [{ file_id: FILE }] } });
    const a = admin();
    expect(await recordCaseUploads("sunrise", one)).toEqual({ ok: true, value: { added: [FILE], failed: [] } });
    expect(a.download).not.toHaveBeenCalled();
    expect(added(again, "case_sources")).toEqual([]);
    expect(added(again, "case_files")).toEqual([]);
    expect(sent(again, "case_rows", "case_files")).toEqual([{ p_table: "case_files", p_case: CASE }]);

    const twice = setup();
    admin();
    expect(await recordCaseUploads("sunrise", { ...one, files: [one.files[0]!, { ...one.files[0]!, fileId: FILE }] })).toEqual({ ok: true, value: { added: [FILE], failed: [] } });
    expect(added(twice, "case_files")).toHaveLength(1);
  });

  it("does not guess what the case already holds when that cannot be read", async () => {
    const supabase = setup({ "case_rows:case_files": { error: { message: "down" } } });
    const a = admin();
    expect(await recordCaseUploads("sunrise", one)).toEqual({ ok: false, error: w.refusals.tryAgain });
    expect(a.download).not.toHaveBeenCalled();
    expect(added(supabase, "case_sources")).toEqual([]);
  });

  it("names a file that did not arrive, or is not the kind its name says, and keeps nothing of it", async () => {
    const gone = setup();
    const a = admin({ download: { data: null, error: { message: "not found" } } });
    expect(await recordCaseUploads("sunrise", one)).toEqual({ ok: true, value: { added: [], failed: [{ fileId: FILE, error: w.upload.errors.arrived }] } });
    expect(a.rpc).not.toHaveBeenCalled();
    expect(added(gone, "case_sources")).toEqual([]);
    expect(mockRevalidatePath).not.toHaveBeenCalled();
    // Nothing arrived, so there is nothing to take back.
    expect(a.remove).not.toHaveBeenCalled();

    const wrong = setup();
    const b = admin({ download: { data: new Blob([new TextEncoder().encode("MZ a program")]), error: null } });
    expect(await recordCaseUploads("sunrise", one)).toEqual({ ok: true, value: { added: [], failed: [{ fileId: FILE, error: w.upload.errors.notThatKind }] } });
    expect(b.rpc).not.toHaveBeenCalled();
    expect(added(wrong, "case_sources")).toEqual([]);
    expect(added(wrong, "case_files")).toEqual([]);
  });

  it("takes a refused file's bytes back out of the case's folder, since the case keeps no record of it", async () => {
    const path = `${SCHOOL}/case/${CASE}/${FILE}.pdf`;
    setup();
    const wrong = admin({ download: { data: new Blob([new TextEncoder().encode("MZ a program")]), error: null } });
    await recordCaseUploads("sunrise", one);
    expect(wrong.remove).toHaveBeenCalledExactlyOnceWith([path]);

    setup();
    const empty = admin({ download: { data: new Blob([]), error: null } });
    expect(await recordCaseUploads("sunrise", one)).toEqual({ ok: true, value: { added: [], failed: [{ fileId: FILE, error: w.upload.errors.empty }] } });
    expect(empty.remove).toHaveBeenCalledExactlyOnceWith([path]);

    // A removal that fails changes nothing the member is told.
    setup();
    admin({ download: { data: new Blob([]), error: null }, remove: { data: null, error: { message: "no" } } });
    expect(await recordCaseUploads("sunrise", one)).toEqual({ ok: true, value: { added: [], failed: [{ fileId: FILE, error: w.upload.errors.empty }] } });
  });

  it("never takes back a file that was kept, or one whose record failed: a second press may have recorded that same file", async () => {
    setup();
    const kept = admin();
    await recordCaseUploads("sunrise", one);
    expect(kept.remove).not.toHaveBeenCalled();

    setup({ "case_add:case_files": { error: { code: "23505", message: "case_files_pkey" } } });
    const twice = admin();
    await recordCaseUploads("sunrise", one);
    expect(twice.remove).not.toHaveBeenCalled();
  });

  it("marks the document removed when its file could not be recorded, so a second try starts clean", async () => {
    const supabase = setup({ "case_add:case_files": { error: { code: "23514", message: "case_files_path_check" } } });
    admin();
    expect(await recordCaseUploads("sunrise", one)).toEqual({ ok: true, value: { added: [], failed: [{ fileId: FILE, error: w.upload.errors.keep }] } });
    const undone = (changed(supabase, "case_sources") as Record<string, unknown>[])[0]!;
    expect(Object.keys(undone)).toEqual(["removed_at", "removed_why"]);
    expect(whichRows(supabase, "case_sources")).toEqual([[CASE, SOURCE]]);
    expect(mockRevalidatePath).not.toHaveBeenCalled();
  });

  it("keeps nothing of a file whose document could not be added", async () => {
    const supabase = setup({ "case_add:case_sources": { error: { code: "23514" } } });
    admin();
    expect(await recordCaseUploads("sunrise", one)).toEqual({ ok: true, value: { added: [], failed: [{ fileId: FILE, error: w.upload.errors.keep }] } });
    expect(added(supabase, "case_files")).toEqual([]);
  });

  it("refuses an id that is not one, a kind Rahat does not take, a day to come and a person off the list, before touching storage", async () => {
    const supabase = setup({ "case_rows:case_people": { data: [] } });
    const a = admin();
    expect(await recordCaseUploads("sunrise", { ...one, files: [{ fileId: "../other", type: "application/pdf", name: "a.pdf" }] })).toEqual({ ok: false, error: w.upload.errors.arrived });
    expect(await recordCaseUploads("sunrise", { ...one, files: [{ fileId: FILE, type: "text/html", name: "a.html" }] })).toEqual({ ok: false, error: w.upload.errors.arrived });
    expect(await recordCaseUploads("sunrise", { ...one, day: "2999-01-01" })).toEqual({ ok: false, error: w.upload.errors.day, field: "day" });
    expect(supabase.calls).toEqual([]);
    expect(await recordCaseUploads("sunrise", { ...one, from: PERSON })).toEqual({ ok: false, error: w.upload.errors.person, field: "from" });
    expect(a.download).not.toHaveBeenCalled();
    expect(mockAdmin).not.toHaveBeenCalled();
  });
});

describe("recordCaseUploads, photos kept as one document", () => {
  const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xda, 0, 2, 1, 2, 0xff, 0xd9]);
  const P1 = id(61);
  const P2 = id(62);
  const P3 = id(63);
  const pages = { files: [P1, P2, P3].map((fileId, i) => ({ fileId, type: "image/jpeg", name: `IMG_204${i + 1}.jpg` })), from: "", day: EARLIER, together: true };
  const photos = () => admin({ download: { data: new Blob([JPEG]), error: null } });

  it("keeps the photos as one photo source with a file for each page, in the order given", async () => {
    const supabase = setup();
    photos();
    expect(await recordCaseUploads("sunrise", pages)).toEqual({ ok: true, value: { added: [P1, P2, P3], failed: [] } });
    expect(added(supabase, "case_sources")).toEqual([
      { case_id: CASE, school_id: SCHOOL, kind: "photo", via: "document", person_id: null, title: "IMG_2041", received_at: `${EARLIER}T06:30:00.000Z` },
    ]);
    const files = added(supabase, "case_files") as Record<string, unknown>[];
    expect(files.map((f) => [f.file_id, f.source_id, f.part_no, f.original_name])).toEqual([
      [P1, SOURCE, 1, "IMG_2041.jpg"],
      [P2, SOURCE, 2, "IMG_2042.jpg"],
      [P3, SOURCE, 3, "IMG_2043.jpg"],
    ]);
    expect(files[0]).toMatchObject({ storage_path: `${SCHOOL}/case/${CASE}/${P1}.jpg`, size_bytes: JPEG.byteLength, sha256: createHash("sha256").update(JPEG).digest("hex") });
    expect(mockRevalidatePath).toHaveBeenCalledWith("/team/sunrise");
  });

  it("keeps none of them when one page did not arrive, naming that page and the others as not kept", async () => {
    const supabase = setup();
    const download = vi.fn(async (path: string) => (path.includes(P2) ? { data: null, error: { message: "not found" } } : { data: new Blob([JPEG]), error: null }));
    const remove = vi.fn(async () => ({ data: [], error: null }));
    mockAdmin.mockReturnValue({ storage: { from: () => ({ download, remove: keptOnly(remove), upload: async () => ({ error: null }) }) } });
    expect(await recordCaseUploads("sunrise", pages)).toEqual({
      ok: true,
      value: {
        added: [],
        failed: [
          { fileId: P1, error: w.upload.errors.pageNotKept },
          { fileId: P2, error: w.upload.errors.arrived },
          { fileId: P3, error: w.upload.errors.pageNotKept },
        ],
      },
    });
    expect(added(supabase, "case_sources")).toEqual([]);
    expect(added(supabase, "case_files")).toEqual([]);
    expect(mockRevalidatePath).not.toHaveBeenCalled();
    // The pages that did arrive are taken back: the member uploads them again under new names, so none would ever be seen there.
    expect(remove.mock.calls.map((c) => (c as unknown[])[0])).toEqual([[`${SCHOOL}/case/${CASE}/${P1}.jpg`], [`${SCHOOL}/case/${CASE}/${P2}.jpg`], [`${SCHOOL}/case/${CASE}/${P3}.jpg`]]);
  });

  it("takes back the pages of a document not kept, all but a page that was recorded before a later one failed", async () => {
    let reads = 0;
    let adds = 0;
    const answers: Record<string, Answer> = {
      // Read once before keeping (nothing yet), and again before taking back (page 1 recorded).
      get "case_rows:case_files"() {
        return reads++ === 0 ? { data: [] } : { data: [{ file_id: P1 }] };
      },
      get "case_add:case_files"() {
        return adds++ === 0 ? (undefined as unknown as Answer) : { error: { code: "23514", message: "refused" } };
      },
    };
    const supabase = setup(answers);
    const a = photos();
    const result = await recordCaseUploads("sunrise", pages);
    expect(result.ok && result.value.added).toEqual([]);
    expect(changed(supabase, "case_sources")).toEqual([{ removed_at: expect.any(String), removed_why: "Its pages could not all be kept." }]);
    expect(a.remove.mock.calls.map((c) => (c as unknown[])[0])).toEqual([[`${SCHOOL}/case/${CASE}/${P2}.jpg`], [`${SCHOOL}/case/${CASE}/${P3}.jpg`]]);
  });

  it("takes nothing back when it cannot tell which pages are recorded", async () => {
    let reads = 0;
    const answers: Record<string, Answer> = {
      get "case_rows:case_files"() {
        return reads++ === 0 ? { data: [] } : { error: { code: "57P01", message: "down" } };
      },
    };
    setup(answers);
    const a = admin({ download: { data: new Blob([new Uint8Array(0)]), error: null } });
    const result = await recordCaseUploads("sunrise", pages);
    expect(result.ok && result.value.failed.map((f) => f.error)).toEqual([w.upload.errors.empty, w.upload.errors.pageNotKept, w.upload.errors.pageNotKept]);
    // Only the empty page, refused for what it is, is taken back.
    expect(a.remove.mock.calls.map((c) => (c as unknown[])[0])).toEqual([[`${SCHOOL}/case/${CASE}/${P1}.jpg`]]);
  });

  it("sets the document aside when a page's record fails, so a second try starts clean", async () => {
    const supabase = setup({ "case_add:case_files": { error: { code: "23514", message: "refused" } } });
    photos();
    const result = await recordCaseUploads("sunrise", pages);
    expect(result.ok && result.value.added).toEqual([]);
    expect(result.ok && result.value.failed.map((f) => f.error)).toEqual([w.upload.errors.keep, w.upload.errors.keep, w.upload.errors.keep]);
    expect(changed(supabase, "case_sources")).toEqual([{ removed_at: expect.any(String), removed_why: "Its pages could not all be kept." }]);
  });

  it("keeps the document once on a second press, and refuses one only partly kept", async () => {
    const again = setup({ "case_rows:case_files": { data: [{ file_id: P1 }, { file_id: P2 }, { file_id: P3 }] } });
    const a = photos();
    expect(await recordCaseUploads("sunrise", pages)).toEqual({ ok: true, value: { added: [P1, P2, P3], failed: [] } });
    expect(a.download).not.toHaveBeenCalled();
    expect(added(again, "case_sources")).toEqual([]);

    setup({ "case_rows:case_files": { data: [{ file_id: P1 }] } });
    photos();
    expect(await recordCaseUploads("sunrise", pages)).toEqual({ ok: false, error: w.upload.errors.keep });
  });

  it("refuses one photo, a file that is not a picture, or a page named twice, before touching storage", async () => {
    const supabase = setup();
    expect(await recordCaseUploads("sunrise", { ...pages, files: pages.files.slice(0, 1) })).toEqual({ ok: false, error: w.upload.errors.together });
    expect(await recordCaseUploads("sunrise", { ...pages, files: [pages.files[0]!, { fileId: P2, type: "application/pdf", name: "a.pdf" }] })).toEqual({ ok: false, error: w.upload.errors.together });
    expect(await recordCaseUploads("sunrise", { ...pages, files: [pages.files[0]!, { ...pages.files[0]!, fileId: P1.toUpperCase() }] })).toEqual({ ok: false, error: w.upload.errors.together });
    expect(supabase.calls).toEqual([]);
    expect(mockAdmin).not.toHaveBeenCalled();
  });
});

describe("renameCaseSource and markCaseSourceRemoved", () => {
  it("gives a source of this case a title, tidied", async () => {
    const supabase = setup();
    expect(await renameCaseSource("sunrise", { sourceId: SOURCE.toUpperCase(), title: "  Staff   handbook " })).toEqual({ ok: true, value: undefined });
    expect(changed(supabase, "case_sources")).toEqual([{ title: "Staff handbook" }]);
    expect(whichRows(supabase, "case_sources")).toEqual([[CASE, SOURCE]]);
  });

  it("refuses an empty title, and says when the source is not in this case", async () => {
    const supabase = setup({ "case_change:case_sources": { data: null } });
    expect(await renameCaseSource("sunrise", { sourceId: SOURCE, title: " " })).toEqual({ ok: false, error: w.sources.errors.title, field: "title" });
    expect(supabase.calls).toEqual([]);
    expect(await renameCaseSource("sunrise", { sourceId: SOURCE, title: "Handbook" })).toEqual({ ok: false, error: w.sources.errors.gone });
  });

  it("marks a source removed with why, and puts it back with both cleared; nothing is deleted", async () => {
    const supabase = setup();
    expect(await markCaseSourceRemoved("sunrise", { sourceId: SOURCE, removed: true, why: " Another school's file " })).toEqual({ ok: true, value: undefined });
    expect(await markCaseSourceRemoved("sunrise", { sourceId: SOURCE, removed: false, why: "ignored" })).toEqual({ ok: true, value: undefined });
    const [off, back] = changed(supabase, "case_sources") as Record<string, unknown>[];
    expect(typeof off!.removed_at).toBe("string");
    expect(off!.removed_why).toBe("Another school's file");
    expect(Object.keys(off!)).toEqual(["removed_at", "removed_why"]);
    expect(back).toEqual({ removed_at: null, removed_why: null });
    expect(whichRows(supabase, "case_sources")).toEqual([
      [CASE, SOURCE],
      [CASE, SOURCE],
    ]);

    setup({ "case_change:case_sources": { data: null } });
    expect(await markCaseSourceRemoved("sunrise", { sourceId: SOURCE, removed: true })).toEqual({ ok: false, error: w.sources.errors.gone });
  });

  it("refuses a reason too long to keep", async () => {
    setup();
    expect(await markCaseSourceRemoved("sunrise", { sourceId: SOURCE, removed: true, why: "w".repeat(501) })).toEqual({ ok: false, error: w.sources.errors.whyLong, field: "why" });
  });
});
