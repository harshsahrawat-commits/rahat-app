import { describe, expect, it } from "vitest";
import { ptmDeck } from "./fixtures";
import { checkDeck, type Deck, type TextBox } from "./model";
import { changeDeck, deckFromOutline, pinChanges, readDeck, slideFingerprint, slideFromOutline, slideIndex, textLines, type DeckChange, type SlideOutline } from "./rahat";
import { slideTitle, textParagraphs } from "./text";

/** A deck as Rahat reads, makes and changes it: words as plain lines, slides from an outline, and changes made all or none, never over the person's own. */

let n = 0;
const id = () => `n-${(n += 1)}`;

const outline = (o: Partial<SlideOutline> & Pick<SlideOutline, "layout">): SlideOutline => ({
  title: null,
  subtitle: null,
  points: null,
  points2: null,
  table: null,
  chart: null,
  notes: null,
  ...o,
});

const change = (o: Partial<DeckChange> & Pick<DeckChange, "action">): DeckChange => ({
  slide: null,
  fingerprint: null,
  after: null,
  layout: null,
  title: null,
  subtitle: null,
  points: null,
  points2: null,
  table: null,
  chart: null,
  notes: null,
  ...o,
});

const words = (deck: Deck, slideId: string, role: TextBox["role"], nth = 0) => {
  const box = deck.slides.find((s) => s.id === slideId)!.boxes.filter((b): b is TextBox => b.kind === "text" && b.role === role)[nth];
  return box ? textLines(box.text) : null;
};

describe("reading a deck", () => {
  it("reads each slide's words as lines, points marked, with its table, notes, hidden mark and fingerprint", () => {
    const deck = ptmDeck();
    const read = readDeck(deck, null, 100_000)!;
    expect(read.next).toBeNull();
    expect(read.slides).toHaveLength(deck.slides.length);
    const [cover, term, steps, , marks] = read.slides;
    expect(cover).toMatchObject({ slide: 1, id: "cover", layout: "title", notes: expect.stringContaining("Welcome the parents") });
    expect(cover!.boxes[0]).toEqual({ kind: "title", lines: ["Parent-teacher meeting: Class 4-A"] });
    expect(term!.boxes[1]).toEqual({
      kind: "words",
      lines: ["- Unit Test 2 results are in", "  - Class average 78 out of 100", "  - Every child passed Maths", "- Attendance this month: 94 out of 100", "- Annual Day on 12 December"],
    });
    expect(steps!.boxes[1]).toMatchObject({ lines: ["1. Collect the report card", "2. Meet each subject teacher", "3. Sign the register", "4. Ask the office about the bus"] });
    expect(marks!.boxes[1]).toMatchObject({ kind: "table", headings: true });
    expect(read.slides.find((s) => s.id === "chart")).toMatchObject({ hidden: true, boxes: [expect.anything(), { kind: "chart", empty: true }] });
    expect(read.slides.find((s) => s.id === "fair")!.boxes).toContainEqual({ kind: "picture", shows: null, empty: true });
    expect(cover!.fingerprint).toBe(slideFingerprint(deck.slides[0]!));
  });

  it("reads a long deck in parts, from a slide named by its id or its place", () => {
    const deck = ptmDeck();
    const first = readDeck(deck, null, 1)!;
    expect(first.slides).toHaveLength(1);
    expect(first.next).toBe("term");
    expect(first.left).toBe(deck.slides.length - 1);
    expect(readDeck(deck, "term", 1)!.slides[0]!.id).toBe("term");
    expect(readDeck(deck, "#3", 1)!.slides[0]!.id).toBe("steps");
    expect(readDeck(deck, "#99", 1)).toBeNull();
    expect(slideIndex(deck, "3")).toBe(2);
  });

  it("changes its fingerprint when the person types on the slide, and not when only a box's id differs", () => {
    const deck = ptmDeck();
    const slide = deck.slides[1]!;
    const renamed = { ...slide, boxes: slide.boxes.map((b) => ({ ...b, id: `${b.id}-x` })) };
    expect(slideFingerprint(renamed)).toBe(slideFingerprint(slide));
    const typed = { ...slide, notes: "Something else" };
    expect(slideFingerprint(typed)).not.toBe(slideFingerprint(slide));
  });
});

