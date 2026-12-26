/**
 * Takes out of a photo what the camera wrote beside the picture: the place it
 * was taken, the phone, the time, notes, and a second picture or short film
 * some phones put behind it. A teacher photographs a worksheet at her kitchen
 * table; without this, every family that opens it could read where she lives.
 *
 * Only what draws the picture is kept, copied byte for byte: its size, its
 * tables, its colours and the picture itself, so nothing gets less sharp or
 * larger, and a cleaned photo cleaned again is the same to the byte. The one
 * thing written anew is which way up the photo stands, which a camera keeps
 * among the same notes. A part this file does not know is left out.
 *
 * The parts are those of the JPEG standard (ITU-T T.81, annex B), the JFIF
 * and Exif headers, the PNG standard (W3C, third edition) and the WebP
 * container (developers.google.com/speed/webp/docs/riff_container).
 */

import { crc32 } from "node:zlib";
import type { FamilyFileType } from "./signing/family-file-rules";

export type CleanedType = FamilyFileType | "image/webp";

/**
 * A camera's picture Rahat cannot take the place out of, whatever it is named:
 * an iPhone's HEIC (and its HEIF and AVIF cousins) or a TIFF, which raw camera
 * files are. Kept as sent, its place would stay in it, so it is refused.
 */
export function placedKindWeCannotClean(bytes: Uint8Array): boolean {
  const at = (from: number, to: number) => String.fromCharCode(...bytes.subarray(from, to));
  if (at(4, 8) === "ftyp" && /^(hei[cmsx]|hev[cmsx]|mif1|msf1|avi[fs])$/.test(at(8, 12))) return true;
  return at(0, 4) === "II*\0" || at(0, 4) === "MM\0*";
}

/** The kind of photo a file's first bytes say it is, whatever it is called; null for anything else. */
export function photoKind(bytes: Uint8Array): "image/jpeg" | "image/png" | "image/webp" | null {
  if (begins(bytes, "\xff\xd8\xff")) return "image/jpeg";
  if (begins(bytes, "\x89PNG\r\n\x1a\n")) return "image/png";
  return begins(bytes, "RIFF") && begins(bytes.subarray(8), "WEBP") ? "image/webp" : null;
}

/** The file as it may be passed on, or null when a photo cannot be read as one. A PDF is left as it is. */
export function withoutHiddenData(bytes: Uint8Array, type: CleanedType): Uint8Array | null {
  if (type === "application/pdf") return bytes;
  if (type === "image/webp") return cleanWebp(bytes);
  return type === "image/jpeg" ? cleanJpeg(bytes) : cleanPng(bytes);
}

const begins = (part: Uint8Array, words: string) => Buffer.from(part.subarray(0, words.length)).toString("latin1") === words;

/** Which way up a camera's notes say the photo stands, 1 (as it is) to 8; 1 when they do not say. */
function wayUp(notes: Uint8Array): number {
  const view = new DataView(notes.buffer, notes.byteOffset, notes.byteLength);
  try {
    const little = begins(notes, "II");
    const list = view.getUint32(4, little);
    for (let i = 0; i < view.getUint16(list, little); i++) {
      const entry = list + 2 + i * 12;
      if (view.getUint16(entry, little) !== 0x0112) continue;
      const way = view.getUint16(entry + 8, little);
      return way >= 1 && way <= 8 ? way : 1;
    }
  } catch {
    // The notes end before they say.
  }
  return 1;
}

/** A camera's notes that say only which way up the photo stands. */
const onlyWayUp = (way: number) => Buffer.from([0x4d, 0x4d, 0, 0x2a, 0, 0, 0, 8, 0, 1, 0x01, 0x12, 0, 3, 0, 0, 0, 1, 0, way, 0, 0, 0, 0, 0, 0]);

/** Whether a JPEG segment draws the picture: its tables, frames and scans, not the notes, the maker's own data or a comment. */
const drawsJpeg = (marker: number) => (marker >= 0xc0 && marker <= 0xcf) || (marker >= 0xda && marker <= 0xdf);

