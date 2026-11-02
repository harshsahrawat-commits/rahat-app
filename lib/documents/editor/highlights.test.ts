import { describe, expect, it } from "vitest";
import { Node as PmNode } from "@tiptap/pm/model";
import { documentSchema } from "./schema";
import { highlightDecorations } from "./highlights";

/**
 * The words a comment is about, found again on the page: in the block the
 * comment started in, across a field chip, inside a list or a table, and
 * nowhere when the words were changed.
 */

const p = (id: string, ...content: unknown[]) => ({ type: "paragraph", attrs: { id }, content });
const t = (text: string) => ({ type: "text", text });
const doc = PmNode.fromJSON(documentSchema(), {
  type: "doc",
  content: [
    p("a", t("The meeting is from 9:30 am in Room 204.")),
    p("b", t("Name: "), { type: "field", attrs: { key: "child.name", label: "Child's name" } }, t(" comes from 9:30 am too.")),
    { type: "bulletList", attrs: { id: "ul" }, content: [{ type: "listItem", content: [p("c", t("Bring the report card"))] }] },
  ],
});

const marked = (highlights: { id: string; block?: string; quote: string }[]) =>
  highlightDecorations(doc, highlights)
    .find()
    .map((d) => doc.textBetween(d.from, d.to));

describe("highlightDecorations", () => {
  it("tints the quoted words in the block the comment started in", () => {
    expect(marked([{ id: "1", block: "b", quote: "from 9:30 am" }])).toEqual(["from 9:30 am"]);
    const [d] = highlightDecorations(doc, [{ id: "1", block: "b", quote: "from 9:30 am" }]).find();
    // The second paragraph's words, after the field chip, not the first paragraph's.
    expect(d!.from).toBeGreaterThan(doc.child(0).nodeSize);
  });

  it("finds words inside a list from the list's own id, and anywhere when the block is gone", () => {
    expect(marked([{ id: "1", block: "ul", quote: "report card" }])).toEqual(["report card"]);
    expect(marked([{ id: "1", block: "removed", quote: "Room 204" }])).toEqual(["Room 204"]);
    expect(marked([{ id: "1", quote: "Room 204" }])).toEqual(["Room 204"]);
  });

  it("marks nothing when the words were changed", () => {
    expect(marked([{ id: "1", block: "a", quote: "Room 112" }, { id: "2", quote: "  " }])).toEqual([]);
  });
});
