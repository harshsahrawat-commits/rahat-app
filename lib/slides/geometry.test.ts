import { describe, expect, it } from "vitest";
import { clearOf, moveArea, NEW_PICTURE_AREA, nudge, offsetCopy, pictureArea, pictureRatio, placedPicture, resizeArea } from "./geometry";

/** Moving and resizing a box, kept on its slide and to its smallest size. */

const box = { x: 10, y: 10, w: 40, h: 30 };

describe("moving a box", () => {
  it("moves it, and stops it at the slide's edges", () => {
    expect(moveArea(box, 5, -3)).toEqual({ x: 15, y: 7, w: 40, h: 30 });
    expect(moveArea(box, 100, 100)).toEqual({ x: 60, y: 70, w: 40, h: 30 });
    expect(moveArea(box, -50, -50)).toEqual({ x: 0, y: 0, w: 40, h: 30 });
  });

  it("keeps places to two decimals", () => {
    expect(moveArea(box, 0.123456, 0)).toEqual({ x: 10.12, y: 10, w: 40, h: 30 });
  });

  it("nudges by one with an arrow key, five with Shift, and a copy lands a little down and right", () => {
    expect(nudge("ArrowLeft", false)).toEqual({ dx: -1, dy: 0 });
    expect(nudge("ArrowDown", true)).toEqual({ dx: 0, dy: 5 });
    expect(offsetCopy(box)).toEqual({ x: 12, y: 12, w: 40, h: 30 });
    expect(offsetCopy({ x: 70, y: 80, w: 30, h: 20 })).toEqual({ x: 70, y: 80, w: 30, h: 20 });
  });
});

describe("resizing a box", () => {
  it("moves only the dragged side, the other staying put", () => {
    expect(resizeArea(box, "e", 10, 99)).toEqual({ x: 10, y: 10, w: 50, h: 30 });
    expect(resizeArea(box, "w", -5, 0)).toEqual({ x: 5, y: 10, w: 45, h: 30 });
    expect(resizeArea(box, "n", 0, 5)).toEqual({ x: 10, y: 15, w: 40, h: 25 });
    expect(resizeArea(box, "se", 5, 5)).toEqual({ x: 10, y: 10, w: 45, h: 35 });
  });

  it("never makes a box smaller than its smallest size, or larger than the slide", () => {
    expect(resizeArea(box, "e", -100, 0)).toEqual({ x: 10, y: 10, w: 3, h: 30 });
    expect(resizeArea(box, "nw", 100, 100)).toEqual({ x: 47, y: 37, w: 3, h: 3 });
    expect(resizeArea(box, "se", 500, 500)).toEqual({ x: 10, y: 10, w: 90, h: 90 });
  });

  it("keeps a picture's shape when a corner is dragged", () => {
    const ratio = 2;
    const pic = { x: 10, y: 10, w: 40, h: 20 };
    const wider = resizeArea(pic, "se", 10, 0, ratio);
    expect(wider).toEqual({ x: 10, y: 10, w: 50, h: 25 });
    const fromTopLeft = resizeArea(pic, "nw", 0, -5, ratio);
    expect(fromTopLeft).toEqual({ x: 0, y: 5, w: 50, h: 25 });
    // Stopped at the slide's edge, still in shape.
    const huge = resizeArea(pic, "se", 200, 0, ratio);
    expect(huge.w / huge.h).toBeCloseTo(2);
    expect(huge.x + huge.w).toBeLessThanOrEqual(100);
    // A side handle stretches the frame, as in PowerPoint.
    expect(resizeArea(pic, "e", 10, 0, ratio)).toEqual({ x: 10, y: 10, w: 50, h: 20 });
  });
});

describe("a picture in its box", () => {
  it("is drawn whole and centred, never stretched", () => {
    // A 16:9 picture fills a box with the slide's own shape.
    expect(pictureArea({ x: 0, y: 0, w: 100, h: 100 }, 1600, 900)).toEqual({ x: 0, y: 0, w: 100, h: 100 });
    // A square picture in a slide-shaped box: full height, centred across.
    const square = pictureArea({ x: 0, y: 0, w: 100, h: 100 }, 500, 500);
    expect(square.h).toBe(100);
    expect(square.w).toBeCloseTo(56.25);
    expect(square.x).toBeCloseTo(21.875);
    // A wide picture in a tall box: full width, centred down.
    const wide = pictureArea({ x: 10, y: 10, w: 20, h: 80 }, 1000, 500);
    expect(wide.w).toBe(20);
    expect(wide.h).toBeCloseTo((20 / 2) * (16 / 9));
    expect(pictureRatio(1600, 900)).toBeCloseTo(1);
  });
});

describe("a picture put into a place", () => {
  it("is as large as fits, in the middle, never stretched, kept to two decimals and on the slide", () => {
    // A square picture in the middle of the slide: 60 down is 33.75 across.
    expect(placedPicture(NEW_PICTURE_AREA, 1000, 1000)).toEqual({ x: 33.13, y: 20, w: 33.75, h: 60 });
    // A 16:9 photo fills the width of a 16:9 place.
    expect(placedPicture({ x: 0, y: 0, w: 100, h: 100 }, 1920, 1080)).toEqual({ x: 0, y: 0, w: 100, h: 100 });
    // A wide banner in "Picture and words"'s place keeps its shape.
    const a = placedPicture({ x: 5, y: 22, w: 43.5, h: 67 }, 1200, 200);
    expect(a.w).toBe(43.5);
    expect(a.x + a.w).toBeLessThanOrEqual(100);
    expect(Math.abs(a.w / a.h - pictureRatio(1200, 200))).toBeLessThan(0.05);
    for (const v of Object.values(a)) expect(Math.round(v * 100) / 100).toBe(v);
  });

  it("is never smaller than a box may be", () => {
    const thin = placedPicture(NEW_PICTURE_AREA, 10000, 1);
    expect(thin.h).toBeGreaterThanOrEqual(3);
  });
});

describe("a new box over one already there", () => {
  it("lands a little down and to the right until no box has exactly its place and size (#796)", () => {
    const middle = placedPicture(NEW_PICTURE_AREA, 1000, 1000);
    // Nothing there yet: it keeps its place.
    expect(clearOf(middle, [])).toEqual(middle);
    // A picture of the same size already in the middle: the new one is set down and right.
    expect(clearOf(middle, [middle])).toEqual(offsetCopy(middle));
    // Two there already, the second set off from the first: the new one goes one step further.
    expect(clearOf(middle, [middle, offsetCopy(middle)])).toEqual(offsetCopy(offsetCopy(middle)));
    // A box in the same place but of another size does not count.
    expect(clearOf(middle, [{ ...middle, w: middle.w + 1 }])).toEqual(middle);
  });

  it("stops at the slide's edge rather than leave it", () => {
    const corner = { x: 70, y: 80, w: 30, h: 20 };
    expect(clearOf(corner, [corner])).toEqual(corner);
  });
});
