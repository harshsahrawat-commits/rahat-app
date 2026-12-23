/**
 * The progress card's six areas and three levels (audit F-162; Harsh, 22
 * December 2026: "Mrs Das (UKG-A) opens Aarav's progress card, marks a level
 * in each area, writes a remark, and the parents read it at the end of
 * term"). The database holds the same list (progress_card_areas_ok(),
 * migration 20261224080000) and decides what is saved: this file only names
 * each key in words for the screens and the report card, and turns what the
 * Class teacher filled in into the shape the database takes.
 *
 * The areas are NCERT's for the foundational stage, fixed in version 1 (the
 * coordinator, 22 December 2026: renaming waits until a school asks). The
 * levels are CBSE's words for NCERT's three, shown together with NCERT's on
 * the report card: "Beginner (Stream)", "Progressing (Mountain)",
 * "Proficient (Sky)" (the coordinator, 22 December 2026).
 */

export const PROGRESS_AREAS = [
  { key: "physical", name: "Physical development" },
  { key: "socio_emotional", name: "Socio-emotional and ethical development" },
  { key: "cognitive", name: "Cognitive development" },
  { key: "language", name: "Language and literacy" },
  { key: "aesthetic", name: "Aesthetic and cultural development" },
  { key: "learning_habits", name: "Positive learning habits" },
] as const;

export type ProgressAreaKey = (typeof PROGRESS_AREAS)[number]["key"];

export const PROGRESS_LEVELS = [
  { key: "beginner", name: "Beginner", ncert: "Stream" },
  { key: "progressing", name: "Progressing", ncert: "Mountain" },
  { key: "proficient", name: "Proficient", ncert: "Sky" },
] as const;

export type ProgressLevel = (typeof PROGRESS_LEVELS)[number]["key"];

/** The longest remark one area takes, as the database counts it. */
export const AREA_REMARK_MAX = 1000;

/** One area as saved: its level, and a remark when the Class teacher wrote one. */
export type ProgressArea = { level: ProgressLevel; remark?: string };

/** A card's areas as saved: only the areas filled in so far. */
export type ProgressAreas = Partial<Record<ProgressAreaKey, ProgressArea>>;

const LEVEL_KEYS = new Set<string>(PROGRESS_LEVELS.map((l) => l.key));

/** "Beginner (Stream)": the level as the report card and the family's page print it. */
export function levelInWords(level: ProgressLevel): string {
  const l = PROGRESS_LEVELS.find((x) => x.key === level)!;
  return `${l.name} (${l.ncert})`;
}

/**
 * The areas as the database handed them back, read field by field so a
 * stored value Rahat does not know is left out rather than shown wrongly.
 */
export function readAreas(stored: unknown): ProgressAreas {
  const out: ProgressAreas = {};
  if (!stored || typeof stored !== "object" || Array.isArray(stored)) return out;
  const row = stored as Record<string, unknown>;
  for (const { key } of PROGRESS_AREAS) {
    const v = row[key];
    if (!v || typeof v !== "object" || Array.isArray(v)) continue;
    const { level, remark } = v as Record<string, unknown>;
    if (typeof level !== "string" || !LEVEL_KEYS.has(level)) continue;
    out[key] = typeof remark === "string" && remark.trim() !== "" ? { level: level as ProgressLevel, remark } : { level: level as ProgressLevel };
  }
  return out;
}

/** What the Class teacher filled in for one area: a level or none, and the remark as typed. */
export type AreaInput = { level: string | null; remark: string };

/**
 * What she filled in, in the shape the database takes: an area with a level
 * is kept with its remark trimmed (an empty remark is left out); an area with
 * no level is left out, and a remark typed without a level is answered by
 * `remarkWithoutLevel` so it is never dropped in silence.
 */
export function areasFromInput(input: Partial<Record<string, AreaInput>>): { ok: true; areas: ProgressAreas } | { ok: false; remarkWithoutLevel: string } {
  const areas: ProgressAreas = {};
  for (const { key, name } of PROGRESS_AREAS) {
    const a = input[key];
    if (!a) continue;
    const remark = a.remark.trim();
    if (a.level === null || a.level === "") {
      if (remark !== "") return { ok: false, remarkWithoutLevel: name };
      continue;
    }
    areas[key] = remark === "" ? { level: a.level as ProgressLevel } : { level: a.level as ProgressLevel, remark };
  }
  return { ok: true, areas };
}

/** How many of the six areas have a level. */
export function areasFilled(areas: ProgressAreas): number {
  return PROGRESS_AREAS.filter((a) => areas[a.key] !== undefined).length;
}

/**
 * Whether a card is finished, so Share sends it: a level in every one of the
 * six areas ("marks a level in each area"; a remark is the teacher's choice).
 * The database decides it (progress_card_finished(), migration
 * 20261224080000) and Share sends only those; this repeats it for the page's
 * count, and the isolation suite checks the two agree on saved cards.
 */
export function cardFinished(areas: ProgressAreas): boolean {
  return areasFilled(areas) === PROGRESS_AREAS.length;
}

/** The report card's "Learning areas" list: every area with a level, in NCERT's order. */
export function areaItems(areas: ProgressAreas): Array<{ "areas.name": string; "areas.level": string }> {
  return PROGRESS_AREAS.flatMap(({ key, name }) => {
    const a = areas[key];
    return a ? [{ "areas.name": name, "areas.level": levelInWords(a.level) }] : [];
  });
}
