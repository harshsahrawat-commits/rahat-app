import { describe, expect, it } from "vitest";
import { addSlide, deleteSlide, emptyDeck, setHidden } from "./edit";
import type { Deck } from "./model";
import { moveShow, presentKey, showKey, showSlide, showStart, showWidth, slideAfterShow, swipeMove, type ShowAt } from "./show";

/** Presenting a deck: where a show starts, how it moves past hidden slides to the black screen and out, and its keys. */

let n = 0;
const id = () => `id-${(n += 1)}`;

/** Five slides, A to E by place; the ones named hidden. */
function deckOf(hidden: number[] = []): { deck: Deck; ids: string[] } {
  let deck = emptyDeck(id);
  for (let k = 1; k < 5; k += 1) deck = addSlide(deck, "title-points", null, id).deck;
  const ids = deck.slides.map((s) => s.id);
  for (const h of hidden) deck = setHidden(deck, ids[h]!, true);
  return { deck, ids };
}

const walk = (deck: Deck, at: ShowAt, moves: Parameters<typeof moveShow>[2][]) => {
  let now: ShowAt | null = at;
  const seen: (string | null)[] = [];
  for (const m of moves) {
    now = now ? moveShow(deck, now, m) : null;
    seen.push(now ? now.id : "left");
  }
  return seen;
};

describe("a show", () => {
  it("starts from the slide in view, or from the first", () => {
    const { deck, ids } = deckOf();
    expect(showStart(deck, ids[2]!)).toEqual({ id: ids[2], i: 2 });
    expect(showStart(deck, null)).toEqual({ id: ids[0], i: 0 });
    // A slide that is no longer in the deck starts it from the first.
    expect(showStart(deck, "gone")).toEqual({ id: ids[0], i: 0 });
  });

  it("starts past a hidden slide in view: the next shown one, or else the last before it", () => {
    const { deck, ids } = deckOf([1, 3, 4]);
    // Shown: A (0) and C (2).
    expect(showStart(deck, ids[1]!)).toEqual({ id: ids[2], i: 1 });
    expect(showStart(deck, ids[4]!)).toEqual({ id: ids[2], i: 1 });
    expect(showStart(deck, null)).toEqual({ id: ids[0], i: 0 });
  });

  it("has nothing to show when every slide is hidden", () => {
    const { deck, ids } = deckOf([0, 1, 2, 3, 4]);
    expect(showStart(deck, ids[0]!)).toBeNull();
    expect(showStart(deck, null)).toBeNull();
  });

  it("skips hidden slides both ways, ends on the black screen and leaves on the step after", () => {
    const { deck, ids } = deckOf([1, 3]);
    const start = showStart(deck, null)!;
    expect(walk(deck, start, ["next", "next", "next", "next"])).toEqual([ids[2], ids[4], null, "left"]);
    expect(walk(deck, { id: ids[4]!, i: 2 }, ["previous", "previous", "previous"])).toEqual([ids[2], ids[0], ids[0]]);
  });

  it("goes back from the black screen to the last slide, and jumps to the first and the last", () => {
    const { deck, ids } = deckOf([4]);
    expect(moveShow(deck, { id: null, i: 4 }, "previous")).toEqual({ id: ids[3], i: 3 });
    expect(moveShow(deck, { id: ids[2]!, i: 2 }, "first")).toEqual({ id: ids[0], i: 0 });
    expect(moveShow(deck, { id: ids[0]!, i: 0 }, "last")).toEqual({ id: ids[3], i: 3 });
    expect(moveShow(deck, { id: ids[2]!, i: 2 }, "leave")).toBeNull();
  });

  it("stays on its slide when the deck changes, and a slide that left gives way to the one now in its place", () => {
    const { deck, ids } = deckOf();
    const at: ShowAt = { id: ids[2]!, i: 2 };
    // A slide before it is hidden: still on C, now the second of four.
    const hidden = setHidden(deck, ids[0]!, true);
    expect(showSlide(hidden, at)).toMatchObject({ slide: { id: ids[2] }, i: 1, of: 4 });
    // C itself deleted: D is in its place.
    const deleted = deleteSlide(deck, ids[2]!);
    expect(showSlide(deleted, at)).toMatchObject({ slide: { id: ids[3] }, i: 2, of: 4 });
    expect(moveShow(deleted, at, "next")).toEqual({ id: ids[4], i: 3 });
    // The last slide deleted while on it: the new last.
    expect(showSlide(deleteSlide(deck, ids[4]!), { id: ids[4]!, i: 4 })).toMatchObject({ slide: { id: ids[3] }, i: 3 });
    // Every slide hidden meanwhile: nothing to show, and the next step leaves.
    const none = ids.reduce((d, s) => setHidden(d, s, true), deck);
    expect(showSlide(none, at)).toBeNull();
    expect(moveShow(none, at, "previous")).toBeNull();
  });

  it("hands the editor the slide it ended on, or the last shown after the black screen", () => {
    const { deck, ids } = deckOf([4]);
    expect(slideAfterShow(deck, { id: ids[1]!, i: 1 })).toBe(ids[1]);
    expect(slideAfterShow(deck, { id: null, i: 4 })).toBe(ids[3]);
  });
});

