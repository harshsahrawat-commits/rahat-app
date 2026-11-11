import { describe, expect, it } from "vitest";
import { toldLine, wrongLine, type NoteTold } from "./note-views";

/** The line under a note the child's family was told about (memory's idea B, step 4). */

const RAHAT: NoteTold = { tellingId: "tl-1", byRahat: true, sentByName: null, sectionLabel: "4-A", sentAt: "2026-11-11T05:00:00Z", wrongAt: null };

describe("a note the family was told about", () => {
  it("says who told them and on which day, Rahat for the Section's school team or the writer by name", () => {
    expect(toldLine(RAHAT)).toBe("Rahat told the family on Wednesday, 11 November 2026, for 4-A's school team.");
    expect(toldLine({ ...RAHAT, sectionLabel: null })).toBe("Rahat told the family on Wednesday, 11 November 2026, for the school team.");
    expect(toldLine({ ...RAHAT, byRahat: false, sentByName: "Ritu Sharma" })).toBe("Ritu Sharma told the family on Wednesday, 11 November 2026.");
  });

  it("says once it was marked shouldn't have gone, and what that changed", () => {
    expect(wrongLine(RAHAT)).toBeNull();
    expect(wrongLine({ ...RAHAT, wrongAt: "2026-11-12T04:00:00Z" })).toBe(
      'Marked "shouldn\'t have gone" on Thursday, 12 November 2026. Rahat now asks the writer before telling any family at this school.',
    );
  });
});
