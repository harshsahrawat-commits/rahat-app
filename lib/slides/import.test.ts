import { strFromU8, strToU8, unzipSync, zipSync } from "fflate";
import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { ptmDeck } from "./fixtures";
import { deckFromPowerPoint, PICTURES_MAX, withPictures, type DeckImport } from "./import";
import { checkDeck, type Deck, type PictureBox, type Slide, type TableBox, type TextBox } from "./model";
import { deckPowerPoint } from "./pptx";
import { slideTitle, textParagraphs, textPlain } from "./text";

/**
 * An uploaded PowerPoint file made into a Rahat presentation (import.ts):
 * a slide's placeholders onto the Rahat layout they fit, its own boxes where
 * the file had them, words with their points, numbering and marks, pictures
 * once each for Rahat's server to make, tables, notes and hidden slides, and
 * what stayed in the file counted. The files are made here part by part, as
 * PowerPoint writes them, and one is Rahat's own download read back.
 */

const NS =
  'xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main" xmlns:mc="http://schemas.openxmlformats.org/markup-compatibility/2006"';
const HEAD = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n`;
const R = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
const rel = (id: string, type: string, target: string, external = false) => `<Relationship Id="${id}" Type="${R}/${type}" Target="${target}"${external ? ' TargetMode="External"' : ""}/>`;
const rels = (...r: string[]) => `${HEAD}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${r.join("")}</Relationships>`;

/** A shape's frame in hundredths of a 16:9 slide, as EMU. */
const W = 12192000;
const H = 6858000;
const xfrm = (x: number, y: number, w: number, h: number, tag = "a:xfrm") =>
  `<${tag}><a:off x="${Math.round((x * W) / 100)}" y="${Math.round((y * H) / 100)}"/><a:ext cx="${Math.round((w * W) / 100)}" cy="${Math.round((h * H) / 100)}"/></${tag}>`;

const ph = (type: string | null, idx?: number) => `<p:ph${type ? ` type="${type}"` : ""}${idx !== undefined ? ` idx="${idx}"` : ""}/>`;
let ids = 2;
function sp(o: { ph?: string; at?: string; paragraphs: string; lstStyle?: string }): string {
  return `<p:sp><p:nvSpPr><p:cNvPr id="${ids++}" name="Shape"/><p:cNvSpPr/><p:nvPr>${o.ph ?? ""}</p:nvPr></p:nvSpPr><p:spPr>${o.at ?? ""}</p:spPr><p:txBody><a:bodyPr/><a:lstStyle>${o.lstStyle ?? ""}</a:lstStyle>${o.paragraphs}</p:txBody></p:sp>`;
}
function para(text: string, o: { pPr?: string; rPr?: string } = {}): string {
  return `<a:p>${o.pPr ?? ""}<a:r>${o.rPr ? `<a:rPr ${o.rPr}/>` : ""}<a:t>${text}</a:t></a:r></a:p>`;
}
function pic(o: { rId: string; at?: string; ph?: string; descr?: string; nvPr?: string }): string {
  return `<p:pic><p:nvPicPr><p:cNvPr id="${ids++}" name="Picture"${o.descr ? ` descr="${o.descr}"` : ""}/><p:cNvPicPr/><p:nvPr>${o.ph ?? ""}${o.nvPr ?? ""}</p:nvPr></p:nvPicPr><p:blipFill><a:blip r:embed="${o.rId}"/></p:blipFill><p:spPr>${o.at ?? ""}</p:spPr></p:pic>`;
}
function table(rows: string[][], o: { at: string; firstRow?: boolean }): string {
  const trs = rows.map((r) => `<a:tr h="370840">${r.map((c) => `<a:tc><a:txBody><a:bodyPr/><a:p><a:r><a:t>${c}</a:t></a:r></a:p></a:txBody></a:tc>`).join("")}</a:tr>`).join("");
  return `<p:graphicFrame><p:nvGraphicFramePr><p:cNvPr id="${ids++}" name="Table"/><p:cNvGraphicFramePr/><p:nvPr/></p:nvGraphicFramePr>${o.at}<a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/table"><a:tbl><a:tblPr firstRow="${o.firstRow ? 1 : 0}"/><a:tblGrid/>${trs}</a:tbl></a:graphicData></a:graphic></p:graphicFrame>`;
}
const chart = (at: string) =>
  `<p:graphicFrame><p:nvGraphicFramePr><p:cNvPr id="${ids++}" name="Chart"/><p:cNvGraphicFramePr/><p:nvPr/></p:nvGraphicFramePr>${at}<a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/chart"><c:chart xmlns:c="x" r:id="rIdC"/></a:graphicData></a:graphic></p:graphicFrame>`;
