/**
 * The settings a school's week-two plan names only in words ("The pass mark
 * is 40 percent."), made exact when the plan is applied (docs/adapting-plan.md,
 * section 5.5). Claude Code, which the Rahat team applies the plan with,
 * writes the exact change for each such line; this checks every one before
 * any is made (audit F-246): the line is one the heads agreed to and is about
 * that setting, Rahat allows the value, no setting is given two values, and
 * no line is left without an answer. A model never applies a change.
 *
 * WHAT IS WRITTEN: a JSON list with one entry for each line of the plan that
 * fits a setting,
 *
 *   [{ "line": "The pass mark is 40 percent.", "setting": "pass_mark_percent", "value": 40 }]
 *
 * with the line's words exactly as the plan has them, the setting's key and
 * its value as lib/settings/registry.ts holds them, or null where the setting
 * should stay as it is. One entry answers every line of the plan with those
 * words about that setting. A setting is one value for the whole school, so
 * where a line is for one kind of staff or one responsibility only, that is
 * said beside the line and again once it is applied.
 *
 * Pure: no database, no file.
 */

import { isValidSettingValue, SETTING_KEYS, type SettingKey } from "@/lib/settings/registry";
import { PLACES } from "./night";
import type { RuleLine, WhoFor } from "./plan";

const PLACE = "setting.";
const isKey = (key: string): key is SettingKey => (SETTING_KEYS as readonly string[]).includes(key);
const keyOf = (line: RuleLine) => line.place.slice(PLACE.length);

/** A setting's value as the Rahat team reads it. */
export function valueWords(value: unknown): string {
  const hours = value as { from?: unknown; to?: unknown } | null;
  if (typeof hours === "object" && hours !== null && typeof hours.from === "string" && typeof hours.to === "string") return `${hours.from} to ${hours.to}`;
  return typeof value === "string" || typeof value === "number" ? String(value) : JSON.stringify(value);
}
/** What a setting holds, in words: "the pass mark, as a percentage". */
const settingWords = (key: string) => PLACES[`${PLACE}${key}`] ?? key;

/** Whether a line is for some of the staff only, and for whom, by the school's own names. */
const forSome = (line: RuleLine) => line.forKind !== null || line.forCode !== null;
const whoOf = (line: RuleLine, whoFor?: WhoFor): string =>
  (line.forKind !== null ? whoFor?.kinds.find((k) => k.id === line.forKind)?.name : whoFor?.responsibilities.find((r) => r.code === line.forCode)?.name) ?? "some of the staff";

export const SETTINGS_WORDS = {
  shape: 'The settings must be a JSON list of { "line", "setting", "value" }, one for each line of the plan about a setting. Nothing was applied.',
  missing: (lines: readonly RuleLine[], whoFor?: WhoFor) =>
    [
      "These lines of the plan are about a setting, and nobody has written the exact change for them, so nothing was applied. Write each in the file PLAN_SETTINGS names, with null where the setting should stay as it is:",
      ...lines.map((l) => `  ${keyOf(l)} (${settingWords(keyOf(l))}): ${l.words}${forSome(l) ? ` For ${whoOf(l, whoFor)} only, while the setting is one value for the whole school.` : ""}`),
    ].join("\n"),
  notInPlan: (setting: string, line: string) => `The plan has no line about ${setting} that says "${line}", so nothing was applied.`,
  notAllowed: (setting: string, value: unknown) => `Rahat does not allow ${valueWords(value)} for ${setting} (${settingWords(setting)}), so nothing was applied.`,
  twice: (setting: string) => `${setting} is given two different answers, so nothing was applied. Write one.`,
  // The change line, and what the Rahat team should know.
  set: (setting: string, value: unknown, was: unknown, line: string) => `Set ${setting} to ${valueWords(value)}${was === undefined ? "" : ` (it was ${valueWords(was)})`}: ${line}`,
  already: (setting: string, value: unknown) => `${setting} is already ${valueWords(value)} in Rahat.`,
  forSome: (setting: string, who: string) => `${setting} is one value for the whole school, and the plan's line about it is for ${who} only.`,
  changed: (setting: string, now: unknown) => `The school has changed ${setting} since the plan was last applied${now === undefined ? "" : ` (it is ${valueWords(now)} now)`}, so it stays as the school has it.`,
  leftAsItIs: (line: string) => `Left to the school, no setting changed: ${line}`,
} as const;

/** One setting to change, with the plan's line that says so, and for whom where every line that says so is for some of the staff only. */
export type SettingChange = { key: SettingKey; value: unknown; line: string; who?: string };

/** The settings to change, or why nothing is applied. `written` is the file's JSON; undefined where no file was named. */
export function settingsToApply(rulebook: readonly RuleLine[], written: unknown, whoFor?: WhoFor): { ok: true; changes: SettingChange[]; left: string[] } | { ok: false; why: string } {
  const lines = rulebook.filter((l) => l.place.startsWith(PLACE) && isKey(keyOf(l)));
  const entries: { line: string; setting: string; value: unknown }[] = [];
  if (written !== undefined) {
    if (!Array.isArray(written)) return { ok: false, why: SETTINGS_WORDS.shape };
    for (const e of written as unknown[]) {
      const one = (typeof e === "object" && e !== null ? e : {}) as Record<string, unknown>;
      if (Object.keys(one).sort().join() !== "line,setting,value" || typeof one.line !== "string" || typeof one.setting !== "string") return { ok: false, why: SETTINGS_WORDS.shape };
      entries.push({ line: one.line, setting: one.setting, value: one.value });
    }
  }
  // The plan can say one sentence twice (two people told Rahat the same), so an answer is kept by the words, not the line.
  const wordsOf = (setting: string, line: string) => JSON.stringify([setting, line]);
  const values = new Map<string, string>();
  const answered = new Map<string, string>();
  const changes: SettingChange[] = [];
  const left: string[] = [];
  for (const e of entries) {
    if (!isKey(e.setting) || !lines.some((l) => keyOf(l) === e.setting && l.words === e.line)) return { ok: false, why: SETTINGS_WORDS.notInPlan(e.setting, e.line) };
    if (e.value !== null && !isValidSettingValue(e.setting, e.value)) return { ok: false, why: SETTINGS_WORDS.notAllowed(e.setting, e.value) };
    const value = JSON.stringify(e.value);
    const said = wordsOf(e.setting, e.line);
    // One answer to a line, and one value for a setting; another line about it may leave it be.
    const others = [answered.get(said), e.value === null ? undefined : values.get(e.setting)];
    if (others.some((o) => o !== undefined && o !== value)) return { ok: false, why: SETTINGS_WORDS.twice(e.setting) };
    if (!answered.has(said)) {
      if (e.value === null) left.push(e.line);
      else if (!values.has(e.setting)) changes.push({ key: e.setting, value: e.value, line: e.line });
    }
    answered.set(said, value);
    if (e.value !== null) values.set(e.setting, value);
  }
  const missing = lines.filter((l) => !answered.has(wordsOf(keyOf(l), l.words)));
  if (missing.length > 0) return { ok: false, why: SETTINGS_WORDS.missing(missing, whoFor) };
  for (const c of changes) {
    const saying = lines.filter((l) => keyOf(l) === c.key && answered.get(wordsOf(keyOf(l), l.words)) !== "null");
    if (saying.every(forSome)) c.who = [...new Set(saying.map((l) => whoOf(l, whoFor)))].join(" and ");
  }
  return { ok: true, changes, left };
}
