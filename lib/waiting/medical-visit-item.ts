/**
 * A child's visit to the medical room, as an item of his Class teacher's "For
 * your information" (app/[school]/information.ts; Harsh, 21 December 2026, Q1
 * a: news of a child's health reaches his Class teacher; 22 December 2026, the
 * Medical room). Who is told is the database's answer
 * (medical_visits_to_tell_me(), migration 20261223200000); this file only puts
 * each row into words: "Kabir Mehta was sent home from the medical room",
 * "Fever · 10:40 am · Sent home, 11:40 am".
 *
 * A visit the nurse kept from the family comes without its reason, and says
 * so: the line shows on a home page others may see, and a Class teacher who
 * does not know could tell the family. The reason is on the child's page, and
 * so is what the family knows of such a visit once it is a wrong entry.
 *
 * A visit is new again each time it changes: a line cleared while he was still
 * there does not hide that he was then sent home.
 *
 * Pure: no Supabase, no React.
 */

import { formatDate } from "@/lib/dates";
import { dayInIndia, endingElsewhere, familyLine, reasonLine } from "@/lib/medical-room/visits";
import type { Database } from "@/lib/supabase/database.types";
import { markTime } from "./child-attendance";
import type { InfoItem } from "./information";

export type MedicalVisitToTell = Database["public"]["Functions"]["medical_visits_to_tell_me"]["Returns"][number];

export const MEDICAL_VISIT_COPY = {
  came: (child: string) => `${child} went to the medical room`,
  sentHome: (child: string) => `${child} was sent home from the medical room`,
  wrong: (child: string) => `${child}'s visit to the medical room was a wrong entry`,
  /** With the visit's own day, since the day beside the line is the day it was marked. */
  wrongDetail: (day: string, time: string) => `The medical room wrote the entry of ${day}, ${time} by mistake`,
  reasonOnPage: "Private visit, the reason is on the child's page",
  privateWrong: "Private visit, what the family knows is on the child's page",
  /** Of the reason "Other" this read brings no words, and "Other" alone tells her nothing. */
  otherOnPage: "The reason is on the child's page",
  action: "Open record",
} as const;

const stateOf = (v: MedicalVisitToTell) => (v.in_error_at ? "wrong" : (v.outcome ?? "here"));

/** The key a visit keeps in cleared_items: one for each thing that happens to it. */
export const medicalVisitKey = (v: MedicalVisitToTell) => `medical-visit:${v.id}:${stateOf(v)}`;

function reasonFor(v: MedicalVisitToTell): string {
  if (!v.told_family) return MEDICAL_VISIT_COPY.reasonOnPage;
  return v.reason === "other" ? MEDICAL_VISIT_COPY.otherOnPage : reasonLine(v.reason, null);
}

export function medicalVisitItem(slug: string, v: MedicalVisitToTell, today: string): InfoItem {
  const what = v.in_error_at ? MEDICAL_VISIT_COPY.wrong : v.outcome === "sent_home" ? MEDICAL_VISIT_COPY.sentHome : MEDICAL_VISIT_COPY.came;
  const detail = v.in_error_at
    ? [MEDICAL_VISIT_COPY.wrongDetail(formatDate(dayInIndia(v.came_at)), markTime(v.came_at) ?? ""), v.told_family ? null : MEDICAL_VISIT_COPY.privateWrong]
    : [reasonFor(v), markTime(v.came_at), endingElsewhere(v, today), familyLine(v)];
  return {
    key: medicalVisitKey(v),
    what: what(v.student_name),
    detail: detail.filter(Boolean).join(" · "),
    arrivedAt: v.changed_at,
    href: `/${slug}/students/${v.student_id}`,
    action: MEDICAL_VISIT_COPY.action,
  };
}

/** This school's items: medical_visits_to_tell_me() answers for every school the person works at. */
export function medicalVisitItems(slug: string, schoolId: string, visits: readonly MedicalVisitToTell[], today: string): InfoItem[] {
  return visits.filter((v) => v.school_id === schoolId).map((v) => medicalVisitItem(slug, v, today));
}
