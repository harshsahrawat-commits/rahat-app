import { describe, expect, it, vi } from "vitest";
import type { ServerSupabase } from "../tools/context";
import { blockFingerprint, documentBlocks } from "@/lib/documents/editor/blocks";
import { createFileChange, createSummary, editSummary, editTextChange, firstWords, type CreateFile, type EditText } from "./documents";
import { createFileRuntime, EDIT_REFUSED, editTextRuntime, REAL, type CreateFileActions, type EditTextActions } from "./documents-run";
import { createMockSupabase } from "@/lib/test-utils/supabase-mock";
import type { Deck } from "@/lib/slides/model";
import { deckFromOutline } from "@/lib/slides/rahat";
import { sheetFromRows } from "@/lib/sheets/rahat";

// The real actions sit behind the secret key's server-only module; the tests hand theirs in.
vi.mock("server-only", () => ({}));

const DOC = "dddddddd-0000-4000-8000-0000000000d1";
const TEMPLATE = "aaaaaaaa-0000-4000-8000-0000000000a1";
const CARD = "cccccccc-0000-4000-8000-0000000000c1";
const db = {} as ServerSupabase;
const ctx = { slug: "dev-school", db, cardId: CARD };

const PTM: CreateFile = {
  title: "PTM circular, 14 November",
  templateId: null,
  templateTitle: null,
  words: "[The school's letterhead]\n\n## Parent-teacher meeting\n\nDear parents,\n\nThe meeting is on **14 November** at 10 am.",
};

describe("a document Rahat makes, on its card", () => {
  it("reads its name, what it starts from, its first words and where it goes", () => {
    expect(createFileChange.lines(PTM)).toEqual([
      "PTM circular, 14 November",
      "On a blank page",
      "Starts: Parent-teacher meeting",
      "In My documents, where only you can open it until you share it",
    ]);
    expect(createFileChange.lines({ ...PTM, templateId: TEMPLATE, templateTitle: "Circular", words: null })).toEqual([
      "PTM circular, 14 November",
      'From the template "Circular"',
      "In My documents, where only you can open it until you share it",
    ]);
  });

  it("takes the first words as plain words, past the letterhead, a page break and a table's rule line", () => {
    expect(firstWords("[Page break]\n\n| --- | --- |\n\n- **Bring** the *diary*")).toBe("Bring the diary");
    expect(firstWords("<u>Note</u>: fees are due")).toBe("Note: fees are due");
    expect(firstWords("x".repeat(200))).toHaveLength(120);
    expect(firstWords("\n\n")).toBe("");
  });

  it("keeps its line for What Rahat did for you short, on one line", () => {
    expect(createSummary({ title: "PTM  circular\n14 November" })).toBe("Made a document in My documents: PTM circular 14 November");
    expect(createSummary({ title: "x".repeat(400) }).length).toBeLessThanOrEqual(300);
  });

  it("refuses a card with no name, or a template that is not an id", () => {
    expect(createFileChange.schema.safeParse({ ...PTM, title: "  " }).success).toBe(false);
    expect(createFileChange.schema.safeParse({ ...PTM, templateId: "Circular" }).success).toBe(false);
    expect(createFileChange.schema.safeParse(PTM).success).toBe(true);
  });
});

function actions(over: Partial<CreateFileActions> = {}) {
  return {
    make: vi.fn(async () => ({ ok: true as const, value: DOC })),
    makeSheet: vi.fn(async () => ({ ok: true as const, value: DOC })),
    makeDeck: vi.fn(async () => ({ ok: true as const, value: DOC })),
    remove: vi.fn(async () => ({ ok: true as const })),
    read: vi.fn(async () => ({ title: "PTM circular, 14 November", versionNo: 1, deletedAt: null, editing: false, shared: false })),
    ...over,
  } as unknown as CreateFileActions & { make: ReturnType<typeof vi.fn>; makeSheet: ReturnType<typeof vi.fn>; makeDeck: ReturnType<typeof vi.fn>; remove: ReturnType<typeof vi.fn>; read: ReturnType<typeof vi.fn> };
}

