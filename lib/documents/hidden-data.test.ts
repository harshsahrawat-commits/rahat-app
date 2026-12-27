import { crc32 } from "node:zlib";
import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { withoutHiddenData, placedKindWeCannotClean } from "./hidden-data";

/**
 * What a camera writes into a photo beside the picture. The photos here are
 * made by sharp and read back by it, so "no place in it" and "the same
 * picture" are another program's word, not this code's own.
 */

const text = (bytes: Uint8Array) => Buffer.from(bytes).toString("latin1");
/** A page with a dark corner at the top left, so a turned one shows. */
const page = () =>
  sharp({ create: { width: 48, height: 32, channels: 3, background: "#f4f1e8" } }).composite([
    { input: { create: { width: 16, height: 8, channels: 3, background: "#203040" } }, left: 0, top: 0 },
  ]);
const CAMERA = { IFD0: { Make: "Kitchen Phone" }, IFD3: { GPSLatitudeRef: "N", GPSLatitude: "28/1 36/1 50/1", GPSLongitudeRef: "E", GPSLongitude: "77/1 12/1 32/1" } };
const XMP = '<x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#"><rdf:Description xmlns:exif="http://ns.adobe.com/exif/1.0/" exif:GPSLatitude="28,36.8N"/></rdf:RDF></x:xmpmeta>';
const jpeg = async (orientation?: number) => new Uint8Array(await page().withExif(CAMERA).withXmp(XMP).withMetadata({ orientation }).jpeg({ quality: 95 }).toBuffer());
const pixels = async (bytes: Uint8Array) => (await sharp(bytes).autoOrient().raw().toBuffer()).toString("hex");
const without = (bytes: Uint8Array, type: "image/jpeg" | "image/png" | "application/pdf" = "image/jpeg") => {
  const clean = withoutHiddenData(bytes, type);
  if (!clean) throw new Error("not a photo");
  return clean;
};
/** One JPEG segment, as a phone writes one. */
const segment = (marker: number, body: string) => Buffer.concat([Buffer.from([0xff, marker, (body.length + 2) >> 8, (body.length + 2) & 0xff]), Buffer.from(body, "latin1")]);
/** One PNG part: its length, its name, its words and a sum over the last two. */
const pngPart = (name: string, words: string) => {
  const part = Buffer.from(name + words, "latin1");
  const around = Buffer.alloc(8);
  around.writeUInt32BE(words.length, 0);
  around.writeUInt32BE(crc32(part), 4);
  return Buffer.concat([around.subarray(0, 4), part, around.subarray(4)]);
};
/**
 * A small page with a restart mark after each piece of the picture, as many
 * cameras write them; sharp writes none, so this one was made with Pillow
 * (restart_marker_blocks=1).
 */
