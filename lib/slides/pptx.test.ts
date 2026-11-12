// A Rahat presentation as a PowerPoint file (pptx.ts): the fixture's PTM deck written out and read
// back from the file's own parts, as PowerPoint would read them. Opening the same file in
// PowerPoint, Google Slides and LibreOffice is the gate's check (docs/documents-plan.md, section 3).

import { strFromU8, unzipSync } from "fflate";
import { describe, expect, it } from "vitest";
import { ptmDeck } from "./fixtures";
import { checkDeck, type Deck, type TableBox, type TextBox } from "./model";
import sharp from "sharp";
import { boxFrame, containedIn, deckPowerPoint, numberStarts, pictureFromAddress, pictureSize, slideLayoutOf, tableRowHeights, textBoxPoints, type DeckFileLook } from "./pptx";
import { textFromLines, textParagraphs } from "./text";

const LOOK: DeckFileLook = { font: "carlito", headingColour: "#7A1F3D", brand: { name: "Dev Public School", logo: null } };

function checked(deck: Deck): Deck {
  const c = checkDeck(deck);
  if (!c.ok) throw new Error(`the test's deck is not a deck (${c.problem})`);
  return c.deck;
}

async function parts(deck: Deck, look: DeckFileLook = LOOK): Promise<Record<string, string>> {
  const files = unzipSync(await deckPowerPoint(checked(deck), { ...look, title: "PTM: 4-A", now: new Date("2026-11-12T10:00:00Z") }));
  return Object.fromEntries(Object.entries(files).map(([name, bytes]) => [name, strFromU8(bytes)]));
}