describe("making slides from an outline", () => {
  it("makes a deck of a title slide, points, two columns, a table and a chart, checked as a save is", () => {
    const made = deckFromOutline(
      "school",
      [
        outline({ layout: "title", title: "Annual Day 2026", subtitle: "Class 4-A" }),
        outline({ layout: "title-points", title: "What to bring", points: ["- Water bottle", "- Costume", "  - Ironed the night before"], notes: "Remind about the bus." }),
        outline({ layout: "two-columns", title: "Roles", points: ["Dance", "Song"], points2: ["Stage", "Lights"] }),
        outline({ layout: "table", title: "Timings", table: [["Item", "Time"], ["Dance", "10 am"], ["Song"]] }),
        outline({ layout: "chart", title: "Attendance", chart: { type: "column", title: null, categories: ["Jul", "Aug"], series: [{ name: "4-A", values: [92, 95] }] } }),
      ],
      id,
    );
    expect(made.ok).toBe(true);
    if (!made.ok) return;
    const deck = made.deck;
    expect(checkDeck(deck).ok).toBe(true);
    expect(deck.slides.map((s) => s.layout)).toEqual(["title", "title-points", "two-columns", "table", "chart"]);
    expect(slideTitle(deck.slides[0]!)).toBe("Annual Day 2026");
    expect(words(deck, deck.slides[0]!.id, "subtitle")).toEqual(["Class 4-A"]);
    // Rahat's own bullet marks are dropped; a line set in by two spaces is a sub-point.
    expect(words(deck, deck.slides[1]!.id, "body")).toEqual(["- Water bottle", "- Costume", "  - Ironed the night before"]);
    expect(deck.slides[1]!.notes).toBe("Remind about the bus.");
    expect(words(deck, deck.slides[2]!.id, "body", 1)).toEqual(["- Stage", "- Lights"]);
    const table = deck.slides[3]!.boxes.find((b) => b.kind === "table");
    expect(table && table.kind === "table" ? table.cells : null).toEqual([["Item", "Time"], ["Dance", "10 am"], ["Song", ""]]);
    const chart = deck.slides[4]!.boxes.find((b) => b.kind === "chart");
    expect(chart && chart.kind === "chart" ? chart.chart : null).toEqual({ type: "column", categories: ["Jul", "Aug"], series: [{ name: "4-A", values: [92, 95] }] });
    // The title slide keeps its centred words, as the layout sets them.
    const title = deck.slides[0]!.boxes[0]!;
    expect(title.kind === "text" ? textParagraphs(title.text)[0]!.align : null).toBe("center");
  });

  it("leaves a picture's place empty and adds a box for words the layout has no place for", () => {
    const pic = slideFromOutline(outline({ layout: "picture-words", title: "Our class", points: ["One line", "Another"] }), id);
    expect(pic.ok && pic.slide.boxes.find((b) => b.kind === "picture")).toMatchObject({ kind: "picture" });
    expect(pic.ok && pic.slide.boxes.some((b) => b.kind === "picture" && b.file)).toBe(false);
    const blank = slideFromOutline(outline({ layout: "blank", title: "Just a title" }), id);
    expect(blank.ok && slideTitle(blank.slide)).toBe("Just a title");
  });

  it("refuses what a slide cannot hold, saying what", () => {
    expect(deckFromOutline("white", [], id)).toEqual({ ok: false, why: "too_many_slides" });
    expect(deckFromOutline("white", Array.from({ length: 41 }, () => outline({ layout: "blank" })), id)).toEqual({ ok: false, why: "too_many_slides" });
    const pie = outline({ layout: "chart", chart: { type: "pie", title: null, categories: ["A"], series: [{ name: "x", values: [1] }, { name: "y", values: [2] }] } });
    expect(deckFromOutline("white", [outline({ layout: "title" }), pie], id)).toEqual({ ok: false, why: "chart", slide: 2 });
    const wide = outline({ layout: "table", table: [Array.from({ length: 11 }, () => "x")] });
    expect(deckFromOutline("white", [wide], id)).toEqual({ ok: false, why: "table", slide: 1 });
    const long = outline({ layout: "title-points", points: ["x".repeat(3001)] });
    expect(deckFromOutline("white", [long], id)).toEqual({ ok: false, why: "box_words", slide: 1 });
  });
});

