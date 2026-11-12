import { describe, expect, it } from "vitest";
import { Node as PmNode } from "@tiptap/pm/model";
import { EditorState } from "@tiptap/pm/state";
import { checkSlideText, MAX_SLIDE_TEXT_CHARS, slideTextEditorExtensions, slideTextFits, slideTextLimitPlugin, slideTextSchema } from "./slide-text";

/**
 * A slide's text box words: paragraphs and two levels of points, bold,
 * italic and underline, aligned three ways, and nothing else.
 */

const p = (text: string, attrs: Record<string, unknown> = {}) => ({ type: "paragraph", attrs, content: text ? [{ type: "text", text }] : [] });
const doc = (...content: unknown[]) => ({ type: "doc", content });
const list = (type: string, ...items: unknown[][]) => ({ type, content: items.map((content) => ({ type: "listItem", content })) });

describe("a slide's text box", () => {
  it("knows only paragraphs, points and the three marks", () => {
    const s = slideTextSchema();
    expect(Object.keys(s.nodes).sort()).toEqual(["bulletList", "doc", "hardBreak", "listItem", "orderedList", "paragraph", "text"].sort());
    expect(Object.keys(s.marks).sort()).toEqual(["bold", "italic", "underline"]);
  });

  it("keeps paragraphs, points and sub-points, with marks and alignment", () => {
    const body = doc(
      p("PTM on Saturday", { textAlign: "center" }),
      list("bulletList", [p("Unit Test 2 results")], [p("Attendance"), list("bulletList", [p("November")])]),
      { type: "paragraph", content: [{ type: "text", text: "Bring the diary", marks: [{ type: "bold" }, { type: "underline" }] }] },
    );
    const checked = checkSlideText(body);
    expect(checked.ok).toBe(true);
  });

  it("drops what it does not know and refuses blocks a slide never holds", () => {
    expect(checkSlideText(doc({ type: "heading", attrs: { level: 1 }, content: [{ type: "text", text: "Hi" }] }))).toEqual({ ok: false, problem: "block" });
    expect(checkSlideText(doc({ type: "image", attrs: { src: "x" } }))).toEqual({ ok: false, problem: "block" });
    expect(checkSlideText({ type: "paragraph" })).toEqual({ ok: false, problem: "shape" });
    expect(checkSlideText(null)).toEqual({ ok: false, problem: "shape" });
  });

  it("refuses justified text and a third level of points", () => {
    expect(checkSlideText(doc(p("x", { textAlign: "justify" })))).toEqual({ ok: false, problem: "attribute" });
    const deep = doc(list("bulletList", [p("1"), list("bulletList", [p("2"), list("bulletList", [p("3")])])]));
    expect(checkSlideText(deep)).toEqual({ ok: false, problem: "deep" });
    const two = doc(list("orderedList", [p("1"), list("bulletList", [p("2")])]));
    expect(checkSlideText(two).ok).toBe(true);
  });

  it("holds at most its limit of characters", () => {
    expect(checkSlideText(doc(p("a".repeat(MAX_SLIDE_TEXT_CHARS)))).ok).toBe(true);
    expect(checkSlideText(doc(p("a".repeat(MAX_SLIDE_TEXT_CHARS + 1))))).toEqual({ ok: false, problem: "long" });
  });

  it("is kept within its limits while it is typed in, so every save passes the check", () => {
    const node = (body: unknown) => PmNode.fromJSON(slideTextSchema(), body as Record<string, unknown>);
    expect(slideTextFits(node(doc(list("bulletList", [p("1"), list("bulletList", [p("2")])]))))).toBe(true);
    expect(slideTextFits(node(doc(list("bulletList", [p("1"), list("bulletList", [p("2"), list("bulletList", [p("3")])])]))))).toBe(false);
    expect(slideTextFits(node(doc(p("a".repeat(MAX_SLIDE_TEXT_CHARS + 1)))))).toBe(false);

    let state = EditorState.create({ doc: node(doc(p("a".repeat(MAX_SLIDE_TEXT_CHARS - 2)))), plugins: [slideTextLimitPlugin()] });
    state = state.apply(state.tr.insertText("bc", 1));
    expect(state.doc.textContent).toHaveLength(MAX_SLIDE_TEXT_CHARS);
    state = state.apply(state.tr.insertText("d", 1));
    expect(state.doc.textContent).toHaveLength(MAX_SLIDE_TEXT_CHARS);
    expect(slideTextEditorExtensions().map((e) => e.name)).toContain("slideTextLimits");
  });
});
