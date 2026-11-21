/**
 * Apply's news in "For your information" (../information.ts; docs/leave.md,
 * "The plan for a long leave"), each kept 30 days from when it was applied:
 *   - for each colleague given one of her teaching groups: "From Tuesday 1
 *     December you take English, 3-B while Mrs Sharma is on leave", which
 *     opens their calendar, where the lessons now are;
 *   - for the stand-in: "From Tuesday 1 December you are Class teacher of
 *     3-A while Mrs Sharma is on leave", which opens Your Class;
 *   - for her: one line for each press of Apply, naming who takes what.
 * Read in ./plan-read.ts (readPlanNews) by the person's own staff row.
 *
 * Pure: no Supabase, no React.
 */

import { dayInWords } from "@/lib/leave/view";
import type { InfoItem } from "@/lib/waiting/information";
import { LEAVE_COPY } from "./copy";

/** One teaching group or Class teacher post Apply handed over, with its words. */
export type PlanNewsRow = {
  id: string;
  kind: "group" | "class_teacher";
  /** "English, 3-B", or the Section "3-A" for a Class teacher post. */
  label: string;
  sectionId: string | null;
  /** Her, on leave. */
  leaveStaffId: string;
  leaveName: string;
  /** The colleague who takes it. */
  staffId: string;
  staffName: string;
  fromOn: string;
  toOn: string;
  appliedBy: string;
  appliedByName: string;
  appliedAt: string;
};

const N = LEAVE_COPY.planNews;

/** The news for the person `me`: what they take, and, when the leave is theirs, who takes what. */
export function planNews(slug: string, rows: readonly PlanNewsRow[], me: string, since: string): InfoItem[] {
  const recent = rows.filter((r) => Date.parse(r.appliedAt) >= Date.parse(since));
  const theirs: InfoItem[] = recent
    .filter((r) => r.staffId === me && r.leaveStaffId !== me)
    .map((r) => ({
      key: `leave-plan:${r.id}`,
      what: r.kind === "group" ? N.youTake(dayInWords(r.fromOn), r.label, r.leaveName) : N.youStandIn(dayInWords(r.fromOn), r.label, r.leaveName),
      detail: N.detail(dayInWords(r.toOn), r.appliedByName),
      arrivedAt: r.appliedAt,
      href: r.kind === "class_teacher" && r.sectionId ? `/${slug}/your-class?section=${r.sectionId}` : `/${slug}/calendar`,
      action: r.kind === "class_teacher" && r.sectionId ? N.openClass : N.seeCalendar,
    }));

  // Her own: one line for each press, groups before posts.
  const presses = new Map<string, PlanNewsRow[]>();
  for (const r of recent.filter((x) => x.leaveStaffId === me)) {
    const press = `${r.appliedBy}:${r.appliedAt}`;
    presses.set(press, [...(presses.get(press) ?? []), r]);
  }
  const mine: InfoItem[] = [...presses.values()].map((group) => {
    const ordered = [...group].sort((a, b) => (a.kind === b.kind ? a.label.localeCompare(b.label, "en", { numeric: true }) : a.kind === "group" ? -1 : 1));
    const first = ordered[0]!;
    const lines = ordered.map((r) => (r.kind === "group" ? N.yoursGroup(r.label, r.staffName) : N.yoursPost(r.label, r.staffName)));
    return {
      key: `leave-plan-mine:${[...group].map((r) => r.id).sort()[0]}`,
      what: N.yours,
      detail: [...lines, N.yoursBy(first.appliedByName)].join(" · "),
      arrivedAt: first.appliedAt,
      href: `/${slug}/leave`,
      action: LEAVE_COPY.info.action,
    };
  });
  return [...theirs, ...mine];
}
