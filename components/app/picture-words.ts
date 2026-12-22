/**
 * Keeps the words in the picture that goes with Feedback (screen-picture.ts)
 * as they stood on the page: a name shown whole stays whole, and words on one
 * line stay on one line.
 *
 * The browser lays the picture out afresh at its own size, whatever the zoom
 * of the page. In Safari the same words then come out a hair wider than the
 * box they were measured in, so on a page zoomed to 115% the side menu's
 * "Your Class" was drawn as "Your Clas…" and a button's "Sat, 19 Dec" broke
 * over two lines (found on Harsh's Mac, 22 December 2026). The page on the
 * screen is the truth here: this asks it where each line stood and tells the
 * library's copy to keep to it. A paragraph of several lines may still break
 * one of them a word earlier or later.
 */

/**
 * The parts of a line may differ in height, so they are on one line when all of
 * them share at least half of the smallest. Touching is not enough: the boxes of
 * a large heading's two lines overlap a little.
 */
function onOneLine(parts: DOMRect[]): boolean {
  const shared = Math.min(...parts.map((p) => p.bottom)) - Math.max(...parts.map((p) => p.top));
  return shared >= Math.min(...parts.map((p) => p.height)) / 2;
}

/** Where the browser put an element's own words, and the links, bold words and chips that stand among them. */
function partsOf(el: HTMLElement, style: CSSStyleDeclaration): DOMRect[] {
  // In a row or a grid each child has a place of its own, so only the words directly in it are its line.
  const apart = /flex|grid/.test(style.display);
  const range = document.createRange();
  const parts: DOMRect[] = [];
  for (const child of el.childNodes) {
    if (child.nodeType === Node.TEXT_NODE) {
      range.selectNode(child);
      parts.push(...range.getClientRects());
    } else if (!apart && child instanceof Element && !/absolute|fixed/.test(getComputedStyle(child).position)) {
      parts.push(...child.getClientRects());
    }
  }
  return parts.filter((p) => p.width > 0);
}

const px = (length: string) => Number.parseFloat(length) || 0;

/** Whether the words had room, give or take the pixel a zoomed page is rounded by. */
function hadRoom(el: HTMLElement, style: CSSStyleDeclaration, parts: DOMRect[]): boolean {
  const room = el.getBoundingClientRect().width - px(style.paddingLeft) - px(style.paddingRight) - px(style.borderLeftWidth) - px(style.borderRightWidth);
  return Math.max(...parts.map((p) => p.right)) - Math.min(...parts.map((p) => p.left)) <= room + 1;
}

/**
 * Sets the copy right before it is drawn. `onScreen` is the library's own list
 * of which part of the page each part of the copy is; without it the copy is
 * left as it is.
 */
export function keepWordsAsSeen(copy: ParentNode, onScreen: unknown): void {
  if (!(onScreen instanceof Map)) return;
  for (const drawn of copy.querySelectorAll<HTMLElement>("*")) {
    const el: unknown = onScreen.get(drawn);
    if (!(el instanceof HTMLElement)) continue;
    const style = getComputedStyle(el);
    if (style.textOverflow !== "ellipsis" && ![...el.childNodes].some((n) => n.nodeType === Node.TEXT_NODE)) continue;
    const parts = partsOf(el, style);
    if (parts.length === 0) continue;
    if (!onOneLine(parts)) {
      // Said outright, because the row it stands in may just have been told to keep to one line.
      drawn.style.whiteSpace = style.whiteSpace;
      continue;
    }
    drawn.style.whiteSpace = ["pre", "pre-wrap", "break-spaces"].includes(style.whiteSpace) ? "pre" : "nowrap";
    if (style.textOverflow !== "ellipsis" || !hadRoom(el, style, parts)) continue;
    // The library shortens such words itself when a zoomed page rounds their width up.
    if (el.childElementCount === 0 && drawn.textContent !== el.textContent) drawn.textContent = el.textContent;
    drawn.style.textOverflow = "clip";
    drawn.style.overflow = "visible";
  }
}
