import { describe, expect, it } from "vitest";
import {
  addBox,
  addSlide,
  changeBox,
  copySlide,
  deleteBox,
  deleteSlide,
  duplicateSlide,
  emptyDeck,
  moveSlide,
  pasteBoxes,
  pasteSlides,
  restackBox,
  setHidden,
  setLayout,
  setNotes,
  setTheme,
  shownSlides,
} from "./edit";
import { checkDeck, MAX_BOXES, MAX_SLIDES, type Box, type Deck } from "./model";
import { textFromLines } from "./text";

/** Changes to a deck's slides and boxes: each a new deck, the old one untouched, the limits kept. */

let n = 0;
const id = () => `id-${(n += 1)}`;

function deckOf(count: number): Deck {
  let deck = emptyDeck(id);
  for (let k = 1; k < count; k += 1) deck = addSlide(deck, "title-points", null, id).deck;
  return deck;
}
const ids = (deck: Deck) => deck.slides.map((s) => s.id);
const word = (text: string): Box => ({ id: id(), kind: "text", role: "body", size: 24, x: 10, y: 10, w: 30, h: 20, text: textFromLines([text]) });

describe("slides", () => {
  it("are added in a layout after the slide named, or at the end", () => {
    const deck = deckOf(2);
    const [first, second] = ids(deck);
    const after = addSlide(deck, "chart", first!, id);
    expect(ids(after.deck)).toEqual([first, after.slideId, second]);
    expect(after.deck.slides[1]!.layout).toBe("chart");
    const end = addSlide(deck, "blank", null, id);
    expect(ids(end.deck).at(-1)).toBe(end.slideId);
    expect(addSlide(deck, "blank", "missing", id)).toEqual({ deck, slideId: null });
    expect(ids(deck)).toEqual([first, second]);
  });

  it("are duplicated just after themselves with new ids, and the copy passes the check", () => {
    const deck = deckOf(2);
    const copy = duplicateSlide(deck, ids(deck)[0]!, id);
    expect(copy.deck.slides).toHaveLength(3);
    expect(copy.deck.slides[1]!.id).toBe(copy.slideId);
    expect(copy.deck.slides[1]!.boxes.map((b) => b.id)).not.toEqual(deck.slides[0]!.boxes.map((b) => b.id));
    expect(checkDeck(copy.deck).ok).toBe(true);
  });

  it("copied from one deck paste into another after the slide named", () => {
    const from = deckOf(2);
    const into = deckOf(1);
    const pasted = pasteSlides(into, from.slides, ids(into)[0]!, id);
    expect(pasted.deck.slides).toHaveLength(3);
    expect(checkDeck(pasted.deck).ok).toBe(true);
    expect(copySlide(from.slides[0]!, id).id).not.toBe(from.slides[0]!.id);
  });

  it("keep to the limit: no slide past MAX_SLIDES, and the last slide is never deleted", () => {
    const full = deckOf(MAX_SLIDES);
    expect(addSlide(full, "blank", null, id).slideId).toBeNull();
    expect(duplicateSlide(full, ids(full)[0]!, id).deck).toBe(full);
    const one = deckOf(1);
    expect(deleteSlide(one, ids(one)[0]!)).toBe(one);
    const two = deckOf(2);
    expect(ids(deleteSlide(two, ids(two)[0]!))).toEqual([ids(two)[1]]);
  });

  it("move to a new place in the list", () => {
    const deck = deckOf(4);
    const [a, b, c, d] = ids(deck);
    expect(ids(moveSlide(deck, a!, 2))).toEqual([b, c, a, d]);
    expect(ids(moveSlide(deck, d!, 0))).toEqual([d, a, b, c]);
    expect(ids(moveSlide(deck, b!, 99))).toEqual([a, c, d, b]);
    expect(moveSlide(deck, "missing", 0)).toBe(deck);
  });

  it("are hidden from a show and shown again, and keep their notes", () => {
    const deck = deckOf(3);
    const hidden = setHidden(deck, ids(deck)[1]!, true);
    expect(shownSlides(hidden).map((s) => s.id)).toEqual([ids(deck)[0], ids(deck)[2]]);
    expect(setHidden(hidden, ids(deck)[1]!, false).slides[1]).not.toHaveProperty("hidden");
    const noted = setNotes(deck, ids(deck)[0]!, "Welcome the parents");
    expect(noted.slides[0]!.notes).toBe("Welcome the parents");
    expect(setNotes(noted, ids(deck)[0]!, "  ").slides[0]).not.toHaveProperty("notes");
    expect(checkDeck(hidden).ok && checkDeck(noted).ok).toBe(true);
  });

  it("change layout and the deck its theme", () => {
    const deck = deckOf(1);
    expect(setLayout(deck, ids(deck)[0]!, "two-columns", id).slides[0]!.layout).toBe("two-columns");
    expect(setTheme(deck, "night").theme).toBe("night");
    expect(setTheme(deck, "school")).toBe(deck);
  });
});

describe("boxes on a slide", () => {
  it("are added on top, changed in place, restacked and deleted", () => {
    const deck = deckOf(1);
    const slideId = ids(deck)[0]!;
    const box = word("Hello");
    const added = addBox(deck, slideId, box);
    expect(added.slides[0]!.boxes.at(-1)!.id).toBe(box.id);
    const moved = changeBox(added, slideId, box.id, (b) => ({ ...b, x: 50 }));
    expect(moved.slides[0]!.boxes.at(-1)!.x).toBe(50);
    const back = restackBox(moved, slideId, box.id, "back");
    expect(back.slides[0]!.boxes[0]!.id).toBe(box.id);
    expect(restackBox(back, slideId, box.id, "front").slides[0]!.boxes.at(-1)!.id).toBe(box.id);
    expect(deleteBox(back, slideId, box.id).slides[0]!.boxes.map((b) => b.id)).toEqual(deck.slides[0]!.boxes.map((b) => b.id));
  });

  it("are pasted as copies with new ids, a little down and to the right", () => {
    const deck = deckOf(1);
    const slideId = ids(deck)[0]!;
    const box = word("Copy me");
    const pasted = pasteBoxes(deck, slideId, [box], id);
    expect(pasted.boxIds).toHaveLength(1);
    expect(pasted.boxIds[0]).not.toBe(box.id);
    expect(pasted.deck.slides[0]!.boxes.at(-1)).toMatchObject({ x: 12, y: 12 });
  });

  it("keep to the limit of boxes on a slide", () => {
    let deck = deckOf(1);
    const slideId = ids(deck)[0]!;
    while (deck.slides[0]!.boxes.length < MAX_BOXES) deck = addBox(deck, slideId, word("x"));
    expect(addBox(deck, slideId, word("one more")).slides[0]!.boxes).toHaveLength(MAX_BOXES);
    expect(pasteBoxes(deck, slideId, [word("one more")], id).boxIds).toEqual([]);
    expect(checkDeck(deck).ok).toBe(true);
  });
});
