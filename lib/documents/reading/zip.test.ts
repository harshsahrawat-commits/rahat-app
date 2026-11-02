// The first look inside an uploaded zip (zip.ts): a file over the limits is
// refused, and a file that lies about its sizes can never unpack more than it
// claimed, so a reader given the repacked copy cannot be made to unpack more.

import { strFromU8, strToU8, unzipSync, zipSync } from "fflate";
import { describe, expect, it } from "vitest";
import { PARTS_MAX, unzipWithinLimits, zipWithinLimits } from "./zip";

/** A zip whose part says it unpacks to `claimed` bytes, in both of the zip's lists. */
function liar(real: Uint8Array, claimed: number): Uint8Array {
  const zip = zipSync({ "word/document.xml": real }, { level: 9 });
  const view = new DataView(zip.buffer, zip.byteOffset, zip.byteLength);
  view.setUint32(22, claimed, true); // the part's own header
  for (let i = 0; i < zip.length - 4; i++) if (view.getUint32(i, true) === 0x02014b50) view.setUint32(i + 24, claimed, true); // the list at the end
  return zip;
}

describe("unzipWithinLimits", () => {
  it("unpacks an honest file, only the parts asked for", () => {
    const zip = zipSync({ "a.xml": strToU8("<a/>"), "b.xml": strToU8("<b/>") });
    expect(Object.keys(unzipWithinLimits(zip)!)).toEqual(["a.xml", "b.xml"]);
    const one = unzipWithinLimits(zip, (name) => name === "b.xml")!;
    expect(Object.keys(one)).toEqual(["b.xml"]);
    expect(strFromU8(one["b.xml"]!)).toBe("<b/>");
  });

  it("refuses a file that is not a zip, an empty zip, one too large and one of too many parts", () => {
    expect(unzipWithinLimits(strToU8("not a zip"))).toBeNull();
    expect(unzipWithinLimits(zipSync({}))).toBeNull();
    expect(unzipWithinLimits(liar(strToU8("<a/>"), 101 * 1024 * 1024))).toBeNull();
    const many = Object.fromEntries(Array.from({ length: PARTS_MAX + 1 }, (_, i) => [`p${i}.xml`, new Uint8Array(0)]));
    expect(unzipWithinLimits(zipSync(many))).toBeNull();
  });

  it("never unpacks more than a part claims, however much it holds", () => {
    const zip = liar(new Uint8Array(5_000_000).fill(65), 100);
    expect(unzipWithinLimits(zip)?.["word/document.xml"]?.length ?? 0).toBeLessThanOrEqual(100);
    // The copy a reader gets holds no more than that either.
    const again = zipWithinLimits(zip);
    expect(again).not.toBeNull();
    expect(unzipSync(again!)["word/document.xml"]!.length).toBeLessThanOrEqual(100);
  });
});
