/**
 * Report cards, as "Waiting for you" reads them (the documents' core, pull
 * request 11, part b; lib/waiting/report-card-items.ts): the Sections' cards
 * waiting for the signed-in person to issue, and the cards of the person's
 * own Sections that came back to them. Cached per request, so the layout and
 * the home page share one set of reads.
 *
 * Both are the person's own reads: the row rule on report_card_requests
 * shows the issuer the cards of children in their reach and the Class
 * teacher her Section's (migration 20261103180000). The issuer's Sections
 * are the access rule's own (readIssuerSections), so a principal who is also
 * a Class teacher is not asked to issue cards she can't. Each card is filed
 * under the Section the child is in today (filedToday), the one whose cards
 * page lists them: a child who moved Section after the card was sent is
 * found on the new Section's page, and its Class teacher is the one told of
 * a card that came back. A failed read throws, as every page read does
 * (readData).
 */

import { cache } from "react";
import { compareRoll } from "@/lib/attendance/register";
import { filedToday, issuesCards, readIssuerSections } from "@/lib/documents/issuer-cards";
import { namesFor } from "@/lib/documents/reads";
import { forChildren } from "@/lib/documents/section-cards";
import type { StaffActor } from "@/lib/school/staff-actor";
import { staffForPage } from "@/lib/school/staff-actor";
import { readData } from "@/lib/supabase/read-guard";
import type { CardsSentBack, CardsToIssue } from "@/lib/waiting/report-card-items";
import { readMyClassSections } from "../your-class/read";

/** Who sent or answered, when the person's name is gone from the staff list. */
const SOMEONE = "A colleague";

type RequestRow = {
  id: string;
  section_id: string;
  term_id: string;
  student_id: string;
  note: string | null;
  sent_by: string | null;
  sent_at: string;
  reply: string | null;
  replied_by: string | null;
  replied_at: string | null;
};

/** Every request of one status the person may read, a page at a time. */
async function requestsOf(actor: StaffActor, status: "waiting" | "sent_back"): Promise<RequestRow[]> {
  const rows: RequestRow[] = [];
  for (let from = 0; ; from += 1000) {
    const read = actor.supabase
      .from("report_card_requests")
      .select("id, section_id, term_id, student_id, note, sent_by, sent_at, reply, replied_by, replied_at")
      .eq("school_id", actor.schoolId)
      .eq("status", status);
    const page = readData(await read.order("id").range(from, from + 999)) ?? [];
    rows.push(...page);
    if (page.length < 1000) return rows;
  }
}

/** The terms' names, by id. */
async function termNames(actor: StaffActor, termIds: readonly string[]): Promise<Map<string, string>> {
  const ids = [...new Set(termIds)];
  if (ids.length === 0) return new Map();
  const rows = readData(await actor.supabase.from("session_terms").select("id, name").eq("school_id", actor.schoolId).in("id", ids)) ?? [];
  return new Map(rows.map((t) => [t.id, t.name]));
}

/** Rows grouped by Section and term, each group in the order given. */
function bySectionAndTerm(rows: readonly RequestRow[]): RequestRow[][] {
  const groups = new Map<string, RequestRow[]>();
  for (const r of rows) {
    const key = `${r.section_id}:${r.term_id}`;
    groups.set(key, [...(groups.get(key) ?? []), r]);
  }
  return [...groups.values()];
}

/** The Sections' cards waiting for the person at the school in the address to issue. */
export const cardsToIssue = cache(async (slug: string): Promise<CardsToIssue[]> => {
  const actor = await staffForPage(slug);
  if (!actor || !issuesCards(actor)) return [];
  const rows = await filedToday(actor, await requestsOf(actor, "waiting"));
  if (rows.length === 0) return [];
  const sections = new Map((await readIssuerSections(actor)).map((s) => [s.id, s.label]));
  const mine = rows.filter((r) => sections.has(r.section_id)).sort((a, b) => a.sent_at.localeCompare(b.sent_at));
  if (mine.length === 0) return [];
  const [terms, names] = await Promise.all([termNames(actor, mine.map((r) => r.term_id)), namesFor(actor.supabase, actor.schoolId, mine.map((r) => r.sent_by))]);
  return bySectionAndTerm(mine).map((group) => {
    const first = group[0]!;
    const newest = group[group.length - 1]!;
    return {
      sectionId: first.section_id,
      label: sections.get(first.section_id) ?? "",
      termId: first.term_id,
      termName: terms.get(first.term_id) ?? "",
      count: group.length,
      note: newest.note,
      sentByName: (newest.sent_by && names.get(newest.sent_by)) || SOMEONE,
      firstSentAt: first.sent_at,
    };
  });
});

/** The cards of the person's own Sections that the principal sent back to them. */
export const cardsSentBack = cache(async (slug: string): Promise<CardsSentBack[]> => {
  const actor = await staffForPage(slug);
  if (!actor) return [];
  const sections = new Map((await readMyClassSections(actor)).map((s) => [s.id, s.label]));
  if (sections.size === 0) return [];
  // Every card that came back that the person may read, then those of children in her Sections today.
  const rows = (await filedToday(actor, await requestsOf(actor, "sent_back"))).filter((r) => sections.has(r.section_id));
  if (rows.length === 0) return [];
  const sorted = [...rows].sort((a, b) => (a.replied_at ?? a.sent_at).localeCompare(b.replied_at ?? b.sent_at));
  // The roll numbers of the children whose cards came back, to open the first.
  const [terms, names, rolls] = await Promise.all([
    termNames(actor, sorted.map((r) => r.term_id)),
    namesFor(actor.supabase, actor.schoolId, sorted.map((r) => r.replied_by)),
    forChildren([...new Set(sorted.map((r) => r.student_id))], (piece, from, to) =>
      actor.supabase
        .from("enrollments")
        .select("student_id, section_id, roll_no, students(full_name)")
        .eq("school_id", actor.schoolId)
        .in("section_id", [...sections.keys()])
        .in("student_id", piece)
        .order("id")
        .range(from, to),
    ),
  ]);
  const rollOf = new Map(
    rolls.map((e) => [
      `${e.section_id}:${e.student_id}`,
      { rollNo: e.roll_no, name: (e.students as { full_name: string } | null)?.full_name ?? "" },
    ]),
  );
  return bySectionAndTerm(sorted).map((group) => {
    const first = group[0]!;
    const newest = group[group.length - 1]!;
    const firstChild = group
      .map((r) => ({ studentId: r.student_id, ...(rollOf.get(`${r.section_id}:${r.student_id}`) ?? { rollNo: null, name: "" }) }))
      .sort(compareRoll)[0]!;
    return {
      sectionId: first.section_id,
      label: sections.get(first.section_id) ?? "",
      termId: first.term_id,
      termName: terms.get(first.term_id) ?? "",
      count: group.length,
      reply: newest.reply,
      repliedByName: (newest.replied_by && names.get(newest.replied_by)) || SOMEONE,
      lastRepliedAt: newest.replied_at ?? newest.sent_at,
      firstChildId: firstChild.studentId,
    };
  });
});
