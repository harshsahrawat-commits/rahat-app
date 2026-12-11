/**
 * Rahat's suggestion for each period that needs a substitute (docs/timetable.md,
 * "The Substitution page"), in the order the owner chose on 15 November 2026
 * (decision 5a): someone free that period, then someone who already teaches
 * that Section or that subject, then whoever substituted least this month;
 * at most two substitutions a day for one person, and never the principal. The school
 * can change all three (cover_max_a_day, cover_principal, cover_order;
 * lib/settings/registry.ts).
 *
 * The database decides only what may never be broken (confirm_cover():
 * nobody in two places, nobody away); this file decides whom Rahat puts
 * forward. Nothing here is a cover: the person who arranges cover confirms
 * every one.
 *
 * Pure: no Supabase, no React, so it is tested alone.
 */

import type { CoverOrder, CoverPrincipal } from "@/lib/settings/registry";

export type CoverRules = {
  /** At most how many covers Rahat suggests for one person in a day. */
  maxADay: number;
  /** Rahat suggests the principal never, or only when nobody else is free. */
  principal: CoverPrincipal;
  /** Whom it puts first among the free. */
  order: CoverOrder;
};

/** One period that needs cover: a lesson of an absent teacher on the day. */
export type CoverNeed = {
  lessonId: string;
  periodId: string;
  /** The period's start, "HH:MM": suggestions are made in the order the day runs. */
  startsAt: string;
  /** The lesson's own teacher, who is away. */
  teacherId: string;
  /** The Sections the lesson is taught to. */
  sectionIds: readonly string[];
  subjectId: string;
};

/** Someone who might cover, as the day stands. */
export type CoverCandidate = {
  staffId: string;
  name: string;
  /** The head of the school, whom Rahat suggests never or last. */
  isPrincipal: boolean;
  /** The day's periods they teach, or already cover another class in. */
  busy: ReadonlySet<string>;
  /** Away the whole day, or in these periods. */
  away: "all" | ReadonlySet<string>;
  /** The Sections and subjects they teach in the week. */
  sections: ReadonlySet<string>;
  subjects: ReadonlySet<string>;
  /** Covers confirmed for them in the day's month, and on the day itself. */
  coversThisMonth: number;
  coversThatDay: number;
};

export type CoverKind = "substitute" | "supervision";

/** Why Rahat put someone forward, for the line beside the suggestion. */
export type CoverReason =
  | { knows: "section"; sectionId: string }
  | { knows: "subject" }
  | { knows: null; coversThisMonth: number };

export type CoverSuggestion = { staffId: string; kind: CoverKind; reason: CoverReason };

/** One person the person arranging cover may choose for a period, best first. */
export type CoverChoice = {
  staffId: string;
  name: string;
  isPrincipal: boolean;
  /** Covers confirmed for them that day already. */
  coversThatDay: number;
  /** They already have as many covers that day as Rahat would suggest. */
  full: boolean;
  /** What they would do: teach (they teach the subject) or sit with the class. */
  kind: CoverKind;
};

/** Free in that period: not teaching, not covering another class, not away. */
export function isFree(c: CoverCandidate, periodId: string): boolean {
  return !c.busy.has(periodId) && c.away !== "all" && !c.away.has(periodId);
}

/** How well they know the class: the Section and the subject 3, the Section 2, the subject 1. */
function knowing(c: CoverCandidate, need: CoverNeed): number {
  const section = need.sectionIds.some((s) => c.sections.has(s)) ? 2 : 0;
  return section + (c.subjects.has(need.subjectId) ? 1 : 0);
}

/** A substitute teaches the lesson, so only someone who teaches the subject; anyone else supervises. */
export function kindFor(c: CoverCandidate, need: Pick<CoverNeed, "subjectId">): CoverKind {
  return c.subjects.has(need.subjectId) ? "substitute" : "supervision";
}

