/**
 * The reads behind "How Rahat arranges your screens" (the rules and words are
 * lib/habits/arrangement.ts's): the person's own changes and exits in force,
 * and their latest summary's habits and days, each named the way Quick links
 * name them, under the person's own row rules. Two small reads, then one for
 * each kind of record the changes and habits are about.
 *
 * A failed read throws to the "couldn't load" screen (readData): a page that
 * said "Nothing yet" when Rahat could not read would tell the person nothing
 * is arranged for them.
 */

import type { createClient } from "@/lib/supabase/server";
import { readCount, readData } from "@/lib/supabase/read-guard";
import {
  changeTarget,
  changeWords,
  exitInForce,
  habitWords,
  stillLearning,
  type Exit,
} from "@/lib/habits/arrangement";
import { screensAdapt } from "@/lib/habits/adapts";
import { CONTROLS, readChoice } from "@/lib/habits/choices";
import { parseHabits } from "@/lib/habits/guesses";
import { SCREEN_TITLES, titleAbout } from "@/lib/habits/quick-links";
import type { SubjectKind } from "@/lib/habits/screens";
import { readNames } from "../../quick-links";

type ServerSupabase = Awaited<ReturnType<typeof createClient>>;

export type HabitsPage = {
  /** The exit in force, if any; "Forget everything" holds the other too. */
  exit: Exit | null;
  /** The person's first month: the page says only that Rahat is learning. */
  learning: boolean;
  /** Everything Rahat changed that is in force, oldest first. */
  changes: { id: string; what: string; why: string }[];
  /** Every habit the latest summary shows, by its key, in words. */
  habits: { key: string; words: string }[];
};

/**
 * Whether the home page shows the one-time notice: once Rahat has changed
 * something for the person, until they have seen it (OK, or its link). Never
 * for the admin, whose screens Rahat does not arrange (audit F-254,
 * lib/habits/adapts.ts). A failed read throws; the page leaves the notice out.
 */
export async function readShowsHabitsNotice(supabase: ServerSupabase, schoolId: string, role: string): Promise<boolean> {
  if (!screensAdapt(role)) return false;
  const [changes, seen] = await Promise.all([
    supabase
      .from("habit_arrangement")
      .select("id", { count: "exact", head: true })
      .eq("school_id", schoolId)
      .eq("kind", "change")
      .is("ended_at", null),
    readChoice(supabase, schoolId, CONTROLS.habitsNotice),
  ]);
  return readCount(changes) > 0 && seen === null;
}

/**
 * The exit in force alone, for the admin's page, which shows nothing else
 * (audit F-254): a failed read throws, as the whole page's read does.
 */
export async function readHabitsExit(supabase: ServerSupabase, schoolId: string): Promise<Exit | null> {
  const rows =
    readData(
      await supabase
        .from("habit_arrangement")
        .select("key")
        .eq("school_id", schoolId)
        .eq("kind", "exit")
        .is("ended_at", null),
    ) ?? [];
  return exitInForce(rows.map((r) => r.key));
}

export async function readHabitsPage(supabase: ServerSupabase, schoolId: string, slug: string): Promise<HabitsPage> {
  const [rowsRes, summaryRes] = await Promise.all([
    supabase
      .from("habit_arrangement")
      .select("id, kind, key, value, because, started_at")
      .eq("school_id", schoolId)
      .in("kind", ["change", "exit"])
      .is("ended_at", null),
    supabase
      .from("habit_summaries")
      .select("habits, school_days")
      .eq("school_id", schoolId)
      .order("summarised_on", { ascending: false })
      .limit(1)
      .maybeSingle(),
  ]);
  const rows = readData(rowsRes) ?? [];
  const summary = readData(summaryRes);

  const exit = exitInForce(rows.filter((r) => r.kind === "exit").map((r) => r.key));
  const changes = rows
    .filter((r) => r.kind === "change")
    .sort((a, b) => a.started_at.localeCompare(b.started_at) || a.id.localeCompare(b.id))
    .flatMap((r) => {
      const target = changeTarget(r);
      return target ? [{ id: r.id, target }] : [];
    });
  const habits = parseHabits(summary?.habits).sort(
    (a, b) => a.hour - b.hour || (a.weekday ?? 0) - (b.weekday ?? 0) || a.key.localeCompare(b.key),
  );

  // Each page named as Quick links name it; a record the person cannot read
  // now has no name.
  const about: { screen: string; subjectKind: SubjectKind | null; subjectId: string | null }[] = [
    ...changes.flatMap((c) => (c.target.slot === "link" ? [c.target] : [])),
    ...habits,
  ];
  const names = about.some((a) => a.subjectId) ? await readNames(supabase, schoolId, slug, about) : new Map<string, string>();
  const titleOf = (a: { screen: string; subjectId: string | null }): string | null => {
    if (!a.subjectId) return SCREEN_TITLES[a.screen] ?? null;
    const name = names.get(a.subjectId);
    return name ? titleAbout(a.screen, name) : null;
  };

  return {
    exit,
    learning: stillLearning(summary),
    changes: changes.map((c) => ({
      id: c.id,
      ...changeWords(c.target, c.target.slot === "link" ? titleOf(c.target) : null),
    })),
    habits: habits.map((h) => ({
      key: h.key,
      words: habitWords(h, titleOf(h)),
    })),
  };
}
