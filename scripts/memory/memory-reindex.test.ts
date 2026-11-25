// The re-index command (memory-reindex.mjs), with a fake database and the
// stand-in copy: what it plans to send and remove, that it sends unsent
// versions in the order they were noted and marks them, removes copies with
// no version behind them, only counts on a dry run, leaves the onboarding's
// namespace alone, and skips a school whose copy cannot be listed rather than
// guessing.

import { describe, expect, it } from "vitest";
import { documentFor, namespaceFor, onboardingNamespace, schoolPrefix } from "../../lib/memory/copy.mjs";
import { createStandInCopy } from "../../lib/memory/stand-in-copy.mjs";
import { parseArgs, planReindex, runReindex } from "./memory-reindex.mjs";

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const SCHOOL = id(1);
const USER = id(2);
const DIARY = `school-${SCHOOL}-staff-${USER}`;
const SHARED = `school-${SCHOOL}-shared`;

const diary = (n: number, copy_state = "sent") => ({
  id: id(n),
  school_id: SCHOOL,
  owner_user_id: USER,
  side: "staff",
  chain_id: id(n),
  replaces_id: null,
  kind: "note",
  body: `Diary ${n}`,
  about_on: "2026-10-30",
  until_on: null,
  noted_at: `2026-10-30T09:${String(n).padStart(2, "0")}:00Z`,
  source: "page",
  copy_state,
});
const note = (n: number, copy_state = "sent") => ({ ...diary(n, copy_state), side: undefined, owner_user_id: undefined, kind: undefined, body: `Note ${n}` });

function fakeDb(diaryRows: object[], noteRows: object[]) {
  const updates: unknown[][] = [];
  return {
    updates,
    async query(sql: string, params: unknown[] = []) {
      if (sql.includes("from public.schools")) return { rows: [{ id: SCHOOL }] };
      if (sql.includes("from public.personal_memory")) return { rows: diaryRows };
      if (sql.includes("from public.record_notes")) return { rows: noteRows };
      if (sql.startsWith("update")) {
        updates.push([sql.split(" ")[1], ...params]);
        return { rows: [] };
      }
      throw new Error(`unexpected query ${sql}`);
    },
  };
}

describe("planReindex", () => {
  it("sends what has no copy or was never marked sent, in noting order, and removes copies with no version", () => {
    const versions = [
      { table: "personal_memory" as const, row: diary(3, "failed") },
      { table: "personal_memory" as const, row: diary(1) },
      { table: "personal_memory" as const, row: diary(2) },
      { table: "record_notes" as const, row: note(4) },
    ];
    const listed = new Map([
      [DIARY, [{ documentId: id(1), entryId: id(1) }, { documentId: id(3), entryId: id(3) }, { documentId: "gone", entryId: id(99) }]],
      [SHARED, [{ documentId: "stray", entryId: null }]],
    ]);
    const plans = planReindex(versions, listed);
    const byNs = new Map(plans.map((p) => [p.namespace, p]));
    expect(byNs.get(DIARY)!.toSend.map((v) => v.row.id)).toEqual([id(2), id(3)]);
    expect(byNs.get(DIARY)!.toRemove).toEqual(["gone"]);
    expect(byNs.get(DIARY)!.inStep).toBe(1);
    expect(byNs.get(SHARED)!.toSend.map((v) => v.row.id)).toEqual([id(4)]);
    expect(byNs.get(SHARED)!.toRemove).toEqual(["stray"]);
  });

  it("empties a namespace whose versions are all gone", () => {
    const plans = planReindex([], new Map([[DIARY, [{ documentId: id(1), entryId: id(1) }]]]));
    expect(plans).toEqual([{ namespace: DIARY, toSend: [], toRemove: [id(1)], inStep: 0 }]);
  });
});

