import { describe, expect, it, vi } from "vitest";
import { ptmDeck } from "@/lib/slides/fixtures";
import { checkDeck, type Deck } from "@/lib/slides/model";
import { slideFingerprint } from "@/lib/slides/rahat";
import { slideTitle } from "@/lib/slides/text";
import type { ServerSupabase } from "../tools/context";
import type { EditTextActions } from "./documents-run";
import { editSlidesChange, slidesSummary, type EditSlides } from "./slides";
import { editSlidesRuntime, SLIDES_REFUSED } from "./slides-run";

// The real actions sit behind the secret key's server-only module; the tests hand theirs in.
vi.mock("server-only", () => ({}));

/**
 * A change Rahat makes to the presentation on screen (edit_slides), on its
 * card and carried out: made to the newest version under the person's lock,
 * all or none, a slide changed only while it holds what Rahat read, and
 * Undo. The tool's half is tested in ../tools/slides.test.ts, the deck's own
 * changing in lib/slides/rahat.test.ts.
 */

const DOC = "dddddddd-0000-4000-8000-0000000000f1";
const db = {} as ServerSupabase;
const ctx = { slug: "dev-school", db, cardId: "cccccccc-0000-4000-8000-0000000000c2" };
// As the Workspace saves it: every text box's words as the slide editor's schema writes them.
const DECK = (checkDeck(ptmDeck()) as { ok: true; deck: Deck }).deck;
const fp = (id: string) => slideFingerprint(DECK.slides.find((s) => s.id === id)!);

const parts = { layout: null, title: null, subtitle: null, points: null, points2: null, table: null, chart: null, notes: null };

const CHANGE: EditSlides = {
  documentId: DOC,
  title: "PTM, Class 4-A",
  changes: [
    { ...parts, action: "add", slide: null, fingerprint: null, after: "term", layout: "title-points", title: "Annual Day timings", points: ["Dance at 10 am", "Song at 11 am"] },
    { ...parts, action: "change", slide: "steps", fingerprint: fp("steps"), after: null, title: "Today, in order" },
    { ...parts, action: "hide", slide: "end", fingerprint: null, after: null },
    { ...parts, action: "move", slide: "marks", fingerprint: null, after: "start" },
    { ...parts, action: "show", slide: "chart", fingerprint: null, after: null },
  ],
  labels: ["Annual Day timings", "Slide 3, Today, step by step", "Slide 9, Questions?", "Slide 5, Unit Test 2, out of 25", "Slide 8, Children on each bus"],
};

describe("a change to the slides on screen, on its card", () => {
  it("reads which presentation, the first changes and how many more", () => {
    expect(editSlidesChange.lines(CHANGE)).toEqual([
      "PTM, Class 4-A",
      "New slide: Annual Day timings",
      "Changes slide 3, Today, step by step",
      "Hides slide 9, Questions?",
      "Moves slide 5, Unit Test 2, out of 25",
      "and 1 more change",
      "Saved as a new version, on your page at once; the page's Undo takes it back too",
    ]);
    expect(editSlidesChange.lines({ ...CHANGE, changes: [{ ...CHANGE.changes[0]!, title: null }], labels: [""] })[1]).toBe("New slide: Title and points");
    expect(slidesSummary(CHANGE)).toBe("Changed the slides of PTM, Class 4-A");
    expect(slidesSummary({ title: "x".repeat(400) }).length).toBeLessThanOrEqual(300);
  });

  it("refuses a card with no changes, or more than ten", () => {
    expect(editSlidesChange.schema.safeParse(CHANGE).success).toBe(true);
    expect(editSlidesChange.schema.safeParse({ ...CHANGE, changes: [] }).success).toBe(false);
    expect(editSlidesChange.schema.safeParse({ ...CHANGE, changes: Array.from({ length: 11 }, () => CHANGE.changes[2]) }).success).toBe(false);
  });
});

function edits(over: Partial<EditTextActions> = {}) {
  return {
    open: vi.fn(async () => ({ versionNo: 7, body: DECK, kind: "slides", deletedAt: null, editing: true })),
    version: vi.fn(async () => DECK),
    save: vi.fn(async () => ({ ok: true as const, value: 8 })),
    ...over,
  } as unknown as EditTextActions & { open: ReturnType<typeof vi.fn>; version: ReturnType<typeof vi.fn>; save: ReturnType<typeof vi.fn> };
}

