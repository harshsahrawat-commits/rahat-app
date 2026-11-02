import { describe, expect, it } from "vitest";
import { Node as PmNode } from "@tiptap/pm/model";
import { NodeSelection, Selection, TextSelection } from "@tiptap/pm/state";
import { documentSchema } from "./schema";
import { openingSelection } from "./opening";

/**
 * A page opens with the cursor in its first line of text, never with the
 * letterhead (or another of Rahat's blocks) selected, so a letter typed
 * straight after opening cannot replace it.
 */

const make = (...content: unknown[]) => PmNode.fromJSON(documentSchema(), { type: "doc", content });
const p = (text: string) => ({ type: "paragraph", content: [{ type: "text", text }] });

describe("openingSelection", () => {
  it("puts the cursor at the start of the first line after the letterhead, where ProseMirror would select the letterhead", () => {
    const doc = make({ type: "letterhead" }, p("Dear parents,"), p("The trip is on Friday."));
    expect(Selection.atStart(doc)).toBeInstanceOf(NodeSelection);
    const at = openingSelection(doc)!;
    expect(at).toBeInstanceOf(TextSelection);
    expect(at.empty).toBe(true);
    expect(at.$from.parent.textContent).toBe("Dear parents,");
    expect(at.$from.parentOffset).toBe(0);
  });

  it("finds the first line inside a table, past a page break", () => {
    const doc = make(
      { type: "letterhead" },
      { type: "pageBreak" },
      { type: "table", content: [{ type: "tableRow", content: [{ type: "tableCell", content: [p("Name")] }] }] },
    );
    expect(openingSelection(doc)!.$from.parent.textContent).toBe("Name");
  });

  it("is the page's start on a page that opens with text, and nothing on a page with no line of text", () => {
    expect(openingSelection(make(p("Hello")))!.from).toBe(1);
    expect(openingSelection(make({ type: "letterhead" }))).toBeNull();
  });
});
