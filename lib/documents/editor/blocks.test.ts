import { describe, expect, it } from "vitest";
import { blockFingerprint, blockMarkdown, blockRef, bodyFingerprint, documentBlocks, topBlocks } from "./blocks";

const text = (t: string, marks: string[] = []) => ({ type: "text", text: t, ...(marks.length ? { marks: marks.map((type) => ({ type })) } : {}) });
const para = (id: string | null, ...content: unknown[]) => ({ type: "paragraph", attrs: { id, textAlign: null }, content });
const item = (...content: unknown[]) => ({ type: "listItem", content });
const cell = (words: string, kind = "tableCell") => ({ type: kind, attrs: { colspan: 1, rowspan: 1, colwidth: null }, content: [para(null, text(words))] });

const CIRCULAR = {
  type: "doc",
  content: [
    { type: "letterhead", attrs: { id: "lh" } },
    { type: "heading", attrs: { id: "h1", level: 2, textAlign: "center" }, content: [text("Parent-teacher meeting")] },
    para("p1", text("Dear parents, the meeting is on "), text("14 November", ["bold"]), text(" at "), text("10 am", ["italic", "underline"]), text(".")),
    para("p2", text("Child: "), { type: "field", attrs: { key: "child.name", label: "Child's name" } }),
    {
      type: "bulletList",
      attrs: { id: "l1" },
      content: [item(para(null, text("Bring the diary"))), item(para(null, text("Sign the form")), { type: "orderedList", attrs: { id: null, start: 1, type: null }, content: [item(para(null, text("Front page")))] })],
    },
    { type: "orderedList", attrs: { id: "l2", start: 3, type: null }, content: [item(para(null, text("Third"))), item(para(null, text("Fourth")))] },
    { type: "table", attrs: { id: "t1" }, content: [{ type: "tableRow", content: [cell("Class", "tableHeader"), cell("Time", "tableHeader")] }, { type: "tableRow", content: [cell("4-A"), cell("10 | 11 am")] }] },
    { type: "image", attrs: { id: "i1", src: "data:image/png;base64,AAAA", alt: "School logo", width: null } },
    { type: "horizontalRule", attrs: { id: "hr" } },
    { type: "pageBreak", attrs: { id: "pb" } },
    para(null, text("No id yet")),
  ],
};

describe("a document read block by block", () => {
  it("names each block at the top of the page by its id, or by its place when it has none", () => {
    const blocks = documentBlocks(CIRCULAR);
    expect(blocks.map((b) => [b.ref, b.kind])).toEqual([
      ["lh", "letterhead"],
      ["h1", "heading 2"],
      ["p1", "paragraph"],
      ["p2", "paragraph"],
      ["l1", "bulleted list"],
      ["l2", "numbered list"],
      ["t1", "table"],
      ["i1", "picture"],
      ["hr", "divider"],
      ["pb", "page break"],
      ["#11", "paragraph"],
    ]);
    expect(blockRef({ type: "paragraph" }, 0)).toBe("#1");
  });

  it("writes each block's words as Markdown, and says what a block with no words is", () => {
    const words = documentBlocks(CIRCULAR).map((b) => b.text);
    expect(words).toEqual([
      "[The school's letterhead]",
      "## Parent-teacher meeting",
      "Dear parents, the meeting is on **14 November** at *<u>10 am</u>*.",
      "Child: [Child's name]",
      "- Bring the diary\n- Sign the form\n  1. Front page",
      "3. Third\n4. Fourth",
      "| Class | Time |\n| --- | --- |\n| 4-A | 10 \\| 11 am |",
      "[Picture: School logo]",
      "---",
      "[Page break]",
      "No id yet",
    ]);
  });

  it("reads a signature place as a block of its own, which Rahat can write back", () => {
    const blocks = documentBlocks({
      type: "doc",
      content: [
        { type: "signaturePlace", attrs: { id: "s1", textAlign: null } },
        { type: "signaturePlace", attrs: { id: "s2", textAlign: "right" } },
        { type: "signaturePlace", attrs: { id: "s3", textAlign: "center" } },
      ],
    });
    expect(blocks.map((b) => [b.ref, b.kind, b.text])).toEqual([
      ["s1", "signature place", "[Signature place]"],
      ["s2", "signature place", "[Signature place, right]"],
      ["s3", "signature place", "[Signature place, centred]"],
    ]);
  });

  it("never hands back a picture's bytes", () => {
    expect(JSON.stringify(documentBlocks(CIRCULAR))).not.toContain("base64");
  });

  it("keeps the spaces around bold words outside the stars", () => {
    expect(blockMarkdown(para("p", text("a"), text(" bold ", ["bold"]), text("b")))).toBe("a **bold** b");
  });

  it("reads nothing from what is not a document", () => {
    expect(documentBlocks(null)).toEqual([]);
    expect(documentBlocks({ type: "paragraph" })).toEqual([]);
    expect(topBlocks({ type: "doc" })).toEqual([]);
  });
});

