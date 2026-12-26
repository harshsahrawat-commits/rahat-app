import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/database.types";
import type { FileSort } from "./file-sort";
import { DOWN_HOURS, downloadFrom, FILES_PER_HOUR, fileSortOutcome, PASSAGE_MAX, partsOf, runFileSortClock, type FileSortDeps, type FileToSort } from "./file-sort-clock";

// Rahat sorts a leaver's working files on its clock (L17a; migration
// 20261213110000). Which files are listed, and whether an answer is kept, is
// the database's (leaver_files_to_sort(), save_file_sort(); tested in
// supabase/rls.integration.test.ts); here the database and Claude are stand-ins,
// and what is tested is what the clock sends between them.

beforeEach(() => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.spyOn(console, "log").mockImplementation(() => {});
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
});

const PARTS = [
  { key: "group:g1", label: "Hindi, 6-A" },
  { key: "class_teacher:s1", label: "Class teacher of 6-B" },
];

const file = (over: Partial<FileToSort> = {}): FileToSort => ({
  school_id: "school-1",
  leaver_id: "leaver-1",
  leaver_name: "Mrs Gupta",
  document_id: "doc-1",
  kind: "document",
  title: "6-A Hindi poems",
  version_no: 2,
  body: { type: "doc", content: [] },
  storage_path: null,
  content_type: null,
  parts: PARTS,
  ...over,
});

type Answer = { data: unknown; error: { code: string; message: string } | null };

/** One of the clock's earlier runs, as clock_runs keeps it. */
type Run = { started_at: string; summary: Record<string, unknown> };
const HOUR = 60 * 60_000;
const ranAt = (hoursAgo: number, down: string[]): Run => ({ started_at: new Date(Date.now() - hoursAgo * HOUR).toISOString(), summary: { fileSort: { down } } });

/** clock_runs as the database answers it: only the place in the record that was asked for, and only the runs from the moment asked for. */
const clockRuns = (runs: () => readonly Run[]) => ({
  select: (what: string) => {
    const [name, path] = what.split(":") as [string, string];
    return {
      gte: async (column: string, from: string) => ({
        data: runs()
          .filter((run) => Date.parse(String((run as Record<string, unknown>)[column])) >= Date.parse(from))
          .map((run) => ({ [name]: path.split("->").reduce<unknown>((at, key) => (at as Record<string, unknown> | undefined)?.[key], run) ?? null })),
        error: null,
      }),
    };
  },
});

/** A stand-in database: the list, then each save's answer, and what the clock's earlier runs kept. */
function dbWith(list: Answer, save: (args: Record<string, unknown>) => Answer = () => ({ data: true, error: null }), earlier: Run[] = []) {
  const rpc = vi.fn(async (name: string, args: Record<string, unknown>) => (name === "leaver_files_to_sort" ? list : save(args)));
  const saves = () => rpc.mock.calls.filter(([name]) => name === "save_file_sort").map(([, args]) => args);
  const from = vi.fn((table: string) => (table === "clock_runs" ? clockRuns(() => earlier) : undefined));
  return { db: { rpc, from } as unknown as SupabaseClient<Database>, rpc, saves };
}

const SORTED: FileSort = {
  partKey: "group:g1",
  reason: "Poems for 6-A's Hindi lessons.",
  pieces: [{ partKey: "class_teacher:s1", passage: "Riya's inhaler is in the office.", reason: "A note on a child of 6-B." }],
  unsure: null,
  usage: { inputTokens: 1200, outputTokens: 90 },
};

function deps(over: Partial<FileSortDeps> = {}): FileSortDeps {
  return {
    sort: vi.fn(async () => SORTED),
    readRahat: vi.fn((title: string) => ({ kind: "text" as const, title, text: "Poems" })),
    readUpload: vi.fn(async (title: string) => ({ kind: "text" as const, title, text: "Scanned notes" })),
    download: vi.fn(async () => new Uint8Array([1, 2, 3])),
    stopBy: Date.now() + 60_000,
    endBy: Date.now() + 90_000,
    ...over,
  };
}

