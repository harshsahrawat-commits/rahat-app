/**
 * The fixed words of Part B, "What Rahat has learned" (the memory page plan,
 * task P5; Harsh's decision 4 of 14 December 2026). Every line on any staff
 * member's page is worded here from its facts, never by a model, and none of
 * these words counts lateness or slowness (Harsh, answer 3b (a)):
 * learned-words.test.ts fails on a word that does. Every employee of the
 * school reads them, so a line states how she works and the records behind
 * it as counts and dates, never the records themselves.
 *
 * Pure: no Supabase, no React.
 */

const day = (iso: string) =>
  new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-IN", { day: "numeric", month: "long", timeZone: "UTC" });

/** "2 to 4 December", or "28 November to 2 December" across a month. */
const dayRange = (from: string, to: string) =>
  from === to ? day(from) : from.slice(0, 7) === to.slice(0, 7) ? `${Number(from.slice(8))} to ${day(to)}` : `${day(from)} to ${day(to)}`;

/** "8:10 am", "12:05 pm" from minutes after midnight. */
export function clockTime(minutes: number): string {
  const h = Math.floor(minutes / 60) % 24;
  const m = minutes % 60;
  return `${h % 12 === 0 ? 12 : h % 12}:${String(m).padStart(2, "0")} ${h < 12 ? "am" : "pm"}`;
}

/** A stored line as the page reads it. */
export type StoredLine = { id: string; kind: string; facts: unknown };

/** The names the lines need: teaching groups ("English, 8-B") and Sections ("8-B"), by id. */
export type LineNames = { groups: ReadonlyMap<string, string>; sections: ReadonlyMap<string, string> };

const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : null);
const str = (v: unknown) => (typeof v === "string" && v.length > 0 ? v : null);

export const LEARNED_WORDS = {
  usualSubstitution: (group: string) => `Usually the substitute for ${group}`,
  usualSubstitutionProof: (times: number, from: string, to: string) => `From ${times} substitutions, ${dayRange(from, to)}.`,
  registerTime: (section: string, at: string) => `Usually takes ${section}'s attendance register around ${at}`,
  registerTimeProof: (days: number, from: string, to: string) => `From ${days} days of that attendance register, ${dayRange(from, to)}.`,
  parentReplies: "Usually answers parents' messages the same day",
  parentRepliesProof: (count: number, from: string, to: string) => `From ${count} parents' messages answered the same day, ${dayRange(from, to)}.`,
  /** Under Part B on her own page, beside each line's Delete. */
  deleteHint: "A line you delete is gone for good, and Rahat never adds it again.",
  delete: "Delete",
  /** After Delete, before anything is deleted: the line goes for good, so she says so once. */
  deleteSure: "Delete this line for good? Rahat never adds it again.",
  deleteForGood: "Delete forever",
  deleting: "Deleting…",
  keep: "Keep",
  /** Read by screen readers instead of "Delete", so each line's button says which line it deletes. */
  deleteAria: (line: string) => `Delete: ${line}`,
  /** On the page of someone whose last day has passed: the nightly checks stopped, so her lines are not shown. */
  noneLeft: "Rahat no longer learns from these work records, as this member of staff has left the school.",
  deleteFailed: "That line could not be deleted. Try again.",
};

/**
 * One stored line in words, or null when its facts are not whole or a name it
 * needs is not readable: a line is shown complete or not at all.
 */
export function learnedLineWords(line: StoredLine, names: LineNames): { text: string; proof: string } | null {
  const f = (line.facts && typeof line.facts === "object" ? line.facts : {}) as Record<string, unknown>;
  const from = str(f.firstOn);
  const to = str(f.latestOn);
  if (!from || !to) return null;
  if (line.kind === "usual_substitution") {
    const group = names.groups.get(str(f.groupId) ?? "");
    const times = num(f.times);
    if (!group || times === null) return null;
    return { text: LEARNED_WORDS.usualSubstitution(group), proof: LEARNED_WORDS.usualSubstitutionProof(times, from, to) };
  }
  if (line.kind === "register_time") {
    const section = names.sections.get(str(f.sectionId) ?? "");
    const minutes = num(f.minutes);
    const days = num(f.days);
    if (!section || minutes === null || days === null) return null;
    return { text: LEARNED_WORDS.registerTime(section, clockTime(minutes)), proof: LEARNED_WORDS.registerTimeProof(days, from, to) };
  }
  if (line.kind === "parent_replies") {
    const count = num(f.sameDay);
    if (count === null) return null;
    return { text: LEARNED_WORDS.parentReplies, proof: LEARNED_WORDS.parentRepliesProof(count, from, to) };
  }
  return null;
}
