import { describe, expect, it } from "vitest";
import { emptyDeck } from "./edit";
import { checkDeck, deckPictureFiles, MAX_BOXES, MAX_SLIDES, type Box, type Deck } from "./model";
import { textFromLines } from "./text";

/**
 * A deck as it is saved, checked before every save: its shape, its ids, its
 * boxes on their slides, its words by the slide editor's schema, its pictures
 * and its charts.
 */

let n = 0;
const id = () => `id-${(n += 1)}`;
const FILE = "0b6c1c5e-3f0a-4a8e-9a39-1d2f5c7e8a90";
const DOC = "6f1d8e2a-5b4c-4d3e-8f2a-1b0c9d8e7f6a";

const title = (text: string, over: Partial<Box> = {}): Box =>
  ({ id: id(), kind: "text", role: "title", size: 36, x: 5, y: 5, w: 90, h: 14, text: textFromLines([text]), ...over }) as Box;

const deckOf = (...boxes: Box[]): Deck => ({ type: "slides", version: 1, theme: "white", slides: [{ id: "s1", layout: "blank", boxes }] });

describe("a deck", () => {
  it("from New presentation is one title slide in the school's theme, and passes its own check", () => {
    const deck = emptyDeck(id);
    expect(deck.theme).toBe("school");
    expect(deck.slides).toHaveLength(1);
    expect(deck.slides[0]!.layout).toBe("title");
    expect(deck.slides[0]!.boxes.map((b) => (b.kind === "text" ? b.role : b.kind))).toEqual(["title", "subtitle"]);
    expect(checkDeck(deck).ok).toBe(true);
  });

  it("holds words, a picture, a table and a chart, and answers them as saved", () => {
    const deck = deckOf(
      title("PTM, 15 November"),
      { id: "p", kind: "picture", x: 5, y: 22, w: 43.5, h: 67, file: FILE, iw: 1600, ih: 1200, alt: "The science fair" },
      { id: "t", kind: "table", x: 51.5, y: 22, w: 43.5, h: 30, header: true, size: 18, cells: [["Test", "Average"], ["UT1", "34"]] },
      {
        id: "c",
        kind: "chart",
        x: 51.5,
        y: 55,
        w: 43.5,
        h: 34,
        chart: { type: "column", title: "UT2", categories: ["Maths", "English"], series: [{ name: "4-A", values: [31, null] }] },
        from: { document: DOC, tab: "t1", chart: "c1" },
      },
    );
    const checked = checkDeck(deck);
    expect(checked.ok).toBe(true);
    if (checked.ok) expect(deckPictureFiles(checked.deck)).toEqual([FILE]);
  });

  it("keeps a layout's empty places: a picture or a chart not yet chosen", () => {
    const deck = deckOf({ id: "p", kind: "picture", x: 5, y: 5, w: 40, h: 40 }, { id: "c", kind: "chart", x: 50, y: 5, w: 40, h: 40 });
    expect(checkDeck(deck).ok).toBe(true);
  });

  it("refuses anything that is not a deck", () => {
    expect(checkDeck(null)).toEqual({ ok: false, problem: "shape" });
    expect(checkDeck({ type: "sheet", version: 1, tabs: [] })).toEqual({ ok: false, problem: "shape" });
    expect(checkDeck({ ...deckOf(), theme: "neon" })).toEqual({ ok: false, problem: "shape" });
    expect(checkDeck({ ...deckOf(), slides: [] })).toEqual({ ok: false, problem: "shape" });
    expect(checkDeck({ ...deckOf(), extra: 1 })).toEqual({ ok: false, problem: "shape" });
  });

  it("keeps to its limits of slides and boxes", () => {
    const many = { ...deckOf(), slides: Array.from({ length: MAX_SLIDES + 1 }, (_, k) => ({ id: `s${k}`, layout: "blank", boxes: [] })) };
    expect(checkDeck(many)).toEqual({ ok: false, problem: "shape" });
    const crowded = deckOf(...Array.from({ length: MAX_BOXES + 1 }, () => title("x")));
    expect(checkDeck(crowded)).toEqual({ ok: false, problem: "shape" });
  });

  it("gives every slide and every box on a slide its own id", () => {
    const twice = { ...deckOf(), slides: [deckOf().slides[0]!, deckOf().slides[0]!] };
    expect(checkDeck(twice)).toEqual({ ok: false, problem: "ids" });
    expect(checkDeck(deckOf(title("a", { id: "same" }), title("b", { id: "same" })))).toEqual({ ok: false, problem: "ids" });
  });

  it("keeps every box wholly on its slide, at least its smallest size, places to two decimals", () => {
    expect(checkDeck(deckOf(title("a", { x: 50, w: 60 })))).toEqual({ ok: false, problem: "outside" });
    expect(checkDeck(deckOf(title("a", { w: 1 })))).toEqual({ ok: false, problem: "outside" });
    expect(checkDeck(deckOf(title("a", { x: 33.333 })))).toEqual({ ok: false, problem: "shape" });
    expect(checkDeck(deckOf(title("a", { x: 33.33, w: 66.67 }))).ok).toBe(true);
    expect(checkDeck(deckOf(title("a", { x: -1 })))).toEqual({ ok: false, problem: "shape" });
  });

  it("checks a text box's words by the slide editor's schema", () => {
    expect(checkDeck(deckOf(title("a", { text: { type: "doc", content: [{ type: "heading", content: [] }] } } as Partial<Box>)))).toEqual({
      ok: false,
      problem: "text",
    });
  });

  it("gives a picture's size with its file, and a chart one number for each category", () => {
    expect(checkDeck(deckOf({ id: "p", kind: "picture", x: 5, y: 5, w: 40, h: 40, file: FILE }))).toEqual({ ok: false, problem: "picture" });
    const chart = (over: object): Box =>
      ({ id: "c", kind: "chart", x: 5, y: 5, w: 40, h: 40, chart: { type: "column", categories: ["a", "b"], series: [{ name: "s", values: [1, 2] }], ...over } }) as Box;
    expect(checkDeck(deckOf(chart({}))).ok).toBe(true);
    expect(checkDeck(deckOf(chart({ series: [{ name: "s", values: [1] }] })))).toEqual({ ok: false, problem: "chart" });
    expect(
      checkDeck(deckOf(chart({ type: "pie", series: [{ name: "s", values: [1, 2] }, { name: "t", values: [3, 4] }] }))),
    ).toEqual({ ok: false, problem: "chart" });
    expect(checkDeck(deckOf(chart({ series: [{ name: "s", values: [1, Number.NaN] }] })))).toEqual({ ok: false, problem: "shape" });
  });

  it("keeps a table's rows the same width", () => {
    const table: Box = { id: "t", kind: "table", x: 5, y: 5, w: 40, h: 40, header: false, size: 18, cells: [["a", "b"], ["c"]] };
    expect(checkDeck(deckOf(table))).toEqual({ ok: false, problem: "shape" });
  });
});
