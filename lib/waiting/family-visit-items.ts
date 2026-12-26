/**
 * A child's visit to the medical room, as an item of the family's "For your
 * information" (lib/parent/waiting.ts; Harsh, 22 December 2026): "Aarav Test
 * went to the medical room", "Headache · Given: Water and rest · Came 10:40 am
 * · Back to class, 10:55 am". When a child must go home the nurse phones the
 * family; this line does not replace the call.
 *
 * A visit the nurse kept from the family is here only when the child was sent
 * home, and says to ask the school; a wrong entry says it was a mistake. Both
 * are the database's answer (family_medical_visits(), 20261223200000).
 *
 * A visit is new again each time it changes: a line cleared while the child
 * was still there does not hide that they were then sent home.
 *
 * Pure: no Supabase, no React.
 */

import { addDays } from "@/lib/attendance/register";
import { formatDate } from "@/lib/dates";
import { dayInIndia, reasonLine } from "@/lib/medical-room/visits";
import { familyEnding, type FamilyVisit } from "@/lib/parent/medical-visits";
import { markTime } from "./child-attendance";
import { INFO_DAYS, type InfoItem } from "./information";

export const FAMILY_VISIT_COPY = {
  went: (child: string) => `${child} went to the medical room`,
  sentHome: (child: string) => `${child} was sent home from the medical room`,
  wrong: (child: string) => `The visit to the medical room written for ${child} was a mistake`,
  /** With the visit's own day, since the day beside the line is the day it was marked: "the entry of 19 Dec 2026, 10:40 am". */
  wrongDetail: (day: string, time: string) => `The medical room wrote the entry of ${day}, ${time} by mistake`,
  keptBack: "Ask the school for the reason",
  given: (what: string) => `Given: ${what}`,
  came: (time: string) => `Came ${time}`,
  action: "Open visit",
} as const;

const COPY = FAMILY_VISIT_COPY;

const stateOf = (v: FamilyVisit) => (v.inErrorAt ? "wrong" : (v.outcome ?? "here"));

/** How the key of every line about a visit begins. */
export const FAMILY_VISIT_KEY = "family-medical-visit:";

/** The key a visit keeps in cleared_items: one for each thing that happens to it. */
export const familyVisitKey = (v: FamilyVisit) => `${FAMILY_VISIT_KEY}${v.id}:${stateOf(v)}`;

/** The visit a line opens the child's page at (app/parent/MedicalRoomSection.tsx), which folds the older ones away. */
export const ASKED_VISIT = "visit";

/** One line of what the nurse typed: its lines joined, and cut, since the child's page has it whole. */
const inOneLine = (words: string) => {
  const line = words.replace(/\s*\n\s*/g, ", ");
  return line.length > 120 ? `${line.slice(0, 119).trimEnd()}…` : line;
};

/**
 * When the news of a visit reached the family: a mistake may be found weeks
 * after the visit, and is told from that day. A visit finished on a later day
 * has no time he left, so its news stands at the time he came.
 */
const newsAt = (v: FamilyVisit) => v.inErrorAt ?? v.leftAt ?? v.cameAt;

/** A parent's lines about one child's visits, each for 30 days from its news, from family_medical_visits(). */
export function familyVisitItems(child: { id: string; fullName: string }, visits: readonly FamilyVisit[], today: string): InfoItem[] {
  return visits
    .filter((v) => dayInIndia(newsAt(v)) > addDays(today, -INFO_DAYS))
    .map((v) => {
      const time = markTime(v.cameAt) ?? "";
      const detail = v.inErrorAt
        ? [COPY.wrongDetail(formatDate(dayInIndia(v.cameAt)), time)]
        : [
            v.reasonKeptBack ? COPY.keptBack : inOneLine(reasonLine(v.reason, v.details)),
            v.given ? COPY.given(inOneLine(v.given)) : null,
            COPY.came(time),
            familyEnding(v, today),
          ];
      const what = v.inErrorAt ? COPY.wrong : v.outcome === "sent_home" ? COPY.sentHome : COPY.went;
      return {
        key: familyVisitKey(v),
        what: what(child.fullName),
        detail: detail.filter(Boolean).join(" · "),
        arrivedAt: newsAt(v),
        href: `/parent/children/${encodeURIComponent(child.id)}?${ASKED_VISIT}=${encodeURIComponent(v.id)}#medical-room`,
        action: COPY.action,
      };
    });
}
