// An uploaded PowerPoint file read as its slides (slides.ts): in the order
// the deck shows them (not the order of the parts' names), each slide's
// title once and its other words, from text boxes and tables alike.

import { strToU8, zipSync } from "fflate";
import { describe, expect, it } from "vitest";
import { testLimit } from "@/lib/test-time";
import { readSlides, readSlideWords } from "./slides";

const NS = 'xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main"';

const para = (...runs: string[]) => `<a:p><a:pPr lvl="0"/>${runs.map((t) => (t === "\n" ? "<a:br/>" : `<a:r><a:rPr lang="en-IN"/><a:t>${t}</a:t></a:r>`)).join("")}</a:p>`;
const shape = (ph: string | null, ...paras: string[]) =>
  `<p:sp><p:nvSpPr><p:cNvPr id="2" name="Shape"/><p:cNvSpPr/><p:nvPr>${ph ? `<p:ph type="${ph}"/>` : ""}</p:nvPr></p:nvSpPr><p:spPr/><p:txBody><a:bodyPr/>${paras.join("")}</p:txBody></p:sp>`;
const slide = (...shapes: string[]) => `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><p:sld ${NS}><p:cSld><p:spTree>${shapes.join("")}</p:spTree></p:cSld></p:sld>`;

function deck() {
  return zipSync({
    "[Content_Types].xml": strToU8("<Types/>"),
    "ppt/presentation.xml": strToU8(
      `<p:presentation ${NS}><p:sldIdLst><p:sldId id="256" r:id="rId7"/><p:sldId id="257" r:id="rId2"/><p:sldId id="258" r:id="rId3"/></p:sldIdLst></p:presentation>`,
    ),
    "ppt/_rels/presentation.xml.rels": strToU8(
      `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">` +
        `<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slide" Target="slides/slide1.xml"/>` +
        `<Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slide" Target="slides/slide2.xml"/>` +
        `<Relationship Id="rId7" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slide" Target="slides/slide3.xml"/>` +
        `</Relationships>`,
    ),
    // Shown first, though its part is named slide3.
    "ppt/slides/slide3.xml": strToU8(slide(shape("ctrTitle", para("PTM, Term 1")), shape("subTitle", para("Class 8-B &amp; 8-C")))),
    "ppt/slides/slide1.xml": strToU8(
      slide(
        shape("title", para("What we covered"), para("this term")),
        shape(null, para("Fractions and decimals"), para("Science: ", "light &lt;and&gt; shadow"), para("वार्षिक खेल दिवस"), para("Line one", "\n", "line two")),
      ),
    ),
    "ppt/slides/slide2.xml": strToU8(
      slide(
        `<p:graphicFrame><a:graphic><a:graphicData><a:tbl><a:tr><a:tc><a:txBody>${para("Subject")}</a:txBody></a:tc><a:tc><a:txBody>${para("Grade")}</a:txBody></a:tc></a:tr></a:tbl></a:graphicData></a:graphic></p:graphicFrame>`,
      ),
    ),
  });
}

describe("readSlides", () => {
  it("lists the slides in the deck's order, each title once with the slide's other words", () => {
    const read = readSlides(deck());
    if (!read.ok) throw new Error(read.problem);
    expect(read.slides).toEqual([
      { number: 1, title: "PTM, Term 1", lines: ["Class 8-B & 8-C"] },
      { number: 2, title: "What we covered this term", lines: ["Fractions and decimals", "Science: light <and> shadow", "वार्षिक खेल दिवस", "Line one line two"] },
      { number: 3, title: null, lines: ["Subject", "Grade"] },
    ]);
    expect(read.moreSlides).toBe(0);
  });

  it("refuses a file that is not a PowerPoint file", () => {
    expect(readSlides(new TextEncoder().encode("slides"))).toEqual({ ok: false, problem: "unreadable" });
    expect(readSlides(zipSync({ "word/document.xml": strToU8("<w:document/>") }))).toEqual({ ok: false, problem: "unreadable" });
  });

  // #1347: a crafted file whose tags never close must not hold the server.
  // Before the fix, 40,000 unclosed "<Relationship " took about 10 seconds.
  it("reads a crafted file whose tags never close in well under a second", () => {
    const relsUnclosed = `<Relationships xmlns="x">${"<Relationship ".repeat(40_000)}`;
    // A closed paragraph full of tags that are neither words nor line breaks, then tags that never close.
    const crowded = `<a:p><a:r>${"<a:x/>".repeat(40_000)}<a:t>Crowded</a:t></a:r></a:p>`;
    const slideUnclosed = slide(shape("title", para("Real title")), shape(null, crowded), `${"<p:sp>".repeat(20_000)}${"<a:p ".repeat(20_000)}`);
    const notesUnclosed = `<p:notes ${NS}><p:sp><p:nvSpPr><p:nvPr><p:ph type="body"/></p:nvPr></p:nvSpPr>${"<a:p><a:t>".repeat(20_000)}${"<p:ph ".repeat(20_000)}</p:sp></p:notes>`;
    const file = zipSync({
      "ppt/presentation.xml": strToU8(`<p:presentation ${NS}><p:sldIdLst>${"<p:sldId ".repeat(20_000)}</p:sldIdLst></p:presentation>`),
      "ppt/_rels/presentation.xml.rels": strToU8(relsUnclosed),
      "ppt/slides/slide1.xml": strToU8(slideUnclosed),
      "ppt/slides/_rels/slide1.xml.rels": strToU8(
        `<Relationships><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/notesSlide" Target="../notesSlides/notesSlide1.xml"/>${"<Relationship ".repeat(20_000)}`,
      ),
      "ppt/notesSlides/notesSlide1.xml": strToU8(notesUnclosed),
    });
    const started = Date.now();
    const read = readSlides(file);
    const words = readSlideWords(file);
    expect(Date.now() - started).toBeLessThan(testLimit(1_000));
    if (!read.ok) throw new Error(read.problem);
    expect(read.slides[0]).toEqual({ number: 1, title: "Real title", lines: ["Crowded"] });
    expect(words![0]!.title).toBe("Real title");
  }, testLimit(60_000));
});
