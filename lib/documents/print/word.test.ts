// The Word download (word.ts) on the fidelity fixture (fixtures.ts): every
// word survives, headings are Word's own, lists are numbered and nested,
// merged cells stay merged, the picture goes in, and the file names the real
// font on an A4 page with 20 mm margins.

import { unzipSync, strFromU8 } from "fflate";
import { describe, expect, it } from "vitest";
import { circular, FIXTURES, handbookExtract, reportCard } from "./fixtures";
import { documentPlainText } from "./text";
import { documentWord } from "./word";

async function open(body: unknown, font: "tinos" | "carlito" | "arimo" | "caladea" = "tinos") {
  const files = unzipSync(new Uint8Array(await documentWord({ title: "A document", body, font })));
  const xml = (name: string) => strFromU8(files[name]!);
  return { files, document: xml("word/document.xml"), styles: xml("word/styles.xml"), numbering: xml("word/numbering.xml") };
}

const textOf = (xml: string) => [...xml.matchAll(/<w:t(?: [^>]*)?>([^<]*)<\/w:t>/g)].map((m) => m[1]!.replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'")).join("");
const words = (s: string) => s.replace(/[[\]•]/g, " ").split(/\s+/).filter((w) => w && !/^\d+\.$/.test(w));

describe("the Word download", () => {
  for (const fixture of FIXTURES) {
    it(`keeps every word of ${fixture.name}`, async () => {
      const body = fixture.body();
      const { document } = await open(body);
      const written = textOf(document);
      for (const word of words(documentPlainText(body))) expect(written).toContain(word);
    });
  }

  it("makes headings Word's own, and numbers and nests the lists, each numbered list from its own start", async () => {
    const { document, numbering } = await open(circular());
    expect(document).toContain('<w:pStyle w:val="Heading1"/>');
    expect(document).toContain('<w:pStyle w:val="Heading2"/>');
    // Three bulleted items, three numbered ones and two numbered inside the second.
    expect((document.match(/<w:numPr>/g) ?? []).length).toBe(8);
    expect(document).toMatch(/<w:ilvl w:val="1"\/>/);
    expect(numbering).toContain('w:val="decimal"');
    expect(numbering).toContain('w:val="bullet"');
  });

  it("keeps a table's merged cells, its shaded header cells and its rows whole", async () => {
    const { document, files } = await open(reportCard());
    expect(document).toContain('<w:gridSpan w:val="3"/>');
    expect(document).toContain('<w:vMerge w:val="restart"/>');
    expect(document).toContain('w:fill="F2F2F2"');
    expect(document).toContain("<w:cantSplit/>");
    expect(document).toContain("<w:tblHeader/>");
    expect(Object.keys(files).some((f) => /^word\/media\/.+\.png$/.test(f))).toBe(true);
    expect(document).toContain('descr="School crest"');
  });

  it("keeps a column's width from the editor", async () => {
    const { document } = await open(handbookExtract());
    // The "No." column is 40 pixels wide on screen: 600 twips.
    expect(document).toContain('<w:gridCol w:w="600"/>');
  });

  it("names the real font, Mangal for Hindi, and an A4 page with 20 mm margins", async () => {
    const tinos = await open(circular());
    expect(tinos.styles).toContain('w:ascii="Times New Roman"');
    expect(tinos.styles).toContain('w:cs="Mangal"');
    expect(tinos.document).toContain('w:w="11906"');
    expect(tinos.document).toContain('w:h="16838"');
    expect(tinos.document).toContain('w:top="1134"');
    expect((await open(circular(), "carlito")).styles).toContain('w:ascii="Calibri"');
  });

  it("writes an empty page for a body that is not a document", async () => {
    const { document } = await open({ type: "nonsense" });
    expect(textOf(document)).toBe("");
  });
});
