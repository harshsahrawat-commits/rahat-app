/**
 * Keeps the icons and charts in the picture that goes with Feedback
 * (screen-picture.ts) in the shape they had on the page.
 *
 * The library asks the browser for the size of every part of the page and
 * draws from the answers. On a zoomed page Safari gives the sizes inside a
 * drawing divided by the zoom, so the card in the side menu's People icon
 * shrank away from its other lines: before version 27 always, in version 27 now
 * and then, right at one asking and wrong at the next (both seen on 22 December
 * 2026). So the browser is not asked: a drawing carries its own sizes, and the
 * copy is drawn from those. The words in a chart have their size from the
 * style sheet, so on a zoomed page in an older Safari they come out a little
 * smaller.
 */

const SIZES = ["x", "y", "width", "height", "rx", "ry", "cx", "cy", "r"];

/** Sets the copy right before it is drawn. */
export function keepIconsAsSeen(copy: ParentNode): void {
  for (const part of copy.querySelectorAll<SVGElement>("svg rect, svg circle, svg ellipse, svg image")) {
    for (const name of SIZES) {
      const size = part.getAttribute(name);
      // A bare number is in the drawing's own units, which a style writes as px.
      if (size) part.style.setProperty(name, Number.isFinite(Number(size)) ? `${size}px` : size);
    }
  }
}
