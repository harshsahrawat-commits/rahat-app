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
        what: "Aarav left early at 11:42 am, collected by Ramesh Kumar (grandfather)",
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
      ["early-collection:c1:wrong-entry", "Aarav's early collection at 11:42 am was a wrong entry", "The office says Aarav was not collected.", "2026-12-22T06:30:00Z"],
    ]);
  });

  it("leaves out a collection older than the 30 days the list keeps", () => {
    expect(earlyCollectionItems("sunrise", [{ ...NEWS, collectedAt: "2026-11-01T06:12:00Z" }], SINCE)).toEqual([]);
  });

  it("names a person with no relation by name alone", () => {
    expect(earlyCollectionItems("sunrise", [{ ...NEWS, collectorRelation: null }], SINCE)[0]?.what).toBe("Aarav left early at 11:42 am, collected by Ramesh Kumar");
  });
});
