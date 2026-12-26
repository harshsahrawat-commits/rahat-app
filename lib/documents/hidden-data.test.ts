import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { withoutHiddenData } from "./hidden-data";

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
});