const tree = (...shapes: string[]) =>
  `<p:cSld><p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr/>${shapes.join("")}</p:spTree></p:cSld>`;

type TestSlide = { shapes: string[]; layout?: number; notes?: string; media?: Record<string, string>; show?: "0"; rewrite?: (xml: string) => string };

/** A list style's points at its first levels: none, bullets or numbers. */
const BULLET = `<a:buChar char="•"/>`;
const lstStyle = (...levels: string[]) => levels.map((bu, i) => `<a:lvl${i + 1}pPr>${bu}</a:lvl${i + 1}pPr>`).join("");

/** A PowerPoint file of these slides, with three layouts (Title Slide, Title and Content, Section Header) on one master, and any media. */
function powerPoint(slides: TestSlide[], o: { cx?: number; cy?: number; media?: Record<string, Uint8Array> } = {}): Uint8Array {
  const files: Record<string, Uint8Array> = {
    "[Content_Types].xml": strToU8(`${HEAD}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"/>`),
    "ppt/presentation.xml": strToU8(
      `${HEAD}<p:presentation ${NS}><p:sldIdLst>${slides.map((_, i) => `<p:sldId id="${256 + i}" r:id="rIdS${i + 1}"/>`).join("")}</p:sldIdLst><p:sldSz cx="${o.cx ?? W}" cy="${o.cy ?? H}"/></p:presentation>`,
    ),
    "ppt/_rels/presentation.xml.rels": strToU8(rels(...slides.map((_, i) => rel(`rIdS${i + 1}`, "slide", `slides/slide${i + 1}.xml`)))),
    // The master places a title and a body, its body words in bullets; Title Slide places its own title and subtitle; Title and Content only its
    // content, by number; Section Header only the words under its heading, with their points turned off.
    "ppt/slideMasters/slideMaster1.xml": strToU8(
      `${HEAD}<p:sldMaster ${NS}>${tree(sp({ ph: ph("title"), at: xfrm(5, 4, 90, 15), paragraphs: "<a:p/>" }), sp({ ph: ph("body", 1), at: xfrm(5, 20, 90, 70), paragraphs: "<a:p/>" }), sp({ ph: ph("sldNum", 12), at: xfrm(80, 92, 15, 6), paragraphs: "<a:p/>" }))}<p:txStyles><p:titleStyle/><p:bodyStyle>${lstStyle(BULLET, BULLET)}</p:bodyStyle><p:otherStyle/></p:txStyles></p:sldMaster>`,
    ),
    "ppt/slideLayouts/slideLayout1.xml": strToU8(
      `${HEAD}<p:sldLayout ${NS} type="title">${tree(sp({ ph: ph("ctrTitle"), at: xfrm(10, 30, 80, 20), paragraphs: "<a:p/>" }), sp({ ph: ph("subTitle", 1), at: xfrm(10, 55, 80, 12), paragraphs: "<a:p/>" }))}</p:sldLayout>`,
    ),
    "ppt/slideLayouts/_rels/slideLayout1.xml.rels": strToU8(rels(rel("rId1", "slideMaster", "../slideMasters/slideMaster1.xml"))),
    "ppt/slideLayouts/slideLayout2.xml": strToU8(`${HEAD}<p:sldLayout ${NS} type="obj">${tree(sp({ ph: ph(null, 1), at: xfrm(6, 25, 88, 60), paragraphs: "<a:p/>" }))}</p:sldLayout>`),
    "ppt/slideLayouts/_rels/slideLayout2.xml.rels": strToU8(rels(rel("rId1", "slideMaster", "../slideMasters/slideMaster1.xml"))),
    "ppt/slideLayouts/slideLayout3.xml": strToU8(`${HEAD}<p:sldLayout ${NS} type="secHead">${tree(sp({ ph: ph("body", 1), at: xfrm(8, 60, 84, 15), paragraphs: "<a:p/>", lstStyle: lstStyle("<a:buNone/>") }))}</p:sldLayout>`),
    "ppt/slideLayouts/_rels/slideLayout3.xml.rels": strToU8(rels(rel("rId1", "slideMaster", "../slideMasters/slideMaster1.xml"))),
  };
  slides.forEach((s, i) => {
    const n = i + 1;
    const xml = `${HEAD}<p:sld ${NS}${s.show ? ` show="${s.show}"` : ""}>${tree(...s.shapes)}</p:sld>`;
    files[`ppt/slides/slide${n}.xml`] = strToU8(s.rewrite ? s.rewrite(xml) : xml);
    const r = [rel("rIdL", "slideLayout", `../slideLayouts/slideLayout${s.layout ?? 2}.xml`)];
    for (const [id, target] of Object.entries(s.media ?? {})) r.push(target.startsWith("http") ? rel(id, "image", target, true) : rel(id, "image", target));
    if (s.notes) {
      r.push(rel("rIdN", "notesSlide", `../notesSlides/notesSlide${n}.xml`));
      files[`ppt/notesSlides/notesSlide${n}.xml`] = strToU8(
        `${HEAD}<p:notes ${NS}>${tree(sp({ ph: ph("sldImg"), paragraphs: "<a:p/>" }), sp({ ph: ph("body", 1), paragraphs: s.notes.split("\n").map((l) => para(l)).join("") }))}</p:notes>`,
      );
    }
    files[`ppt/slides/_rels/slide${n}.xml.rels`] = strToU8(rels(...r));
  });
  for (const [name, bytes] of Object.entries(o.media ?? {})) files[`ppt/media/${name}`] = bytes;
  return zipSync(files);
}

