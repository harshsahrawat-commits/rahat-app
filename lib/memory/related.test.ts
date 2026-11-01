import { describe, expect, it } from "vitest";
import { CLEAR_GAP, likeness, relatedFrom, RELATED_SHOWN, standingOut } from "./related";

/** "Related" and search by meaning: only the reader's own rows show, the closest first (the memory plan, pull request 8). */

const row = (entry_id: string, extra: Partial<{ chain_id: string; kind: string; until_on: string | null; noted_at: string }> = {}) => ({
  entry_id,
  chain_id: entry_id,
  kind: "note",
  until_on: null,
  noted_at: "2026-10-20T06:00:00Z",
  ...extra,
});

describe("standingOut", () => {
  const ids = (scores: Record<string, number>) => [...standingOut(new Map(Object.entries(scores)))];

  it("keeps the entries before the first clear drop, as in the probe of 1 November 2026", () => {
    // "WhatsApp": the preference 0.657, every other note 0.515 to 0.550.
    expect(ids({ preference: 0.657, homework: 0.55, picnic: 0.545, section: 0.533, reading: 0.532 })).toEqual(["preference"]);
    // "reading": the reading note 0.684, the rest 0.548 to 0.587.
    expect(ids({ section: 0.587, reading: 0.684, homework: 0.577, preference: 0.548 })).toEqual(["reading"]);
  });

  it("keeps a close group together, and looks for the first drop from the top", () => {
    expect(ids({ a: 0.7, b: 0.69, c: 0.66, d: 0.58, e: 0.3 })).toEqual(["a", "b", "c"]);
  });

  it("keeps nothing when no score stands clear, or when there is only one", () => {
    expect(ids({ a: 0.56, b: 0.55, c: 0.54, d: 0.53 })).toEqual([]);
    expect(ids({ a: 0.68 })).toEqual([]);
    expect(ids({})).toEqual([]);
  });

  it("counts a drop of CLEAR_GAP as clear", () => {
    expect(ids({ a: 0.65, b: 0.65 - CLEAR_GAP - 0.001 })).toEqual(["a"]);
    expect(ids({ a: 0.65, b: 0.65 - CLEAR_GAP + 0.001 })).toEqual([]);
  });
});

describe("likeness", () => {
  it("keeps the closest likeness of each version across searches", () => {
    const alike = likeness(
      [
        { entryId: "a", similarity: 0.6 },
        { entryId: "b", similarity: 0.4 },
      ],
      [{ entryId: "a", similarity: 0.9 }],
    );
    expect([...alike]).toEqual([
      ["a", 0.9],
      ["b", 0.4],
    ]);
  });
});

describe("relatedFrom", () => {
  it("shows only rows the reader's own read returned, the closest first, then the newest", () => {
    const alike = likeness([
      { entryId: "far", similarity: 0.55 },
      { entryId: "near", similarity: 0.9 },
      { entryId: "tie-old", similarity: 0.7 },
      { entryId: "tie-new", similarity: 0.7 },
      { entryId: "not-readable", similarity: 0.99 },
    ]);
    const shown = relatedFrom(
      [row("far"), row("near"), row("tie-old", { noted_at: "2026-10-01T06:00:00Z" }), row("tie-new", { noted_at: "2026-10-25T06:00:00Z" }), row("unlike")],
      alike,
      { chainId: "self" },
      10,
    );
    expect(shown.map((r) => r.entry_id)).toEqual(["near", "tie-new", "tie-old", "far"]);
  });

  it("never shows the entry itself or another version of it, what is no longer true, or a preference", () => {
    const alike = likeness([
      { entryId: "self", similarity: 1 },
      { entryId: "self-v2", similarity: 1 },
      { entryId: "closed", similarity: 0.9 },
      { entryId: "prefers", similarity: 0.9 },
      { entryId: "kept", similarity: 0.6 },
    ]);
    const shown = relatedFrom(
      [row("self"), row("self-v2", { chain_id: "self" }), row("closed", { until_on: "2026-10-31" }), row("prefers", { kind: "preference" }), row("kept")],
      alike,
      { chainId: "self" },
    );
    expect(shown.map((r) => r.entry_id)).toEqual(["kept"]);
  });

  it("shows three at most", () => {
    const rows = ["a", "b", "c", "d", "e"].map((n) => row(n));
    const alike = likeness(rows.map((r, i) => ({ entryId: r.entry_id, similarity: 0.9 - i / 10 })));
    expect(relatedFrom(rows, alike, { chainId: "self" })).toHaveLength(RELATED_SHOWN);
    expect(RELATED_SHOWN).toBe(3);
  });
});