describe("runReindex", () => {
  it("brings the copy in step with the rows and marks what it sent", async () => {
    const copy = createStandInCopy();
    const sentAlready = diary(1);
    await copy.send(DIARY, documentFor("personal_memory", sentAlready));
    await copy.send(DIARY, { id: "orphan", content: "x", date: "2026-10-01", metadata: { entry_id: id(50) }, context: "" });
    const db = fakeDb([sentAlready, diary(2, "waiting")], [note(3, "failed")]);
    const lines: string[] = [];
    const total = await runReindex({ db, copy, log: (l: string) => lines.push(l) });

    expect(total).toMatchObject({ versions: 3, inStep: 1, sent: 2, removed: 1, failed: 0 });
    expect((await copy.listDocuments(DIARY))!.map((d) => d.entryId).sort()).toEqual([id(1), id(2)]);
    expect((await copy.listDocuments(namespaceFor("record_notes", note(3))))!.map((d) => d.entryId)).toEqual([id(3)]);
    // Namespace by namespace (the shared file sorts before the diaries).
    expect(db.updates).toEqual([
      ["public.record_notes", id(3), "sent", id(3)],
      ["public.personal_memory", id(2), "sent", id(2)],
    ]);
    expect(lines.at(-1)).toBe("3 versions, 1 already in step; sent 2, removed 1");

    // A second run finds nothing to do.
    const again = await runReindex({ db: fakeDb([sentAlready, diary(2)], [note(3)]), copy, log: () => {} });
    expect(again).toMatchObject({ sent: 0, removed: 0, inStep: 3 });
  });

  it("replaces the copy of a version sent before whose later send failed, instead of adding to it", async () => {
    const copy = createStandInCopy();
    const first = diary(1);
    await copy.send(DIARY, documentFor("personal_memory", first));
    const closed = { ...diary(1, "failed"), until_on: "2026-11-01", copy_document_id: id(1) };
    await runReindex({ db: fakeDb([closed], []), copy, log: () => {} });
    expect(copy.namespaces.get(DIARY)!.get(id(1))!.content).toBe(documentFor("personal_memory", closed).content);
  });

  it("only counts on a dry run", async () => {
    const copy = createStandInCopy();
    const db = fakeDb([diary(1, "waiting")], []);
    const total = await runReindex({ db, copy, schoolId: SCHOOL, dryRun: true, log: () => {} });
    expect(total).toMatchObject({ sent: 1, removed: 0 });
    expect(copy.sent).toEqual([]);
    expect(db.updates).toEqual([]);
  });

  it("leaves the onboarding's namespace alone, though it shares the school's prefix", async () => {
    const copy = createStandInCopy();
    const ONBOARDING = onboardingNamespace(SCHOOL);
    expect(ONBOARDING.startsWith(schoolPrefix(SCHOOL))).toBe(true);
    // An answer copied from the case file names its own row, which no diary or
    // note matches, and a document can name none at all.
    await copy.send(ONBOARDING, { id: "answer-1", content: "Mrs Sharma says", date: "2026-11-21", metadata: { entry_id: id(70) }, context: "" });
    await copy.send(ONBOARDING, { id: "finding-1", content: "The handbook says", date: "2026-11-21", metadata: {}, context: "" });
    await copy.send(DIARY, { id: "orphan", content: "x", date: "2026-10-01", metadata: { entry_id: id(50) }, context: "" });

    const counted = await runReindex({ db: fakeDb([], []), copy, schoolId: SCHOOL, dryRun: true, log: () => {} });
    expect(counted).toMatchObject({ removed: 1 });

    const total = await runReindex({ db: fakeDb([], []), copy, log: () => {} });
    expect(total).toMatchObject({ removed: 1, failed: 0 });
    expect((await copy.listDocuments(ONBOARDING))!.map((d) => d.documentId).sort()).toEqual(["answer-1", "finding-1"]);
    expect(await copy.listDocuments(DIARY)).toEqual([]);
  });

  it("finds a school's spaces when code passes its id in capitals", async () => {
    const school = "0000000a-0000-4000-8000-00000000000b";
    const copy = createStandInCopy();
    await copy.send(`school-${school}-staff-${USER}`, { id: "orphan", content: "x", date: "2026-10-01", metadata: { entry_id: id(50) }, context: "" });
    const counted = await runReindex({ db: fakeDb([], []), copy, schoolId: school.toUpperCase(), dryRun: true, log: () => {} });
    expect(counted).toMatchObject({ removed: 1 });
  });

  it("marks a failed send failed, and skips a school whose copy cannot be listed", async () => {
    const copy = createStandInCopy();
    copy.failing = true;
    const total = await runReindex({ db: fakeDb([diary(1, "waiting")], []), copy, log: () => {} });
    expect(total).toMatchObject({ unreadable: 1, sent: 0 });
  });
});

describe("parseArgs", () => {
  it("takes a school and a dry run, and refuses anything else", () => {
    expect(parseArgs(["--school", SCHOOL, "--dry-run"])).toEqual({ schoolId: SCHOOL, dryRun: true });
    expect(() => parseArgs(["--school", "sunrise"])).toThrow(/school's id/);
    // 36 hex digits and hyphens are not enough: the hyphens must fall where an id's do.
    expect(() => parseArgs(["--school", "00000000000040008000-0000-0000000001"])).toThrow(/school's id/);
    expect(() => parseArgs(["--everything"])).toThrow(/unknown option/);
  });

  it("writes an id typed in capitals in small letters, as every space is named", () => {
    const typed = "0000000A-0000-4000-8000-00000000000B";
    expect(parseArgs(["--school", typed])).toEqual({ schoolId: typed.toLowerCase(), dryRun: false });
  });
});
