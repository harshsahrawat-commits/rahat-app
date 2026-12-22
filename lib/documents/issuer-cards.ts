/**
 * What whoever issues report cards reads (the documents' core, pull request
 * 11, part b, second half): the Sections whose cards they issue, how far
 * each Section's cards for a term have got, and each child's card standing
 * for the term.
 *
 * The principal (whoever holds reports.issue for the children) and the
 * school's admin issue (documents_may_issue()). Every read goes through the
 * person's own sign-in, so row-level security decides what comes back; the
 * Sections in reach are the access rule's own (sections_in_scope()). A
 * failed read throws (readData). Server-only.
 */

import { todayInIndia } from "@/lib/attendance/register";
import { can } from "@/lib/permissions/check";
import { isAdminRole } from "@/lib/roles";
import { sectionLabel } from "@/lib/school/labels";
import type { StaffActor } from "@/lib/school/staff-actor";
import { readData } from "@/lib/supabase/read-guard";
import { standingCard, type CardStatus } from "./card-journey";
import { forChildren } from "./section-cards";

/** Whether the person issues report cards anywhere in the school. */
export const issuesCards = (actor: StaffActor) => isAdminRole(actor.role) || can(actor, "reports.issue");

export type IssuerSection = { id: string; label: string };

/**
 * The current session's Sections whose cards the person issues, in the
 * Classes' order: every one for the admin, else those in reach for
 * reports.issue.
 */
export async function readIssuerSections(actor: StaffActor): Promise<IssuerSection[]> {
  const db = actor.supabase;
  const school = readData(await db.from("schools").select("current_session_id").eq("id", actor.schoolId).maybeSingle());
  if (!school?.current_session_id) return [];
  const [rows, reach] = await Promise.all([
    db
      .from("sections")
      .select("id, name, class_levels(name, short_name, sort_order)")
      .eq("school_id", actor.schoolId)
      .eq("session_id", school.current_session_id),
    isAdminRole(actor.role) ? Promise.resolve(null) : db.rpc("sections_in_scope_list", { p_code: "reports.issue" }),
  ]);
  const inReach = reach === null ? null : new Set((readData(reach) ?? []) as string[]);
  return (readData(rows) ?? [])
    .filter((s) => inReach === null || inReach.has(s.id))
    .map((s) => {
      const level = s.class_levels as { name: string; short_name: string; sort_order: number | null } | null;
      return {
        id: s.id,
        label: level ? sectionLabel({ name: level.name, shortName: level.short_name }, s.name) : (s.name ?? ""),
        order: level?.sort_order ?? 0,
      };
    })
    .sort((a, b) => a.order - b.order || a.label.localeCompare(b.label, "en-IN", { numeric: true }))
    .map(({ id, label }) => ({ id, label }));
}

/**
 * The Section each of these children is in today, by child. A report card
 * keeps the Section it was sent from (report_card_requests.section_id), but
 * every cards page lists the children placed in its Section today, so a card
 * is filed under the child's Section today: when Rohan moves from 6-B to
 * 6-A, his card that came back is for Mrs Rao of 6-A to correct, and a card
 * still waiting opens 6-A's page, where he is (#1541's review). A child with
 * no place today, one who has left, is not in the map, and their card stays
 * under the Section it was sent from.
 */
export async function sectionsToday(actor: StaffActor, studentIds: readonly string[]): Promise<Map<string, string>> {
  const ids = [...new Set(studentIds)];
  if (ids.length === 0) return new Map();
  const today = todayInIndia();
  const rows = await forChildren(ids, (piece, from, to) =>
    actor.supabase
      .from("enrollments")
      .select("student_id, section_id")
      .eq("school_id", actor.schoolId)
      .in("student_id", piece)
      .lte("valid_from", today)
      .or(`valid_to.is.null,valid_to.gte.${today}`)
      .order("id")
      .range(from, to),
  );
  return new Map(rows.map((r) => [r.student_id, r.section_id]));
}

/** Each card's row with its Section the child's today (sectionsToday), else the one it was sent from. */
export async function filedToday<T extends { student_id: string; section_id: string }>(actor: StaffActor, rows: readonly T[]): Promise<T[]> {
  const now = await sectionsToday(
    actor,
    rows.map((r) => r.student_id),
  );
  return rows.map((r) => ({ ...r, section_id: now.get(r.student_id) ?? r.section_id }));
}

export type CardCounts = Record<CardStatus, number>;

/** How many of each Section's cards for the term wait, were sent back or are issued, each under the child's Section today. */
export async function readCardCounts(actor: StaffActor, termId: string): Promise<Map<string, CardCounts>> {
  const read: { id: string; section_id: string; student_id: string; status: string }[] = [];
  for (let from = 0; ; from += 1000) {
    const page =
      readData(
        await actor.supabase
          .from("report_card_requests")
          .select("id, section_id, student_id, status")
          .eq("school_id", actor.schoolId)
          .eq("term_id", termId)
          .order("id")
          .range(from, from + 999),
      ) ?? [];
    read.push(...page);
    if (page.length < 1000) break;
  }
  const rows = await filedToday(actor, read);
  const counts = new Map<string, CardCounts>();
  for (const r of rows) {
    if (r.status !== "waiting" && r.status !== "sent_back" && r.status !== "issued") continue;
    const c = counts.get(r.section_id) ?? { waiting: 0, sent_back: 0, issued: 0 };
    c[r.status] += 1;
    counts.set(r.section_id, c);
  }
  return counts;
}

/** A child's report card standing for a term: its issue, its number and its printed PDF's file. */
export type StandingCard = { id: string; number: string; pdfFileId: string };

/** Each child's report card standing for the term: printed, and replaced by no printed card. */
export async function readStandingCards(
  actor: StaffActor,
  termId: string,
  studentIds: readonly string[],
): Promise<Map<string, StandingCard>> {
  if (studentIds.length === 0) return new Map();
  const rows = await forChildren(studentIds, (piece, from, to) =>
    actor.supabase
      .from("issued_documents")
      .select("id, number, replaces_id, student_id, pdf_file_id")
      .eq("school_id", actor.schoolId)
      .eq("kind", "report_card")
      .eq("term_id", termId)
      .in("student_id", piece)
      .not("pdf_file_id", "is", null)
      .order("id")
      .range(from, to),
  );
  const byChild = new Map<string, typeof rows>();
  for (const r of rows) {
    if (!r.student_id) continue;
    byChild.set(r.student_id, [...(byChild.get(r.student_id) ?? []), r]);
  }
  const standing = new Map<string, StandingCard>();
  for (const [child, cards] of byChild) {
    const card = standingCard(cards);
    if (card?.pdf_file_id) standing.set(child, { id: card.id, number: card.number, pdfFileId: card.pdf_file_id });
  }
  return standing;
}
