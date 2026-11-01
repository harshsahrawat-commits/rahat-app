/**
 * What changed in a child's class, as items of a parent's "For your
 * information" (lib/parent/waiting.ts): the child moved to another Section,
 * or the Section has a new Class teacher (the memory plan, Q2, option (a),
 * the owner, 30 October 2026: "For your information" is the parent's "What
 * changed"). Read by parent_child_changes() (migration 20261101160000), which
 * carries the confirmation gate; each stays 30 days from its first day, or
 * until the parent clears it. Both open the welcome guide, which names the
 * child's Section and Class teacher today (app/parent/WelcomeGuide.tsx).
 *
 * Pure: no Supabase, no React.
 */

import { formatDate } from "@/lib/dates";
import { addDays } from "@/lib/attendance/register";
import { INFO_DAYS, type InfoItem } from "./information";

/** One change, as parent_child_changes() answers it. */
export type ChildChange = {
  kind: "moved" | "class_teacher";
  /** The new place, or the Class teacher's responsibility: what the item is about, for its key. */
  refId: string;
  /** The day it took effect, YYYY-MM-DD. */
  onDay: string;
  /** The child's Section now ("4-B"). */
  sectionLabel: string | null;
  /** The Section before, for a move. */
  fromLabel: string | null;
  /** The Class teacher: the new one, or the new Section's today. */
  classTeacher: string | null;
  /** When it reached the family, an ISO time. */
  arrivedAt: string;
};

export const CHILD_CHANGE_COPY = {
  moved: (child: string, section: string | null) => (section ? `${child} moved to ${section}` : `${child} moved to another Section`),
  movedFrom: (from: string | null, date: string) => (from ? `From ${from} on ${date}` : `On ${date}`),
  classTeacherIs: (name: string) => `Class teacher: ${name}`,
  newClassTeacher: (teacher: string, child: string) => `${teacher} is ${child}'s Class teacher`,
  from: (section: string | null, date: string) => (section ? `${section}, from ${date}` : `From ${date}`),
  action: "See the welcome guide",
} as const;

const COPY = CHILD_CHANGE_COPY;

/** The item's key in cleared_items: the change's own row, so the same change is the news already cleared. */
export const childChangeKey = (childId: string, change: Pick<ChildChange, "kind" | "refId">) =>
  `${change.kind === "moved" ? "moved" : "class-teacher"}:${childId}:${change.refId}`;

/** Whether a change that took effect on `onDay` is still news on `today`: within the 30 days, the day itself day 1. */
const recent = (onDay: string, today: string) => onDay > addDays(today, -INFO_DAYS) && onDay <= today;

/** A parent's items about one child's class changes, from parent_child_changes(). */
export function childChangeItems(child: { id: string; fullName: string }, changes: readonly ChildChange[], today: string): InfoItem[] {
  return changes
    .filter((c) => recent(c.onDay, today))
    .flatMap((c): InfoItem[] => {
      const when = formatDate(c.onDay);
      if (c.kind === "moved") {
        return [
          {
            key: childChangeKey(child.id, c),
            what: COPY.moved(child.fullName, c.sectionLabel),
            detail: [COPY.movedFrom(c.fromLabel, when), c.classTeacher ? COPY.classTeacherIs(c.classTeacher) : null].filter(Boolean).join(" · "),
            arrivedAt: c.arrivedAt,
            href: "/parent/guide",
            action: COPY.action,
          },
        ];
      }
      if (!c.classTeacher) return [];
      return [
        {
          key: childChangeKey(child.id, c),
          what: COPY.newClassTeacher(c.classTeacher, child.fullName),
          detail: COPY.from(c.sectionLabel, when),
          arrivedAt: c.arrivedAt,
          href: "/parent/guide",
          action: COPY.action,
        },
      ];
    });
}

/** The function's rows as changes; a kind this app does not know is left out rather than shown wrong. */
export function toChildChanges(
  rows: readonly {
    kind: string;
    ref_id: string;
    on_day: string;
    section_label: string | null;
    from_label: string | null;
    class_teacher: string | null;
    arrived_at: string;
  }[],
): ChildChange[] {
  return rows.flatMap((r) =>
    r.kind === "moved" || r.kind === "class_teacher"
      ? [
          {
            kind: r.kind,
            refId: r.ref_id,
            onDay: r.on_day,
            sectionLabel: r.section_label,
            fromLabel: r.from_label,
            classTeacher: r.class_teacher,
            arrivedAt: r.arrived_at,
          },
        ]
      : [],
  );
}
