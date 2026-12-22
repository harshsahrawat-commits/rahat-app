// @vitest-environment happy-dom
// The icons and charts in the picture that goes with Feedback keep their shape (picture-icons.ts). On a zoomed page
// Safari reports some parts of a drawing smaller than they are: before version 27 every part, so the side menu's
// People icon came out broken, and in version 27 now and then (both seen on 22 December 2026). The stand-in page has
// no such browser, so each test gives the library's copy the wrong sizes, and the answers are the sizes the drawing
// itself gives.

import { describe, expect, it } from "vitest";
import { keepIconsAsSeen } from "./picture-icons";

const SIZES = ["x", "y", "width", "height", "rx", "ry", "cx", "cy", "r"];

/** The library's copy of a drawing, with each part's sizes as the browser reported them: divided by the part's zoom. */
function draw(html: string, zoomOf: (part: Element) => number) {
  const copy = document.createElement("div");
  copy.innerHTML = html;
  for (const part of copy.querySelectorAll<SVGElement>("svg *")) {
    for (const name of SIZES) if (part.hasAttribute(name)) part.style.setProperty(name, `${Number(part.getAttribute(name)) / zoomOf(part)}px`);
  }
  keepIconsAsSeen(copy);
  return (id: string, name: string) => copy.querySelector<SVGElement>(`#${id}`)!.style.getPropertyValue(name);
}

const people = `<svg id="icon" viewBox="0 0 24 24"><path d="M16 2v2" /><rect id="card" width="18" height="18" x="3" y="4" rx="2" /><circle id="head" cx="12" cy="11" r="3" /></svg>`;

const whole = { card: { width: "18px", height: "18px", x: "3px", y: "4px", rx: "2px" }, head: { cx: "12px", cy: "11px", r: "3px" } };
function expectWhole(size: (id: string, name: string) => string) {
  for (const [id, sizes] of Object.entries(whole)) for (const [name, is] of Object.entries(sizes)) expect(`${id} ${name} ${size(id, name)}`).toBe(`${id} ${name} ${is}`);
}

describe("the icons and charts in the picture of a page", () => {
  it("keep their shape on a page zoomed to 115%: the People icon's card and head stand where the icon has them", () => {
    expectWhole(draw(people, () => 1.15));
  });

  it("keep their shape when Safari reports one part right and the next one wrong", () => {
    expectWhole(draw(people, (part) => (part.id === "card" ? 1 : 1.15)));
    expectWhole(draw(people, (part) => (part.id === "card" ? 1.15 : 1)));
  });

  it("stay as they are in a browser that reports them right", () => {
    expectWhole(draw(people, () => 1));
  });

  it("keep a size given as a share of the drawing", () => {
    const copy = document.createElement("div");
    copy.innerHTML = `<svg><rect id="paper" width="100%" height="40" style="width: 60%" /></svg>`;
    keepIconsAsSeen(copy);
    expect(copy.querySelector<SVGElement>("#paper")!.style.width).toBe("100%");
  });
});