/** Whether an XML part's tags open and close in order: what a reader needs before anything else. */
function wellFormed(xml: string): boolean {
  const stack: string[] = [];
  for (const [, close, name, self] of xml.replace(/<\?xml[^>]*\?>/, "").matchAll(/<(\/?)([A-Za-z_][\w.:-]*)(?:\s+[\w.:-]+="[^"<]*")*\s*(\/?)>/g)) {
    if (self) continue;
    if (!close) stack.push(name!);
    else if (stack.pop() !== name) return false;
  }
  // Nothing but whole tags: a stray "<" or an unquoted attribute leaves text the pattern skipped.
  return stack.length === 0 && !/<(?![\/?A-Za-z_])/.test(xml);
}

const slide = (p: Record<string, string>, n: number) => p[`ppt/slides/slide${n}.xml`]!;

describe("the PowerPoint file", () => {
  it("is a whole package: every part well formed, typed and reached from the presentation, the content types first", async () => {
    const files = unzipSync(await deckPowerPoint(checked(ptmDeck()), { ...LOOK, title: "PTM: 4-A" }));
    expect(Object.keys(files)[0]).toBe("[Content_Types].xml");
    const p = await parts(ptmDeck());
    const binary = /\.(png|jpeg|xlsx)$/;
    for (const [name, xml] of Object.entries(p)) if (!binary.test(name)) expect(wellFormed(xml), name).toBe(true);

    const types = p["[Content_Types].xml"]!;
    for (const name of Object.keys(p)) {
      if (name.endsWith(".rels") || name === "[Content_Types].xml") continue;
      // A picture and a chart's workbook are typed by their extension, as Office types them.
      if (binary.test(name)) expect(types, name).toContain(`<Default Extension="${name.split(".").pop()}"`);
      else expect(types, name).toContain(`PartName="/${name}"`);
    }
    // Every relationship points at a part that is there.
    for (const [name, xml] of Object.entries(p)) {
      if (!name.endsWith(".rels")) continue;
      const base = name.replace(/_rels\/[^/]*\.rels$/, "");
      for (const [, target] of xml.matchAll(/Target="([^"]+)"/g)) {
        const parts = `${base}${target}`.split("/");
        const resolved: string[] = [];
        for (const part of parts) {
          if (part === "..") resolved.pop();
          else if (part) resolved.push(part);
        }
        expect(p[resolved.join("/")], `${name} -> ${target}`).toBeDefined();
      }
    }
    const presentation = p["ppt/presentation.xml"]!;
    expect(presentation).toContain('<p:sldSz cx="12192000" cy="6858000"/>');
    expect([...presentation.matchAll(/<p:sldId /g)]).toHaveLength(9);
    expect(p["docProps/app.xml"]).toContain("<Slides>9</Slides><Notes>4</Notes><HiddenSlides>1</HiddenSlides>");
    expect(p["docProps/core.xml"]).toContain("<dc:title>PTM: 4-A</dc:title>");
  });

  it("puts every box where the slide has it, in PowerPoint's own measure", async () => {
    expect(boxFrame({ x: 5, y: 22, w: 90, h: 67 })).toEqual({ x: 609600, y: 1508760, cx: 10972800, cy: 4594860 });
    // Neighbouring boxes meet exactly, without a gap or an overlap from rounding.
    const left = boxFrame({ x: 0, y: 0, w: 33.33, h: 10 });
    expect(boxFrame({ x: 33.33, y: 0, w: 33.34, h: 10 }).x).toBe(left.x + left.cx);
  });

  it("makes each slide's title PowerPoint's own title, on the layout that fits it", async () => {
    const deck = checked(ptmDeck());
    const p = await parts(deck);
    expect(slideLayoutOf(deck.slides[0]!)).toBe(1);
    expect(slide(p, 1)).toContain('<p:ph type="ctrTitle"/>');
    expect(slide(p, 1)).toContain('<p:ph type="subTitle" idx="1"/>');
    expect(p["ppt/slides/_rels/slide1.xml.rels"]).toContain("slideLayout1.xml");
    expect(slide(p, 2)).toContain('<p:ph type="title"/>');
    expect(p["ppt/slides/_rels/slide2.xml.rels"]).toContain("slideLayout2.xml");
    // The points are a plain text box, so no layout restyles them.
    expect(slide(p, 2)).toContain('<p:cNvSpPr txBox="1"/>');
    // A slide with no title words uses the blank layout and has no title placeholder.
    const untitled = { ...deck.slides[1]!, boxes: deck.slides[1]!.boxes.filter((b) => !(b.kind === "text" && b.role === "title")) };
    expect(slideLayoutOf(untitled)).toBe(3);
    expect(p["ppt/slideLayouts/slideLayout3.xml"]).toContain('type="blank"');
  });

  it("writes points, sub-points and numbered steps with their bullets, numbers and indents", async () => {
    const p = await parts(ptmDeck());
    const term = slide(p, 2);
    expect(term).toContain('<a:buChar char="•"/>');
    expect(term).toContain('<a:buFont typeface="Courier New"/><a:buChar char="o"/>');
    // A sub-point is set in twice as far as a point, its bullet hanging in the gap.
    expect(term).toContain('marL="365760" indent="-365760"');
    expect(term).toContain('marL="731520" indent="-365760" algn="l" lvl="1"');
    const steps = slide(p, 3);
    expect([...steps.matchAll(/<a:buAutoNum type="arabicPeriod"\/>/g)]).toHaveLength(4);
    // The gap above every paragraph but the first: 0.3 of the size.
    expect(term).toContain('<a:spcBef><a:spcPts val="720"/></a:spcBef>');
  });

  it("keeps each run's bold, italic and underline, a line break, the alignment and Hindi", async () => {
    const p = await parts(ptmDeck());
    const end = slide(p, 9);
    expect(end).toMatch(/<a:rPr lang="en-IN" sz="1800" b="1" dirty="0">.*?<a:t>only to a parent<\/a:t>/);
    expect(end).toMatch(/<a:rPr lang="en-IN" sz="1800" b="0" i="1" dirty="0">.*?<a:t>never sent home<\/a:t>/);
    expect(end).toMatch(/u="sng"[^>]*>.*?<a:t>register<\/a:t>/);
    expect(end).toContain('algn="r"');
    expect(end).toMatch(/<a:t> at the door\.<\/a:t><\/a:r><a:br>/);
    const columns = slide(p, 4);
    expect(columns).toMatch(/lang="hi-IN"[^>]*>.*?<a:cs typeface="Nirmala UI"\/><\/a:rPr><a:t>Hindi spellings: पुस्तक, विद्यालय<\/a:t>/);
    // The title is bold and in the school's heading colour; the points in the theme's text colour.
    expect(slide(p, 2)).toMatch(/<a:rPr lang="en-IN" sz="3600" b="1" dirty="0"><a:solidFill><a:srgbClr val="7A1F3D"\/><\/a:solidFill><a:latin typeface="Calibri"\/>/);
    expect(slide(p, 2)).toContain('<a:srgbClr val="1F2937"/>');
  });

  it("writes words at the size Rahat fitted them to, so they break where they broke on screen", async () => {
    const long = Array.from({ length: 14 }, (_, i) => `Point ${i + 1}: bring the report card and the fee receipt`);
    const deck = ptmDeck();
    const body = deck.slides[1]!.boxes[1] as TextBox;
    body.text = textFromLines(long, { points: "bullet" });
    const fitted = textBoxPoints(checked(deck).slides[1]!.boxes[1] as TextBox);
    expect(fitted).toBeLessThan(24);
    expect(slide(await parts(deck), 2)).toContain(`sz="${fitted * 100}"`);
    // And PowerPoint keeps shrinking them if they are edited there.
    expect(slide(await parts(deck), 2)).toContain("<a:normAutofit/>");
  });

  it("makes a table PowerPoint's own, its columns and rows filling the box as the slide draws them", async () => {
    const deck = checked(ptmDeck());
    const box = deck.slides[4]!.boxes[1] as TableBox;
    const xml = slide(await parts(deck), 5);
    const frame = boxFrame(box);
    const widths = [...xml.matchAll(/<a:gridCol w="(\d+)"\/>/g)].map((m) => Number(m[1]));
    expect(widths).toHaveLength(4);
    expect(widths.reduce((a, b) => a + b, 0)).toBe(frame.cx);
    const heights = [...xml.matchAll(/<a:tr h="(\d+)">/g)].map((m) => Number(m[1]));
    expect(heights).toHaveLength(5);
    expect(Math.abs(heights.reduce((a, b) => a + b, 0) - frame.cy)).toBeLessThanOrEqual(5);
    // Rows share the room equally when the words leave some over.
    expect(new Set(tableRowHeights(box).map((h) => h.toFixed(3))).size).toBe(1);
    expect(xml).toContain('<a:tblPr firstRow="1" bandRow="0"/>');
    expect(xml).toMatch(/<a:rPr lang="en-IN" sz="1800" b="1" dirty="0"><a:solidFill><a:srgbClr val="7A1F3D"\/><\/a:solidFill>.*?<a:t>Subject<\/a:t>/);
    expect(xml).toMatch(/<a:rPr lang="en-IN" sz="1800" b="0" dirty="0">.*?<a:t>English<\/a:t>/);
    expect(xml).toContain('<a:lnL w="12700" cap="flat" cmpd="sng" algn="ctr"><a:solidFill><a:srgbClr val="7A1F3D"/>');
  });

  it("gives each slide with speaker notes its notes page, a line a paragraph", async () => {
    const p = await parts(ptmDeck());
    expect(Object.keys(p).filter((n) => /^ppt\/notesSlides\/notesSlide\d+\.xml$/.test(n))).toEqual([
      "ppt/notesSlides/notesSlide1.xml",
      "ppt/notesSlides/notesSlide2.xml",
      "ppt/notesSlides/notesSlide5.xml",
      "ppt/notesSlides/notesSlide7.xml",
    ]);
    expect(p["ppt/notesSlides/notesSlide1.xml"]).toMatch(/<a:t>Welcome the parents\.<\/a:t><\/a:r><\/a:p><a:p><a:r>.*?<a:t>Introduce Mr Iyer, who teaches 4-A Maths\.<\/a:t>/);
    expect(p["ppt/slides/_rels/slide1.xml.rels"]).toContain("../notesSlides/notesSlide1.xml");
    expect(p["ppt/notesSlides/_rels/notesSlide1.xml.rels"]).toContain("../slides/slide1.xml");
    expect(p["ppt/slides/_rels/slide3.xml.rels"]).not.toContain("notesSlide");
  });

  it("keeps a hidden slide hidden and leaves out places still empty", async () => {
    const p = await parts(ptmDeck());
    expect(slide(p, 8)).toContain('<p:sld xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"');
    expect(slide(p, 8)).toContain(' show="0">');
    expect(slide(p, 6)).not.toContain(' show="0"');
    // The science fair's picture place and the hidden slide's chart place hold nothing yet.
    expect(slide(p, 6)).not.toContain("<p:pic>");
    expect(slide(p, 8)).not.toContain("<p:graphicFrame>");
    expect(p["ppt/slides/_rels/slide8.xml.rels"]).not.toContain("/chart");
    // The last slide's empty subtitle is not there either: its title and words are.
    expect([...slide(p, 9).matchAll(/<p:sp>/g)]).toHaveLength(2);
  });

  it("draws the deck in its theme: the school's heading colour, Rahat's navy until one is picked, or a plain theme", async () => {
    expect((await parts(ptmDeck()))["ppt/theme/theme1.xml"]).toContain('<a:dk2><a:srgbClr val="7A1F3D"/></a:dk2>');
    for (const colour of [null, "not a colour"]) {
      expect((await parts(ptmDeck(), { ...LOOK, headingColour: colour }))["ppt/theme/theme1.xml"]).toContain('<a:dk2><a:srgbClr val="1F3A5F"/></a:dk2>');
    }
    const night = await parts(ptmDeck("night"));
    expect(night["ppt/slideMasters/slideMaster1.xml"]).toContain('<p:bgPr><a:solidFill><a:srgbClr val="111827"/></a:solidFill>');
    expect(slide(night, 2)).toContain('<a:srgbClr val="F9FAFB"/>');
    // The school's theme names the real font the school's font stands in for, and Nirmala UI for Hindi.
    const tinos = await parts(ptmDeck(), { font: "tinos", headingColour: null });
    expect(tinos["ppt/theme/theme1.xml"]).toContain('<a:latin typeface="Times New Roman"/>');
    expect(tinos["ppt/theme/theme1.xml"]).toContain('<a:font script="Deva" typeface="Nirmala UI"/>');
    expect(slide(tinos, 2)).toContain('<a:latin typeface="Times New Roman"/>');
    // A plain theme draws in Calibri, whatever the school's font, as the slide editor does.
    const plain = await parts(ptmDeck("paper"), { font: "tinos", headingColour: null });
    expect(plain["ppt/theme/theme1.xml"]).toContain('<a:latin typeface="Calibri"/>');
    expect(slide(plain, 2)).not.toContain("Times New Roman");
  });

  it("carries the school's logo and name on the layouts in the school's own theme, and nothing of them in a plain one", async () => {
    const png = await sharp({ create: { width: 400, height: 200, channels: 3, background: "#1F3A5F" } }).png().toBuffer();
    const logo = `data:image/png;base64,${png.toString("base64")}`;
    const brand = { name: "Dev Public School", logo };
    const p = await parts(ptmDeck(), { ...LOOK, brand });
    expect(p["ppt/media/logo.png"]).toBeDefined();
    const cover = p["ppt/slideLayouts/slideLayout1.xml"]!;
    expect(cover).toContain('name="School logo" descr="Dev Public School"');
    expect(cover).toContain("<a:t>Dev Public School</a:t>");
    // Under the layout's own places, so under every slide's boxes.
    expect(cover.indexOf("School logo")).toBeLessThan(cover.indexOf('type="ctrTitle"'));
    expect(p["ppt/slideLayouts/_rels/slideLayout1.xml.rels"]).toContain('Target="../media/logo.png"');
    // Every other slide: the logo small in the corner, no name.
    for (const n of [2, 3]) {
      expect(p[`ppt/slideLayouts/slideLayout${n}.xml`]).toContain('name="School logo"');
      expect(p[`ppt/slideLayouts/slideLayout${n}.xml`]).not.toContain("<a:t>Dev Public School</a:t>");
    }
    // The logo is drawn whole: a wide logo fills its place's width, centred up and down.
    const place = containedIn({ x: 40, y: 7, w: 20, h: 22 }, { w: 400, h: 200 });
    expect(place.w).toBeCloseTo(20, 6);
    expect(place.y).toBeGreaterThan(7);
    // In the corner it sits against the bottom right.
    const corner = containedIn({ x: 91, y: 90.5, w: 7, h: 7.5 }, { w: 400, h: 200 }, true);
    expect(corner.x + corner.w).toBeCloseTo(98, 6);
    expect(corner.y + corner.h).toBeCloseTo(98, 6);

    const plain = await parts(ptmDeck("slate"), { ...LOOK, brand });
    expect(plain["ppt/media/logo.png"]).toBeUndefined();
    expect(plain["ppt/slideLayouts/slideLayout1.xml"]).not.toContain("School");
    // A school with no logo gets its name on the title slide only.
    const nameOnly = await parts(ptmDeck(), LOOK);
    expect(nameOnly["ppt/slideLayouts/slideLayout1.xml"]).toContain("<a:t>Dev Public School</a:t>");
    expect(nameOnly["ppt/slideLayouts/slideLayout2.xml"]).not.toContain("School");
  });

  it("carries each picture the person may see, once, drawn whole in its place, and leaves out one they may not", async () => {
    const FILE = "aaaaaaaa-0000-4000-8000-0000000000f1";
    const HIDDEN = "aaaaaaaa-0000-4000-8000-0000000000f2";
    const jpeg = new Uint8Array(await sharp({ create: { width: 1600, height: 1200, channels: 3, background: "#2A78D6" } }).jpeg().toBuffer());
    const deck = ptmDeck();
    deck.slides[5]!.boxes[1] = { id: "p", kind: "picture", x: 5, y: 22, w: 43.5, h: 67, file: FILE, iw: 1600, ih: 1200, alt: "Diya's water filter" };
    deck.slides[3]!.boxes.push({ id: "p2", kind: "picture", x: 60, y: 60, w: 20, h: 20, file: FILE, iw: 1600, ih: 1200 });
    deck.slides[2]!.boxes.push({ id: "p3", kind: "picture", x: 60, y: 60, w: 20, h: 20, file: HIDDEN, iw: 10, ih: 10 });
    const p = await parts(deck, { ...LOOK, pictures: new Map([[FILE, { bytes: jpeg, type: "image/jpeg" as const }]]) });
    expect(Object.keys(p).filter((n) => n.startsWith("ppt/media/picture"))).toEqual(["ppt/media/picture1.jpeg"]);
    const fair = slide(p, 6);
    expect(fair).toContain('name="Picture 3" descr="Diya&apos;s water filter"'.replace("&apos;", "'"));
    expect(fair).toContain('<a:blip r:embed="rIdPic1"/>');
    expect(p["ppt/slides/_rels/slide6.xml.rels"]).toContain('Id="rIdPic1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="../media/picture1.jpeg"');
    // A 4:3 photo in a taller place fills its width and sits in the middle, up and down.
    const at = boxFrame(containedIn({ x: 5, y: 22, w: 43.5, h: 67 }, { w: 1600, h: 1200 }));
    expect(fair).toContain(`<a:off x="${at.x}" y="${at.y}"/><a:ext cx="${at.cx}" cy="${at.cy}"/>`);
    expect(at.cx).toBe(boxFrame({ x: 5, y: 22, w: 43.5, h: 67 }).cx);
    // The same picture on another slide points at the same part, drawn whole by its own size.
    expect(p["ppt/slides/_rels/slide4.xml.rels"]).toContain("../media/picture1.jpeg");
    const small = boxFrame(containedIn({ x: 60, y: 60, w: 20, h: 20 }, { w: 1600, h: 1200 }));
    expect(slide(p, 4)).toContain(`<a:off x="${small.x}" y="${small.y}"/><a:ext cx="${small.cx}" cy="${small.cy}"/>`);
    // A picture the person may not see is not there, and nor is its relationship.
    expect(slide(p, 3)).not.toContain("<p:pic>");
    expect(p["ppt/slides/_rels/slide3.xml.rels"]).not.toContain("image");
  });

  it("makes a chart PowerPoint's own, its numbers in a workbook inside the file, in the slide's theme", async () => {
    const files = unzipSync(await deckPowerPoint(checked(ptmDeck()), { ...LOOK, title: "PTM: 4-A" }));
    const p = await parts(ptmDeck());
    const attendance = slide(p, 7);
    expect(attendance).toContain('<a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/chart"><c:chart xmlns:c="http://schemas.openxmlformats.org/drawingml/2006/chart" r:id="rIdChart1"/>');
    expect(attendance).toContain('descr="Attendance by month"');
    const f = boxFrame({ x: 5, y: 22, w: 90, h: 67 });
    expect(attendance).toContain(`<p:xfrm><a:off x="${f.x}" y="${f.y}"/><a:ext cx="${f.cx}" cy="${f.cy}"/></p:xfrm>`);
    expect(p["ppt/slides/_rels/slide7.xml.rels"]).toContain('Id="rIdChart1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/chart" Target="../charts/chart1.xml"');
    expect(p["[Content_Types].xml"]).toContain('<Override PartName="/ppt/charts/chart1.xml" ContentType="application/vnd.openxmlformats-officedocument.drawingml.chart+xml"/>');

    const chart = p["ppt/charts/chart1.xml"]!;
    expect(chart).toContain("<c:barChart><c:barDir val=\"col\"/>");
    expect(chart).toContain("<a:t>Attendance by month</a:t>");
    // The numbers name the workbook's cells, as written there: 91% stays 91%.
    expect(chart).toContain("<c:f>Sheet1!$B$2:$B$6</c:f><c:numCache><c:formatCode>0%</c:formatCode>");
    expect(chart).toContain('<c:pt idx="0"><c:v>June</c:v></c:pt>');
    // The slide's words and colours, on the slide's own background.
    expect(chart).toContain('<a:defRPr sz="1400"><a:solidFill><a:srgbClr val="1F2937"/>');
    expect(chart).toContain('<a:defRPr sz="1600" b="1">');
    expect(chart).toContain('<c:spPr><a:noFill/><a:ln><a:noFill/></a:ln></c:spPr><c:txPr>');
    expect(chart).toMatch(/<\/c:txPr><c:externalData r:id="rId1"><c:autoUpdate val="0"\/><\/c:externalData><\/c:chartSpace>$/);
    expect(p["ppt/charts/_rels/chart1.xml.rels"]).toContain('Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/package" Target="../embeddings/Microsoft_Excel_Worksheet1.xlsx"');

    // The workbook holds the numbers, so Edit Data in PowerPoint opens them.
    const book = unzipSync(files["ppt/embeddings/Microsoft_Excel_Worksheet1.xlsx"]!);
    const sheet = strFromU8(book["xl/worksheets/sheet1.xml"]!);
    const strings = strFromU8(book["xl/sharedStrings.xml"] ?? new Uint8Array());
    expect(strings).toContain("Class 4-A");
    expect(strings).toContain("September");
    expect(sheet).toContain("<v>0.95</v>");
    expect(strFromU8(book["xl/workbook.xml"]!)).toContain('name="Sheet1"');
  });

  it("takes the slide's theme into a chart: a plain theme's colours, and no chart for an empty place", async () => {
    const night = await parts(ptmDeck("night"));
    expect(night["ppt/charts/chart1.xml"]).toContain('<a:srgbClr val="D1D5DB"/>');
    const empty = ptmDeck();
    const box = empty.slides[6]!.boxes[1]!;
    if (box.kind === "chart") delete box.chart;
    const p = await parts(empty);
    expect(slide(p, 7)).not.toContain("<p:graphicFrame>");
    expect(Object.keys(p).some((n) => n.startsWith("ppt/charts/") || n.startsWith("ppt/embeddings/"))).toBe(false);
    expect(p["[Content_Types].xml"]).not.toContain('Extension="xlsx"');
  });

  it("reads a logo's size from its own header, and takes nothing that is not a PNG or a JPEG", async () => {
    const jpeg = await sharp({ create: { width: 30, height: 70, channels: 3, background: "#fff" } }).jpeg().toBuffer();
    expect(pictureSize(new Uint8Array(jpeg))).toEqual({ w: 30, h: 70 });
    expect(pictureFromAddress(`data:image/jpeg;base64,${jpeg.toString("base64")}`)?.ext).toBe("jpeg");
    expect(pictureFromAddress("data:image/svg+xml;base64,PHN2Zy8+")).toBeNull();
    expect(pictureFromAddress(`data:image/png;base64,${Buffer.from("not a picture").toString("base64")}`)).toBeNull();
  });

  it("takes out characters a PowerPoint file cannot carry", async () => {
    const deck = ptmDeck();
    (deck.slides[0]!.boxes[0] as TextBox).text = textFromLines(["PTM\u0007 <4-A> & \"B\""]);
    const xml = slide(await parts(deck), 1);
    expect(xml).toContain("<a:t>PTM &lt;4-A&gt; &amp; &quot;B&quot;</a:t>");
    expect(wellFormed(xml)).toBe(true);
  });
});

describe("where a numbered list starts", () => {
  it("counts on from a list's first number, and starts again when the numbers do", async () => {
    const doc = {
      type: "doc",
      content: [
        { type: "orderedList", attrs: { start: 3, type: null }, content: ["a", "b"].map((t) => ({ type: "listItem", content: [{ type: "paragraph", content: [{ type: "text", text: t }] }] })) },
        { type: "paragraph", content: [{ type: "text", text: "between" }] },
        { type: "orderedList", attrs: { start: 1, type: null }, content: ["c", "d"].map((t) => ({ type: "listItem", content: [{ type: "paragraph", content: [{ type: "text", text: t }] }] })) },
      ],
    };
    expect(numberStarts(textParagraphs(doc))).toEqual([3, 3, undefined, 1, 1]);
    const deck = ptmDeck();
    (deck.slides[2]!.boxes[1] as TextBox).text = doc;
    expect(slide(await parts(deck), 3)).toContain('<a:buAutoNum type="arabicPeriod" startAt="3"/>');
  });
});
