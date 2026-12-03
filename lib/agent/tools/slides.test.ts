import { describe, expect, it, vi } from "vitest";
import type { DocumentView } from "@/lib/documents/reads";
import { ptmDeck } from "@/lib/slides/fixtures";
import { checkDeck, type Deck } from "@/lib/slides/model";
import { slideFingerprint } from "@/lib/slides/rahat";
import type { ServerSupabase, StaffToolContext } from "./context";
import type { DocumentReads } from "./documents";
import { slidesTools } from "./slides";

vi.mock("server-only", () => ({}));

/**
 * Rahat's changes to the presentation open on screen (edit_slides): only
 * that presentation, only while the person edits it, a slide changed only
 * while it holds what Rahat read, made at once with Undo, every slide on the
 * card named by its id. The card's server half is tested in
 * ../changes/slides.test.ts, the deck's own changing in
 * lib/slides/rahat.test.ts.
 */

const DECK_ID = "dddddddd-0000-4000-8000-0000000000f1";
const SHEET_ID = "dddddddd-0000-4000-8000-0000000000f2";
const UPLOAD_ID = "dddddddd-0000-4000-8000-0000000000f3";

const ctx = (place: string | null): StaffToolContext => ({
  db: {} as ServerSupabase,
  userId: "user-sharma",
  schoolId: "school-dev",
  slug: "dev-school",
  today: "2026-11-12",
  sections: async () => [],
  who: { admin: false, codes: [] },
  place,
});

// As the Workspace saves it, and as read_file reads it.
const DECK = (checkDeck(ptmDeck()) as { ok: true; deck: Deck }).deck;
const fp = (id: string) => slideFingerprint(DECK.slides.find((s) => s.id === id)!);

function view(id: string, o: Partial<DocumentView> = {}): DocumentView {
  return {
    id,
    schoolId: "school-dev",
    title: "PTM, Class 4-A",
    kind: "slides",
    isTemplate: false,
    ownerId: "user-sharma",
    ownerName: "You",
    access: "own",
    versionNo: 7,
    body: DECK as unknown as DocumentView["body"],
    savedAt: "2026-11-12T04:30:00Z",
    savedByName: "You",
    lock: { byMe: true, name: "You", until: "2026-11-12T04:32:00Z" },
    deletedAt: null,
    file: null,
    layoutId: null,
    studentId: null,
    staffId: null,
    shares: [],
    comments: [],
    ...o,
  };
}

function reads(over: Partial<DocumentView> = {}) {
  const views: Record<string, DocumentView> = {
    [DECK_ID]: view(DECK_ID, over),
    [SHEET_ID]: view(SHEET_ID, { kind: "sheet", title: "Marks", body: { type: "sheet", version: 1, tabs: [{ id: "t1", name: "Sheet 1", rows: 10, cols: 5, cells: {} }] } }),
    [UPLOAD_ID]: view(UPLOAD_ID, { kind: "upload", body: null, file: { id: "f", name: "ptm.pptx", contentType: "application/vnd.openxmlformats-officedocument.presentationml.presentation", sizeBytes: 9000 } }),
  };
  return {
    now: () => new Date("2026-11-12T05:00:00Z"),
    workspace: vi.fn(async () => ({ mine: [], shared: [], deleted: [] })),
    document: vi.fn(async (_ctx: StaffToolContext, id: string) => views[id] ?? null),
    upload: vi.fn(async () => ({ ok: false as const, why: "gone" as const })),
  } satisfies DocumentReads;
}

const editSlides = (r = reads(), id: string | null = DECK_ID) => slidesTools(ctx(id ? `/dev-school/workspace/${id}` : "/dev-school/home"), r).find((t) => t.name === "edit_slides")!;

const parts = { layout: null, title: null, subtitle: null, points: null, points2: null, table: null, chart: null, notes: null };