describe("making the document", () => {
  it("makes exactly the card's document, its words as the editor's blocks, and tells Rahat its id with a button to it", async () => {
    const a = actions();
    const done = await createFileRuntime(a).carryOut({ ...PTM, title: "PTM  circular, 14 November " }, ctx);
    expect(a.make).toHaveBeenCalledTimes(1);
    const [slug, input] = a.make.mock.calls[0]!;
    expect(slug).toBe("dev-school");
    expect(input.title).toBe("PTM circular, 14 November");
    expect(input.templateId).toBeNull();
    expect(input.body.type).toBe("doc");
    expect(input.body.content.map((b: { type: string }) => b.type)).toEqual(["letterhead", "heading", "paragraph", "paragraph"]);
    expect(done).toEqual({
      ok: true,
      summary: "Made a document in My documents: PTM circular, 14 November",
      before: null,
      after: { documentId: DOC, title: "PTM circular, 14 November", versionNo: 1 },
      undoWith: { documentId: DOC },
      told: { documentId: DOC, title: "PTM circular, 14 November", where: "In the person's My documents, shared with nobody." },
      link: { href: `/dev-school/workspace/${DOC}`, title: "Open PTM circular, 14 November" },
    });
  });

  it("makes a blank page or the template alone when there are no words", async () => {
    const a = actions();
    await createFileRuntime(a).carryOut({ ...PTM, templateId: TEMPLATE, templateTitle: "Circular", words: "  \n" }, ctx);
    expect(a.make.mock.calls[0]![1]).toEqual({ title: "PTM circular, 14 November", templateId: TEMPLATE, body: null });
  });

  it("says why when nothing was made, and makes nothing of a card that is not right", async () => {
    const refused = actions({ make: vi.fn(async () => ({ ok: false as const, error: "That template is not there any more." })) });
    expect(await createFileRuntime(refused).carryOut(PTM, ctx)).toEqual({ ok: false, reason: "refused", words: "That template is not there any more." });
    const a = actions();
    expect(await createFileRuntime(a).carryOut({ ...PTM, title: "" }, ctx)).toMatchObject({ ok: false, reason: "not_valid" });
    expect(a.make).not.toHaveBeenCalled();
  });
});

const MARKS = sheetFromRows(
  [
    { name: "Marks", rows: [["Name", "UT1", "UT2"], ["Aarav Test", "18", "15"], ["Diya Test", "20", "19"]], headings: true },
    { name: "Grades", rows: [], headings: false },
  ],
  [{ tab: "Marks", type: "column", cells: "A1:C3", title: null }],
);
if (!MARKS.ok) throw new Error(MARKS.why);
const SHEET_CARD: CreateFile = { kind: "sheet", title: "Unit Test 2, 4-A", templateId: null, templateTitle: null, words: null, sheet: MARKS.sheet };

describe("a sheet Rahat makes", () => {
  it("reads its name, its tabs, how it starts and its charts on the card", () => {
    expect(createFileChange.lines(SHEET_CARD)).toEqual([
      "Unit Test 2, 4-A",
      "A sheet with 2 tabs: Marks, Grades",
      "Starts: Name, UT1, UT2",
      "With a chart drawn from its cells",
      "In My documents, where only you can open it until you share it",
    ]);
    const empty = sheetFromRows([]);
    expect(createFileChange.lines({ ...SHEET_CARD, sheet: empty.ok ? empty.sheet : MARKS.sheet })).toEqual([
      "Unit Test 2, 4-A",
      "A sheet with one tab, Sheet 1",
      "Empty, ready for you to type in",
      "In My documents, where only you can open it until you share it",
    ]);
    expect(createSummary({ title: "Unit Test 2, 4-A", kind: "sheet" })).toBe("Made a sheet in My documents: Unit Test 2, 4-A");
  });

  it("keeps a sheet's cells and a document's words apart on the card", () => {
    expect(createFileChange.schema.safeParse(SHEET_CARD).success).toBe(true);
    expect(createFileChange.schema.safeParse({ ...SHEET_CARD, sheet: undefined }).success).toBe(false);
    expect(createFileChange.schema.safeParse({ ...SHEET_CARD, words: "Hello" }).success).toBe(false);
    expect(createFileChange.schema.safeParse({ ...SHEET_CARD, templateId: TEMPLATE }).success).toBe(false);
    expect(createFileChange.schema.safeParse({ ...SHEET_CARD, sheet: { type: "sheet", version: 1, tabs: [] } }).success).toBe(false);
    expect(createFileChange.schema.safeParse({ ...PTM, sheet: MARKS.sheet }).success).toBe(false);
    expect(createFileChange.schema.safeParse({ ...PTM, kind: "document" }).success).toBe(true);
  });

  it("makes exactly the card's sheet, and tells Rahat its id with a button to it", async () => {
    const a = actions();
    const done = await createFileRuntime(a).carryOut(SHEET_CARD, ctx);
    expect(a.make).not.toHaveBeenCalled();
    expect(a.makeSheet).toHaveBeenCalledWith("dev-school", { title: "Unit Test 2, 4-A", body: MARKS.sheet });
    expect(done).toMatchObject({
      ok: true,
      summary: "Made a sheet in My documents: Unit Test 2, 4-A",
      after: { documentId: DOC, title: "Unit Test 2, 4-A", versionNo: 1 },
      undoWith: { documentId: DOC },
      told: { documentId: DOC, title: "Unit Test 2, 4-A", kind: "Rahat sheet" },
      link: { href: `/dev-school/workspace/${DOC}`, title: "Open Unit Test 2, 4-A" },
    });
  });
});

