import { describe, expect, it } from "vitest";
import { addressInWords, applyAddress, darkAt, qrPath, QUIET_ZONE } from "./poster";

describe("the QR poster", () => {
  it("points at the school's public admission form", () => {
    expect(applyAddress("https://app.userahat.com", "dev-school")).toBe("https://app.userahat.com/apply/dev-school");
    expect(applyAddress("http://localhost:3000/", "sunrise")).toBe("http://localhost:3000/apply/sunrise");
    expect(addressInWords("https://app.userahat.com/apply/dev-school")).toBe("app.userahat.com/apply/dev-school");
  });

  it("draws a real QR code: the three finder squares in their corners, inside a quiet margin", () => {
    const code = qrPath("https://app.userahat.com/apply/dev-school");
    const modules = code.size - 2 * QUIET_ZONE;
    // A version 1-40 code is 21 to 177 modules wide, in steps of 4.
    expect((modules - 21) % 4).toBe(0);
    // Each finder square: a dark 7x7 ring, a light ring inside it, a dark 3x3 centre.
    const finderAt = (r0: number, c0: number) =>
      darkAt(code, r0, c0) && darkAt(code, r0 + 6, c0 + 6) && !darkAt(code, r0 + 1, c0 + 1) && darkAt(code, r0 + 3, c0 + 3);
    expect(finderAt(0, 0)).toBe(true);
    expect(finderAt(0, modules - 7)).toBe(true);
    expect(finderAt(modules - 7, 0)).toBe(true);
    // The fourth corner has none.
    expect(finderAt(modules - 7, modules - 7)).toBe(false);
  });

  it("is the same code every time for the same address, and a different one for another school", () => {
    const a = qrPath("https://app.userahat.com/apply/dev-school");
    expect(qrPath("https://app.userahat.com/apply/dev-school")).toEqual(a);
    expect(qrPath("https://app.userahat.com/apply/sunrise").d).not.toBe(a.d);
  });
});