function reasonFor(c: CoverCandidate, need: CoverNeed, coversThisMonth: number): CoverReason {
  const section = need.sectionIds.find((s) => c.sections.has(s));
  if (section) return { knows: "section", sectionId: section };
  if (c.subjects.has(need.subjectId)) return { knows: "subject" };
  return { knows: null, coversThisMonth };
}

/** Best first, by the school's order; then by name, so the same day always reads the same. */
function better(order: CoverOrder, need: CoverNeed, month: (c: CoverCandidate) => number) {
  return (a: CoverCandidate, b: CoverCandidate): number => {
    const knows = knowing(b, need) - knowing(a, need);
    const fewer = month(a) - month(b);
    const first = order === "knows_the_class" ? knows || fewer : fewer || knows;
    return first || a.name.localeCompare(b.name, "en") || a.staffId.localeCompare(b.staffId);
  };
}

/**
 * Everyone free for one period, best first, whom the person arranging cover
 * may choose, and those who already have the most covers Rahat would suggest,
 * marked. The principal is among them only when the school has turned
 * `cover_principal` on (the owner, 5 December 2026, audit F-259), and then
 * last, after everyone else who is free, as Rahat's own suggestion puts her.
 * `current` is whoever covers it now, who is free for it though their own cover
 * makes them look busy, and who stays in the list even when she is the principal
 * and the setting has since gone off, so the page still shows who it is.
 */
export function choicesFor(
  need: CoverNeed,
  candidates: readonly CoverCandidate[],
  rules: CoverRules,
  current: string | null = null,
): CoverChoice[] {
  const order = better(rules.order, need, (c) => c.coversThisMonth);
  return candidates
    .filter((c) => c.staffId !== need.teacherId && (c.staffId === current || (isFree(c, need.periodId) && (!c.isPrincipal || rules.principal === "last"))))
    .sort((a, b) => Number(a.isPrincipal) - Number(b.isPrincipal) || order(a, b))
    .map((c) => ({
      staffId: c.staffId,
      name: c.name,
      isPrincipal: c.isPrincipal,
      coversThatDay: c.coversThatDay,
      full: c.coversThatDay >= rules.maxADay,
      kind: kindFor(c, need),
    }));
}

/**
 * One suggestion for each period, or null where nobody is free within the
 * rules. The periods are taken in the order the day runs, and each
 * suggestion counts against the next: nobody is put forward for two classes
 * in one period, or for more covers in the day than the school allows, and a
 * cover suggested earlier counts towards their month.
 */
export function suggestCovers(
  needs: readonly CoverNeed[],
  candidates: readonly CoverCandidate[],
  rules: CoverRules,
): Map<string, CoverSuggestion | null> {
  const taken = new Map<string, Set<string>>();
  const extra = new Map<string, number>();
  const added = (c: CoverCandidate) => extra.get(c.staffId) ?? 0;
  const out = new Map<string, CoverSuggestion | null>();
  const inOrder = [...needs].sort((a, b) => a.startsAt.localeCompare(b.startsAt) || a.lessonId.localeCompare(b.lessonId));
  for (const need of inOrder) {
    const pool = candidates.filter(
      (c) =>
        c.staffId !== need.teacherId &&
        isFree(c, need.periodId) &&
        !taken.get(c.staffId)?.has(need.periodId) &&
        c.coversThatDay + added(c) < rules.maxADay,
    );
    const others = pool.filter((c) => !c.isPrincipal);
    const from = others.length > 0 ? others : rules.principal === "last" ? pool : [];
    const month = (c: CoverCandidate) => c.coversThisMonth + added(c);
    const best = [...from].sort(better(rules.order, need, month))[0];
    if (!best) {
      out.set(need.lessonId, null);
      continue;
    }
    out.set(need.lessonId, { staffId: best.staffId, kind: kindFor(best, need), reason: reasonFor(best, need, month(best)) });
    taken.set(best.staffId, new Set([...(taken.get(best.staffId) ?? []), need.periodId]));
    extra.set(best.staffId, added(best) + 1);
  }
  return out;
}
