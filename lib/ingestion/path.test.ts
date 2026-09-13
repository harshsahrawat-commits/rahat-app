import { describe, expect, it } from "vitest";
import { ALLOWED_MIME_TYPES } from "./documents";
import { extForMime, storagePathFor } from "./path";

describe("storagePathFor", () => {
  it("puts the school id as the first folder — the RLS invariant", () => {
    const p = storagePathFor("school-1", "doc-9", "jpg");
    expect(p).toBe("school-1/doc-9/original.jpg");
    expect(p.split("/")[0]).toBe("school-1");
  });
});

describe("extForMime", () => {
  it("maps each allowed mime to a separator-free extension", () => {
    expect(extForMime("image/jpeg")).toBe("jpg");
    expect(extForMime("application/pdf")).toBe("pdf");
    for (const m of ALLOWED_MIME_TYPES) {
      expect(extForMime(m)).not.toContain("/");
    }
  });
});
