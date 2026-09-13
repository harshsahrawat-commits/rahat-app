import { describe, it, expect } from "vitest";
import { readData, readCount } from "./read-guard";

describe("readData", () => {
  it("returns list data unchanged when there is no error", () => {
    expect(readData({ data: [{ id: "s1" }], error: null })).toEqual([
      { id: "s1" },
    ]);
  });

  it("returns an empty array unchanged (genuine empty, not a failure)", () => {
    expect(readData({ data: [], error: null })).toEqual([]);
  });

  it("returns null unchanged (maybeSingle not-found, still handled by caller)", () => {
    expect(readData({ data: null, error: null })).toBeNull();
  });

  it("throws on a query error so the error boundary catches it (never a silent empty)", () => {
    expect(() =>
      readData({ data: null, error: { message: "connection reset" } }),
    ).toThrow(/connection reset/);
  });
});

describe("readCount", () => {
  it("returns the count when there is no error", () => {
    expect(readCount({ count: 7, error: null })).toBe(7);
  });

  it("returns 0 when the count is null but there is no error", () => {
    expect(readCount({ count: null, error: null })).toBe(0);
  });

  it("throws on a query error rather than reporting zero", () => {
    expect(() =>
      readCount({ count: null, error: { message: "boom" } }),
    ).toThrow(/boom/);
  });
});
