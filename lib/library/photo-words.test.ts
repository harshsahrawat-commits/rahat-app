import { describe, expect, it } from "vitest";
import { authorAfterPhoto } from "./photo-words";

/** The Author box once a photo of the book was read (docs/library.md, part 11). */
describe("the author after a photo of a book", () => {
  it("fills in the author the photo shows, also over one that was there", () => {
    expect(authorAfterPhoto("", "", "Ruskin Bond")).toBe("Ruskin Bond");
    expect(authorAfterPhoto("R. K. Narayan", "", "Ruskin Bond")).toBe("Ruskin Bond");
  });

  it("keeps the author Mrs Joshi typed when the photo shows none", () => {
    expect(authorAfterPhoto("R. K. Narayan", "", "")).toBe("R. K. Narayan");
    expect(authorAfterPhoto("R. K. Narayan", "R. K. Narayn", "")).toBe("R. K. Narayan");
  });

  it("takes away the first book's author when the photo is of another book, also after a Give that was refused", () => {
    // The page opened again with the first book in both boxes, and no longer knows a photo filled them.
    expect(authorAfterPhoto("Ruskin Bond", "", "", "The Blue Umbrella", "Godaan")).toBe("");
    // The same book again, written a little differently, is no other book.
    expect(authorAfterPhoto("Ruskin Bond", "", "", " the blue umbrella", "The Blue Umbrella")).toBe("Ruskin Bond");
    // The author typed first, before any title.
    expect(authorAfterPhoto("Premchand", "", "", "", "Godaan")).toBe("Premchand");
  });

  it("takes away the author an earlier photo filled in, because it was another book's", () => {
    expect(authorAfterPhoto("Ruskin Bond", "Ruskin Bond", "")).toBe("");
  });
});
