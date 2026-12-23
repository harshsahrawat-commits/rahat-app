import { describe, expect, it } from "vitest";
import { areaItems, areasFilled, areasFromInput, cardFinished, levelInWords, PROGRESS_AREAS, readAreas } from "./areas";

/**
 * The progress card's words and shapes (audit F-162). The database decides
 * what is saved (progress_card_areas_ok(), proven in the tenant-isolation
 * suite); here: the words each key prints as, and the shape the screen hands
 * the database.
 */

describe("the progress card's areas and levels", () => {
  it("names NCERT's six foundational areas in their order, the keys the database takes", () => {
    expect(PROGRESS_AREAS.map((a) => a.key)).toEqual(["physical", "socio_emotional", "cognitive", "language", "aesthetic", "learning_habits"]);
  });

  it("prints each level with NCERT's word beside it: Beginner (Stream), Progressing (Mountain), Proficient (Sky)", () => {
    expect(levelInWords("beginner")).toBe("Beginner (Stream)");
    expect(levelInWords("progressing")).toBe("Progressing (Mountain)");
    expect(levelInWords("proficient")).toBe("Proficient (Sky)");
  });

  it("reads back only the areas and levels it knows, so a stored value it does not know is never shown", () => {
    expect(
      readAreas({
        physical: { level: "proficient", remark: "Runs and climbs with ease." },
        language: { level: "beginner", remark: "  " },
        cognitive: { level: "expert" },
        music: { level: "beginner" },
        aesthetic: "beginner",
      }),
    ).toEqual({ physical: { level: "proficient", remark: "Runs and climbs with ease." }, language: { level: "beginner" } });
    expect(readAreas(null)).toEqual({});
    expect(readAreas([])).toEqual({});
  });

  it("turns Mrs Das's form for Aarav into the card: a level kept with its remark trimmed, an area left blank left out", () => {
    expect(
      areasFromInput({
        physical: { level: "proficient", remark: "  Runs and climbs with ease. " },
        language: { level: "progressing", remark: "" },
        cognitive: { level: null, remark: "" },
      }),
    ).toEqual({ ok: true, areas: { physical: { level: "proficient", remark: "Runs and climbs with ease." }, language: { level: "progressing" } } });
  });

  it("refuses a remark written in an area with no level, naming the area, rather than dropping it", () => {
    expect(areasFromInput({ cognitive: { level: null, remark: "Counts to 20." } })).toEqual({ ok: false, remarkWithoutLevel: "Cognitive development" });
  });

  it("counts the areas with a level, and lists them for the report card in NCERT's order", () => {
    const areas = { learning_habits: { level: "beginner" as const }, physical: { level: "proficient" as const, remark: "Strong." } };
    expect(areasFilled(areas)).toBe(2);
    expect(areaItems(areas)).toEqual([
      { "areas.name": "Physical development", "areas.level": "Proficient (Sky)" },
      { "areas.name": "Positive learning habits", "areas.level": "Beginner (Stream)" },
    ]);
  });

  it("counts Aarav's card finished, ready for Share, once each of the six areas has a level, with or without a remark; five areas is not finished", () => {
    const all = Object.fromEntries(PROGRESS_AREAS.map(({ key }) => [key, { level: "progressing" as const }]));
    expect(cardFinished(all)).toBe(true);
    expect(cardFinished({ ...all, physical: { level: "proficient", remark: "Runs and climbs with ease." } })).toBe(true);
    const five = Object.fromEntries(Object.entries(all).filter(([key]) => key !== "aesthetic"));
    expect(cardFinished(five)).toBe(false);
    expect(cardFinished({})).toBe(false);
  });
});
