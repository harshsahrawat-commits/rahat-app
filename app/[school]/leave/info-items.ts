/**
 * Leave news in "For your information" (../information.ts; docs/leave.md,
 * "The Leave page"), each kept 30 days from when it happened:
 *   - for her: the answer to her application ("Your leave is approved: 20 to
 *     21 November", or declined with the reason), leave an approver
 *     recorded for her, and her leave cancelled or ended early by her
 *     approver ("you are back on" the day, or, for a last day named ahead of
 *     time, "its last day is" the day);
 *   - for whoever approves her leave: each same-day absence's leave, which
 *     counts at once ("Mrs Sharma is away at short notice: Tuesday 17
 *     November", "Counts as Casual leave"; whether it stays paid is theirs to
 *     decide in "Waiting for you", ./emergencies.ts), her cancelling an
 *     approved leave, and her coming back early.
 * Only the approvers of today are told, never the principal or the admin as
 * such, who may read everyone's leave (read in ./read.ts by
 * the person's own staff row and staff_i_approve_leave()). Each item opens
 * the Leave page.
 *
 * Pure: no Supabase, no React.
 */

import { addDays } from "@/lib/calendar/days";
import { datesInWords, dayInWords, saidAhead, type LeaveHalf, type LeaveSource, type LeaveState } from "@/lib/leave/view";
import type { InfoItem } from "@/lib/waiting/information";
import { LEAVE_COPY } from "./copy";

/** One leave as the news reads it. */
export type LeaveNewsRow = {
  id: string;
  staffId: string;
  /** Her name, for her approvers' news. */
  name: string;
  typeName: string;
  startsOn: string;
  endsOn: string;
  half: LeaveHalf | null;
  source: LeaveSource;
  state: LeaveState;
  backOn: string | null;
  declineReason: string | null;
  decidedBy: string | null;
  /** Whoever decided it, by name. */
  deciderName: string | null;
  appliedAt: string;
  decidedAt: string | null;
  endedBy: string | null;
  /** Whoever else ended it, by name; null when she ended it herself or nobody did. */
  enderName: string | null;
  endedAt: string | null;
};

const I = LEAVE_COPY.info;
const after = (at: string | null, since: string): at is string => at !== null && Date.parse(at) >= Date.parse(since);

/**
 * Her own news: the answer to her application, leave recorded for her, and
 * her leave ended by someone else (her approver cancelling it, or saying she
 * is back today). What she did herself is no news to her.
 */
export function myLeaveNews(slug: string, rows: readonly LeaveNewsRow[], since: string): InfoItem[] {
  const href = `/${slug}/leave`;
  return rows.flatMap((l): InfoItem[] => {
    const when = datesInWords(l.startsOn, l.endsOn, l.half);
    const items: InfoItem[] = [];
    // Ended by someone else. A sick day's leave ends with its absence, which cover's own news tells.
    const byOther = l.endedBy !== null && l.endedBy !== l.staffId && after(l.endedAt, since) && l.source !== "emergency";
    if (byOther && l.state === "cancelled") {
      items.push({ key: `leave-ended:${l.id}:cancelled`, what: I.cancelledForYou(when), detail: I.byWhom(l.typeName, l.enderName), arrivedAt: l.endedAt!, href, action: I.action });
    }
    if (byOther && l.state === "approved" && l.backOn !== null) {
      items.push({
        // Keyed by the day, so a last day brought forward a second time is news again.
        key: `leave-ended:${l.id}:back:${l.backOn}`,
        what: saidAhead(l.backOn, l.endedAt) ? I.lastDayForYou(dayInWords(addDays(l.backOn, -1))) : I.backForYou(dayInWords(l.backOn)),
        detail: I.byWhom(`${l.typeName}, ${when}`, l.enderName),
        arrivedAt: l.endedAt!,
        href,
        action: I.action,
      });
    }
    // Her own decision (the principal's, approved as she applied) is no news to her.
    if (!after(l.decidedAt, since) || l.decidedBy === null || l.decidedBy === l.staffId) return items;
    if (l.source === "recorded" && l.state === "approved") {
      items.push({ key: `leave-recorded:${l.id}`, what: I.recorded(when), detail: I.byWhom(l.typeName, l.deciderName), arrivedAt: l.decidedAt, href, action: I.action });
    } else if (l.source === "applied" && l.state === "approved") {
      items.push({ key: `leave-decided:${l.id}:approved`, what: I.approved(when), detail: I.byWhom(l.typeName, l.deciderName), arrivedAt: l.decidedAt, href, action: I.action });
    } else if (l.source === "applied" && l.state === "declined") {
      items.push({
        key: `leave-decided:${l.id}:declined`,
        what: I.declined(when),
        detail: I.declinedWhy(l.typeName, l.deciderName, l.declineReason),
        arrivedAt: l.decidedAt,
        href,
        action: I.action,
      });
    }
    return items;
  });
}

/** News for whoever approves these people's leave: same-day absences, a leave cancelled by her, and her coming back early. */
export function approverLeaveNews(slug: string, rows: readonly LeaveNewsRow[], since: string): InfoItem[] {
  const href = `/${slug}/leave`;
  return rows.flatMap((l): InfoItem[] => {
    const when = datesInWords(l.startsOn, l.endsOn, l.half);
    const items: InfoItem[] = [];
    if (l.source === "emergency" && l.state === "approved" && after(l.appliedAt, since)) {
      items.push({ key: `leave-sick:${l.id}`, what: I.sickDay(l.name, when), detail: I.sickDayDetail(l.typeName), arrivedAt: l.appliedAt, href, action: I.action });
    }
    // Only what she did herself is news to her approvers: they did the rest.
    const byHer = l.endedBy !== null && l.endedBy === l.staffId && after(l.endedAt, since) && l.source !== "emergency";
    if (byHer && l.state === "cancelled" && l.decidedAt !== null) {
      items.push({ key: `leave-cancelled:${l.id}`, what: I.cancelled(l.name, when), detail: l.typeName, arrivedAt: l.endedAt!, href, action: I.action });
    }
    if (byHer && l.state === "approved" && l.backOn !== null) {
      items.push({
        key: `leave-back:${l.id}:${l.backOn}`,
        what: saidAhead(l.backOn, l.endedAt) ? I.lastDayEarly(l.name, dayInWords(addDays(l.backOn, -1))) : I.backEarly(l.name, dayInWords(l.backOn)),
        detail: `${l.typeName}, ${when}`,
        arrivedAt: l.endedAt!,
        href,
        action: I.action,
      });
    }
    return items;
  });
}