describe("a presentation Rahat made", () => {
  const outline = { subtitle: null, points: null, points2: null, table: null, chart: null, notes: null };
  const made = deckFromOutline("school", [
    { ...outline, layout: "title", title: "Parent-teacher meeting" },
    { ...outline, layout: "title-points", title: "This term", points: ["Unit Test 2 results are in"] },
  ]);
  const DECK = (made as { ok: true; deck: Deck }).deck;
  const DECK_CARD = { kind: "slides" as const, title: "PTM, Class 4-A", templateId: null, templateTitle: null, words: null, deck: DECK };

  it("reads on its card how many slides, how it starts and its look", () => {
    expect(createFileChange.lines(DECK_CARD)).toEqual(["PTM, Class 4-A", "2 slides", "Starts: Parent-teacher meeting", "Look: The school's own", "In My documents, where only you can open it until you share it"]);
    expect(createFileChange.lines({ ...DECK_CARD, deck: { ...DECK, theme: "night", slides: [DECK.slides[1]!] } }).slice(1, 4)).toEqual(["One slide, Title and points", "Starts: This term", "Look: Night"]);
    expect(createSummary({ title: "PTM, Class 4-A", kind: "slides" })).toBe("Made a presentation in My documents: PTM, Class 4-A");
  });

  it("keeps a presentation's slides apart from a document's words and a sheet's cells on the card", () => {
    expect(createFileChange.schema.safeParse(DECK_CARD).success).toBe(true);
    expect(createFileChange.schema.safeParse({ ...DECK_CARD, deck: undefined }).success).toBe(false);
    expect(createFileChange.schema.safeParse({ ...DECK_CARD, words: "Hello" }).success).toBe(false);
    expect(createFileChange.schema.safeParse({ ...DECK_CARD, sheet: MARKS.sheet }).success).toBe(false);
    expect(createFileChange.schema.safeParse({ ...DECK_CARD, deck: { type: "slides", version: 1, theme: "school", slides: [] } }).success).toBe(false);
    expect(createFileChange.schema.safeParse({ ...PTM, deck: DECK }).success).toBe(false);
    expect(createFileChange.schema.safeParse({ ...SHEET_CARD, deck: DECK }).success).toBe(false);
  });

  it("makes exactly the card's presentation, and tells Rahat its id with a button to it", async () => {
    const a = actions();
    const done = await createFileRuntime(a).carryOut(DECK_CARD, ctx);
    expect(a.make).not.toHaveBeenCalled();
    expect(a.makeSheet).not.toHaveBeenCalled();
    expect(a.makeDeck).toHaveBeenCalledWith("dev-school", { title: "PTM, Class 4-A", body: DECK });
    expect(done).toMatchObject({
      ok: true,
      summary: "Made a presentation in My documents: PTM, Class 4-A",
      told: { documentId: DOC, title: "PTM, Class 4-A", kind: "Rahat presentation" },
      link: { href: `/dev-school/workspace/${DOC}`, title: "Open PTM, Class 4-A" },
    });
  });
});