describe("changing a deck", () => {
  const fp = (deck: Deck, slideId: string) => slideFingerprint(deck.slides.find((s) => s.id === slideId)!);

  it("adds slides after one in the order given, and changes a slide's words while it holds what Rahat read", () => {
    const deck = ptmDeck();
    const done = changeDeck(
      deck,
      [
        change({ action: "add", after: "#2", layout: "title-points", title: "First new" }),
        change({ action: "add", after: "#2", layout: "title-points", title: "Second new" }),
        change({ action: "change", slide: "steps", fingerprint: fp(deck, "steps"), title: "Today, in order", notes: "Keep it short." }),
      ],
      id,
    );
    expect(done.ok).toBe(true);
    if (!done.ok) return;
    expect(done.deck.slides.slice(0, 5).map((s) => slideTitle(s))).toEqual(["Parent-teacher meeting: Class 4-A", "This term in 4-A", "First new", "Second new", "Today, in order"]);
    // The words not given stay as they were.
    expect(words(done.deck, "steps", "body")![0]).toBe("1. Collect the report card");
    expect(done.deck.slides.find((s) => s.id === "steps")!.notes).toBe("Keep it short.");
    expect(done.done.map((d) => d.action)).toEqual(["add", "add", "change"]);
  });

  it("refuses the whole call when a slide changed after Rahat read it, or when no fingerprint is given", () => {
    const deck = ptmDeck();
    const read = fp(deck, "term");
    const typed: Deck = { ...deck, slides: deck.slides.map((s) => (s.id === "term" ? { ...s, notes: "The person typed this." } : s)) };
    expect(changeDeck(typed, [change({ action: "hide", slide: "end" }), change({ action: "change", slide: "term", fingerprint: read, title: "New" })], id)).toEqual({ ok: false, why: "changed", at: 1 });
    expect(changeDeck(deck, [change({ action: "delete", slide: "term" })], id)).toEqual({ ok: false, why: "no_fingerprint", at: 0 });
    expect(changeDeck(deck, [change({ action: "delete", slide: "nothing", fingerprint: "x" })], id)).toEqual({ ok: false, why: "not_found", at: 0 });
  });

  it("deletes, moves, hides and shows slides, named by place as the deck was read", () => {
    const deck = ptmDeck();
    const done = changeDeck(
      deck,
      [
        change({ action: "delete", slide: "#1", fingerprint: fp(deck, "cover") }),
        // "#3" is still the third slide Rahat read, though the first has gone.
        change({ action: "move", slide: "#3", after: "start" }),
        change({ action: "show", slide: "chart" }),
        change({ action: "hide", slide: "#2" }),
      ],
      id,
    );
    expect(done.ok).toBe(true);
    if (!done.ok) return;
    expect(done.deck.slides.map((s) => s.id)).toEqual(["steps", "term", "columns", "marks", "fair", "attendance", "chart", "end"]);
    expect(done.deck.slides.find((s) => s.id === "chart")!.hidden).toBeUndefined();
    expect(done.deck.slides.find((s) => s.id === "term")!.hidden).toBe(true);
  });

  it("never deletes the last slide, and puts a slide's words into its new layout", () => {
    const one: Deck = { ...ptmDeck(), slides: [ptmDeck().slides[1]!] };
    expect(changeDeck(one, [change({ action: "delete", slide: "term", fingerprint: fp(one, "term") })], id)).toEqual({ ok: false, why: "last_slide", at: 0 });
    const relaid = changeDeck(one, [change({ action: "change", slide: "term", fingerprint: fp(one, "term"), layout: "two-columns", points2: ["Right side"] })], id);
    expect(relaid.ok).toBe(true);
    if (!relaid.ok) return;
    expect(relaid.deck.slides[0]!.layout).toBe("two-columns");
    expect(words(relaid.deck, "term", "body", 0)![0]).toBe("- Unit Test 2 results are in");
    expect(words(relaid.deck, "term", "body", 1)).toEqual(["- Right side"]);
  });

  it("takes a chart's new numbers as Rahat's own, no longer the sheet's", () => {
    const deck = ptmDeck();
    const withSheet: Deck = {
      ...deck,
      slides: deck.slides.map((s) =>
        s.id === "chart"
          ? { ...s, boxes: s.boxes.map((b) => (b.kind === "chart" ? { ...b, chart: { type: "bar" as const, categories: ["A"], series: [{ name: "x", values: [1] }] }, from: { document: "00000000-0000-4000-8000-000000000000", tab: "t1", chart: "c1" } } : b)) }
          : s,
      ),
    };
    const done = changeDeck(withSheet, [change({ action: "change", slide: "chart", fingerprint: fp(withSheet, "chart"), chart: { type: "line", title: "Attendance", categories: ["Jul", "Aug"], series: [{ name: "4-A", values: [90, null] }] } })], id);
    expect(done.ok).toBe(true);
    if (!done.ok) return;
    const box = done.deck.slides.find((s) => s.id === "chart")!.boxes.find((b) => b.kind === "chart")!;
    expect(box).toMatchObject({ kind: "chart", chart: { type: "line", title: "Attendance" } });
    expect("from" in box).toBe(false);
  });

  it("names the slides of its changes by their ids, so they mean the same slides on a newer version", () => {
    const deck = ptmDeck();
    expect(pinChanges(deck, [change({ action: "move", slide: "#3", after: "#1" }), change({ action: "add", after: "start", layout: "blank" }), change({ action: "hide", slide: "end" })])).toMatchObject([
      { slide: "steps", after: "cover" },
      { slide: null, after: "start" },
      { slide: "end", after: null },
    ]);
  });
});