describe("the show's keys", () => {
  const press = (key: string, more: Partial<{ ctrlKey: boolean; metaKey: boolean; altKey: boolean; shiftKey: boolean }> = {}) => ({
    key,
    ctrlKey: false,
    metaKey: false,
    altKey: false,
    shiftKey: false,
    ...more,
  });

  it("move on, go back, jump and stop as in PowerPoint and Google Slides", () => {
    for (const k of ["ArrowRight", "ArrowDown", "PageDown", " ", "Enter", "n", "N"]) expect(showKey(press(k))).toBe("next");
    for (const k of ["ArrowLeft", "ArrowUp", "PageUp", "Backspace", "p", "P"]) expect(showKey(press(k))).toBe("previous");
    expect(showKey(press("Home"))).toBe("first");
    expect(showKey(press("End"))).toBe("last");
    expect(showKey(press("Escape"))).toBe("leave");
    expect(showKey(press("x"))).toBeNull();
    // A key held with Ctrl, ⌘ or Alt belongs to the browser.
    expect(showKey(press("ArrowRight", { altKey: true }))).toBeNull();
    expect(showKey(press("p", { ctrlKey: true }))).toBeNull();
  });

  it("present from the slide in view with Ctrl+Enter or ⌘+Enter, and from the first with Shift", () => {
    expect(presentKey(press("Enter", { ctrlKey: true }))).toBe("here");
    expect(presentKey(press("Enter", { metaKey: true }))).toBe("here");
    expect(presentKey(press("Enter", { metaKey: true, shiftKey: true }))).toBe("start");
    expect(presentKey(press("Enter"))).toBeNull();
    expect(presentKey(press("Enter", { ctrlKey: true, altKey: true }))).toBeNull();
  });
});

describe("a show on a smart board or a screen", () => {
  it("moves on with a swipe to the left and back with one to the right; a tap or a steep stroke is not a swipe", () => {
    expect(swipeMove(-120, 10)).toBe("next");
    expect(swipeMove(90, -20)).toBe("previous");
    expect(swipeMove(-20, 0)).toBeNull();
    expect(swipeMove(-60, 80)).toBeNull();
  });

  it("draws the largest 16:9 slide that fits", () => {
    expect(showWidth(1920, 1080)).toBe(1920);
    // A 16:10 laptop: bands above and below.
    expect(showWidth(1440, 900)).toBe(1440);
    // A 4:3 projector: bands above and below too.
    expect(showWidth(1024, 768)).toBe(1024);
    // A window wider than 16:9: bands at the sides.
    expect(showWidth(2000, 900)).toBe(1600);
  });
});