describe("a block's fingerprint", () => {
  const p1 = CIRCULAR.content[2] as Record<string, unknown>;

  it("is the same whatever the block's ids or the order the database keeps its keys in", () => {
    const reordered = JSON.parse(JSON.stringify({ content: p1.content, attrs: { textAlign: null, id: "another-id" }, type: "paragraph" }));
    expect(blockFingerprint(reordered)).toBe(blockFingerprint(p1));
    // An attribute left out reads as the schema fills it in.
    expect(blockFingerprint({ type: "paragraph", content: p1.content })).toBe(blockFingerprint(p1));
  });

  it("changes when a word or a mark changes", () => {
    const changed = JSON.parse(JSON.stringify(p1));
    changed.content[1].text = "15 November";
    expect(blockFingerprint(changed)).not.toBe(blockFingerprint(p1));
    const unbolded = JSON.parse(JSON.stringify(p1));
    delete unbolded.content[1].marks;
    expect(blockFingerprint(unbolded)).not.toBe(blockFingerprint(p1));
    const centred = JSON.parse(JSON.stringify(p1));
    centred.attrs.textAlign = "center";
    expect(blockFingerprint(centred)).not.toBe(blockFingerprint(p1));
  });

  it("tells two blocks apart, and is short", () => {
    const prints = documentBlocks(CIRCULAR).map((b) => b.fingerprint);
    expect(new Set(prints).size).toBe(prints.length);
    for (const f of prints) expect(f).toMatch(/^[0-9a-z]{1,12}$/);
  });
});

describe("a layout's records and the whole page's fingerprint", () => {
  const chip = (key: string, label: string) => ({ type: "field", attrs: { key, label } });
  const body = { type: "doc", content: [para("p1", text("Name: "), chip("child.name", "Name")), para("p2", text("Signed."))] };

  it("reads a record's place as its label, or as its key for a layout", () => {
    expect(documentBlocks(body)[0]!.text).toBe("Name: [Name]");
    expect(documentBlocks(body, { recordKeys: true })[0]!.text).toBe("Name: {{child.name}}");
  });

  it("changes when a block is changed, moved, added or taken out, and not for the order of keys", () => {
    const print = bodyFingerprint(body);
    expect(bodyFingerprint(JSON.parse(JSON.stringify(body)))).toBe(print);
    expect(bodyFingerprint({ type: "doc", content: [body.content[1], body.content[0]] })).not.toBe(print);
    expect(bodyFingerprint({ type: "doc", content: [body.content[0]] })).not.toBe(print);
    expect(bodyFingerprint({ type: "doc", content: [body.content[0], para("p2", text("Signed!"))] })).not.toBe(print);
    expect(bodyFingerprint({ type: "doc", content: [{ content: [text("Signed.")], attrs: { textAlign: null, id: "p1" }, type: "paragraph" }, body.content[1]] })).not.toBe(print);
  });

  it("stays the same for what the page adds by itself as it shows a draft: ids for blocks with none, an empty last line", () => {
    const bare = { type: "doc", content: [para(null, text("Name: "), chip("child.name", "Name")), para(null, text("Signed."))] };
    expect(bodyFingerprint(bare)).toBe(bodyFingerprint(body));
    expect(bodyFingerprint({ type: "doc", content: [...body.content, { type: "paragraph", attrs: { id: "trail", textAlign: null } }] })).toBe(bodyFingerprint(body));
    expect(bodyFingerprint({ type: "doc", content: [body.content[0], { type: "paragraph", attrs: { id: "gap", textAlign: null } }, body.content[1]] })).not.toBe(bodyFingerprint(body));
  });
});
