/**
 * A small PDF written by hand for a test: words, lines and pictures at places
 * the test names, as a school's own PDF holds them. Places are in points from
 * the page's top left corner, on an A4 page. Nothing else reads or writes
 * PDFs this way; Rahat's own come from lib/documents/print/pdf.ts.
 */

import { createHash } from "node:crypto";

export type OnPage =
  | { text: string; x: number; y: number; size?: number; bold?: boolean; hidden?: boolean }
  /** Words in a font whose letters are these, whatever is drawn: how a Hindi PDF keeps them. */
  | { letters: string; x: number; y: number; size?: number }
  | { line: [number, number, number, number] }
  | { box: [number, number, number, number]; white?: boolean }
  /** Words printed upright, reading up the page from here. */
  | { upright: string; x: number; y: number; size?: number }
  | { dot: [number, number, number] }
  /** `faint` as a watermark is: through a mask of its own, or drawn thinly; "clear" is a mask that hides nothing, as some scanners add, "margins" one that leaves out the edge of the paper, and "ink" one that keeps only the writing. `stencil` is an office copier's black and white scan, one bit a dot. */
  | { picture: Uint8Array; pixels: [number, number]; x: number; y: number; w: number; h: number; faint?: "mask" | "clear" | "margins" | "ink" | "thin"; stencil?: boolean }
  | { link: string; x: number; y: number; w: number; h: number }
  | { typed: string; x: number; y: number; w: number; h: number };

const [WIDTH, HEIGHT] = [595, 842];
const latin = (s: string) => Buffer.from(s, "latin1");
const escaped = (s: string) => s.replace(/[\\()]/g, (c) => `\\${c}`);
const hex = (s: string) => Buffer.from(s, "utf16le").swap16().toString("hex");

/** The padding PDF's own password scheme names (PDF 1.7, algorithm 2). */
const PAD = Buffer.from("28BF4E5E4E758A4164004E56FFFA01082E2E00B6D0683E802F0CA9FE6453697A", "hex");
const md5 = (b: Buffer) => createHash("md5").update(b).digest();
function rc4(key: Buffer, data: Buffer): Buffer {
  const s = Array.from({ length: 256 }, (_, i) => i);
  for (let i = 0, j = 0; i < 256; i += 1) {
    j = (j + s[i]! + key[i % key.length]!) % 256;
    [s[i], s[j]] = [s[j]!, s[i]!];
  }
  let [i, j] = [0, 0];
  return Buffer.from(
    data.map((byte) => {
      i = (i + 1) % 256;
      j = (j + s[i]!) % 256;
      [s[i], s[j]] = [s[j]!, s[i]!];
      return byte ^ s[(s[i]! + s[j]!) % 256]!;
    }),
  );
}