describe("Rahat sorting a leaver's working files on its clock", () => {
  it("asks for at most an hour's files, sorts each to one of her parts with its passages for other parts, and keeps the answer", async () => {
    const { db, rpc, saves } = dbWith({ data: [file()], error: null });
    const d = deps();
    const r = await runFileSortClock(db, d);
    expect(rpc).toHaveBeenCalledWith("leaver_files_to_sort", { p_limit: FILES_PER_HOUR });
    expect(d.sort).toHaveBeenCalledWith("Mrs Gupta", PARTS, { kind: "text", title: "6-A Hindi poems", text: "Poems" });
    expect(saves()).toEqual([
      {
        p_school: "school-1",
        p_leaver: "leaver-1",
        p_document: "doc-1",
        p_version: 2,
        p_part_key: "group:g1",
        p_reason: "Poems for 6-A's Hindi lessons.",
        p_unsure: null,
        p_pieces: [{ partKey: "class_teacher:s1", passage: "Riya's inhaler is in the office.", reason: "A note on a child of 6-B." }],
      },
    ]);
    expect(r).toEqual({ listFailed: false, sorted: 1, notSure: 0, failed: 0, callsFailed: 0, waiting: 0, down: [], inputTokens: 1200, outputTokens: 90 });
    expect(fileSortOutcome(r)).toBe("ok");
  });

  it("keeps a file Rahat is not sure of as not sure, with why, and the passages it did check", async () => {
    const piece = { partKey: "class_teacher:s1", passage: "Riya's inhaler is in the office.", reason: "A note on a child of 6-B." };
    const { db, saves } = dbWith({ data: [file(), file({ document_id: "doc-2" })], error: null });
    const sort = vi
      .fn()
      .mockResolvedValueOnce({ partKey: null, reason: "It could be either.", pieces: [piece], unsure: "model" })
      .mockResolvedValueOnce({ partKey: null, reason: "", pieces: [], unsure: "refused" });
    const r = await runFileSortClock(db, deps({ sort }));
    expect(saves().map((s) => [s.p_part_key, s.p_unsure, s.p_pieces])).toEqual([
      [null, "model", [piece]],
      [null, "refused", []],
    ]);
    expect(r).toMatchObject({ sorted: 0, notSure: 2 });
  });

  it("keeps a file Rahat cannot read as not sure (unreadable) without asking Claude, so it goes as files always went", async () => {
    const { db, saves } = dbWith({ data: [file({ kind: "document", body: null }), file({ document_id: "doc-2", kind: "letter" })], error: null });
    const d = deps({ readRahat: vi.fn(() => null) });
    const r = await runFileSortClock(db, d);
    expect(d.sort).not.toHaveBeenCalled();
    expect(saves().map((s) => [s.p_document, s.p_part_key, s.p_unsure])).toEqual([
      ["doc-1", null, "unreadable"],
      ["doc-2", null, "unreadable"],
    ]);
    expect(r).toMatchObject({ notSure: 2, failed: 0 });
  });

  it("reads an upload from its stored bytes with its kind of file, and an upload whose bytes cannot be had is unreadable", async () => {
    const upload = file({ kind: "upload", body: null, storage_path: "school-1/a.pdf", content_type: "application/pdf" });
    const { db, saves } = dbWith({ data: [upload, { ...upload, document_id: "doc-2", storage_path: "school-1/b.pdf" }], error: null });
    const download = vi.fn().mockResolvedValueOnce(new Uint8Array([1, 2, 3])).mockResolvedValueOnce(null);
    const d = deps({ download });
    await runFileSortClock(db, d);
    expect(download).toHaveBeenNthCalledWith(1, "school-1/a.pdf");
    expect(d.readUpload).toHaveBeenCalledTimes(1);
    expect(d.readUpload).toHaveBeenCalledWith("6-A Hindi poems", new Uint8Array([1, 2, 3]), "application/pdf");
    expect(saves().map((s) => s.p_unsure)).toEqual([null, "unreadable"]);
  });

  it("keeps a file whose download threw as failed, so the next hour tries it again, and says so in the problem report", async () => {
    const upload = file({ kind: "upload", body: null, storage_path: "school-1/a.pdf", content_type: "application/pdf" });
    const { db, saves } = dbWith({ data: [upload], error: null });
    const r = await runFileSortClock(db, deps({ download: vi.fn(async () => Promise.reject(new Error("network"))) }));
    expect(saves().map((s) => [s.p_part_key, s.p_unsure])).toEqual([[null, "failed"]]);
    expect(r).toMatchObject({ notSure: 0, callsFailed: 1 });
    expect(fileSortOutcome(r)).toBe("failed");
    expect(vi.mocked(console.log).mock.calls.map((c) => c.join(" ")).join("\n")).toContain("1 files could not be read or sorted");
  });

  it("Mrs Gupta's files are not counted as tried in an hour without credit: nothing is kept, and the rest wait for the next hour", async () => {
    for (const trouble of ["credit", "setup"] as const) {
      const { db, saves } = dbWith({ data: [file(), file({ document_id: "doc-2" }), file({ document_id: "doc-3" })], error: null });
      const sort = vi.fn(async (): Promise<FileSort> => ({ partKey: null, reason: "", pieces: [], unsure: "failed", trouble }));
      const r = await runFileSortClock(db, deps({ sort }));
      expect(sort).toHaveBeenCalledTimes(1);
      expect(saves()).toEqual([]);
      expect(r).toMatchObject({ callsFailed: 1, waiting: 2 });
      expect(fileSortOutcome(r)).toBe("failed");
    }
  });

  const missed = (trouble: FileSort["trouble"]): FileSort => ({ partKey: null, reason: "", pieces: [], unsure: "failed", trouble });

  it("goes on to the next file when Claude was busy or down for one, and counts none as tried", async () => {
    for (const trouble of ["busy", "down"] as const) {
      const { db, saves } = dbWith({ data: [file(), file({ document_id: "doc-2" })], error: null });
      const sort = vi.fn(async () => missed(trouble));
      const r = await runFileSortClock(db, deps({ sort }));
      expect(sort).toHaveBeenCalledTimes(2);
      expect(saves()).toEqual([]);
      expect(r).toMatchObject({ callsFailed: 2, waiting: 0, down: trouble === "down" ? ["doc-1:2", "doc-2:2"] : [] });
    }
  });

  /** Mrs Gupta's exam paper on a stand-in database that keeps its tries and each hour's record, as the real one does. */
  function hours(readable = true) {
    vi.useFakeTimers({ toFake: ["Date"] });
    const past: Run[] = [];
    let tries = 0;
    const refused = { select: () => ({ gte: async () => ({ data: null, error: { code: "42501", message: "permission denied" } }) }) };
    const rpc = vi.fn(async (name: string) => (name === "leaver_files_to_sort" ? { data: tries < 3 ? [file()] : [], error: null } : { data: (tries += 1) > 0, error: null }));
    const db = { rpc, from: () => (readable ? clockRuns(() => past) : refused) } as unknown as SupabaseClient<Database>;
    const hour = async (sort: FileSortDeps["sort"]) => {
      const started_at = new Date().toISOString();
      const r = await runFileSortClock(db, deps({ sort }));
      past.push({ started_at, summary: { fileSort: r } });
      vi.setSystemTime(Date.now() + HOUR);
    };
    return { hour, tries: () => tries };
  }

  it("A file left alone that Claude's service fails on every hour is tried again for a day, then uses its three tries and is no longer sent", async () => {
    const { hour, tries } = hours();
    const sort = vi.fn(async () => missed("down"));
    for (let h = 0; h < DOWN_HOURS; h += 1) await hour(sort);
    expect(sort).toHaveBeenCalledTimes(24);
    expect(tries()).toBe(0);
    for (let h = 0; h < 10; h += 1) await hour(sort);
    expect(tries()).toBe(3);
    expect(sort).toHaveBeenCalledTimes(27);
  });

  it("Every file past its day of failures uses a try in the same hour, one changed since starts again, and none does when the earlier hours cannot be read", async () => {
    const other = file({ document_id: "doc-2" });
    const day = Array.from({ length: DOWN_HOURS }, (_, h) => ranAt(h + 1, ["doc-1:2", "doc-2:2", "doc-3:1"]));
    const { db, saves } = dbWith({ data: [file(), other, file({ document_id: "doc-3" })], error: null }, undefined, day);
    const r = await runFileSortClock(db, deps({ sort: vi.fn(async () => missed("down")) }));
    expect(saves().map((s) => [s.p_document, s.p_unsure])).toEqual([["doc-1", "failed"], ["doc-2", "failed"]]);
    expect(r).toMatchObject({ callsFailed: 3, down: ["doc-1:2", "doc-2:2", "doc-3:2"] });

    const unread = hours(false);
    for (let h = 0; h < DOWN_HOURS + 5; h += 1) await unread.hour(async () => missed("down"));
    expect(unread.tries()).toBe(0);
  });

  it("Counts the hours of the last seven days, spread out or not, and one of eight days ago no longer", async () => {
    const usesATry = async (oldest: number) => {
      const spread = Array.from({ length: DOWN_HOURS - 1 }, (_, h) => ranAt(1 + h * 7, ["doc-1:2"]));
      const { db, saves } = dbWith({ data: [file()], error: null }, undefined, [...spread, ranAt(oldest, ["doc-1:2"])]);
      await runFileSortClock(db, deps({ sort: vi.fn(async () => missed("down")) }));
      return saves().length === 1;
    };
    expect(await usesATry(7 * 24 - 1)).toBe(true);
    expect(await usesATry(8 * 24)).toBe(false);
  });

  it("An overloaded Anthropic never uses a try of her exam paper, however many hours it lasts", async () => {
    const { hour, tries } = hours();
    for (let h = 0; h < DOWN_HOURS; h += 1) await hour(async () => missed("busy"));
    for (let h = 0; h < 5; h += 1) await hour(async () => missed("down"));
    expect(tries()).toBe(0);
  });

  it("In three hours when Anthropic fails some of Mrs Gupta's files and sorts others, her exam paper uses none of its tries", async () => {
    for (const trouble of ["busy", "down"] as const) {
      const { db, saves } = dbWith({ data: [file({ document_id: "exam-paper" }), file({ document_id: "doc-2" })], error: null });
      for (let h = 0; h < 3; h += 1) await runFileSortClock(db, deps({ sort: vi.fn().mockResolvedValueOnce(missed(trouble)).mockResolvedValueOnce(SORTED) }));
      expect(saves().map((s) => s.p_document)).toEqual(["doc-2", "doc-2", "doc-2"]);
    }
  });

  it("calls an hour partial when some of Claude's calls failed and others were kept", async () => {
    const { db } = dbWith({ data: [file(), file({ document_id: "doc-2" })], error: null });
    const sort = vi.fn().mockResolvedValueOnce(SORTED).mockResolvedValueOnce({ partKey: null, reason: "", pieces: [], unsure: "failed" });
    const r = await runFileSortClock(db, deps({ sort }));
    expect(r).toMatchObject({ sorted: 1, notSure: 0, callsFailed: 1 });
    expect(fileSortOutcome(r)).toBe("partial");
  });

  it("keeps a file whose passage is longer than the database keeps as not sure (check), with its other passages", async () => {
    const short = { partKey: "class_teacher:s1", passage: "Riya's inhaler is in the office.", reason: "Health note." };
    const long = { partKey: "class_teacher:s1", passage: "x".repeat(PASSAGE_MAX + 1), reason: "Long notes." };
    const { db, saves } = dbWith({ data: [file()], error: null });
    await runFileSortClock(db, deps({ sort: vi.fn(async () => ({ ...SORTED, pieces: [short, long] })) }));
    expect(saves().map((s) => [s.p_part_key, s.p_unsure, s.p_pieces])).toEqual([[null, "check", [short]]]);
  });

  it("throws when Storage fails, so the file is tried again, and gives back the bytes that came", async () => {
    const download = vi.fn().mockResolvedValueOnce({ data: null, error: { message: "503" } }).mockResolvedValueOnce({ data: new Blob([new Uint8Array([7, 8])]), error: null });
    const db = { storage: { from: vi.fn(() => ({ download })) } } as unknown as SupabaseClient<Database>;
    await expect(downloadFrom(db)("school-1/a.pdf")).rejects.toThrow();
    expect(await downloadFrom(db)("school-1/a.pdf")).toEqual(new Uint8Array([7, 8]));
  });

  it("starts no file after the hour's moment to stop, and counts the rest as left for the next hour", async () => {
    const { db, saves } = dbWith({ data: [file(), file({ document_id: "doc-2" }), file({ document_id: "doc-3" })], error: null });
    const d = deps({ stopBy: Date.now() - 1 });
    const r = await runFileSortClock(db, d);
    expect(d.sort).not.toHaveBeenCalled();
    expect(saves()).toEqual([]);
    expect(r).toMatchObject({ sorted: 0, waiting: 3 });
    expect(fileSortOutcome(r)).toBe("ok");
  });

  it("stops waiting for Claude when the run must end, and keeps that file as failed for the next hour", async () => {
    vi.useFakeTimers();
    const { db, saves } = dbWith({ data: [file()], error: null });
    const never = new Promise<FileSort>(() => {});
    const running = runFileSortClock(db, deps({ sort: vi.fn(() => never), stopBy: Date.now() + 60_000, endBy: Date.now() + 5_000 }));
    await vi.advanceTimersByTimeAsync(5_000);
    const r = await running;
    expect(saves().map((s) => [s.p_part_key, s.p_unsure])).toEqual([[null, "failed"]]);
    expect(r).toMatchObject({ notSure: 0, callsFailed: 1 });
  });

  it("stops waiting for an upload's download or reading when the run must end, and keeps that file as failed for the next hour", async () => {
    vi.useFakeTimers();
    const upload = file({ kind: "upload", body: null, storage_path: "school-1/notes.pdf", content_type: "application/pdf" });
    for (const stuck of ["download", "readUpload"] as const) {
      const { db, saves } = dbWith({ data: [upload], error: null });
      const d = deps({ stopBy: Date.now() + 60_000, endBy: Date.now() + 5_000, [stuck]: vi.fn(() => new Promise(() => {})) });
      const running = runFileSortClock(db, d);
      await vi.advanceTimersByTimeAsync(5_000);
      const r = await running;
      expect(d.sort).not.toHaveBeenCalled();
      expect(saves().map((s) => [s.p_part_key, s.p_unsure])).toEqual([[null, "failed"]]);
      expect(r).toMatchObject({ notSure: 0, callsFailed: 1 });
    }
  });

  it("counts an answer the database would not keep as failed, keeps the file as failed so it is not paid for again every hour, and calls the hour partial while others were kept", async () => {
    let n = 0;
    const { db, saves } = dbWith({ data: [file(), file({ document_id: "doc-2" })], error: null }, () =>
      n++ === 0 ? { data: null, error: { code: "P0001", message: "files_not_her_part" } } : { data: true, error: null },
    );
    const r = await runFileSortClock(db, deps());
    expect(saves().map((s) => [s.p_document, s.p_part_key, s.p_unsure, s.p_pieces])).toEqual([
      ["doc-1", "group:g1", null, SORTED.pieces],
      ["doc-1", null, "failed", []],
      ["doc-2", "group:g1", null, SORTED.pieces],
    ]);
    expect(r).toMatchObject({ sorted: 1, failed: 1, callsFailed: 0 });
    expect(fileSortOutcome(r)).toBe("partial");
    expect(fileSortOutcome({ ...r, sorted: 0 })).toBe("failed");
  });

  it("counts nothing for an answer the database turned away as no longer wanted (the admin chose, or her last day passed)", async () => {
    const { db } = dbWith({ data: [file()], error: null }, () => ({ data: false, error: null }));
    const r = await runFileSortClock(db, deps());
    expect(r).toMatchObject({ sorted: 0, notSure: 0, failed: 0 });
    expect(fileSortOutcome(r)).toBe("ok");
  });

  it("calls the hour failed when the list could not be read, and sorts nothing", async () => {
    const { db, rpc } = dbWith({ data: null, error: { code: "42501", message: "permission denied" } });
    const d = deps();
    const r = await runFileSortClock(db, d);
    expect(r.listFailed).toBe(true);
    expect(rpc).toHaveBeenCalledTimes(1);
    expect(d.sort).not.toHaveBeenCalled();
    expect(fileSortOutcome(r)).toBe("failed");
  });

  it("logs counts and a problem report, never a name or a file's title", async () => {
    const { db } = dbWith({ data: [file()], error: null });
    await runFileSortClock(db, deps());
    const lines = vi.mocked(console.log).mock.calls.map((c) => c.join(" "));
    expect(lines.join("\n")).toContain("Problem report: none");
    expect(lines.join("\n")).not.toMatch(/Gupta|Hindi poems/);
  });

  it("takes her parts from the list's key and label pairs, and nothing else", () => {
    expect(partsOf([...PARTS, { key: 1, label: "x" }, "junk", null])).toEqual(PARTS);
    expect(partsOf(null)).toEqual([]);
  });
});
