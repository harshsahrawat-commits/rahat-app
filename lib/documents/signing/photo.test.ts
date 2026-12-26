// A signature photo's rules (photo.ts): a PNG or JPEG of up to 5 MB, as the
// database takes it, so the screen can say what is wrong before sending.

import { describe, expect, it } from "vitest";
import { SIGNATURE_PHOTO_MAX_BYTES, signaturePhotoProblem } from "./photo";

describe("a signature photo", () => {
  it("is a PNG or JPEG of up to 5 MB", () => {
    expect(signaturePhotoProblem("image/png", 120_000)).toBeNull();
    expect(signaturePhotoProblem("image/jpeg", SIGNATURE_PHOTO_MAX_BYTES)).toBeNull();
    for (const type of ["image/webp", "image/svg+xml", "application/pdf", "", null]) expect(signaturePhotoProblem(type, 1000), String(type)).toBe("type");
    // An empty file says it is empty, not that it is too large (#1917).
    expect(signaturePhotoProblem("image/png", 0)).toBe("empty");
    for (const size of [-1, SIGNATURE_PHOTO_MAX_BYTES + 1, Number.NaN, "10"]) expect(signaturePhotoProblem("image/png", size), String(size)).toBe("size");
  });
});
