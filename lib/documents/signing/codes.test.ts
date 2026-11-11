// The six-digit code a signer types (codes.ts): made evenly, hashed with its
// own id as the database checks it, and read back as people type it.

import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { hashSigningCode, makeSigningCode, normalizeSigningCode } from "./codes";

describe("signing codes", () => {
  it("are six digits, leading zeros kept, each with its own id", () => {
    const made = Array.from({ length: 200 }, makeSigningCode);
    for (const { id, code } of made) {
      expect(code).toMatch(/^[0-9]{6}$/);
      expect(id).toMatch(/^[0-9a-f-]{36}$/);
    }
    expect(new Set(made.map((m) => m.id)).size).toBe(200);
  });

  it("are kept as sha256 of id:code, as signing_code_check() hashes them", () => {
    const id = "6f1c2c1e-6b0a-4c8e-9a53-1f0f7d3b2a10";
    expect(hashSigningCode(id, "042917")).toBe(createHash("sha256").update(`${id}:042917`).digest("hex"));
    expect(hashSigningCode(id, "042917")).not.toBe(hashSigningCode("00000000-0000-4000-8000-000000000000", "042917"));
  });

  it("are read back with spaces and dashes taken out, and nothing else", () => {
    expect(normalizeSigningCode(" 042 917 ")).toBe("042917");
    expect(normalizeSigningCode("042-917")).toBe("042917");
    for (const typed of ["", "04291", "0429177", "04a917", 42917, null, undefined]) expect(normalizeSigningCode(typed)).toBeNull();
  });
});