export function pdfFile(pages: OnPage[][], options: { script?: string; password?: string } = {}): Uint8Array {
  const objects: Buffer[] = [];
  const add = (body: string | Buffer) => objects.push(typeof body === "string" ? latin(body) : body);
  const stream = (dict: string, data: Buffer) => add(Buffer.concat([latin(`<<${dict}/Length ${data.length}>>\nstream\n`), data, latin("\nendstream")]));

  // Objects 1 and 2 are the catalogue and the page list, written last.
  add("");
  add("");
  const regular = add("<</Type/Font/Subtype/Type1/BaseFont/Helvetica/Encoding/WinAnsiEncoding>>");
  const bold = add("<</Type/Font/Subtype/Type1/BaseFont/Helvetica-Bold/Encoding/WinAnsiEncoding>>");
  // Each letter used in `letters`, given a code of its own from 33 up.
  const used = [...new Set(pages.flatMap((p) => p.flatMap((o) => ("letters" in o ? [...o.letters] : []))))];
  const codeOf = (c: string) => 33 + used.indexOf(c);
  const map = `begincmap 1 begincodespacerange <00> <FF> endcodespacerange\n${used.map((c) => `1 beginbfchar <${codeOf(c).toString(16)}> <${hex(c)}> endbfchar`).join("\n")}\nendcmap`;
  const unicode = stream("", latin(map));
  const lettered = add(`<</Type/Font/Subtype/Type1/BaseFont/Helvetica/Encoding/WinAnsiEncoding/ToUnicode ${unicode} 0 R>>`);

  const kids = pages.map((page) => {
    const images: string[] = [];
    const notes: string[] = [];
    const drawn = page.map((o) => {
      if ("text" in o) return `BT /${o.bold ? "B" : "R"} ${o.size ?? 11} Tf ${o.hidden ? 3 : 0} Tr ${o.x} ${HEIGHT - o.y} Td (${escaped(o.text)}) Tj ET`;
      if ("letters" in o) return `BT /L ${o.size ?? 11} Tf 0 Tr ${o.x} ${HEIGHT - o.y} Td <${[...o.letters].map((c) => codeOf(c).toString(16)).join("")}> Tj ET`;
      if ("line" in o) return `${o.line[0]} ${HEIGHT - o.line[1]} m ${o.line[2]} ${HEIGHT - o.line[3]} l S`;
      if ("box" in o) return `${o.box[0]} ${HEIGHT - o.box[1] - o.box[3]} ${o.box[2]} ${o.box[3]} re ${o.white ? "B" : "S"}`;
      if ("upright" in o) return `BT /R ${o.size ?? 11} Tf 0 Tr 0 1 -1 0 ${o.x} ${HEIGHT - o.y} Tm (${escaped(o.upright)}) Tj ET`;
      if ("dot" in o) {
        const [x, y, r] = [o.dot[0], HEIGHT - o.dot[1], o.dot[2]];
        return `${x - r} ${y} m ${x - r} ${y + r} ${x + r} ${y + r} ${x + r} ${y} c ${x + r} ${y - r} ${x - r} ${y - r} ${x - r} ${y} c f`;
      }
      if ("picture" in o) {
        const seen = o.faint === "mask" ? [40] : o.faint === "clear" ? [255] : o.faint === "margins" ? Array.from({ length: 20 }, (_, i) => (i < 3 ? 0 : 255)) : o.faint === "ink" ? Array.from({ length: 20 }, (_, i) => (i === 9 ? 255 : 0)) : [];
        const mask = seen.length > 0 ? `/SMask ${stream(`/Type/XObject/Subtype/Image/Width ${seen.length}/Height 1/ColorSpace/DeviceGray/BitsPerComponent 8`, Buffer.from(seen))} 0 R` : "";
        const image = stream(o.stencil ? `/Type/XObject/Subtype/Image/Width ${o.pixels[0]}/Height ${o.pixels[1]}/ImageMask true/BitsPerComponent 1` : `/Type/XObject/Subtype/Image/Width ${o.pixels[0]}/Height ${o.pixels[1]}/ColorSpace/DeviceRGB/BitsPerComponent 8${mask}`, Buffer.from(o.picture));
        images.push(`/I${image} ${image} 0 R`);
        return `q ${o.faint === "thin" ? "/Thin gs " : ""}${o.w} 0 0 ${o.h} ${o.x} ${HEIGHT - o.y - o.h} cm /I${image} Do Q`;
      }
      const rect = `/Rect[${o.x} ${HEIGHT - o.y - o.h} ${o.x + o.w} ${HEIGHT - o.y}]`;
      const note = "link" in o ? add(`<</Type/Annot/Subtype/Link${rect}/A<</S/URI/URI(${escaped(o.link)})>>>>`) : add(`<</Type/Annot/Subtype/Widget/FT/Tx/T(box${notes.length})/V(${escaped(o.typed)})${rect}>>`);
      notes.push(`${note} 0 R`);
      return "";
    });
    const content = stream("", latin(drawn.join("\n")));
    return add(
      `<</Type/Page/Parent 2 0 R/MediaBox[0 0 ${WIDTH} ${HEIGHT}]/Contents ${content} 0 R/Annots[${notes.join(" ")}]/Resources<</Font<</R ${regular} 0 R/B ${bold} 0 R/L ${lettered} 0 R>>/XObject<<${images.join("")}>>/ExtGState<</Thin<</ca 0.15>>>>>>>>`,
    );
  });
  objects[0] = latin(`<</Type/Catalog/Pages 2 0 R${options.script ? `/OpenAction<</S/JavaScript/JS(${escaped(options.script)})>>` : ""}>>`);
  objects[1] = latin(`<</Type/Pages/Count ${kids.length}/Kids[${kids.map((k) => `${k} 0 R`).join(" ")}]>>`);

  let locked = "";
  if (options.password) {
    // Only the lock itself: the test never opens the file, so what is inside stays as it was.
    const user = Buffer.concat([latin(options.password), PAD]).subarray(0, 32);
    const id = Buffer.alloc(16, 7);
    const owner = rc4(md5(user).subarray(0, 5), user);
    const key = md5(Buffer.concat([user, owner, Buffer.from([0xfc, 0xff, 0xff, 0xff]), id])).subarray(0, 5);
    const lock = add(`<</Filter/Standard/V 1/R 2/P -4/O<${owner.toString("hex")}>/U<${rc4(key, PAD).toString("hex")}>>>`);
    locked = `/Encrypt ${lock} 0 R/ID[<${id.toString("hex")}><${id.toString("hex")}>]`;
  }

  const parts = [latin("%PDF-1.7\n")];
  let at = parts[0]!.length;
  const places = objects.map((body, i) => {
    const whole = Buffer.concat([latin(`${i + 1} 0 obj\n`), body, latin("\nendobj\n")]);
    const place = at;
    parts.push(whole);
    at += whole.length;
    return place;
  });
  parts.push(
    latin(`xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${places.map((p) => `${String(p).padStart(10, "0")} 00000 n \n`).join("")}trailer\n<</Size ${objects.length + 1}/Root 1 0 R${locked}>>\nstartxref\n${at}\n%%EOF`),
  );
  return new Uint8Array(Buffer.concat(parts));
}

