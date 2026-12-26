// An uploaded Word file read into Rahat's own blocks (word.ts): Rahat's own
// Word downloads come back with their words, headings, lists, merged cells,
// pictures and page breaks; Word's own styles map to Rahat's three heading
// levels; a link keeps its words and loses its address; a picture is made
// small enough to keep, or left out and counted; a file too large with its
// pictures keeps its words; anything that is not a Word file is refused.

import { Document, ExternalHyperlink, HeadingLevel, ImageRun, Packer, Paragraph, TextRun } from "docx";
import sharp from "sharp";
import { zipSync } from "fflate";
import { describe, expect, it } from "vitest";
import { testLimit } from "@/lib/test-time";
import { documentText } from "@/lib/documents/editor/schema";
import { FIXTURES, circular, reportCard } from "@/lib/documents/print/fixtures";
import { documentWord } from "@/lib/documents/print/word";
import { PICTURE_MAX_CHARS } from "@/components/documents/editor/picture";
import { readWord } from "./word";

type J = { type: string; attrs?: Record<string, unknown>; content?: J[]; text?: string; marks?: { type: string }[] };

const roundTrip = async (body: unknown) => readWord(new Uint8Array(await documentWord({ title: "A document", body, font: "tinos" })));

const nodes = (body: unknown): J[] => {
  const out: J[] = [];
  const walk = (n: J) => {
    out.push(n);
    n.content?.forEach(walk);
  };
  walk(body as J);
  return out;
};

const wordFile = async (children: Paragraph[]) => new Uint8Array(await Packer.toBuffer(new Document({ sections: [{ children }] })));

const words = (s: string) => s.replace(/[[\]•]/g, " ").split(/\s+/).filter(Boolean);

describe("reading Rahat's own Word downloads back", () => {
  for (const fixture of FIXTURES) {
    it(`keeps every word of ${fixture.name}`, async () => {
      const body = fixture.body();
      const read = await roundTrip(body);
      expect(read.ok).toBe(true);
      if (!read.ok) return;
      const back = documentText(read.body);
      for (const word of words(documentText(body))) expect(back).toContain(word);
    });
  }

  it("keeps headings, bulleted and numbered lists with their nesting, and underline", async () => {
    const read = await roundTrip(circular());
    if (!read.ok) throw new Error(read.problem);
    const all = nodes(read.body);
    expect(all.filter((n) => n.type === "heading").map((n) => n.attrs?.level)).toEqual([1, 2, 2, 2, 2]);
    expect(all.filter((n) => n.type === "bulletList")).toHaveLength(1);
    const numbered = all.filter((n) => n.type === "orderedList");
    expect(numbered).toHaveLength(2);
    // The second list sits inside the first one's second item.
    expect(nodes(numbered[0]).filter((n) => n.type === "orderedList")).toHaveLength(2);
    const sat = all.find((n) => n.type === "text" && n.text === "Saturday, 21 November 2026");
    expect(sat?.marks?.map((m) => m.type).sort()).toEqual(["bold", "underline"]);
  });

  it("keeps merged cells, the picture and the page break", async () => {
    const read = await roundTrip(reportCard());
    if (!read.ok) throw new Error(read.problem);
    const all = nodes(read.body);
    const cell = (n: J) => n.type === "tableCell" || n.type === "tableHeader";
    expect(all.some((n) => cell(n) && n.attrs?.colspan === 3)).toBe(true);
    expect(all.some((n) => cell(n) && n.attrs?.rowspan === 2)).toBe(true);
    // The header row comes back as header cells, so its grey shade is kept (found in the browser check of pull request 6).
    expect(all.some((n) => n.type === "tableHeader")).toBe(true);
    const pictures = all.filter((n) => n.type === "image");
    expect(pictures).toHaveLength(1);
    expect(String(pictures[0]!.attrs?.src)).toMatch(/^data:image\/(png|jpeg);base64,/);
    expect(pictures[0]!.attrs?.alt).toBe("School crest");
    expect(all.filter((n) => n.type === "pageBreak")).toHaveLength(1);
    // A picture alone in its paragraph leaves no empty paragraph behind.
    expect((read.body as J).content![0]!.type).toBe("image");
    expect(read.picturesLeftOut).toBe(0);
  });
});

