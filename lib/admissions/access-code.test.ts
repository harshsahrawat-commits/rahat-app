import { describe, expect, it } from "vitest";
import { accessCodeHash, newAccessCode, readAccessCode, readReference } from "./access-code";

describe("the private code (docs/admissions.md, step 18)", () => {
  it("is eight characters that can't be mistaken for each other, written XXXX-XXXX, and different each time", () => {
    const codes = new Set(Array.from({ length: 200 }, () => newAccessCode()));
    expect(codes.size).toBe(200);
    for (const c of codes) expect(c).toMatch(/^[A-HJKMNP-Z2-9]{4}-[A-HJKMNP-Z2-9]{4}$/);
  });

  it("reads what a family types: any case, with or without the dash and spaces; refuses what can't be a code", () => {
    expect(readAccessCode("k7qm-2xdp")).toBe("K7QM2XDP");
    expect(readAccessCode(" K7QM 2XDP ")).toBe("K7QM2XDP");
    expect(readAccessCode("K7QM-2XD")).toBeNull();
    expect(readAccessCode("K7QM-2XD0")).toBeNull(); // no 0, O, 1, I or L in a code
    expect(readAccessCode("")).toBeNull();
  });

  it("reads a reference typed any way, and refuses what can't be one", () => {
    expect(readReference("adm-7f3a-91c2")).toBe("ADM-7F3A-91C2");
    expect(readReference("7F3A91C2")).toBe("ADM-7F3A-91C2");
    expect(readReference(" ADM 7F3A 91C2 ")).toBe("ADM-7F3A-91C2");
    expect(readReference("ADM-7F3A-91C")).toBeNull();
    expect(readReference("ADM-ZZZZ-91C2")).toBeNull();
  });

  it("hashes the reference with the code, the same however the code is typed, and never the code alone", () => {
    const h = accessCodeHash("ADM-7F3A-91C2", "K7QM-2XDP");
    expect(h).toMatch(/^[0-9a-f]{64}$/);
    expect(accessCodeHash("ADM-7F3A-91C2", "k7qm 2xdp")).toBe(h);
    expect(accessCodeHash("ADM-0000-0000", "K7QM-2XDP")).not.toBe(h);
    expect(h).not.toContain("K7QM");
  });
});