describe("edit_slides", () => {
  it("changes the presentation open on screen, while the person edits it, at once with Undo, every slide named by its id", async () => {
    const done = await editSlides().run(
      {
        changes: [
          { ...parts, action: "add", slide: null, fingerprint: null, after: "#2", layout: "title-points", title: "Annual Day timings", points: ["Dance at 10 am"] },
          { ...parts, action: "change", slide: "#3", fingerprint: fp("steps"), after: null, title: "Today, in order" },
          { ...parts, action: "move", slide: "marks", fingerprint: null, after: "#1" },
          { ...parts, action: "hide", slide: "#9", fingerprint: null, after: null },
        ],
      },
      undefined,
    );
    expect(done.output).toEqual({ waiting: expect.any(String) });
    expect(done.line).toBe("Slides to change");
    expect(done.card).toMatchObject({ tool: "edit_slides", title: "Change the slides", cannotUndo: false, setAtOnce: true });
    const proposal = done.card!.proposal as { documentId: string; title: string; changes: { action: string; slide: string | null; after: string | null }[]; labels: string[] };
    expect(proposal.documentId).toBe(DECK_ID);
    expect(proposal.title).toBe("PTM, Class 4-A");
    expect(proposal.changes.map((c) => [c.action, c.slide, c.after])).toEqual([
      ["add", null, "term"],
      ["change", "steps", null],
      ["move", "marks", "cover"],
      ["hide", "end", null],
    ]);
    expect(proposal.labels).toEqual(["Annual Day timings", "Slide 3, Today, step by step", "Slide 5, Unit Test 2, out of 25", "Slide 9, Questions?"]);
  });

  it("never writes over a slide the person changed since Rahat read it, and says to read again", async () => {
    const typed = { ...DECK, slides: DECK.slides.map((s) => (s.id === "steps" ? { ...s, notes: "Typed by the person." } : s)) };
    const done = await editSlides(reads({ body: typed as unknown as DocumentView["body"] })).run({ changes: [{ ...parts, action: "change", slide: "steps", fingerprint: fp("steps"), after: null, title: "New" }] }, undefined);
    expect(done.card).toBeUndefined();
    expect(done.line).toBe("A slide changed since");
    expect((done.output as { notProposed: string }).notProposed).toBe(
      "The slide of change 1 changed after you read it: the person may have typed on it. Read the presentation again with read_file, then make the change.",
    );
  });

  it("says which change can't be made, and makes none of them", async () => {
    const r = editSlides();
    const noFingerprint = await r.run({ changes: [{ ...parts, action: "hide", slide: "end", fingerprint: null, after: null }, { ...parts, action: "delete", slide: "term", fingerprint: null, after: null }] }, undefined);
    expect((noFingerprint.output as { notProposed: string }).notProposed).toBe("Change 2 changes or deletes a slide: give its fingerprint from read_file.");
    const nowhere = await r.run({ changes: [{ ...parts, action: "move", slide: "#20", fingerprint: null, after: null }] }, undefined);
    expect((nowhere.output as { notProposed: string }).notProposed).toMatch(/^Change 1 names a slide that is not in the presentation/);
    const noLayout = await r.run({ changes: [{ ...parts, action: "add", slide: null, fingerprint: null, after: null }] }, undefined);
    expect((noLayout.output as { notProposed: string }).notProposed).toBe("Change 1 adds a slide: give its layout.");
    for (const done of [noFingerprint, nowhere, noLayout]) expect(done.card).toBeUndefined();
  });

  it("changes only a Rahat presentation open on screen that the person is editing themselves", async () => {
    const changes = [{ ...parts, action: "hide", slide: "end", fingerprint: null, after: null }];
    const elsewhere = await editSlides(reads(), null).run({ changes }, undefined);
    expect((elsewhere.output as { notProposed: string }).notProposed).toMatch(/only the presentation open on the person's screen/);
    const sheet = await editSlides(reads(), SHEET_ID).run({ changes }, undefined);
    expect((sheet.output as { notProposed: string }).notProposed).toMatch(/is a sheet, not a presentation: change its cells with edit_cells/);
    const upload = await editSlides(reads(), UPLOAD_ID).run({ changes }, undefined);
    expect((upload.output as { notProposed: string }).notProposed).toMatch(/uploaded file is not changed/);
    const viewOnly = await editSlides(reads({ access: "view" })).run({ changes }, undefined);
    expect((viewOnly.output as { notProposed: string }).notProposed).toMatch(/only read this presentation/);
    const colleague = await editSlides(reads({ lock: { byMe: false, name: "Ritu Sharma", until: "2026-11-12T04:32:00Z" } })).run({ changes }, undefined);
    expect((colleague.output as { notProposed: string }).notProposed).toBe("Ritu Sharma is editing it now, so it is not changed.");
    const notEditing = await editSlides(reads({ lock: null })).run({ changes }, undefined);
    expect((notEditing.output as { notProposed: string }).notProposed).toMatch(/press Edit/);
    const deleted = await editSlides(reads({ deletedAt: "2026-11-12T04:00:00Z" })).run({ changes }, undefined);
    expect((deleted.output as { notProposed: string }).notProposed).toMatch(/cannot open the presentation/);
    for (const done of [elsewhere, sheet, upload, viewOnly, colleague, notEditing, deleted]) expect(done.card).toBeUndefined();
  });
});