describe("changing the slides", () => {
  it("makes the changes to the newest version and saves it as the next one under the person's lock, telling Rahat the slides' new fingerprints", async () => {
    const a = edits();
    const done = await editSlidesRuntime(a).carryOut(CHANGE, ctx);
    expect(a.open).toHaveBeenCalledWith(db, DOC);
    const [slug, input] = a.save.mock.calls[0]!;
    expect(slug).toBe("dev-school");
    expect(input).toMatchObject({ documentId: DOC, seenVersion: 7, name: null });
    const slides = input.body.slides as typeof DECK.slides;
    expect(slides.map((s) => slideTitle(s))).toEqual([
      "Unit Test 2, out of 25",
      "Parent-teacher meeting: Class 4-A",
      "This term in 4-A",
      "Annual Day timings",
      "Today, in order",
      "Going well, and to work on",
      "The science fair",
      "Attendance this term",
      "Children on each bus",
      "Questions?",
    ]);
    expect(slides.at(-1)!.hidden).toBe(true);
    expect(slides.find((s) => s.id === "chart")!.hidden).toBeUndefined();
    expect(done).toMatchObject({
      ok: true,
      summary: "Changed the slides of PTM, Class 4-A",
      before: { versionNo: 7 },
      after: { documentId: DOC, versionNo: 8 },
      undoWith: { documentId: DOC, restore: 7, made: 8 },
      told: {
        documentId: DOC,
        versionNo: 8,
        count: 10,
        where: "On the person's page now.",
        slides: [
          { slide: 4, id: expect.any(String), layout: "title-points", fingerprint: slideFingerprint(slides[3]!) },
          { slide: 5, id: "steps", layout: "title-points", fingerprint: slideFingerprint(slides[4]!) },
        ],
      },
    });
  });

  it("changes nothing when the person stopped editing, a slide changed since, the file is not a presentation, or the save was refused", async () => {
    const notEditing = edits({ open: vi.fn(async () => ({ versionNo: 7, body: DECK, kind: "slides", deletedAt: null, editing: false })) });
    expect(await editSlidesRuntime(notEditing).carryOut(CHANGE, ctx)).toEqual({ ok: false, reason: "not_editing", words: SLIDES_REFUSED.not_editing });
    const typed = { ...DECK, slides: DECK.slides.map((s) => (s.id === "steps" ? { ...s, notes: "Typed by the person." } : s)) };
    const since = edits({ open: vi.fn(async () => ({ versionNo: 8, body: typed, kind: "slides", deletedAt: null, editing: true })) });
    expect(await editSlidesRuntime(since).carryOut(CHANGE, ctx)).toEqual({ ok: false, reason: "changed", words: SLIDES_REFUSED.changed });
    const gone = { ...DECK, slides: DECK.slides.filter((s) => s.id !== "end") };
    const deleted = edits({ open: vi.fn(async () => ({ versionNo: 8, body: gone, kind: "slides", deletedAt: null, editing: true })) });
    expect(await editSlidesRuntime(deleted).carryOut(CHANGE, ctx)).toEqual({ ok: false, reason: "not_found", words: SLIDES_REFUSED.not_found });
    const doc = edits({ open: vi.fn(async () => ({ versionNo: 7, body: { type: "doc", content: [] }, kind: "document", deletedAt: null, editing: true })) });
    expect(await editSlidesRuntime(doc).carryOut(CHANGE, ctx)).toEqual({ ok: false, reason: "gone", words: SLIDES_REFUSED.gone });
    const stale = edits({ save: vi.fn(async () => ({ ok: false as const, error: "Someone saved this document after you opened it.", reason: "stale" as const })) });
    expect(await editSlidesRuntime(stale).carryOut(CHANGE, ctx)).toEqual({ ok: false, reason: "stale", words: "Someone saved this document after you opened it." });
    for (const a of [notEditing, since, deleted, doc]) expect(a.save).not.toHaveBeenCalled();
    expect(await editSlidesRuntime(edits()).carryOut({ ...CHANGE, changes: [] }, ctx)).toMatchObject({ ok: false, reason: "not_valid" });
  });
});

describe("Undo of a change to the slides", () => {
  const change = { after: { documentId: DOC, versionNo: 8 }, undoWith: { documentId: DOC, restore: 7, made: 8 } };

  it("saves the slides as they were as a newer version, while Rahat's is still the newest and the person edits", async () => {
    const a = edits({ open: vi.fn(async () => ({ versionNo: 8, body: {}, kind: "slides", deletedAt: null, editing: true })) });
    expect(await editSlidesRuntime(a).undo(change, ctx)).toEqual({ ok: true, outcome: "undone" });
    expect(a.version).toHaveBeenCalledWith(db, DOC, 7);
    expect(a.save).toHaveBeenCalledWith("dev-school", { documentId: DOC, seenVersion: 8, body: DECK, name: null });
  });

  it("leaves it once saved again since, and asks for Edit on the presentation's page when the person is not editing", async () => {
    const since = edits({ open: vi.fn(async () => ({ versionNo: 9, body: {}, kind: "slides", deletedAt: null, editing: true })) });
    expect(await editSlidesRuntime(since).undo(change, ctx)).toEqual({ ok: true, outcome: "changed_since" });
    const closed = edits({ open: vi.fn(async () => ({ versionNo: 8, body: {}, kind: "slides", deletedAt: null, editing: false })) });
    expect(await editSlidesRuntime(closed).undo(change, ctx)).toEqual({ ok: false, words: "Press Edit on the presentation's page first, then Undo again." });
    const lost = edits({ open: vi.fn(async () => ({ versionNo: 8, body: {}, kind: "slides", deletedAt: null, editing: true })), version: vi.fn(async () => null) });
    expect(await editSlidesRuntime(lost).undo(change, ctx)).toEqual({ ok: false, words: "Rahat can't find the slides as they were." });
    expect(since.save).not.toHaveBeenCalled();
  });
});