let next = 0;
const newId = () => `id-${(next++).toString(36)}`;

function imported(file: Uint8Array): Extract<DeckImport, { ok: true }> {
  const done = deckFromPowerPoint(file, "school", newId);
  if (!done.ok) throw new Error(`not imported: ${done.problem}`);
  const checked = checkDeck(done.deck);
  if (!checked.ok) throw new Error(`not a deck: ${checked.problem}`);
  return done;
}

const texts = (s: Slide) => s.boxes.filter((b): b is TextBox => b.kind === "text");
const place = (b: { x: number; y: number; w: number; h: number }) => [b.x, b.y, b.w, b.h];
const red = (w: number, h: number) => sharp({ create: { width: w, height: h, channels: 3, background: "#c00" } }).png().toBuffer().then((b) => new Uint8Array(b));

describe("a PowerPoint file made into a Rahat presentation", () => {
  it("puts each slide's placeholders onto the Rahat layout they fit, taking its places", () => {
    const file = powerPoint([
      { layout: 1, shapes: [sp({ ph: ph("ctrTitle"), paragraphs: para("Annual Day 2025") }), sp({ ph: ph("subTitle", 1), paragraphs: para("Class 4-A") })] },
      {
        shapes: [
          sp({ ph: ph("title"), paragraphs: para("This term") }),
          sp({
            ph: ph(null, 1),
            paragraphs:
              para("Unit Test 2 results are in") +
              para("Class average 78", { pPr: '<a:pPr lvl="1"/>' }) +
              `<a:p><a:pPr><a:buNone/></a:pPr><a:r><a:rPr b="1"/><a:t>Bold</a:t></a:r><a:r><a:t> and </a:t></a:r><a:r><a:rPr i="1" u="sng"/><a:t>marked</a:t></a:r><a:br/><a:r><a:t>next line</a:t></a:r></a:p>` +
              "<a:p/>",
          }),
        ],
        notes: "Thank the parents.\nMention the fair.",
      },
      { shapes: [sp({ ph: ph("title"), paragraphs: para("Two sides") }), sp({ ph: ph(null, 1), paragraphs: para("Left") }), sp({ ph: ph(null, 2), paragraphs: para("Right") })] },
      { layout: 3, shapes: [sp({ ph: ph("title"), paragraphs: para("Part two") })] },
      { shapes: [sp({ ph: ph("title"), paragraphs: para("Marks") }), table([["Name", "Marks"], ["Aarav", "22"]], { at: xfrm(10, 30, 80, 40, "p:xfrm"), firstRow: true })], show: "0" },
      // Placeholders the slide did not fill are left out, as are its date and slide number.
      { shapes: [sp({ ph: ph("title"), paragraphs: para("Steps") }), sp({ ph: ph(null, 1), paragraphs: para("Come", { pPr: '<a:pPr><a:buAutoNum type="arabicPeriod" startAt="3"/></a:pPr>' }) + para("Sign", { pPr: '<a:pPr><a:buAutoNum type="arabicPeriod" startAt="3"/></a:pPr>' }) + para("Leave", { pPr: '<a:pPr><a:buAutoNum type="arabicPeriod" startAt="7"/></a:pPr>' }) + para("Wave", { pPr: '<a:pPr><a:buAutoNum type="arabicPeriod"/></a:pPr>' }) }), sp({ ph: ph(null, 2), paragraphs: "<a:p/>" }), sp({ ph: ph("sldNum", 12), paragraphs: para("6") })] },
    ]);
    const { deck, report } = imported(file);
    expect(deck.theme).toBe("school");
    expect(deck.slides.map((s) => s.layout)).toEqual(["title", "title-points", "two-columns", "section", "table", "title-points"]);
    expect(deck.slides.map(slideTitle)).toEqual(["Annual Day 2025", "This term", "Two sides", "Part two", "Marks", "Steps"]);

    const [cover, term, cols, , marks, steps] = deck.slides;
    // A layout's places: their position, role and size, the title slide's words centred as its places are.
    expect(texts(cover!).map((b) => [b.role, b.size, ...place(b)])).toEqual([
      ["title", 48, 8, 34, 84, 20],
      ["subtitle", 24, 8, 56, 84, 12],
    ]);
    expect(textParagraphs(texts(cover!)[1]!.text)[0]!.align).toBe("center");

    const body = textParagraphs(texts(term!)[1]!.text);
    expect(body.map((p) => [p.list, p.level, p.runs.map((r) => r.text).join("")])).toEqual([
      ["bullet", 1, "Unit Test 2 results are in"],
      ["bullet", 2, "Class average 78"],
      [null, 0, "Bold and marked\nnext line"],
    ]);
    expect(body[2]!.runs).toEqual([{ text: "Bold", b: true }, { text: " and " }, { text: "marked", i: true, u: true }, { text: "\n" }, { text: "next line" }]);
    expect(term!.notes).toBe("Thank the parents.\nMention the fair.");
    expect(texts(cols!).map((b) => textPlain(b.text))).toEqual(["Two sides", "Left", "Right"]);

    const tbl = marks!.boxes.find((b): b is TableBox => b.kind === "table")!;
    expect(tbl).toMatchObject({ cells: [["Name", "Marks"], ["Aarav", "22"]], header: true, x: 5, y: 22, w: 90, h: 67 });
    expect(marks!.hidden).toBe(true);

    const numbered = textParagraphs(texts(steps!)[1]!.text);
    // Each paragraph carries its list's start, as PowerPoint writes it: the same start numbers on, another starts again.
    expect(numbered.map((p) => [p.list, p.number])).toEqual([
      ["number", 3],
      ["number", 4],
      ["number", 7],
      ["number", 1],
    ]);
    expect(report).toEqual({ slidesLeftOut: 0, picturesLeftOut: 0, chartsLeftOut: 0, wordsCut: 0, tablesCut: 0, boxesLeftOut: 0, notesCut: 0 });
  });

  it("gives words the points their styles give them, puts two columns in the order they sit, and reads a file whatever prefixes it chose", async () => {
    const png = await red(400, 200);
    const file = powerPoint(
      [
        // Section Header turns points off under its heading; the next level is the master's bullets.
        { layout: 3, shapes: [sp({ ph: ph("title"), paragraphs: para("Part two") }), sp({ ph: ph("body", 1), paragraphs: para("Sports and the fair") })] },
        { layout: 3, shapes: [sp({ ph: ph("title"), paragraphs: para("Part three") }), sp({ ph: ph("body", 1), paragraphs: para("Prizes", { pPr: '<a:pPr lvl="1"/>' }) })] },
        // The shape's own style numbers its words.
        { shapes: [sp({ ph: ph("title"), paragraphs: para("Order") }), sp({ ph: ph(null, 1), paragraphs: para("Arrive") + para("Sit"), lstStyle: lstStyle('<a:buAutoNum type="arabicPeriod"/>') })] },
        // The right-hand place drawn first; then, with no places of their own or their layout's, the second placeholder drawn first.
        { shapes: [sp({ ph: ph("title"), paragraphs: para("Two sides") }), sp({ ph: ph(null, 2), at: xfrm(52, 22, 43, 67), paragraphs: para("Right") }), sp({ ph: ph(null, 1), at: xfrm(5, 22, 43, 67), paragraphs: para("Left") })] },
        { shapes: [sp({ ph: ph("title"), paragraphs: para("By number") }), sp({ ph: ph(null, 2), paragraphs: para("Second") }), sp({ ph: ph(null, 1), paragraphs: para("First") })] },
        // PresentationML as the default namespace, DrawingML and relationships under prefixes of the file's own.
        {
          shapes: [sp({ ph: ph("title"), paragraphs: para("Our trip") }), sp({ ph: ph(null, 1), paragraphs: para("The zoo", { rPr: 'b="1"' }) }), pic({ rId: "rIdP", at: xfrm(55, 25, 40, 60), descr: "Children" })],
          media: { rIdP: "../media/image1.png" },
          rewrite: (xml) =>
            xml
              .replaceAll("xmlns:a=", "xmlns:d=")
              .replaceAll("xmlns:p=", "xmlns=")
              .replaceAll("xmlns:r=", "xmlns:rel=")
              .replaceAll("r:embed=", "rel:embed=")
              .replace(/<(\/?)a:/g, "<$1d:")
              .replace(/<(\/?)p:/g, "<$1"),
        },
      ],
      { media: { "image1.png": png } },
    );
    const { deck, pictures } = imported(file);
    expect(deck.slides.map((s) => s.layout)).toEqual(["section", "section", "title-points", "two-columns", "two-columns", "picture-words"]);
    const [part2, part3, order, cols, numbered, trip] = deck.slides;
    const lists = (s: Slide) => textParagraphs(texts(s)[1]!.text).map((p) => [p.list, p.runs.map((r) => r.text).join("")]);
    expect(lists(part2!)).toEqual([[null, "Sports and the fair"]]);
    expect(lists(part3!)).toEqual([["bullet", "Prizes"]]);
    expect(lists(order!)).toEqual([
      ["number", "Arrive"],
      ["number", "Sit"],
    ]);
    expect(texts(cols!).map((b) => textPlain(b.text))).toEqual(["Two sides", "Left", "Right"]);
    expect(texts(numbered!).map((b) => textPlain(b.text))).toEqual(["By number", "First", "Second"]);
    expect(texts(trip!).map((b) => textPlain(b.text))).toEqual(["Our trip", "The zoo"]);
    expect(pictures.map((p) => p.part)).toEqual(["ppt/media/image1.png"]);
  });

  it("keeps every box where the file had it on a slide no layout fits: from the slide, its layout, its master, or a group's frame", async () => {
    const png = await red(400, 200);
    const file = powerPoint(
      [
        {
          shapes: [
            sp({ ph: ph("title"), paragraphs: para("Our trip") }),
            sp({ at: xfrm(60, 80, 30, 10), paragraphs: para("A caption", { rPr: 'sz="1400"' }) }),
            `<p:grpSp><p:nvGrpSpPr><p:cNvPr id="40" name="Group"/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr><a:xfrm><a:off x="${W / 10}" y="${H / 5}"/><a:ext cx="${W / 2}" cy="${H / 2}"/><a:chOff x="0" y="0"/><a:chExt cx="1000" cy="1000"/></a:xfrm></p:grpSpPr>` +
              pic({ rId: "rIdP", at: `<a:xfrm><a:off x="0" y="0"/><a:ext cx="500" cy="1000"/></a:xfrm>`, descr: "Children at the zoo" }) +
              `</p:grpSp>`,
          ],
          media: { rIdP: "../media/image1.png" },
        },
      ],
      { media: { "image1.png": png } },
    );
    const { deck, pictures } = imported(file);
    const [slide] = deck.slides;
    expect(slide!.layout).toBe("blank");
    const [title, caption, photo] = slide!.boxes;
    // The title from the master (the layout places only its content), the caption from the slide, at the file's size.
    expect(title).toMatchObject({ kind: "text", role: "title", size: 36, x: 5, y: 4, w: 90, h: 15 });
    expect(caption).toMatchObject({ kind: "text", role: "body", size: 14, x: 60, y: 80, w: 30, h: 10 });
    // The group's left half: 10 to 35 across, 20 to 70 down.
    expect(photo).toMatchObject({ kind: "picture", alt: "Children at the zoo", x: 10, y: 20, w: 25, h: 50 });
    expect((photo as PictureBox).file).toBeUndefined();
    expect(pictures).toEqual([{ part: "ppt/media/image1.png", bytes: png, at: [{ slide: slide!.id, box: photo!.id, place: false }] }]);
  });

  it("sets an old 4:3 slide in the middle of the 16:9 slide, its shape kept", () => {
    const file = powerPoint([{ shapes: [sp({ at: `<a:xfrm><a:off x="0" y="0"/><a:ext cx="9144000" cy="3429000"/></a:xfrm>`, paragraphs: para("Across the top half") })] }], { cx: 9144000, cy: 6858000 });
    const box = imported(file).deck.slides[0]!.boxes[0]!;
    expect(place(box)).toEqual([12.5, 0, 75, 50]);
  });

  it("brings each picture once with every box that shows it, a layout's place kept empty when the picture can't be made", async () => {
    const png = await red(300, 300);
    const file = powerPoint(
      [
        { shapes: [sp({ ph: ph("title"), paragraphs: para("Fair") }), pic({ rId: "rIdP", ph: ph("pic", 1), at: xfrm(5, 22, 40, 60) }), sp({ ph: ph(null, 2), paragraphs: para("Every child made a model") })], media: { rIdP: "../media/logo.png" } },
        { shapes: [sp({ ph: ph("title"), paragraphs: para("Again") }), pic({ rId: "rIdP", at: xfrm(70, 70, 20, 20) }), sp({ at: xfrm(5, 30, 50, 20), paragraphs: para("Words") })], media: { rIdP: "../media/logo.png" } },
      ],
      { media: { "logo.png": png } },
    );
    const { deck, pictures } = imported(file);
    expect(deck.slides.map((s) => s.layout)).toEqual(["picture-words", "blank"]);
    expect(pictures).toHaveLength(1);
    expect(pictures[0]!.at.map((a) => a.place)).toEqual([true, false]);

    const filled = withPictures(deck, pictures, new Map([["ppt/media/logo.png", { file: "aaaaaaaa-0000-4000-8000-000000000001", iw: 300, ih: 300 }]]));
    expect(filled.leftOut).toBe(0);
    const inPlace = filled.deck.slides[0]!.boxes.find((b): b is PictureBox => b.kind === "picture")!;
    // Drawn whole inside the layout's place, in its middle: a square is as tall as the place.
    expect(inPlace).toMatchObject({ file: "aaaaaaaa-0000-4000-8000-000000000001", iw: 300, ih: 300, y: 22, h: 67 });
    expect(inPlace.w).toBeCloseTo(67 * (9 / 16), 1);
    expect(checkDeck(filled.deck).ok).toBe(true);

    const failed = withPictures(deck, pictures, new Map([["ppt/media/logo.png", null]]));
    expect(failed.leftOut).toBe(2);
    expect(failed.deck.slides[0]!.boxes.some((b) => b.kind === "picture" && !b.file)).toBe(true);
    expect(failed.deck.slides[1]!.boxes.some((b) => b.kind === "picture")).toBe(false);
  });

  it("counts what stays in the file: charts, videos, drawings and linked pictures, and anything past a deck's limits", async () => {
    const long = "word ".repeat(700);
    const big = Array.from({ length: 25 }, (_, r) => Array.from({ length: 12 }, (_, c) => `${r}-${c}`));
    const file = powerPoint(
      [
        {
          shapes: [
            sp({ ph: ph("title"), paragraphs: para("Results") }),
            chart(xfrm(10, 30, 80, 60, "p:xfrm")),
            pic({ rId: "rIdE", at: xfrm(0, 0, 10, 10) }),
            pic({ rId: "rIdW", at: xfrm(0, 0, 10, 10) }),
            pic({ rId: "rIdV", at: xfrm(0, 0, 10, 10), nvPr: '<a:videoFile r:link="rIdX"/>' }),
            `<mc:AlternateContent><mc:Choice Requires="p14">${sp({ at: xfrm(5, 80, 50, 10), paragraphs: para("Newer") })}</mc:Choice><mc:Fallback>${sp({ at: xfrm(5, 80, 50, 10), paragraphs: para("Plainer") })}</mc:Fallback></mc:AlternateContent>`,
          ],
          media: { rIdE: "../media/image2.emf", rIdW: "https://example.com/linked.png", rIdV: "../media/image3.png" },
        },
        { shapes: [sp({ ph: ph("title"), paragraphs: para("Long") }), sp({ ph: ph(null, 1), paragraphs: para(long) })], notes: "n".repeat(6000) },
        { shapes: [sp({ ph: ph("title"), paragraphs: para("Big table") }), table(big, { at: xfrm(5, 20, 90, 70, "p:xfrm") })] },
        { shapes: Array.from({ length: 23 }, (_, i) => sp({ at: xfrm(i * 4, 0, 4, 4), paragraphs: para(`box ${i}`) })) },
      ],
      { media: { "image3.png": await red(10, 10) } },
    );
    const { deck, report } = imported(file);
    expect(report).toEqual({ slidesLeftOut: 0, picturesLeftOut: 2, chartsLeftOut: 2, wordsCut: 1, tablesCut: 1, boxesLeftOut: 3, notesCut: 1 });
    // Something stayed in the file, so the title stays where the file had it rather than moving to the middle.
    expect(deck.slides[0]!.layout).toBe("blank");
    expect(texts(deck.slides[0]!).map((b) => textPlain(b.text))).toEqual(["Results", "Plainer"]);
    expect(textPlain(texts(deck.slides[1]!)[1]!.text).length).toBeLessThanOrEqual(3000);
    expect(deck.slides[1]!.notes!.length).toBe(5000);
    const tbl = deck.slides[2]!.boxes.find((b): b is TableBox => b.kind === "table")!;
    expect([tbl.cells.length, tbl.cells[0]!.length]).toEqual([20, 10]);
    expect(deck.slides[3]!.boxes).toHaveLength(20);
  });

  it("brings the first 100 slides and the first pictures, and says how many stayed", async () => {
    const many = Array.from({ length: 103 }, (_, i): TestSlide => ({ shapes: [sp({ ph: ph("title"), paragraphs: para(`Slide ${i + 1}`) })] }));
    const done = imported(powerPoint(many));
    expect(done.deck.slides).toHaveLength(100);
    expect(done.report.slidesLeftOut).toBe(3);
    expect(done.deck.slides[0]!.layout).toBe("title");
    expect(done.deck.slides[1]!.layout).toBe("title-points");

    const png = await red(10, 10);
    const media: Record<string, Uint8Array> = {};
    const slides = Array.from({ length: PICTURES_MAX + 2 }, (_, i): TestSlide => {
      media[`p${i}.png`] = png;
      return { shapes: [pic({ rId: "rIdP", at: xfrm(10, 10, 20, 20) })], media: { rIdP: `../media/p${i}.png` } };
    });
    const pictured = imported(powerPoint(slides, { media }));
    expect(pictured.pictures).toHaveLength(PICTURES_MAX);
    expect(pictured.report.picturesLeftOut).toBe(2);
    expect(pictured.deck.slides.at(-1)!.boxes).toHaveLength(0);
  });

  it("refuses a file that is not a PowerPoint file, or has no slides", () => {
    expect(deckFromPowerPoint(new Uint8Array([1, 2, 3]), "school", newId)).toEqual({ ok: false, problem: "unreadable" });
    expect(deckFromPowerPoint(zipSync({ "word/document.xml": strToU8("<w:document/>") }), "school", newId)).toEqual({ ok: false, problem: "unreadable" });
    expect(deckFromPowerPoint(powerPoint([]), "school", newId)).toEqual({ ok: false, problem: "empty" });
  });

  it("reads Rahat's own PowerPoint download back: the same slides, words, table, notes and hidden slide", async () => {
    const original = (checkDeck(ptmDeck()) as { ok: true; deck: Deck }).deck;
    const file = await deckPowerPoint(original, { font: "carlito", headingColour: null, brand: { name: "Dev Public School", logo: null }, title: "PTM, Class 4-A" });
    const { deck, report } = imported(file);
    expect(deck.slides.map(slideTitle)).toEqual(original.slides.map(slideTitle));
    expect(deck.slides.map((s) => s.hidden ?? false)).toEqual(original.slides.map((s) => s.hidden ?? false));
    expect(deck.slides.map((s) => s.notes ?? null)).toEqual(original.slides.map((s) => s.notes ?? null));
    // Every box with words, in order, with the same words, points and marks; where the file had it.
    for (const [i, slide] of original.slides.entries()) {
      const want = texts(slide).filter((b) => textPlain(b.text) !== "");
      const got = texts(deck.slides[i]!).filter((b) => textPlain(b.text) !== "");
      expect(got.map((b) => textParagraphs(b.text))).toEqual(want.map((b) => textParagraphs(b.text)));
      expect(got.map(place)).toEqual(want.map(place));
    }
    const marks = original.slides.find((s) => s.id === "marks")!.boxes.find((b): b is TableBox => b.kind === "table")!;
    expect(deck.slides[4]!.boxes.find((b): b is TableBox => b.kind === "table")).toMatchObject({ cells: marks.cells, header: marks.header, x: marks.x, y: marks.y, w: marks.w, h: marks.h });
    // The attendance chart stays in the file until Rahat reads charts.
    expect(report.chartsLeftOut).toBe(1);
  });

  // #1348: a crafted file's links to the names every JavaScript object has ("__proto__", "constructor") find nothing, not the object's prototype.
  it("imports a crafted file whose links point to __proto__ or constructor, leaving out what they name", () => {
    const parts = unzipSync(
      powerPoint([
        { shapes: [sp({ ph: ph("title"), paragraphs: para("Kept slide") })], notes: "Real notes" },
        { shapes: [sp({ ph: ph("title"), paragraphs: para("Second") })] },
      ]),
    );
    const edit = (name: string, from: string, to: string) => {
      const xml = strFromU8(parts[name]!);
      if (!xml.includes(from)) throw new Error(`${name} has no ${from}`);
      parts[name] = strToU8(xml.replace(from, to));
    };
    edit("ppt/_rels/presentation.xml.rels", 'Target="slides/slide2.xml"', 'Target="/__proto__"');
    edit("ppt/slides/_rels/slide1.xml.rels", 'Target="../notesSlides/notesSlide1.xml"', 'Target="/__proto__"');
    edit("ppt/slides/_rels/slide1.xml.rels", 'Target="../slideLayouts/slideLayout2.xml"', 'Target="/constructor"');
    edit("ppt/slideLayouts/_rels/slideLayout1.xml.rels", 'Target="../slideMasters/slideMaster1.xml"', 'Target="/toString"');
    const { deck } = imported(zipSync(parts));
    expect(deck.slides.map(slideTitle)).toEqual(["Kept slide"]);
    expect(deck.slides[0]!.notes).toBeUndefined();
  });
});
