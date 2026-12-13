/**
 * A substitution in a child's class today, as an item of a parent's "For
 * your information" (lib/parent/waiting.ts; audit F-281, the owner's pick C3:
 * parents see it as a quiet line, never an alert). On the day itself, Aarav's
 * mother reads "Maths, Period 2: taken today by Mr Arun as substitute". The
 * bell counts only what waits, so this never raises it.
 *
 * Read by parent_child_substitutions() (migration 20261209140000), which
 * carries the confirmation gate and answers only today's substitutions still
 * standing for the lessons of the child's own Section. It never answers why
 * the teacher is away, nor who is away: a teacher's reason stays with the few
 * who need it (audit F-071).
 *
 * Pure: no Supabase, no React.
 */

import type { InfoItem } from "./information";

/** One substitution today, as parent_child_substitutions() answers it. */
export type ChildSubstitution = {
  /** The substitution's row: what the item is about, for its key. */
  refId: string;
  /** The day it happens, YYYY-MM-DD. */
  onDay: string;
  /** The child's Section ("3-A"). */
  sectionLabel: string | null;
  /** The lesson's subject ("Maths"). */
  subject: string;
  /** The lesson's period ("Period 2"). */
  period: string;
  /** When the period starts, for the order of the day ("08:40:00"). */
  startsAt: string;
  /** A substitute teaches; supervision means someone sits with the class. */
  kind: "substitute" | "supervision";
  /** Who takes the lesson ("Mr Arun"). */
  substitute: string;
  /** When it reached the family, an ISO time. */
  arrivedAt: string;
};

export const SUBSTITUTION_ITEM_COPY = {
  substitute: (subject: string, period: string, name: string) => `${subject}, ${period}: taken today by ${name} as substitute`,
  supervision: (subject: string, period: string, name: string) => `${subject}, ${period}: ${name} sits with the class today`,
  whose: (child: string, section: string | null) => (section ? `${child}, ${section}` : child),
  /** The link's words, one or two: "Aarav's page". */
  open: (child: string) => `${child.split(" ")[0]}'s page`,
} as const;

const COPY = SUBSTITUTION_ITEM_COPY;

/** The key a cleared item is remembered by: one per child and substitution, so twins in one Section clear their own. */
export const substitutionKey = (childId: string, refId: string) => `substitution:${childId}:${refId}`;

/** A parent's lines about one child's substitutions: today's only, in the order of the day. */
export function substitutionItems(child: { id: string; fullName: string }, substitutions: readonly ChildSubstitution[], today: string): InfoItem[] {
  return substitutions
    .filter((s) => s.onDay === today)
    .sort((a, b) => a.startsAt.localeCompare(b.startsAt) || a.refId.localeCompare(b.refId))
    .map((s) => ({
      key: substitutionKey(child.id, s.refId),
      what: s.kind === "supervision" ? COPY.supervision(s.subject, s.period, s.substitute) : COPY.substitute(s.subject, s.period, s.substitute),
      detail: COPY.whose(child.fullName, s.sectionLabel),
      arrivedAt: s.arrivedAt,
      href: `/parent/children/${encodeURIComponent(child.id)}`,
      action: COPY.open(child.fullName),
    }));
}

/** The function's rows as substitutions; a kind this app does not know is left out rather than shown wrong. */
export function toChildSubstitutions(
  rows: readonly {
    ref_id: string;
    on_day: string;
    section_label: string | null;
    subject: string;
    period: string;
    starts_at: string;
    kind: string;
    substitute: string;
    arrived_at: string;
  }[],
): ChildSubstitution[] {
  return rows.flatMap((r) =>
    r.kind === "substitute" || r.kind === "supervision"
      ? [
          {
            refId: r.ref_id,
            onDay: r.on_day,
            sectionLabel: r.section_label,
            subject: r.subject,
            period: r.period,
            startsAt: r.starts_at,
            kind: r.kind,
            substitute: r.substitute,
            arrivedAt: r.arrived_at,
          },
        ]
      : [],
  );
}
