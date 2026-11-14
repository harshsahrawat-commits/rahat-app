import { describe, expect, it } from "vitest";
import { blockFingerprint, documentBlocks } from "./blocks";
import { blocksFromMarkdown, documentFromMarkdown, inlineNodes, unknownRecordNames, withRecordPlaces } from "./markdown";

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
      "[Signature place]",
      "Principal",
    ].join("\n");
    expect(kinds(md)).toEqual(["letterhead", "heading", "paragraph", "paragraph", "bulletList", "orderedList", "table", "horizontalRule", "pageBreak", "signaturePlace", "paragraph"]);
    const made = documentFromMarkdown(md, ids());
    expect(made.ok).toBe(true);
  });

  it("makes a signature place of its own line, aligned as Rahat read it, even straight under a line of words", () => {
    const blocks = blocksFromMarkdown(
      "Yours sincerely,\n[Signature place, right]\nPrincipal\n\n[signature place, centred]\n\n[Signature place]\n\n[Signature place, centered]\n\n[Signature place, center]\n\n[Signature place, centre]\n\n[Signature place, left]",
      ids(),
    );
    expect(blocks.map((b) => [b.type, (b.attrs as { textAlign?: string }).textAlign ?? null])).toEqual([
      ["paragraph", null],
      ["signaturePlace", "right"],
      ["paragraph", null],
      ["signaturePlace", "center"],
      ["signaturePlace", null],
      // Both spellings, with or without "-ed".
      ["signaturePlace", "center"],
      ["signaturePlace", "center"],
      ["signaturePlace", "center"],
      ["signaturePlace", null],
    ]);
    // What Rahat reads of a place, it writes back the same.
    for (const block of blocks.filter((b) => b.type === "signaturePlace")) {
      const [again] = blocksFromMarkdown(documentBlocks({ type: "doc", content: [block] })[0]!.text, ids());
      expect(again!.type).toBe("signaturePlace");
      expect((again!.attrs as { textAlign?: string }).textAlign).toBe((block.attrs as { textAlign?: string }).textAlign);
    }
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

describe("records' places in a layout", () => {
  const place = (key: string) => (["child.name", "child.roll_no", "subjects.marks"].includes(key) ? { type: "field", attrs: { key, label: key } } : null);

  it("makes each {{key}} Rahat keeps into the record's place, keeping marks on the words beside it", () => {
    const [p] = withRecordPlaces(blocksFromMarkdown("Name: **{{child.name}} ({{ child.roll_no }})** and {{child.blood_group}}", ids()), place);
    expect(p!.content).toEqual([
      { type: "text", text: "Name: " },
      { type: "field", attrs: { key: "child.name", label: "child.name" } },
      { type: "text", text: " (", marks: [{ type: "bold" }] },
      { type: "field", attrs: { key: "child.roll_no", label: "child.roll_no" } },
      { type: "text", text: ")", marks: [{ type: "bold" }] },
      { type: "text", text: " and {{child.blood_group}}" },
    ]);
  });

  it("reaches table cells, and reads back as it was written", () => {
    const md = "| Subject | Marks |\n| --- | --- |\n| Maths | {{subjects.marks}} |";
    const made = withRecordPlaces(blocksFromMarkdown(md, ids()), place);
    expect(JSON.stringify(made)).toContain('"key":"subjects.marks"');
    expect(documentBlocks({ type: "doc", content: made }, { recordKeys: true })[0]!.text).toBe(md);
    expect(documentBlocks({ type: "doc", content: made })[0]!.text).toContain("[subjects.marks]");
  });

  it("names the keys Rahat does not keep, once each", () => {
    expect(unknownRecordNames("{{child.name}} {{child.blood_group}} {{ child.blood_group }} {{Name}}", place)).toEqual(["child.blood_group", "Name"]);
    expect(unknownRecordNames("No records here {single}", place)).toEqual([]);
  });
});