describe("reading Word's own files", () => {
  it("maps the title and the fourth heading level to Rahat's, and keeps a link's words without its address", async () => {
    const file = await wordFile([
      new Paragraph({ text: "Annual Day", heading: HeadingLevel.TITLE }),
      new Paragraph({ text: "Programme", heading: HeadingLevel.HEADING_1 }),
      new Paragraph({ text: "Seating", heading: HeadingLevel.HEADING_4 }),
      new Paragraph({
        children: [new TextRun("See "), new ExternalHyperlink({ link: "javascript:alert(1)", children: [new TextRun("the map")] }), new TextRun(".")],
      }),
    ]);
    const read = await readWord(file);
    if (!read.ok) throw new Error(read.problem);
    const all = nodes(read.body);
    expect(all.filter((n) => n.type === "heading").map((n) => [n.attrs?.level, n.content?.[0]?.text])).toEqual([
      [1, "Annual Day"],
      [1, "Programme"],
      [3, "Seating"],
    ]);
    expect(documentText(read.body)).toContain("See the map.");
    expect(JSON.stringify(read.body)).not.toMatch(/javascript|link|href/);
  });

  it("makes a large photograph small enough to keep, and leaves out a picture it cannot read", async () => {
    const noise = Buffer.from(Array.from({ length: 3000 * 2000 * 3 }, (_, i) => (i * 2654435761) % 251));
    const photo = await sharp(noise, { raw: { width: 3000, height: 2000, channels: 3 } }).jpeg({ quality: 95 }).toBuffer();
    expect(photo.length).toBeGreaterThan(1_000_000);
    const file = await wordFile([
      new Paragraph({ text: "Sports Day" }),
      new Paragraph({ children: [new ImageRun({ type: "jpg", data: photo, transformation: { width: 600, height: 400 } })] }),
      new Paragraph({ children: [new ImageRun({ type: "png", data: Buffer.from("not a picture at all"), transformation: { width: 50, height: 50 } })] }),
    ]);
    const read = await readWord(file);
    if (!read.ok) throw new Error(read.problem);
    const pictures = nodes(read.body).filter((n) => n.type === "image");
    expect(pictures).toHaveLength(1);
    const src = String(pictures[0]!.attrs?.src);
    expect(src.length).toBeLessThanOrEqual(PICTURE_MAX_CHARS);
    const kept = await sharp(Buffer.from(src.split(",")[1]!, "base64")).metadata();
    expect(kept.width).toBeLessThanOrEqual(1400);
    expect(read.picturesLeftOut).toBe(1);
  }, testLimit(30_000));

  it("says a Word file is too large when the database would count it so, though its JSON alone is not (#1590)", async () => {
    const file = await wordFile(Array.from({ length: 20_500 }, () => new Paragraph({ text: "a" })));
    expect(await readWord(file)).toEqual({ ok: false, problem: "too_large" });
  }, testLimit(60_000));

  it("keeps the words without the pictures when the two together are larger than a document holds", async () => {
    const noise = Buffer.from(Array.from({ length: 700 * 500 * 3 }, (_, i) => (i * 2654435761) % 251));
    const crest = await sharp(noise, { raw: { width: 700, height: 500, channels: 3 } }).jpeg({ quality: 80 }).toBuffer();
    const picture = new Paragraph({ children: [new ImageRun({ type: "jpg", data: crest, transformation: { width: 300, height: 200 } })] });
    // Alone, the picture is kept.
    const alone = await readWord(await wordFile([new Paragraph({ text: "Our crest" }), picture]));
    expect(alone.ok && nodes(alone.body).some((n) => n.type === "image")).toBe(true);
    const long = "The school will remain open on the day of the event. ".repeat(36);
    const file = await wordFile([
      ...Array.from({ length: 1000 }, (_, i) => new Paragraph({ text: `${i + 1}. ${long}` })),
      picture,
    ]);
    const read = await readWord(file);
    if (!read.ok) throw new Error(read.problem);
    expect(nodes(read.body).some((n) => n.type === "image")).toBe(false);
    expect(read.picturesLeftOut).toBe(1);
    expect(documentText(read.body)).toContain("1000. The school");
  }, testLimit(30_000));

  // Packing the 101 MB part takes about a second on GitHub's machines but up
  // to 46 seconds on the owner's Mac runner, which testLimit() allows for.
  it("refuses a file that is not a Word file, and a zip that unpacks past the limit", async () => {
    expect(await readWord(new TextEncoder().encode("PTM on 14 November"))).toEqual({ ok: false, problem: "unreadable" });
    expect(await readWord(zipSync({ "notes.txt": new TextEncoder().encode("hello") }))).toEqual({ ok: false, problem: "unreadable" });
    expect(await readWord(zipSync({ "huge.xml": new Uint8Array(101 * 1024 * 1024) }, { level: 9 }))).toEqual({ ok: false, problem: "unreadable" });
  }, testLimit(30_000));
});
