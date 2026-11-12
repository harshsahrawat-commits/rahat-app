import { describe, expect, it } from "vitest";
import { applyLayout, isEmptyBox, LAYOUT_IDS, LAYOUTS, newSlide } from "./layouts";
import { checkDeck, type Box, type Slide } from "./model";
import { textFromLines, textPlain } from "./text";

/** The eight layouts a slide starts from, and moving a slide into another. */

let n = 0;
const id = () => `id-${(n += 1)}`;
const FILE = "0b6c1c5e-3f0a-4a8e-9a39-1d2f5c7e8a90";

describe("the layouts", () => {
  it("are the eight the owner agreed, by the names the editor shows", () => {
    expect(LAYOUT_IDS.map((l) => LAYOUTS[l].name)).toEqual([
      "Title",
      "Title and points",
      "Two columns",
      "Picture and words",
      "Table",
      "Chart",
      "Section heading",
      "Blank",
    ]);
  });

  it("each start a slide that passes the deck's check, its boxes empty", () => {
    for (const layout of LAYOUT_IDS) {
      const slide = newSlide(layout, id);
      expect(checkDeck({ type: "slides", version: 1, theme: "white", slides: [slide] }).ok).toBe(true);
      expect(slide.boxes.every(isEmptyBox)).toBe(true);
    }
  });

  it("leave the bottom right corner clear for the school's logo, except on the title slide", () => {
    for (const layout of LAYOUT_IDS.filter((l) => l !== "title")) {
      for (const slot of LAYOUTS[layout].slots) expect(slot.y + slot.h <= 90 || slot.x + slot.w <= 80).toBe(true);
    }
  });

  it("give a title and points slide a bulleted box", () => {
    const body = newSlide("title-points", id).boxes[1]!;
    expect(body.kind === "text" && (body.text as { content: { type: string }[] }).content[0]!.type).toBe("bulletList");
  });
});

describe("changing a slide's layout", () => {
  const filled = (): Slide => {
    const slide = newSlide("title-points", id);
    const [title, body] = slide.boxes as [Box & { kind: "text" }, Box & { kind: "text" }];
    return {
      ...slide,
      notes: "Say hello",
      boxes: [
        { ...title, text: textFromLines(["Unit Test 2"]) },
        { ...body, text: textFromLines(["Maths up", "English steady"], { points: "bullet" }) },
        { id: "pic", kind: "picture", x: 60, y: 60, w: 20, h: 20, file: FILE, iw: 800, ih: 600 },
      ],
    };
  };

  it("moves words, pictures and the title into the new layout's places, in order", () => {
    const next = applyLayout(filled(), "picture-words", id);
    expect(next.layout).toBe("picture-words");
    expect(next.notes).toBe("Say hello");
    const [title, picture, words] = next.boxes;
    expect(title!.kind === "text" && textPlain(title!.text)).toBe("Unit Test 2");
    expect(picture).toMatchObject({ id: "pic", kind: "picture", x: 5, y: 22, w: 43.5, h: 67, file: FILE });
    expect(words).toMatchObject({ kind: "text", role: "body", x: 51.5, y: 22 });
    expect(next.boxes).toHaveLength(3);
  });

  it("keeps where it was anything the new layout has no place for, so nothing is lost", () => {
    const next = applyLayout(filled(), "table", id);
    expect(next.boxes.map((b) => b.kind)).toEqual(["text", "table", "text", "picture"]);
    expect(next.boxes[2]).toMatchObject({ x: 5, y: 22, w: 90, h: 67 });
    expect(next.boxes[3]).toMatchObject({ id: "pic", x: 60, y: 60 });
  });

  it("drops empty boxes, and blank keeps only what is filled", () => {
    const empty = newSlide("two-columns", id);
    expect(applyLayout(empty, "blank", id).boxes).toEqual([]);
    expect(applyLayout(filled(), "blank", id).boxes).toHaveLength(3);
  });

  it("never puts a title's words into a place for points, or points into a title's place", () => {
    const slide = filled();
    const onlyBody: Slide = { ...slide, boxes: [slide.boxes[1]!] };
    const next = applyLayout(onlyBody, "title", id);
    // The title slide's title stays empty; the points become its subtitle.
    expect(isEmptyBox(next.boxes[0]!)).toBe(true);
    expect(next.boxes[1]).toMatchObject({ role: "subtitle", size: 24 });
  });
});
