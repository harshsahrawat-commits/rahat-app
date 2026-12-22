import { describe, expect, it } from "vitest";
import { FEEDBACK_PICTURE_DAYS, FEEDBACK_PICTURE_MAX_BYTES, isJpeg, picturesByPiece } from "./picture";

/**
 * The rules of the picture that goes with feedback, without a database. That a
 * picture sent on 22 December 2026 opens until 21 March 2027 is the
 * database's sum, tested on a real one (supabase/rls.integration.test.ts).
 */

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const jpeg = Uint8Array.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 0xff, 0xd9]);

describe("the picture that goes with feedback", () => {
  it("is kept for 90 days and weighs 2 MB at most, as the bucket allows", () => {
    expect(FEEDBACK_PICTURE_DAYS).toBe(90);
    expect(FEEDBACK_PICTURE_MAX_BYTES).toBe(2_097_152);
  });

  it("is told from its bytes: a JPEG passes; a web page, a PNG, a cut-off JPEG and nothing do not", () => {
    expect(isJpeg(jpeg)).toBe(true);
    expect(isJpeg(new TextEncoder().encode("<html><script>alert(1)</script></html>"))).toBe(false);
    expect(isJpeg(Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))).toBe(false);
    expect(isJpeg(jpeg.slice(0, 7))).toBe(false);
    expect(isJpeg(new Uint8Array())).toBe(false);
  });

  it("is shown beside its own piece, with where it opens and the last day it does", () => {
    const pictures = picturesByPiece([{ feedback_id: id(9), last_day: "2027-03-21" }]);
    expect(pictures.get(id(9))).toEqual({ href: `/api/feedback/picture/${id(9)}`, until: "Kept until 21 March 2027" });
    expect(pictures.get(id(8))).toBeUndefined();
  });
});