const RESTARTS = new Uint8Array(
  Buffer.from(
    "/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAA0JCgsKCA0LCgsODg0PEyAVExISEyccHhcgLikxMC4pLSwzOko+MzZGNywtQFdBRkxOUlNSMj5aYVpQYEpRUk//2wBDAQ4ODhMREyYVFSZPNS01T09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT0//wAARCAAgADADASIAAhEBAxEB/8QAGAAAAwEBAAAAAAAAAAAAAAAAAAUGBwT/xAAuEAABAgMCDQUBAAAAAAAAAAAAAREFEhMCUQMEBhQVFiQxQkRhg8JTZZKj0uL/xAAYAQEBAAMAAAAAAAAAAAAAAAADAgEEBf/EABwRAAMBAQADAQAAAAAAAAAAAAABAhEDBBITYf/dAAQAAf/aAAwDAQACEQMRAD8AjAN5Ar6fhPof/9DRgATx+OaGobNWrTccrM3Rbw20lrLmXTxH/9HRgI/Xf237/wCRxAI5pmvs1GjLxzO79EuCVy3iHrh0la0f/9LRgACDJ//T0Yj8vuQ7niWAti8FxaL0c5t4WzSmlpqiO7b3RbgrWrENxtRapn//1ExX5A8/2/I7NTIb6+N/Oz+RlCILi0IrZtbwtqrLNUVFZn3MiXmtENPWdDt5EXDlH//Z",
    "base64",
  ),
);
/** The same page with its colours stored as red, green and blue, which only its "Adobe" part says; made with Pillow (keep_rgb=True). */
const SAYS_ITS_COLOURS = new Uint8Array(
  Buffer.from(
    "/9j/7gAOQWRvYmUAZAAAAAAA/9sAQwANCQoLCggNCwoLDg4NDxMgFRMSEhMnHB4XIC4pMTAuKS0sMzpKPjM2RjcsLUBXQUZMTlJTUjI+WmFaUGBKUVJP/8AAEQgAIAAwAwERAAIRAAMRAP/EABkAAQEBAQEBAAAAAAAAAAAAAAAFBgQHCP/EAD0QAAECAgYEBw8FAAAAAAAAAAAREgETAgMEBQYUBxVRYRYXJENFg8IjMUFCRFNUZYKSpMHS4vFkkaPR4f/aAAwDAQACAAMAAD8AwhjjMAA+gj3c9nAAAAAAAAAOK8bfkZfcnvXxkRE3byHiTEOoctyWfPdzjWtTdHaQcT4j4P5bkmYnv5xjWpuivfOPX36X+T/CHxheqviPtIXGN6p+J+07Lut+emdyYxPGVVXduLmG8Q6+zPJZEhvOOc5d0NhdwxiPhBmeSZeQznHucu6Cd47S4XgAACNiLyf2vkYfST0b1vYMJpN6M63sEUw5hC1h3yj2fmbjRt0l1XbN3oy6T6rtlk3BuwAADmtthqraybSpwYqNjDw/glX3cNkvuRm6yuoSXNlUoQVUVVhHYSb9w/ZL9kZusr6EhzZVKEFVFVYR2QOXUdl85XfvD+iVwCun0i2+/Q+kk8X90ek2736H0nVYrDVWJ8qlTi9FdGHg/JVuS4bJck/KVldTnNdNpQiiKiJCG0rXFh+yXFPylZX057XTaUIoioiQhtif/9k=",
    "base64",
  ),
);
/** The photo with something put in right after its first two bytes. */
const withFirst = (photo: Uint8Array, ...parts: Buffer[]) => new Uint8Array(Buffer.concat([photo.subarray(0, 2), ...parts, photo.subarray(2)]));

