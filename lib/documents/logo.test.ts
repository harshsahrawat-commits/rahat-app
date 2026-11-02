// A logo made ready to keep (logo.ts): upright, at most 800 pixels, a PNG
// when it has see-through parts and a JPEG on white otherwise; anything else
// refused in a way the page can say.

import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { prepareLogo } from "./logo";

async function picture(o: { width: number; height: number; alpha: boolean; format: "png" | "jpeg" | "webp" }) {
  const image = sharp({
    create: { width: o.width, height: o.height, channels: o.alpha ? 4 : 3, background: o.alpha ? { r: 120, g: 20, b: 40, alpha: 0 } : { r: 120, g: 20, b: 40 } },
  });
  return new Uint8Array(await image[o.format]().toBuffer());
}

describe("prepareLogo", () => {
  it("keeps a see-through logo as a PNG no wider than 800 pixels", async () => {
    const got = await prepareLogo(await picture({ width: 2000, height: 1000, alpha: true, format: "png" }), "image/png");
    expect(got.ok).toBe(true);
    if (!got.ok) return;
    expect([got.contentType, got.ext]).toEqual(["image/png", "png"]);
    const meta = await sharp(got.bytes).metadata();
    expect([meta.width, meta.height, meta.hasAlpha]).toEqual([800, 400, true]);
  });

  it("makes a logo with no see-through parts a JPEG, and never enlarges a small one", async () => {
    const got = await prepareLogo(await picture({ width: 300, height: 200, alpha: false, format: "webp" }), "image/webp");
    expect(got.ok).toBe(true);
    if (!got.ok) return;
    expect(got.contentType).toBe("image/jpeg");
    const meta = await sharp(got.bytes).metadata();
    expect([meta.format, meta.width, meta.height]).toEqual(["jpeg", 300, 200]);
  });

  it("refuses another kind of file, an empty or too large one, and bytes that are not a picture", async () => {
    expect(await prepareLogo(new Uint8Array([1, 2, 3]), "image/svg+xml")).toEqual({ ok: false, problem: "type" });
    expect(await prepareLogo(new Uint8Array(0), "image/png")).toEqual({ ok: false, problem: "size" });
    expect(await prepareLogo(new Uint8Array(2 * 1024 * 1024 + 1), "image/png")).toEqual({ ok: false, problem: "size" });
    expect(await prepareLogo(new TextEncoder().encode("not a picture at all"), "image/png")).toEqual({ ok: false, problem: "unreadable" });
  });
});
