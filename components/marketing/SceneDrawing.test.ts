// Every page drawing SceneDrawing offers exists in both its copies, at the width the browser is told it has (#362):
// a browser that was told 1920 and given more would download more than it needs, and one given less would blur.

import path from "node:path";
import sharp from "sharp";
import { describe, expect, it } from "vitest";

const PUBLIC = path.resolve(__dirname, "../../public/marketing");
const DRAWINGS = ["home", "meet", "journey", "trust"];

describe("the page drawings", () => {
  it.each(DRAWINGS)("%s has a 1920-pixel and a 2880-pixel copy, of the same picture shape", async name => {
    const normal = await sharp(path.join(PUBLIC, `${name}-1920.webp`)).metadata();
    const sharpCopy = await sharp(path.join(PUBLIC, `${name}.webp`)).metadata();
    expect(normal.width).toBe(1920);
    expect(sharpCopy.width).toBe(2880);
    expect(normal.height! / normal.width!).toBeCloseTo(sharpCopy.height! / sharpCopy.width!, 3);
  });
});