describe("What a camera writes into a photo", () => {
  it("the place Mrs Rao took it and her phone's name are gone, and the picture is the same to the pixel", async () => {
    const photo = await jpeg();
    expect((await sharp(photo).metadata()).exif).toBeDefined();
    expect(text(photo)).toContain("Kitchen Phone");
    const clean = without(photo);
    const read = await sharp(clean).metadata();
    expect([read.exif, read.xmp, read.iptc, read.comments]).toEqual([undefined, undefined, undefined, undefined]);
    expect(text(clean)).not.toMatch(/Kitchen Phone|GPS|xmpmeta/);
    expect(await pixels(clean)).toBe(await pixels(photo));
  });

  it("a photo taken with the phone on its side still stands upright, in each of the eight ways a phone can be held", async () => {
    for (const way of [1, 2, 3, 4, 5, 6, 7, 8]) {
      const photo = await jpeg(way);
      const clean = without(photo);
      expect((await sharp(clean).metadata()).orientation ?? 1, `way ${way}`).toBe(way);
      expect(await pixels(clean), `way ${way}`).toBe(await pixels(photo));
      expect(text(clean), `way ${way}`).not.toMatch(/Kitchen Phone|GPS/);
    }
  });

  it("a second picture or a short film some phones put behind the photo, each with its own place, goes too", async () => {
    const photo = await jpeg();
    const clean = without(new Uint8Array(Buffer.concat([photo, await jpeg(6), Buffer.from("ftypmp42 +28.6139+077.2090/")])));
    expect(clean).toEqual(without(photo));
  });

  it("notes, a maker's own data and the small picture inside the header go; the colours stay the photo's own", async () => {
    const wide = new Uint8Array(await page().withIccProfile("p3").jpeg().toBuffer());
    const header = `JFIF\0\x01\x01\0\0\x01\0\x01\x01\x01${"\xaa\xbb\xcc"}`;
    const clean = without(withFirst(wide, segment(0xe0, header), segment(0xfe, "Taken at home"), segment(0xe5, "Maker 28.6139"), segment(0xed, "Photoshop 3.0\0City: Delhi")));
    expect(text(clean)).not.toMatch(/Taken at home|Maker|Delhi|\xaa\xbb\xcc/);
    expect((await sharp(clean).metadata()).icc).toEqual((await sharp(wide).metadata()).icc);
    expect(await pixels(clean)).toBe(await pixels(wide));
  });

  it("a photo that comes a little clearer at a time, as many do on the web, keeps every step", async () => {
    const photo = new Uint8Array(await page().withExif(CAMERA).jpeg({ progressive: true }).toBuffer());
    expect(await pixels(without(photo))).toBe(await pixels(photo));
  });

  it("a photo with restart marks inside its picture, as many cameras write them, keeps every one", async () => {
    const marks = (bytes: Uint8Array) => bytes.filter((b, i) => bytes[i - 1] === 0xff && b >= 0xd0 && b <= 0xd7).length;
    expect(marks(RESTARTS)).toBe(5);
    const clean = without(withFirst(RESTARTS, segment(0xfe, "Taken at home")));
    expect(text(clean)).not.toContain("Taken at home");
    expect(marks(clean)).toBe(5);
    expect(await pixels(clean)).toBe(await pixels(RESTARTS));
  });

  it("a photo that says in a part of its own how its colours are stored keeps that part, and its colours", async () => {
    const clean = without(withFirst(SAYS_ITS_COLOURS, segment(0xfe, "Taken at home")));
    expect(text(clean)).not.toContain("Taken at home");
    expect(await pixels(clean)).toBe(await pixels(SAYS_ITS_COLOURS));
  });

  it("words a program wrote into a PNG go, in each of the three ways a PNG can hold them", async () => {
    const photo = new Uint8Array(await page().png().toBuffer());
    // Right after the part that says its size, which ends at byte 33.
    const parts = [pngPart("tEXt", "Comment\0Taken at home"), pngPart("zTXt", "Comment\0\0Taken at home"), pngPart("iTXt", "Comment\0\0\0\0\0Taken at home")];
    const written = new Uint8Array(Buffer.concat([photo.subarray(0, 33), ...parts, photo.subarray(33)]));
    expect((await sharp(written).metadata()).width).toBe(48);
    expect(without(written, "image/png")).toEqual(without(photo, "image/png"));
    expect(text(without(written, "image/png"))).not.toContain("Taken at home");
  });

  it("a PNG loses its notes and its place and keeps its picture and its way up", async () => {
    const photo = new Uint8Array(await page().withExif(CAMERA).withXmp(XMP).withMetadata({ orientation: 6 }).png().toBuffer());
    expect(text(photo)).toContain("Kitchen Phone");
    const clean = without(new Uint8Array(Buffer.concat([photo, Buffer.from("+28.6139")])), "image/png");
    expect(text(clean)).not.toMatch(/Kitchen Phone|GPS|xmpmeta|28\.6139/);
    expect((await sharp(clean).metadata()).orientation).toBe(6);
    expect(await pixels(clean)).toBe(await pixels(photo));
  });

  it("a cleaned photo cleaned again is the same to the byte, so a request sent twice never changes a file already kept", async () => {
    for (const way of [1, 6]) {
      const clean = without(await jpeg(way));
      expect(without(clean)).toEqual(clean);
      const png = without(new Uint8Array(await page().withExif(CAMERA).withMetadata({ orientation: way }).png().toBuffer()), "image/png");
      expect(without(png, "image/png")).toEqual(png);
    }
  });

  it("a photo cut short on the way keeps what there is of the picture and nothing else", async () => {
    const photo = await jpeg();
    const clean = without(photo.subarray(0, photo.length - 12));
    expect(text(clean)).not.toMatch(/Kitchen Phone|GPS/);
    expect((await sharp(clean, { failOn: "none" }).metadata()).width).toBe(48);
  });

  it("what only begins like a photo is no photo; a PDF is left as it is", async () => {
    const photo = await jpeg();
    const png = new Uint8Array(await page().png().toBuffer());
    for (const bytes of [photo.subarray(0, 3), photo.subarray(0, 60), new Uint8Array([0xff, 0xd8, 0xff, 0xe1, 0xff, 0xff, 1, 2])]) expect(withoutHiddenData(bytes, "image/jpeg")).toBeNull();
    for (const bytes of [png.subarray(0, 8), png.subarray(0, 40), png.subarray(0, png.length - 14)]) expect(withoutHiddenData(bytes, "image/png")).toBeNull();
    const pdf = new TextEncoder().encode("%PDF-1.7 page 12");
    expect(withoutHiddenData(pdf, "application/pdf")).toBe(pdf);
  });

  it("a WebP loses its notes and its place, keeps its picture and its way up, and says so in its first part", async () => {
    for (const way of [1, 6]) {
      const photo = new Uint8Array(await page().withExif(CAMERA).withXmp(XMP).withMetadata({ orientation: way }).webp({ lossless: true }).toBuffer());
      expect(text(photo)).toContain("Kitchen Phone");
      const clean = withoutHiddenData(photo, "image/webp")!;
      expect(text(clean), `way ${way}`).not.toMatch(/Kitchen Phone|GPS|xmpmeta|XMP /);
      const read = await sharp(clean).metadata();
      expect(read.xmp).toBeUndefined();
      expect(read.orientation ?? 1, `way ${way}`).toBe(way);
      expect(await pixels(clean), `way ${way}`).toBe(await pixels(photo));
      // The first part says which extras follow: Exif (0x08) only if kept, XMP (0x04) never.
      expect(clean[20]! & 0x0c, `way ${way}`).toBe(way === 1 ? 0 : 0x08);
      expect(withoutHiddenData(clean, "image/webp")).toEqual(clean);
    }
  });

  it("a WebP cut short on the way is no photo", async () => {
    const photo = new Uint8Array(await page().withExif(CAMERA).webp().toBuffer());
    for (const length of [8, 16, photo.length - 6]) expect(withoutHiddenData(photo.subarray(0, length), "image/webp")).toBeNull();
  });

  it("an iPhone's HEIC and a camera's TIFF or raw file are told apart from files with no place to keep, whatever they are named", () => {
    const bytes = (words: string) => new Uint8Array(Buffer.from(words, "latin1"));
    for (const file of ["\0\0\0\x18ftypheic\0\0\0\0", "\0\0\0\x1cftypavif\0\0\0\0", "II*\0\x08\0\0\0", "MM\0*\0\0\0\x08"]) expect(placedKindWeCannotClean(bytes(file)), JSON.stringify(file)).toBe(true);
    for (const file of ["", "hello", "%PDF-1.7", "PK\x03\x04", "\0\0\0\x18ftypisom\0\0\0\0"]) expect(placedKindWeCannotClean(bytes(file)), JSON.stringify(file)).toBe(false);
  });

  it("an animated PNG keeps moving: its frames are part of the picture", () => {
    const part = (name: string, data: number[]) => {
      const body = Buffer.concat([Buffer.from(name, "latin1"), Buffer.from(data)]);
      const out = Buffer.alloc(body.length + 8);
      out.writeUInt32BE(data.length, 0);
      body.copy(out, 4);
      out.writeUInt32BE(crc32(body), out.length - 4);
      return out;
    };
    const signature = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    const animated = Buffer.concat([signature, part("IHDR", [0, 0, 0, 1, 0, 0, 0, 1, 8, 0, 0, 0, 0]), part("acTL", [0, 0, 0, 2, 0, 0, 0, 0]), part("fcTL", [1]), part("IDAT", [1]), part("fcTL", [2]), part("fdAT", [3]), part("IEND", [])]);
    expect(Buffer.from(withoutHiddenData(animated, "image/png")!)).toEqual(animated);
  });
});
