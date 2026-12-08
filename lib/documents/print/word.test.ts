// The Word download (word.ts) on the fidelity fixture (fixtures.ts): every
// word survives, headings are Word's own, lists are numbered and nested,
// merged cells stay merged, the picture goes in, and the file names the real
// font on an A4 page with 20 mm margins.

import { unzipSync, strFromU8 } from "fflate";
import { describe, expect, it } from "vitest";
import { circular, CREST, FIXTURES, handbookExtract, reportCard } from "./fixtures";
import type { LetterheadView } from "../look";
import { documentText } from "../editor/schema";
import { documentWord } from "./word";

async function open(body: unknown, font: "tinos" | "carlito" | "arimo" | "caladea" = "tinos", letterhead: LetterheadView | null = null) {
  const files = unzipSync(new Uint8Array(await documentWord({ title: "A document", body, font, letterhead })));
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
      for (const word of words(documentText(body))) expect(written).toContain(word);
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

  it("writes a signature place as an empty stamp-sized place with its dotted line, aligned as on the page", async () => {
    const { document } = await open({ type: "doc", content: [{ type: "signaturePlace" }, { type: "signaturePlace", attrs: { textAlign: "right" } }] });
    expect((document.match(/<w:bottom w:val="dotted"/g) ?? []).length).toBe(2);
    // The text is 9,638 twips wide and a stamp 250 points (5,000 twips): the rest is indented on the side away from its alignment.
    expect(document).toMatch(/<w:ind w:right="4638"\/>/);
    expect(document).toMatch(/<w:ind w:left="4638"\/>/);
    expect(document).toContain('w:line="620" w:lineRule="exact"');
  });

  it("writes a signature place in a table cell at the cell's width, with no indent", async () => {
    const cell = (content: unknown[]) => ({ type: "tableCell", content });
    const { document } = await open({
      type: "doc",
      content: [{ type: "table", content: [{ type: "tableRow", content: [cell([{ type: "signaturePlace" }]), cell([{ type: "paragraph" }])] }] }],
    });
    expect(document).toContain('<w:bottom w:val="dotted"');
    expect(document).not.toMatch(/<w:ind w:(left|right)="4638"\/>/);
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

  describe("the school's letterhead", () => {
    const body = { type: "doc", content: [{ type: "letterhead" }, { type: "paragraph", content: [{ type: "text", text: "Dear parents," }] }] };
    const letterhead = (over: Partial<LetterheadView> = {}): LetterheadView => ({
      preset: "centred",
      name: "Dev Public School",
      lines: ["Sector 4, Rohini"],
      logo: CREST,
      boardLogo: CREST,
      ...over,
    });
    const before = (xml: string, a: string, b: string) => xml.indexOf(a) > -1 && xml.indexOf(a) < xml.indexOf(b);

    it("is centred lines above the words, the logo first and the rule beneath, the name bold at 18 pt", async () => {
      const { document, files } = await open(body, "tinos", letterhead());
      expect(before(document, "<w:drawing>", "Dev Public School")).toBe(true);
      expect(before(document, "Sector 4, Rohini", "Dear parents,")).toBe(true);
      expect(document).toContain('<w:jc w:val="center"/>');
      expect(document).toMatch(/<w:b\/><w:bCs\/><w:sz w:val="36"\/>/);
      expect(document).toMatch(/<w:bottom w:val="single" w:color="000000" w:sz="12"/);
      expect(document).not.toContain("<w:tbl>");
      expect(Object.keys(files).filter((f) => f.startsWith("word/media/"))).toHaveLength(1);
    });

    it("is a borderless table with a logo either side in the two-logo layout, and beside the words in the logo-left one", async () => {
      const two = await open(body, "tinos", letterhead({ preset: "two_logos" }));
      expect(two.document).toContain("<w:tbl>");
      expect(two.document).toMatch(/<w:tblBorders><w:top w:val="none"/);
      // Fixed widths, so a logo cell keeps its place in viewers that size columns by content.
      expect(two.document).toContain('<w:tblLayout w:type="fixed"/>');
      expect((two.document.match(/<w:drawing>/g) ?? []).length).toBe(2);
      expect(two.document).toContain('descr="The board&apos;s logo"');

      const left = await open(body, "tinos", letterhead({ preset: "logo_left" }));
      expect((left.document.match(/<w:tc>/g) ?? []).length).toBe(2);
      expect((left.document.match(/<w:drawing>/g) ?? []).length).toBe(1);
      // With no logo, the logo-left layout is its words alone.
      expect((await open(body, "tinos", letterhead({ preset: "logo_left", logo: null }))).document).not.toContain("<w:tbl>");
    });

    it("leaves nothing in the letterhead's place when none is given", async () => {
      const { document } = await open(body);
      expect(textOf(document)).toBe("Dear parents,");
    });
  });

  it("writes an empty page for a body that is not a document", async () => {
    const { document } = await open({ type: "nonsense" });
    expect(textOf(document)).toBe("");
  });
});
