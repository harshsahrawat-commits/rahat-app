import { describe, expect, it } from "vitest";
import { blockFingerprint, documentBlocks } from "./blocks";
import { blocksFromMarkdown, documentFromMarkdown, inlineNodes } from "./markdown";

/** Ids in order, so a test can name them. */
function ids() {
  let n = 0;
  return () => `id${++n}`;
}

const kinds = (md: string) => blocksFromMarkdown(md, ids()).map((b) => b.type);

describe("Rahat's Markdown, made into a document's blocks", () => {
  it("makes headings, paragraphs, lists, a table, a divider, a page break and the letterhead", () => {
    const md = [
      "[The school's letterhead]",
      "## Parent-teacher meeting",
      "",
      "Dear parents,",
      "",
      "The meeting is on **14 November** at *10 am*.",
      "",
      "- Bring the diary",
      "- Sign the form",
      "",
      "1. First",
      "2. Second",
      "",
      "| Class | Time |",
      "| --- | --- |",
      "| 4-A | 10 am |",
      "",
      "---",
      "[Page break]",
      "Principal",
    ].join("\n");
    expect(kinds(md)).toEqual(["letterhead", "heading", "paragraph", "paragraph", "bulletList", "orderedList", "table", "horizontalRule", "pageBreak", "paragraph"]);
    const made = documentFromMarkdown(md, ids());
    expect(made.ok).toBe(true);
  });

  it("gives every block a new lasting id, the editor's way", () => {
    const blocks = blocksFromMarkdown("# A\n\nB\n\n- c", ids());
    expect(blocks.map((b) => (b.attrs as { id: string }).id)).toEqual(["id1", "id2", "id4"]);
  });

  it("keeps a line break inside a paragraph, as a letter's address needs", () => {
    const [p] = blocksFromMarkdown("NextGen School\nSector 21, Dwarka\nNew Delhi", ids());
    expect((p!.content as { type: string }[]).map((n) => n.type)).toEqual(["text", "hardBreak", "text", "hardBreak", "text"]);
  });

  it("nests a list indented by two spaces, and a numbered list keeps its first number", () => {
    const [l] = blocksFromMarkdown("- Diary\n  1. Front page\n  2. Back page\n- Form", ids());
    const items = l!.content as { content: { type: string }[] }[];
    expect(items).toHaveLength(2);
    expect(items[0]!.content.map((n) => n.type)).toEqual(["paragraph", "orderedList"]);
    const [o] = blocksFromMarkdown("3. Third\n4. Fourth", ids());
    expect((o!.attrs as { start: number }).start).toBe(3);
  });

  it("makes the first row a heading row only when a rule line follows it", () => {
    const [headed] = blocksFromMarkdown("| A | B |\n|---|---|\n| 1 | 2 |", ids());
    const rows = headed!.content as { content: { type: string }[] }[];
    expect(rows).toHaveLength(2);
    expect(rows[0]!.content.map((c) => c.type)).toEqual(["tableHeader", "tableHeader"]);
    const [plain] = blocksFromMarkdown("| A | B |\n| 1 |", ids());
    const plainRows = plain!.content as { content: { type: string }[] }[];
    expect(plainRows.map((r) => r.content.map((c) => c.type))).toEqual([
      ["tableCell", "tableCell"],
      ["tableCell", "tableCell"],
    ]);
  });

  it("reads bold, italic and underline, and keeps a lone star or an underscore inside a word as it is", () => {
    expect(inlineNodes("a **b** *c* <u>d</u> _e_")).toEqual([
      { type: "text", text: "a " },
      { type: "text", text: "b", marks: [{ type: "bold" }] },
      { type: "text", text: " " },
      { type: "text", text: "c", marks: [{ type: "italic" }] },
      { type: "text", text: " " },
      { type: "text", text: "d", marks: [{ type: "underline" }] },
      { type: "text", text: " " },
      { type: "text", text: "e", marks: [{ type: "italic" }] },
    ]);
    expect(inlineNodes("Fee: Rs 500*")).toEqual([{ type: "text", text: "Fee: Rs 500*" }]);
    expect(inlineNodes("roll_no and admission_no")).toEqual([{ type: "text", text: "roll_no and admission_no" }]);
    expect(inlineNodes("\\*not italic\\*")).toEqual([{ type: "text", text: "*not italic*" }]);
  });

  it("keeps links, pictures and HTML as plain words, never as anything else", () => {
    const made = documentFromMarkdown('[a link](https://example.com) ![p](https://example.com/x.png) <script>alert(1)</script> <b>bold</b>', ids());
    expect(made.ok).toBe(true);
    const text = JSON.stringify(made.ok ? made.body : null);
    expect(text).not.toMatch(/"type":"(link|image)"/);
    expect(documentBlocks(made.ok ? made.body : null)[0]!.text).toBe("[a link](https://example.com) ![p](https://example.com/x.png) <script>alert(1)</script> <b>bold</b>");
  });

  it("makes nothing of empty words", () => {
    expect(blocksFromMarkdown("  \n\n ")).toEqual([]);
  });
});

describe("what Rahat read, written again", () => {
  it("comes back as the same blocks, whatever their ids", () => {
    const md = "## Heading\n\nA **bold** and *<u>underlined</u>* line\nwith a break\n\n- One\n- Two\n  1. Nested\n\n| Class | Time |\n| --- | --- |\n| 4-A | 10 \\| 11 am |\n\n---\n\n[Page break]\n\n[The school's letterhead]";
    const first = blocksFromMarkdown(md, ids());
    const again = blocksFromMarkdown(documentBlocks({ type: "doc", content: first }).map((b) => b.text).join("\n\n"), ids());
    expect(again.map(blockFingerprint)).toEqual(first.map(blockFingerprint));
  });
});