function cleanJpeg(b: Uint8Array): Uint8Array | null {
  const kept: Uint8Array[] = [Buffer.from([0xff, 0xd8])];
  let drawn = false;
  let turned = false;
  let i = 2;
  while (i < b.length) {
    // Anything between two segments is no part of the picture.
    if (b[i] !== 0xff || b[i + 1] === 0xff) {
      i++;
      continue;
    }
    const marker = b[i + 1];
    // The picture's end, or the file's: what comes behind it is left out.
    if (marker === undefined || marker === 0xd9) break;
    if (marker < 0xc0 || (marker >= 0xd0 && marker <= 0xd8)) {
      i += 2;
      continue;
    }
    let end = i + 2 + (((b[i + 2] ?? 0) << 8) | (b[i + 3] ?? 0));
    if (end < i + 4 || end > b.length) break;
    const body = b.subarray(i + 4, end);
    if (marker === 0xda) {
      // A scan's own data runs to the next marker; FF 00 and the restart marks belong to it.
      while (end < b.length && !(b[end] === 0xff && b[end + 1] !== 0 && b[end + 1] !== 0xff && !(b[end + 1]! >= 0xd0 && b[end + 1]! <= 0xd7))) end++;
      drawn = true;
    }
    if (drawsJpeg(marker) || (marker === 0xe2 && begins(body, "ICC_PROFILE\0")) || (marker === 0xee && begins(body, "Adobe"))) {
      kept.push(b.subarray(i, end));
    } else if (marker === 0xe0 && begins(body, "JFIF\0") && body.length >= 14) {
      // Without the small picture it may carry, which can show what was cut off the large one.
      kept.push(Buffer.from([0xff, 0xe0, 0, 16]), body.subarray(0, 12), Buffer.from([0, 0]));
    } else if (marker === 0xe1 && !turned && begins(body, "Exif\0\0")) {
      const way = wayUp(body.subarray(6));
      if (way !== 1) {
        kept.push(Buffer.from([0xff, 0xe1, 0, 34]), Buffer.from("Exif\0\0", "latin1"), onlyWayUp(way));
        turned = true;
      }
    }
    i = end;
  }
  if (!drawn) return null;
  kept.push(Buffer.from([0xff, 0xd9]));
  return new Uint8Array(Buffer.concat(kept));
}

/** The parts of a PNG that draw the picture and say its colours and size. */
const DRAWS_PNG = new Set(["IHDR", "PLTE", "IDAT", "IEND", "tRNS", "cHRM", "gAMA", "iCCP", "sBIT", "sRGB", "cICP", "bKGD", "pHYs", "acTL", "fcTL", "fdAT"]);

function cleanPng(b: Uint8Array): Uint8Array | null {
  const view = new DataView(b.buffer, b.byteOffset, b.byteLength);
  const kept: Uint8Array[] = [b.subarray(0, 8)];
  let drawn = false;
  // A part is its length, its name, its data and a sum over the last two.
  for (let i = 8; i + 12 <= b.length; ) {
    const end = i + 12 + view.getUint32(i);
    if (end > b.length) return null;
    const name = Buffer.from(b.subarray(i + 4, i + 8)).toString("latin1");
    if (DRAWS_PNG.has(name)) kept.push(b.subarray(i, end));
    else if (name === "eXIf") {
      const way = wayUp(b.subarray(i + 8, end - 4));
      if (way !== 1) {
        const part = Buffer.concat([Buffer.from("eXIf", "latin1"), onlyWayUp(way)]);
        const around = Buffer.alloc(8);
        around.writeUInt32BE(part.length - 4, 0);
        around.writeUInt32BE(crc32(part), 4);
        kept.push(around.subarray(0, 4), part, around.subarray(4));
      }
    }
    if (name === "IDAT") drawn = true;
    if (name === "IEND") return drawn ? new Uint8Array(Buffer.concat(kept)) : null;
    i = end;
  }
  return null;
}

/** The parts of a WebP that draw the picture and say its colours and size. */
const DRAWS_WEBP = new Set(["VP8 ", "VP8L", "VP8X", "ALPH", "ANIM", "ANMF", "ICCP"]);

function cleanWebp(b: Uint8Array): Uint8Array | null {
  if (b.length < 12) return null;
  const view = new DataView(b.buffer, b.byteOffset, b.byteLength);
  const all = 8 + view.getUint32(4, true);
  if (all > b.length) return null;
  const kept: Buffer[] = [];
  let drawn = false;
  let turned = false;
  // A part is its name, its length, its data and a spare byte after an odd length.
  for (let i = 12; i + 8 <= all; ) {
    const size = view.getUint32(i + 4, true);
    const end = i + 8 + size + (size % 2);
    if (i + 8 + size > all) return null;
    const name = Buffer.from(b.subarray(i, i + 4)).toString("latin1");
    if (DRAWS_WEBP.has(name)) kept.push(Buffer.from(b.subarray(i, Math.min(end, all))));
    else if (name === "EXIF" && !turned) {
      const notes = b.subarray(i + 8, i + 8 + size);
      const way = wayUp(begins(notes, "Exif\0\0") ? notes.subarray(6) : notes);
      if (way !== 1) {
        const data = onlyWayUp(way);
        const head = Buffer.alloc(8);
        head.write("EXIF", "latin1");
        head.writeUInt32LE(data.length, 4);
        kept.push(head, data);
        turned = true;
      }
    }
    if (name === "VP8 " || name === "VP8L" || name === "ANMF") drawn = true;
    i = end;
  }
  if (!drawn) return null;
  // The first part of a WebP with extras says which it has: no longer XMP, and Exif only if it was kept.
  const first = kept[0]!;
  if (first.toString("latin1", 0, 4) === "VP8X" && first.length >= 9) first[8] = first[8]! & ~(turned ? 0x04 : 0x0c);
  const body = Buffer.concat(kept);
  const head = Buffer.alloc(12);
  head.write("RIFF", "latin1");
  head.writeUInt32LE(body.length + 4, 4);
  head.write("WEBP", 8, "latin1");
  return new Uint8Array(Buffer.concat([head, body]));
}
