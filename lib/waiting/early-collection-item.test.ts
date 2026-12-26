import { describe, expect, it } from "vitest";
import { earlyCollectionItems, type CollectionNews } from "./early-collection-item";

/**
 * Mrs Iyer (teacher; Class teacher of 3-A) is told in "For your
 * information" when the office records Aarav collected early, and again when
 * the office says it was a wrong entry (docs/early-collection.md; office
 * release A5b).
 */

const SINCE = "2026-11-23T00:00:00+05:30";
const NEWS: CollectionNews = {
  id: "c1",
  studentId: "aarav",
  studentName: "Aarav Kumar",
  // 11:42 am in India, 22 December 2026.
  collectedAt: "2026-12-22T06:12:00Z",
  collectorName: "Ramesh Kumar",
  collectorRelation: "Grandfather",
  inErrorAt: null,
};

describe("Mrs Iyer's news of Aarav collected early", () => {
  it("says when Aarav left and who collected him, and opens early collection on his record", () => {
    expect(earlyCollectionItems("sunrise", [NEWS], SINCE)).toEqual([
      {
        key: "early-collection:c1",
        what: "Aarav left early on 22 Dec 2026 at 11:42 am, collected by Ramesh Kumar (grandfather)",
        detail: "The office checked an ID at reception.",
        arrivedAt: "2026-12-22T06:12:00Z",
        href: "/sunrise/students/aarav#early-collection",
        action: "Open record",
      },
    ]);
  });

  it("puts a wrong entry in its place, under a key of its own, when the office says it was one", () => {
    const items = earlyCollectionItems("sunrise", [{ ...NEWS, inErrorAt: "2026-12-22T06:30:00Z" }], SINCE);
    expect(items.map((i) => [i.key, i.what, i.detail, i.arrivedAt])).toEqual([
      ["early-collection:c1:wrong-entry", "Aarav's early collection on 22 Dec 2026 at 11:42 am was a wrong entry", "The office marked it a wrong entry.", "2026-12-22T06:30:00Z"],
    ]);
  });

  it("leaves out a collection older than the 30 days the list keeps", () => {
    expect(earlyCollectionItems("sunrise", [{ ...NEWS, collectedAt: "2026-11-01T06:12:00Z" }], SINCE)).toEqual([]);
  });

  it("names a person with no relation by name alone", () => {
    expect(earlyCollectionItems("sunrise", [{ ...NEWS, collectorRelation: null }], SINCE)[0]?.what).toBe("Aarav left early on 22 Dec 2026 at 11:42 am, collected by Ramesh Kumar");
  });

  it("a collection on 3 December, still unread on 22 December, names its day, so Mrs Iyer does not take it for today's", () => {
    const [item] = earlyCollectionItems("sunrise", [{ ...NEWS, collectedAt: "2026-12-03T06:12:00Z" }], SINCE);
    expect(item.what).toBe("Aarav left early on 3 Dec 2026 at 11:42 am, collected by Ramesh Kumar (grandfather)");
    // Marked the next morning: the line keeps the collection's day, not the mark's. (The database allows a mark only on the collection's day, so the two agree at a school; this keeps the line from reading the wrong one.)
    const [wrong] = earlyCollectionItems("sunrise", [{ ...NEWS, collectedAt: "2026-12-03T06:12:00Z", inErrorAt: "2026-12-04T03:30:00Z" }], SINCE);
    expect(wrong.what).toBe("Aarav's early collection on 3 Dec 2026 at 11:42 am was a wrong entry");
  });

  it("when Omkar (office) corrects who collected Aarav, Mrs Iyer reads the grandfather at 11:45 and the wrong entry, and nothing says Aarav was not collected", () => {
    // Recorded as his father at 11:42, marked a wrong entry at 11:44, recorded again as his grandfather at 11:45.
    const items = earlyCollectionItems(
      "sunrise",
      [
        { ...NEWS, id: "c1", collectorName: "Rajesh Kumar", collectorRelation: "Father", inErrorAt: "2026-12-22T06:14:00Z" },
        { ...NEWS, id: "c2", collectedAt: "2026-12-22T06:15:00Z" },
      ],
      SINCE,
    );
    expect(items.map((i) => [i.what, i.detail])).toEqual([
      ["Aarav's early collection on 22 Dec 2026 at 11:42 am was a wrong entry", "The office marked it a wrong entry."],
      ["Aarav left early on 22 Dec 2026 at 11:45 am, collected by Ramesh Kumar (grandfather)", "The office checked an ID at reception."],
    ]);
    expect(JSON.stringify(items)).not.toContain("not collected");
  });
});