describe("Undo of a document Rahat made", () => {
  const change = { after: { documentId: DOC, title: "PTM circular, 14 November", versionNo: 1 }, undoWith: { documentId: DOC } };

  it("puts it in the Deleted list while nobody touched it", async () => {
    const a = actions();
    expect(await createFileRuntime(a).undo(change, ctx)).toEqual({ ok: true, outcome: "undone" });
    expect(a.read).toHaveBeenCalledWith(db, DOC);
    expect(a.remove).toHaveBeenCalledWith("dev-school", { documentId: DOC });
  });

  it("leaves it as it is once saved again, open for editing, shared, renamed, deleted or out of reach", async () => {
    const now = { title: "PTM circular, 14 November", versionNo: 1, deletedAt: null, editing: false, shared: false };
    for (const since of [
      { ...now, versionNo: 2 },
      { ...now, editing: true },
      { ...now, shared: true },
      { ...now, title: "PTM circular (final)" },
      { ...now, deletedAt: "2026-11-09T10:00:00Z" },
      null,
    ]) {
      const a = actions({ read: vi.fn(async () => since) });
      expect(await createFileRuntime(a).undo(change, ctx)).toEqual({ ok: true, outcome: "changed_since" });
      expect(a.remove).not.toHaveBeenCalled();
    }
  });

  it("says why when the Workspace refused, and when there is nothing to undo", async () => {
    const a = actions({ remove: vi.fn(async () => ({ ok: false as const, error: "Rahat couldn't do that just now." })) });
    expect(await createFileRuntime(a).undo(change, ctx)).toEqual({ ok: false, words: "Rahat couldn't do that just now." });
    expect(await createFileRuntime(actions()).undo({ after: null, undoWith: null }, ctx)).toMatchObject({ ok: false });
  });
});

const para = (id: string, words: string) => ({ type: "paragraph", attrs: { id, textAlign: null }, content: [{ type: "text", text: words }] });
const P1 = para("p1", "Dear parents,");
const P2 = para("p2", "The meeting is on 14 November at 10 am.");
const BODY = { type: "doc", content: [P1, P2] };
const CHANGE: EditText = {
  documentId: DOC,
  title: "PTM circular",
  operation: "replace",
  target: "p2",
  targetWords: "The meeting is on 14 November at 10 am.",
  words: "The meeting is on 14 November at **11 am**.",
  fingerprint: blockFingerprint(P2),
};

describe("a change to the document on screen, on its card", () => {
  it("reads which document, where and the new words", () => {
    expect(editTextChange.lines(CHANGE)).toEqual([
      "PTM circular",
      'In place of "The meeting is on 14 November at 10 am."',
      "New words: The meeting is on 14 November at 11 am.",
      "Saved as a new version, on your page at once; the page's Undo takes it back too",
    ]);
    expect(editTextChange.lines({ ...CHANGE, words: "" })[1]).toBe('Takes out "The meeting is on 14 November at 10 am."');
    expect(editTextChange.lines({ ...CHANGE, operation: "insert_after", target: "p1", targetWords: "Dear parents," })[1]).toBe('After "Dear parents,"');
    expect(editTextChange.lines({ ...CHANGE, operation: "append", target: null, targetWords: null })[1]).toBe("At the end of the document");
    expect(editSummary({ title: "PTM circular" })).toBe("Changed the words of PTM circular");
  });
});

function edits(over: Partial<EditTextActions> = {}) {
  return {
    open: vi.fn(async () => ({ versionNo: 4, body: BODY, kind: "document", deletedAt: null, editing: true })),
    version: vi.fn(async () => BODY),
    save: vi.fn(async () => ({ ok: true as const, value: 5 })),
    ...over,
  } as unknown as EditTextActions & { open: ReturnType<typeof vi.fn>; version: ReturnType<typeof vi.fn>; save: ReturnType<typeof vi.fn> };
}

