/**
 * Moving and resizing a box on a slide (the slides plan, section 9 of
 * docs/documents-plan.md, pull request 1), as PowerPoint and Google Slides
 * do: drag a box to move it, drag one of its eight handles to resize it, a
 * corner of a picture keeping the picture's shape. A box always stays wholly
 * on its slide and never smaller than MIN_BOX_W by MIN_BOX_H, and places are
 * kept to two decimals of a hundredth of the slide, as the saved deck keeps
 * them (./model.ts). Also here: the arrow keys' nudge, where a copy of a box
 * lands, and where a new box lands clear of one already in its place. Pure.
 */

import { MIN_BOX_H, MIN_BOX_W } from "./model";

export type Area = { x: number; y: number; w: number; h: number };
export type Handle = "n" | "s" | "e" | "w" | "ne" | "nw" | "se" | "sw";

/** A share of the slide kept to two decimals, as the saved deck keeps it. */
export const round2 = (v: number) => Math.round(v * 100) / 100;
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/** A box moved by dx and dy hundredths of the slide, stopped at the slide's edges. */
export function moveArea<T extends Area>(box: T, dx: number, dy: number): T {
  return { ...box, x: round2(clamp(box.x + dx, 0, 100 - box.w)), y: round2(clamp(box.y + dy, 0, 100 - box.h)) };
}

/**
 * A box resized by dragging one of its handles dx and dy hundredths of the
 * slide: the opposite side or corner stays put, the box keeps at least its
 * smallest size and stays on the slide. With `ratio` (a picture's width over
 * its height, in hundredths of the slide), a corner handle keeps that shape,
 * following whichever way the drag went further.
 */
export function resizeArea<T extends Area>(box: T, handle: Handle, dx: number, dy: number, ratio?: number): T {
  let left = box.x;
  let top = box.y;
  let right = box.x + box.w;
  let bottom = box.y + box.h;
  if (handle.includes("w")) left = clamp(left + dx, 0, right - MIN_BOX_W);
  if (handle.includes("e")) right = clamp(right + dx, left + MIN_BOX_W, 100);
  if (handle.includes("n")) top = clamp(top + dy, 0, bottom - MIN_BOX_H);
  if (handle.includes("s")) bottom = clamp(bottom + dy, top + MIN_BOX_H, 100);

  if (ratio && ratio > 0 && handle.length === 2) {
    let w = right - left;
    let h = bottom - top;
    // Follow the side the drag moved further, then fit the other to the shape and the slide.
    if (Math.abs(w - box.w) / ratio >= Math.abs(h - box.h)) h = w / ratio;
    else w = h * ratio;
    const roomW = handle.includes("w") ? right : 100 - left;
    const roomH = handle.includes("n") ? bottom : 100 - top;
    const scale = Math.min(1, roomW / w, roomH / h);
    w *= scale;
    h *= scale;
    if (w < MIN_BOX_W || h < MIN_BOX_H) {
      const up = Math.max(MIN_BOX_W / w, MIN_BOX_H / h);
      w *= up;
      h *= up;
    }
    if (handle.includes("w")) left = right - w;
    else right = left + w;
    if (handle.includes("n")) top = bottom - h;
    else bottom = top + h;
  }
  const x = round2(clamp(left, 0, 100));
  const y = round2(clamp(top, 0, 100));
  return { ...box, x, y, w: round2(Math.min(right - left, 100 - x)), h: round2(Math.min(bottom - top, 100 - y)) };
}

/** An arrow key moves a box a hundredth of the slide; with Shift, five. */
export function nudge(key: "ArrowLeft" | "ArrowRight" | "ArrowUp" | "ArrowDown", shift: boolean): { dx: number; dy: number } {
  const step = shift ? 5 : 1;
  if (key === "ArrowLeft") return { dx: -step, dy: 0 };
  if (key === "ArrowRight") return { dx: step, dy: 0 };
  if (key === "ArrowUp") return { dx: 0, dy: -step };
  return { dx: 0, dy: step };
}

/** Where a copy of a box lands: a little down and to the right, as PowerPoint puts a duplicate, kept on the slide. */
export function offsetCopy<T extends Area>(box: T): T {
  return moveArea(box, 2, 2);
}

/**
 * Where a new box lands when a box on the slide already has exactly that
 * place and size: a little down and to the right, as PowerPoint and Google
 * Slides place a box pasted over its twin, again until no box sits exactly
 * there, so a second picture never hides the first (#796). Stops at the
 * slide's edge.
 */
export function clearOf<T extends Area>(area: T, taken: readonly Area[]): T {
  const twin = (a: Area) => taken.some((b) => b.x === a.x && b.y === a.y && b.w === a.w && b.h === a.h);
  let a = area;
  for (let n = 0; n < 50 && twin(a); n += 1) {
    const next = offsetCopy(a);
    if (next.x === a.x && next.y === a.y) break;
    a = next;
  }
  return a;
}

/**
 * A picture's place in a box: as large as fits, its shape kept, centred (a
 * picture is never stretched). Hundredths of the slide, in a 16:9 slide, from
 * the picture's own size in pixels.
 */
export function pictureArea(box: Area, iw: number, ih: number): Area {
  // A hundredth of the slide's height is 9/16 of a hundredth of its width.
  const boxRatio = box.w / (box.h * (9 / 16));
  const picRatio = iw / ih;
  if (picRatio >= boxRatio) {
    const h = (box.w / picRatio) * (16 / 9);
    return { x: box.x, y: box.y + (box.h - h) / 2, w: box.w, h };
  }
  const w = box.h * picRatio * (9 / 16);
  return { x: box.x + (box.w - w) / 2, y: box.y, w, h: box.h };
}

/** A picture's width over its height in hundredths of the slide, for resizeArea's ratio. */
export function pictureRatio(iw: number, ih: number): number {
  return (iw / ih) * (9 / 16);
}

/** Where a new picture goes when it has no place of its own: the middle of the slide, at most 60 hundredths across and 60 down. */
export const NEW_PICTURE_AREA: Area = { x: 20, y: 20, w: 60, h: 60 };
/** Where a new chart goes on a slide: most of it, under a title's place. */
export const NEW_CHART_AREA: Area = { x: 12.5, y: 20, w: 75, h: 72 };

/**
 * A picture put into a place (a layout's place for one, a picture it
 * replaces, or NEW_PICTURE_AREA): as large as fits inside it, in the middle,
 * never stretched (pictureArea), kept to two decimals and to the smallest
 * size, and wholly on the slide.
 */
export function placedPicture(within: Area, iw: number, ih: number): Area {
  const a = pictureArea(within, iw, ih);
  const floor2 = (v: number) => Math.floor(v * 100 + 1e-6) / 100;
  const w = Math.max(MIN_BOX_W, floor2(a.w));
  const h = Math.max(MIN_BOX_H, floor2(a.h));
  return { x: round2(clamp(a.x, 0, 100 - w)), y: round2(clamp(a.y, 0, 100 - h)), w, h };
}
