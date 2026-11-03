import { describe, expect, it } from "vitest";
import { Node as PmNode } from "@tiptap/pm/model";
import { documentSchema } from "./schema";
import { placeDecorations, placeRange } from "./places";

/**
 * The places Rahat left on a rebuilt card, marked on the page: the words the
 * card calls a place, in its block (a paragraph or a table), the whole block
 * when those words were changed, the words anywhere when the block is gone,
 * and nothing when neither is on the page.
 */

const p = (id: string, ...content: unknown[]) => ({ type: "paragraph", attrs: { id }, content });
const t = (text: string) => ({ type: "text", text });
const cell = (type: "tableHeader" | "tableCell", id: string, words?: string) => ({ type, content: [words ? p(id, t(words)) : p(id)] });
const doc = PmNode.fromJSON(documentSchema(), {
  type: "doc",
  content: [
    p("name", t("Name: "), { type: "field", attrs: { key: "child.name", label: "Name" } }, t("   House: ")),
    {
      type: "table",
      attrs: { id: "health" },
      content: [
        { type: "tableRow", content: [cell("tableHeader", "h1", "Height"), cell("tableHeader", "h2", "Weight")] },
        { type: "tableRow", content: [cell("tableCell", "c1"), cell("tableCell", "c2")] },
      ],
    },
    p("sign", t("Signature of the parent")),
  ],
});

const marked = (places: { id: string; block: string | null; label: string }[]) =>
  placeDecorations(doc, places)
    .find()
    .map((d) => ({ words: doc.textBetween(d.from, d.to, " "), place: (d as unknown as { type: { attrs: Record<string, string> } }).type.attrs["data-place"] }));

describe("placeDecorations", () => {
  it("marks the words the card calls the place, in the block it sits in", () => {
    expect(marked([{ id: "u1", block: "name", label: "House" }])).toEqual([{ words: "House", place: "u1" }]);
    expect(marked([{ id: "u2", block: "health", label: "Weight" }])).toEqual([{ words: "Weight", place: "u2" }]);
  });

  it("marks the whole block when its words were changed, and the words anywhere when the block is gone", () => {
    const whole = placeRange(doc, { id: "u3", block: "health", label: "Blood group" });
    expect(whole).toMatchObject({ whole: true });
    expect(doc.nodeAt(whole!.from)?.type.name).toBe("table");
    expect(marked([{ id: "u4", block: "removed", label: "Signature" }])).toEqual([{ words: "Signature", place: "u4" }]);
    expect(marked([{ id: "u5", block: null, label: "Height" }])).toEqual([{ words: "Height", place: "u5" }]);
  });

  it("marks nothing for a place that is nowhere on the page", () => {
    expect(placeRange(doc, { id: "u6", block: "removed", label: "Blood group" })).toBeNull();
    expect(placeRange(doc, { id: "u7", block: null, label: "  " })).toBeNull();
    expect(marked([])).toEqual([]);
  });
});
