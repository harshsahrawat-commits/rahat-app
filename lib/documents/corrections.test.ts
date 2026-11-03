import { describe, expect, it } from "vitest";
import { correctionsTogether } from "./corrections";

/** A child's issued documents as their pages list them: newest first, each replaced copy under its correction. */

const row = (number: string, replacedBy: string | null = null) => ({ number, replacedBy });

describe("correctionsTogether", () => {
  it("keeps the newest first when nothing was corrected", () => {
    const rows = [row("LT/0003"), row("CT/0002"), row("CT/0001")];
    expect(correctionsTogether(rows)).toEqual(rows);
  });

  it("moves a replaced copy to just below the correction, however much was issued between them", () => {
    const rows = [row("CT/0004"), row("LT/0003"), row("CT/0002"), row("CT/0001", "CT/0004")];
    expect(correctionsTogether(rows).map((r) => r.number)).toEqual(["CT/0004", "CT/0001", "LT/0003", "CT/0002"]);
  });

  it("carries a correction of a correction on down the same way", () => {
    const rows = [row("CT/0003"), row("CT/0002", "CT/0003"), row("CT/0001", "CT/0002")];
    expect(correctionsTogether(rows).map((r) => r.number)).toEqual(["CT/0003", "CT/0002", "CT/0001"]);
    const shuffled = [row("CT/0001", "CT/0002"), row("CT/0003"), row("CT/0002", "CT/0003")];
    expect(correctionsTogether(shuffled).map((r) => r.number)).toEqual(["CT/0003", "CT/0002", "CT/0001"]);
  });

  it("keeps a replaced copy in its place when its correction is not listed, and never drops a row", () => {
    const rows = [row("CT/0002"), row("CT/0001", "CT/0009")];
    expect(correctionsTogether(rows)).toEqual(rows);
    const loop = [row("A", "B"), row("B", "A")];
    expect(correctionsTogether(loop).map((r) => r.number).sort()).toEqual(["A", "B"]);
  });
});
