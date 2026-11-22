/**
 * Apply's news in "For your information" (../information.ts; docs/leave.md,
 * "The plan for a long leave"), each kept 30 days from when it was applied:
 *   - for each colleague given one of her teaching groups: "From Tuesday 1
 *     December you take English, 3-B while Mrs Sharma is on leave", which
 *     opens their calendar, where the lessons now are;
 *   - for the stand-in: "From Tuesday 1 December you are Class teacher of
 *     3-A while Mrs Sharma is on leave", which opens Your Class;
 *   - for her: one line for each press of Apply, naming who takes what.
 * And when her leave ends early (cancelled, or back sooner) and Rahat gives
 * what was handed over back to her (leave_plan_end(), migration
 * 20261122010000), each kept 30 days from that moment:
 *   - for each colleague: "From Monday 14 December Mrs Sharma takes English,
 *     3-B again", or "You won't take English, 3-B after all" when their days
 *     had not begun, which takes the place of the line that said they would;
 *   - for her: one line naming what comes back to her, and from which day.
 * Read in ./plan-read.ts (readPlanNews) by the person's own staff row.
 *
 * Pure: no Supabase, no React.
 */

import { addDays } from "@/lib/calendar/days";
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
  /**
   * When her leave ended early: the first day it is hers again (the day it was to begin, when the colleague's days
   * never began), and the moment that was recorded. Both null while it stands as applied.
   */
  endedOn: string | null;
  endedAt: string | null;
};

const N = LEAVE_COPY.planNews;

const byLabel = (a: PlanNewsRow, b: PlanNewsRow) => (a.kind === b.kind ? a.label.localeCompare(b.label, "en", { numeric: true }) : a.kind === "group" ? -1 : 1);

/** The news for the person `me`: what they take, and, when the leave is theirs, who takes what; then what came back to her. */
export function planNews(slug: string, rows: readonly PlanNewsRow[], me: string, since: string): InfoItem[] {
  const fresh = (at: string | null) => at !== null && Date.parse(at) >= Date.parse(since);
  // Given back before the colleague's first day with it: it was never theirs, so no line says it was.
  const never = (r: PlanNewsRow) => r.endedOn !== null && r.endedOn <= r.fromOn;
  const recent = rows.filter((r) => fresh(r.appliedAt) && !never(r));
  const theirs: InfoItem[] = recent
    .filter((r) => r.staffId === me && r.leaveStaffId !== me)
    .map((r) => ({
      key: `leave-plan:${r.id}`,
      what: r.kind === "group" ? N.youTake(dayInWords(r.fromOn), r.label, r.leaveName) : N.youStandIn(dayInWords(r.fromOn), r.label, r.leaveName),
      // The last day it is theirs: the day before she takes it again, once her leave ended early.
      detail: N.detail(dayInWords(r.endedOn ? addDays(r.endedOn, -1) : r.toOn), r.appliedByName),
      arrivedAt: r.appliedAt,
      href: r.kind === "class_teacher" && r.sectionId ? `/${slug}/your-class?section=${r.sectionId}` : `/${slug}/calendar`,
      action: r.kind === "class_teacher" && r.sectionId ? N.openClass : N.seeCalendar,
    }));

  const back = rows.filter((r) => r.endedOn !== null && fresh(r.endedAt));
  const theirsBack: InfoItem[] = back
    .filter((r) => r.staffId === me && r.leaveStaffId !== me)
    .map((r) => {
      const day = dayInWords(r.endedOn!);
      const group = r.kind === "group";
      return {
        // Keyed by the day, so a last day brought forward a second time is news again.
        key: `leave-plan-ended:${r.id}:${r.endedOn}`,
        what: never(r)
          ? group
            ? N.neverGroup(r.label, r.leaveName)
            : N.neverPost(r.label, r.leaveName)
          : group
            ? N.backGroup(day, r.label, r.leaveName)
            : N.backPost(day, r.label, r.leaveName),
        detail: N.backDetail(r.leaveName),
        arrivedAt: r.endedAt!,
        href: `/${slug}/calendar`,
        action: N.seeCalendar,
      };
    });

  // Her own: one line for each press, groups before posts.
  const presses = new Map<string, PlanNewsRow[]>();
  for (const r of recent.filter((x) => x.leaveStaffId === me)) {
    const press = `${r.appliedBy}:${r.appliedAt}`;
    presses.set(press, [...(presses.get(press) ?? []), r]);
  }
  const mine: InfoItem[] = [...presses.values()].map((group) => {
    const ordered = [...group].sort(byLabel);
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

  // And what came back to her: one line for each time her leave ended early (all of it is given back in one moment).
  const endings = new Map<string, PlanNewsRow[]>();
  for (const r of back.filter((x) => x.leaveStaffId === me)) endings.set(r.endedAt!, [...(endings.get(r.endedAt!) ?? []), r]);
  const mineBack: InfoItem[] = [...endings.values()].map((group) => {
    const lines = [...group].sort(byLabel).map((r) => {
      if (never(r)) return r.kind === "group" ? N.yoursKeptGroup(r.label) : N.yoursKeptPost(r.label);
      return r.kind === "group" ? N.yoursBackGroup(r.label, dayInWords(r.endedOn!)) : N.yoursBackPost(r.label, dayInWords(r.endedOn!));
    });
    return {
      key: `leave-plan-back:${[...group].map((r) => r.id).sort()[0]}:${[...group].map((r) => r.endedOn!).sort()[0]}`,
      what: group.every(never) ? N.yoursStay : N.yoursBack,
      detail: lines.join(" · "),
      arrivedAt: group[0]!.endedAt!,
      href: `/${slug}/calendar`,
      action: N.seeCalendar,
    };
  });
  return [...theirs, ...theirsBack, ...mine, ...mineBack];
}