/** How wide Helvetica's letters are, from the space to "~", in thousandths of the size. */
const LETTER_WIDTHS = [
  278, 278, 355, 556, 556, 889, 667, 191, 333, 333, 389, 584, 278, 333, 278, 278, 556, 556, 556, 556, 556, 556, 556, 556, 556, 556, 278, 278, 584, 584, 584, 556, 1015, 667, 667, 722, 722, 667, 611, 778, 722, 278, 500, 667, 556, 833, 722,
  778, 667, 778, 722, 667, 611, 722, 667, 944, 667, 667, 611, 278, 278, 278, 469, 556, 333, 556, 556, 500, 556, 556, 278, 556, 556, 222, 222, 500, 222, 833, 556, 556, 556, 556, 333, 500, 278, 556, 500, 722, 500, 500, 500, 334, 260, 334, 584,
];
const widthOf = (text: string, size: number, bold: boolean) => [...text].reduce((sum, c) => sum + (LETTER_WIDTHS[c.charCodeAt(0) - 32] ?? 556), 0) * (size / 1000) * (bold ? 1.06 : 1);

/** Words set line after line in a width, as Word sets them. Words between two stars are bold; `hang` moves the later lines in. */
export function prose(text: string, { x, y, width, size = 11, step = 16, hang = 0 }: { x: number; y: number; width: number; size?: number; step?: number; hang?: number }): OnPage[] {
  const space = widthOf(" ", size, false);
  let bold = false;
  let at = x;
  let line = y;
  const made: { text: string; x: number; y: number; size: number; bold: boolean }[] = [];
  for (const raw of text.split(" ")) {
    if (raw.startsWith("*")) bold = true;
    const word = raw.replace(/\*/g, "");
    const wide = widthOf(word, size, bold);
    if (at + wide > x + width && at > x) {
      line += step;
      at = x + hang;
    }
    const last = made[made.length - 1];
    if (last && last.y === line && last.bold === bold) last.text += ` ${word}`;
    else made.push({ text: word, x: at, y: line, size, bold });
    at += wide + space;
    if (raw.endsWith("*")) bold = false;
  }
  return made;
}

/** A plain picture of one colour, as `picture` takes it. */
export const colour = (width: number, height: number, rgb: [number, number, number]) => new Uint8Array(Array.from({ length: width * height }, () => rgb).flat());

/** The Sports Day circular of Sunrise Public School, with its logo and its table, on one page; `more` follows it. */
export function sportsDayCircular(more: OnPage[][] = []): Uint8Array {
  const rows = [480, 505, 530, 555];
  const columns = [60, 180, 535];
  return pdfFile([
    [
      { picture: colour(20, 20, [20, 60, 125]), pixels: [20, 20], x: 60, y: 40, w: 50, h: 50 },
      { text: "Sunrise Public School", x: 125, y: 65, size: 22, bold: true },
      { text: "Sector 12, Dwarka, New Delhi 110078", x: 125, y: 84, size: 9 },
      { line: [60, 100, 535, 100] },
      { text: "Annual Sports Day", x: 218, y: 135, size: 18, bold: true },
      { text: "Dear Parents,", x: 60, y: 170 },
      ...prose(
        "The school will hold its *Annual Sports Day* on Saturday, 16 January 2027, on the school ground. Every child of Classes 3 to 8 takes part in at least one event, and we hope that you will come and cheer for them from the parents' stand.",
        { x: 60, y: 195, width: 475 },
      ),
      { text: "1. Children reach school by 7:45 AM.", x: 75, y: 255 },
      ...prose("2. Each child carries a water bottle and a light snack, because the canteen stays closed on that day until the prize distribution.", { x: 75, y: 275, width: 460, hang: 13 }),
      { text: "3. Buses leave at 1:30 PM.", x: 75, y: 311 },
      { dot: [80, 346, 2] },
      { text: "House cap", x: 90, y: 350 },
      { dot: [80, 366, 2] },
      { text: "Water bottle", x: 90, y: 370 },
      ...rows.map((y): OnPage => ({ line: [60, y, 535, y] })),
      ...columns.map((x): OnPage => ({ line: [x, 480, x, 555] })),
      { text: "Time", x: 65, y: 497, bold: true },
      { text: "Event", x: 185, y: 497, bold: true },
      { text: "8:15 AM", x: 65, y: 522 },
      { text: "March past", x: 185, y: 522 },
      { text: "9:00 AM", x: 65, y: 547 },
      { text: "100 metres race", x: 185, y: 547 },
      { text: "Mrs Meera Iyer, Principal", x: 60, y: 620 },
    ],
    ...more,
  ]);
}
