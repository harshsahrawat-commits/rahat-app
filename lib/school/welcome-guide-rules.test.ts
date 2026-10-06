import { describe, expect, it } from "vitest";
import { MAX_PAGES, bookListPath, isWritten, pagesProblem } from "./welcome-guide-rules";

describe("the welcome guide's rules", () => {
  it("stores a book list's pages in their Class's folder, named for the upload", () => {
    expect(bookListPath("school", "class", "list", 2, "image/jpeg")).toBe("school/book-lists/class/list-2.jpg");
    expect(bookListPath("school", "class", "list", 1, "application/pdf")).toBe("school/book-lists/class/list-1.pdf");
  });

  it("takes one PDF or up to three photos, each JPEG, PNG or PDF up to 10 MB, and says what is wrong", () => {
    const photo = { type: "image/jpeg", size: 2000 };
    const pdf = { type: "application/pdf", size: 50000 };
    expect(pagesProblem([pdf])).toBeNull();
    expect(pagesProblem([photo, { type: "image/png", size: 10 }, photo])).toBeNull();
    expect(pagesProblem([])).toBe("none");
    expect(pagesProblem(Array.from({ length: MAX_PAGES + 1 }, () => photo))).toBe("many");
    expect(pagesProblem([pdf, photo])).toBe("pdf");
    expect(pagesProblem([{ type: "image/heic", size: 10 }])).toBe("type");
    expect(pagesProblem([{ type: "image/jpeg", size: 10 * 1024 * 1024 + 1 }])).toBe("size");
    expect(pagesProblem([{ type: "image/jpeg", size: 0 }])).toBe("empty");
  });

  it("counts a part as written only when it has more than spaces", () => {
    expect(isWritten("  \n ")).toBe(false);
    expect(isWritten(" 8 am ")).toBe(true);
  });
});
