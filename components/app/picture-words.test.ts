// @vitest-environment happy-dom
// The words in the picture that goes with Feedback stand as they stood on the page (picture-words.ts). Safari on
// Harsh's Mac, zoomed to 115%, drew "Your Clas…" for "Your Class" and broke "Sat, 19 Dec" over two lines (22 December
// 2026). The stand-in page has no layout of its own, so each test says where Safari had put the words.

import { afterEach, describe, expect, it, vi } from "vitest";
import { keepWordsAsSeen } from "./picture-words";

type Line = { left?: number; top?: number; width: number; height?: number };
const rect = ({ left = 0, top = 0, width, height = 20 }: Line) => new DOMRect(left, top, width, height);

/** Where the browser had put the text of a node, and the boxes of an element, by the words they hold. */
let placed: Record<string, Line[]> = {};
const where = (words: string | null) => (placed[(words ?? "").trim()] ?? []).map(rect) as unknown as DOMRectList;

/** The page as it stood, and the library's copy of it, with the words the library had already shortened. */
function draw(html: string, lines: Record<string, Line[]>, shortened: Record<string, string> = {}) {
  placed = lines;
  // A browser always answers how spaces are treated; the stand-in page answers only from a style sheet.
  document.body.innerHTML = `<style>* { white-space: normal }</style>${html}`;
  vi.spyOn(Range.prototype, "getClientRects").mockImplementation(function (this: Range) {
    return where(this.startContainer.childNodes[this.startOffset]?.textContent ?? this.startContainer.textContent);
  });
  for (const el of document.body.querySelectorAll<HTMLElement>("*")) {
    el.getClientRects = () => where(el.textContent);
    el.getBoundingClientRect = () => rect({ width: Number(el.dataset.width ?? 0) });
  }
  const copy = document.body.cloneNode(true) as HTMLElement;
  const seen = [...document.body.querySelectorAll("*")];
  const copies = [...copy.querySelectorAll<HTMLElement>("*")];
  const onScreen = new Map<unknown, unknown>(copies.map((c, i) => [c, seen[i]]));
  for (const c of copies) if (c.childElementCount === 0 && shortened[c.textContent ?? ""]) c.textContent = shortened[c.textContent ?? ""];
  keepWordsAsSeen(copy, onScreen);
  return (id: string) => copy.querySelector<HTMLElement>(`#${id}`)!;
}

afterEach(() => {
  vi.restoreAllMocks();
  document.body.innerHTML = "";
});

const cutWithDots = "overflow: hidden; text-overflow: ellipsis; white-space: nowrap";

describe("the words in the picture of a page", () => {
  it("are whole in the side menu when the page showed them whole: Your Class, never Your Clas…", () => {
    const copy = draw(`<span id="row" data-width="94.5" style="${cutWithDots}">Your Class</span>`, { "Your Class": [{ width: 94.5 }] }, { "Your Class": "Your Clas…" });
    expect(copy("row").textContent).toBe("Your Class");
    expect(copy("row").style.textOverflow).toBe("clip");
    expect(copy("row").style.overflow).toBe("visible");
  });

  it("are whole too where the row holds a link inside it, and the link stays in the picture", () => {
    const copy = draw(`<p id="row" data-width="80" style="${cutWithDots}"><a id="link">Students</a></p>`, { Students: [{ width: 80 }] });
    expect(copy("row").style.textOverflow).toBe("clip");
    expect(copy("link").textContent).toBe("Students");
  });

  it("stay cut where the page itself cut them: a long document name keeps its dots", () => {
    const copy = draw(`<span id="row" data-width="120" style="${cutWithDots}">Term plan for Class 8 Science</span>`, { "Term plan for Class 8 Science": [{ width: 260 }] }, { "Term plan for Class 8 Science": "Term plan for…" });
    expect(copy("row").textContent).toBe("Term plan for…");
    expect(copy("row").style.textOverflow).toBe("ellipsis");
  });

  it("stay on one line in a button that showed them on one line: Sat, 19 Dec", () => {
    const copy = draw(`<button id="day">Sat, 19 Dec</button>`, { "Sat, 19 Dec": [{ width: 82 }] });
    expect(copy("day").style.whiteSpace).toBe("nowrap");
  });

  it("keep a paragraph's own lines free to break, also beside a label on one line", () => {
    const words = "Attendance can be changed for 7 days, today included.";
    const copy = draw(`<div id="note" style="display: flex">Note <p id="long">${words}</p></div>`, { Note: [{ width: 40 }], [words]: [{ width: 300 }, { width: 120, top: 24 }] });
    expect(copy("note").style.whiteSpace).toBe("nowrap");
    expect(copy("long").style.whiteSpace).toBe("normal");
  });

  it("keep a long heading on its two lines, though the lines of a large heading stand so close that their boxes touch", () => {
    // Measured in Chrome: a notice's title, 32 pixels high in lines of 1.15.
    const title = "Sports Day on Saturday 26 December: what each child brings and when the buses leave";
    const copy = draw(`<h1 id="title">${title}</h1>`, { [title]: [{ top: 6, width: 700, height: 40 }, { top: 42.8, width: 420, height: 40 }] });
    expect(copy("title").style.whiteSpace).toBe("normal");
  });

  it("stay on one line beside a taller chip or a raised letter", () => {
    const copy = draw(`<p id="line">Marks due <b id="chip">Today</b></p>`, { "Marks due": [{ top: 4, width: 80 }], Today: [{ top: 0, width: 50, height: 28 }] });
    expect(copy("line").style.whiteSpace).toBe("nowrap");
  });

  it("break where a link or a chip after them had gone to the next line", () => {
    const copy = draw(`<p id="line">Nobody has marked it yet. <a id="link">Ask a colleague</a></p>`, { "Nobody has marked it yet.": [{ width: 180 }], "Ask a colleague": [{ width: 110, top: 24 }] });
    expect(copy("line").style.whiteSpace).toBe("normal");
    expect(copy("link").style.whiteSpace).toBe("nowrap");
  });

  it("keep the spaces a teacher typed in a document", () => {
    const copy = draw(`<p id="typed" style="white-space: pre-wrap">Name:    Class:</p>`, { "Name:    Class:": [{ width: 140 }] });
    expect(copy("typed").style.whiteSpace).toBe("pre");
  });

  it("are left as the library drew them when it does not say which part of the page is which", () => {
    document.body.innerHTML = `<button id="day">Sat, 19 Dec</button>`;
    const copy = document.body.cloneNode(true) as HTMLElement;
    expect(() => keepWordsAsSeen(copy, undefined)).not.toThrow();
    expect(copy.innerHTML).toBe(document.body.innerHTML);
  });
});
