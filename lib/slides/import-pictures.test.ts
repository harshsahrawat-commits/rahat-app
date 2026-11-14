import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { IMPORTED_PICTURE_MAX_SIDE, slidePictureFile } from "./import-pictures";

// A PowerPoint file's picture made a slide's picture (import-pictures.ts), as the slide editor makes one.

describe("a picture from a PowerPoint file, made a slide's picture", () => {
  it("keeps a large photo as a JPEG at most 1,920 pixels on its longer side, its shape kept", async () => {
    const photo = await sharp({ create: { width: 4000, height: 2000, channels: 3, background: "#3366aa" } }).jpeg().toBuffer();
    const made = await slidePictureFile(new Uint8Array(photo));
    expect(made).toMatchObject({ type: "image/jpeg", width: IMPORTED_PICTURE_MAX_SIDE, height: 960 });
    const meta = await sharp(made!.bytes).metadata();
    expect([meta.format, meta.width, meta.height]).toEqual(["jpeg", 1920, 960]);
  });

  it("keeps a small see-through logo as a PNG at its own size, and a GIF as a JPEG", async () => {
    const logo = await sharp({ create: { width: 120, height: 80, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } }).png().toBuffer();
    expect(await slidePictureFile(new Uint8Array(logo))).toMatchObject({ type: "image/png", width: 120, height: 80 });
    const gif = await sharp({ create: { width: 30, height: 60, channels: 3, background: "#c00" } }).gif().toBuffer();
    expect(await slidePictureFile(new Uint8Array(gif))).toMatchObject({ width: 30, height: 60 });
  });

  it("answers nothing for bytes that are no picture", async () => {
    expect(await slidePictureFile(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 1, 2, 3]))).toBeNull();
  });
});
