/**
 * Same-day emergency leave (docs/leave.md, "Same-day emergency leave"; the
 * owner, 20 November 2026), in the words of the Leave page, "Waiting for
 * you" and "For your information":
 *   - for whoever approves her leave: each emergency of the people whose
 *     leave they approve that still counts some paid leave, within 14 days
 *     of its last day, to decide once: paid leave, or leave without pay
 *     ("Mrs Sharma was away at short notice", "Family emergency, Thursday 21
 *     November: paid or without pay?"). It goes once anyone decides, or the
 *     14 days pass and it stays paid leave, so it is never cleared by hand;
 *   - for her: the answer ("Your absence stays paid leave: Thursday 21
 *     November", or is now leave without pay), with who decided.
 * Her reason and her words are read only by her approvers, the principal and
 * the admin (leave_emergencies' row rule, migration 20261121090000). Read in
 * ./emergency-read.ts.
 *
 * Pure: no Supabase, no React.
 */

import { DEFAULT_TERMS } from "@/lib/terms";
import { addDays } from "@/lib/calendar/days";
import { datesInWords } from "@/lib/leave/view";
import type { InfoItem } from "@/lib/waiting/information";
import type { WaitingItem } from "@/lib/waiting/items";
import { namesInWords } from "@/lib/waiting/setup-items";
import { coverCopy } from "../cover/copy";
import { LEAVE_COPY } from "./copy";

/** The days after an emergency's last day in which it is decided (decide_emergency_pay(), emergency_when). */
export const EMERGENCY_DECIDE_DAYS = 14;

/** One report of an emergency, as whoever decides it reads it. */
export type EmergencyReport = {
  /** unwell, family_emergency, personal (sent before the reasons were required), other, or null. */
  reason: string | null;
  /** Her words, or what she said to whoever marked her absent; null when none. */
  words: string | null;
  /**
   * The periods it was for, by name in the day's order, when the day has more
   * than one report; null for the whole day, and for a day's only report,
   * which the card does not break down.
   */
  periods: string[] | null;
};

/** An emergency waiting for the person's decision. */
export type EmergencyToDecide = {
  absenceId: string;
  staffId: string;
  name: string;
  /** The days it counts as leave now: its approved leave's first and last days. */
  startsOn: string;
  endsOn: string;
  /**
   * Every report of it that still stands, in the order sent, never empty.
   * One, unless she reported some periods of the day more than once: those
   * reports count one half day (or one day) between them, so whoever decides
   * it reads each one's reason and words (#919).
   */
  reports: EmergencyReport[];
  /** The kinds of leave it counts as now, in the school's order: "Casual leave", "Leave without pay". */
  countsAs: string[];
  /** The last day it may be decided: 14 days after the absence's last day. */
  decideBy: string;
  /** When she said so (or was marked absent). */
  arrivedAt: string;
};

/** A decision on her own emergency, for her news. */
export type EmergencyNewsRow = {
  absenceId: string;
  startsOn: string;
  endsOn: string;
  reason: string | null;
  pay: "paid" | "unpaid";
  /** Whoever decided it, by name. */
  deciderName: string | null;
  decidedAt: string;
};

const EMERGENCY = coverCopy(DEFAULT_TERMS).cantCome.emergency;
const REASONS = coverCopy(DEFAULT_TERMS).reasons;

/** The reason in words: "Family emergency", or "No reason given". */
export function emergencyReasonWords(reason: string | null): string {
  if (reason === "unwell" || reason === "family_emergency" || reason === "other") return EMERGENCY.reasons[reason];
  if (reason === "personal") return REASONS.personal;
  return "No reason given";
}

/** The reasons of an emergency's reports in words, each once: "Unwell or medical and Family emergency". */
export function emergencyReasonsWords(reports: readonly Pick<EmergencyReport, "reason">[]): string {
  return namesInWords([...new Set(reports.map((r) => emergencyReasonWords(r.reason)))]);
}

/** The last day an emergency may be decided. */
export function emergencyDecideBy(endsOn: string): string {
  return addDays(endsOn, EMERGENCY_DECIDE_DAYS);
}

/** India's day of a moment: "2026-11-21". */
const indianDay = (iso: string) => new Date(Date.parse(iso) + 330 * 60_000).toISOString().slice(0, 10);

/** More than the longest an emergency waits (31 days away and 14 more), so the bell shows it from the day it arrived. */
const ALWAYS_IN_THE_BELL = 60;

/** "Waiting for you": one item for each emergency to decide, due on its last day to decide. */
export function emergencyWaitingItems(slug: string, items: readonly EmergencyToDecide[]): WaitingItem[] {
  const w = LEAVE_COPY.waiting;
  return items.map((e) => ({
    key: `leave-emergency:${e.absenceId}`,
    what: w.emergencyWhat(e.name),
    detail: w.emergencyDetail(emergencyReasonsWords(e.reports), datesInWords(e.startsOn, e.endsOn, null)),
    dueOn: e.decideBy,
    arrivedOn: indianDay(e.arrivedAt),
    arrived: "Sent",
    urgent: false,
    startsBefore: ALWAYS_IN_THE_BELL,
    href: `/${slug}/leave#decide`,
    action: w.action,
  }));
}

const after = (at: string, since: string) => Date.parse(at) >= Date.parse(since);

/** Her own news: the decision on each emergency of hers made since then. */
export function myEmergencyNews(slug: string, rows: readonly EmergencyNewsRow[], since: string): InfoItem[] {
  const I = LEAVE_COPY.info;
  return rows.flatMap((e): InfoItem[] => {
    if (!after(e.decidedAt, since)) return [];
    const when = datesInWords(e.startsOn, e.endsOn, null);
    return [
      {
        key: `leave-emergency:${e.absenceId}:${e.pay}`,
        what: e.pay === "paid" ? I.emergencyPaid(when) : I.emergencyUnpaid(when),
        detail: I.byWhom(emergencyReasonWords(e.reason), e.deciderName),
        arrivedAt: e.decidedAt,
        href: `/${slug}/leave`,
        action: I.action,
      },
    ];
  });
}