describe("making the change", () => {
  it("makes it to the newest version and saves it as the next one under the person's lock, telling Rahat the new blocks", async () => {
    const a = edits();
    const done = await editTextRuntime(a).carryOut(CHANGE, ctx);
    expect(a.open).toHaveBeenCalledWith(db, DOC);
    const [slug, input] = a.save.mock.calls[0]!;
    expect(slug).toBe("dev-school");
    expect(input).toMatchObject({ documentId: DOC, seenVersion: 4, name: null });
    const saved = documentBlocks(input.body);
    expect(saved.map((b) => b.text)).toEqual(["Dear parents,", "The meeting is on 14 November at **11 am**."]);
    expect(saved[0]!.ref).toBe("p1");
    expect(done).toMatchObject({
      ok: true,
      summary: "Changed the words of PTM circular",
      before: { versionNo: 4 },
      after: { documentId: DOC, versionNo: 5 },
      undoWith: { documentId: DOC, restore: 4, made: 5 },
      told: { documentId: DOC, versionNo: 5, changed: "p2", made: [{ ref: saved[1]!.ref, fingerprint: saved[1]!.fingerprint }] },
    });
  });

  it("changes nothing when the person stopped editing, the block changed since, or the save was refused", async () => {
    const notEditing = edits({ open: vi.fn(async () => ({ versionNo: 4, body: BODY, kind: "document", deletedAt: null, editing: false })) });
    expect(await editTextRuntime(notEditing).carryOut(CHANGE, ctx)).toEqual({ ok: false, reason: "not_editing", words: EDIT_REFUSED.not_editing });
    expect(notEditing.save).not.toHaveBeenCalled();
    const typed = edits({ open: vi.fn(async () => ({ versionNo: 5, body: { type: "doc", content: [P1, para("p2", "The meeting is on 14 November at 9 am.")] }, kind: "document", deletedAt: null, editing: true })) });
    expect(await editTextRuntime(typed).carryOut(CHANGE, ctx)).toEqual({ ok: false, reason: "changed", words: EDIT_REFUSED.changed });
    expect(typed.save).not.toHaveBeenCalled();
    const gone = edits({ open: vi.fn(async () => null) });
    expect(await editTextRuntime(gone).carryOut(CHANGE, ctx)).toEqual({ ok: false, reason: "gone", words: EDIT_REFUSED.gone });
    const stale = edits({ save: vi.fn(async () => ({ ok: false as const, error: "Someone saved this document after you opened it.", reason: "stale" as const })) });
    expect(await editTextRuntime(stale).carryOut(CHANGE, ctx)).toEqual({ ok: false, reason: "stale", words: "Someone saved this document after you opened it." });
  });
});

describe("Undo of a change", () => {
  const change = { after: { documentId: DOC, versionNo: 5 }, undoWith: { documentId: DOC, restore: 4, made: 5 } };

  it("saves the words as they were as a newer version, while Rahat's is still the newest and the person edits", async () => {
    const a = edits({ open: vi.fn(async () => ({ versionNo: 5, body: {}, kind: "document", deletedAt: null, editing: true })) });
    expect(await editTextRuntime(a).undo(change, ctx)).toEqual({ ok: true, outcome: "undone" });
    expect(a.version).toHaveBeenCalledWith(db, DOC, 4);
    expect(a.save).toHaveBeenCalledWith("dev-school", { documentId: DOC, seenVersion: 5, body: BODY, name: null });
  });

  it("leaves it once saved again since, and asks for Edit when the person is not editing", async () => {
    const since = edits({ open: vi.fn(async () => ({ versionNo: 6, body: {}, kind: "document", deletedAt: null, editing: true })) });
    expect(await editTextRuntime(since).undo(change, ctx)).toEqual({ ok: true, outcome: "changed_since" });
    expect(since.save).not.toHaveBeenCalled();
    const closed = edits({ open: vi.fn(async () => ({ versionNo: 5, body: {}, kind: "document", deletedAt: null, editing: false })) });
    expect(await editTextRuntime(closed).undo(change, ctx)).toMatchObject({ ok: false, words: expect.stringMatching(/Press Edit/) });
    const raced = edits({
      open: vi.fn(async () => ({ versionNo: 5, body: {}, kind: "document", deletedAt: null, editing: true })),
      save: vi.fn(async () => ({ ok: false as const, error: "Someone saved.", reason: "stale" as const })),
    });
    expect(await editTextRuntime(raced).undo(change, ctx)).toEqual({ ok: true, outcome: "changed_since" });
    expect(await editTextRuntime(edits()).undo({ after: null, undoWith: null }, ctx)).toMatchObject({ ok: false });
  });
});

describe("whether a file counts as shared, before a card deletes it", () => {
  const file = { title: "3-A reading list", owner_id: "rao", version_no: 2, deleted_at: null, locked_until: null };
  it("does not count Mr Rao's own share row on a file that passed to him from a colleague who left as a share", async () => {
    const own = createMockSupabase({ user: { id: "rao" }, responses: { "workspace_documents.select": { data: file }, "document_shares.select": { data: [{ user_id: "rao" }] } } });
    expect(await REAL.read(own as never, DOC)).toEqual(expect.objectContaining({ shared: false }));
  });
  it("counts a share with a colleague as a share", async () => {
    const other = createMockSupabase({
      user: { id: "rao" },
      responses: { "workspace_documents.select": { data: file }, "document_shares.select": { data: [{ user_id: "rao" }, { user_id: "iyer" }] } },
    });
    expect(await REAL.read(other as never, DOC)).toEqual(expect.objectContaining({ shared: true }));
  });
});
