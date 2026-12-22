/**
 * Issuing one child's report card for a term (the documents' core, pull
 * request 11, part b, second half; the owner's answer 2a of 3 November
 * 2026: the principal issues child by child). Rahat
 *   1. fills the card the Class prints (card-layout.ts) from the child's
 *      records for the term, its grades on that stage's bands
 *      (grade-bands.ts), and what the Class teacher typed on it, an empty
 *      place printed as a line to fill in by hand, or as its empty cell (answer 1a);
 *   2. numbers, prints and files it as any issue is (numberPrintAndFile(),
 *      through start_issue() with the term, as the person, which decides who
 *      may issue);
 *   3. replaces the card standing for the child and term, if one was issued
 *      before: one card per child per term (the owner's rule of 3 November
 *      2026, "Yes, it replaces it"). start_issue() refuses a second standing
 *      card (documents_card_standing), so two issuers pressing at once can't
 *      both stand.
 * finish_issue() then marks the child's card issued on its way to the
 * principal (report_card_requests). A family sees a report card after the
 * parent-teacher meeting, in the same tap as the remarks (part c,
 * share_with_families()), so nothing here shows it to them; finish_issue()
 * shows it at once only when the term's cards were already shared in the
 * child's Section, or when it replaces a card the family saw. The answer
 * says which, for the principal's message.
 *
 * Server-only: printing and filing use the secret key (issuing.ts).
 */

import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/database.types";
import { readData } from "@/lib/supabase/read-guard";
import { readCardStates, standingCard, withTyped, type PrintedCard } from "./card-journey";
import { readCardLayout } from "./card-layout";
import { readCardRecords } from "./card-records";
import { fillLayout } from "./fill";
import { stageForLevel } from "./hpc";
import { numberPrintAndFile } from "./issuing";
import { readDocumentLook } from "./look-read";
import { ISSUE_WORDS } from "./words";

type Db = SupabaseClient<Database>;

export type CardIssueInput = { schoolId: string; userId: string; sectionId: string; studentId: string; termId: string; today: string };

export type CardIssueOutcome =
  | {
      ok: true;
      issueId: string;
      number: string;
      replaced: string | null;
      /** Whether the family sees it already; null when that couldn't be read (the card is issued either way). */
      shown: boolean | null;
    }
  | { ok: false; error: string };

export const CARD_ISSUE_WORDS = {
  notThen: "This child wasn't in a class during the term, so there's no card to issue.",
  noStage:
    "Rahat can't tell which stage's report card this class prints, because its Class isn't matched to the usual list of Classes. The admin can match it in School set-up.",
  title: (term: string) => `Report card, ${term}`,
} as const;

export async function issueReportCard(db: Db, input: CardIssueInput, couldntReach: string): Promise<CardIssueOutcome> {
  const { schoolId, studentId, termId } = input;
  const e = ISSUE_WORDS.errors;

  // 1. What the card needs, as the person reads it.
  let look, section, term, states, printed;
  try {
    [look, section, term, states, printed] = await Promise.all([
      readDocumentLook(db, schoolId),
      db.from("sections").select("id, class_levels(standard_level)").eq("school_id", schoolId).eq("id", input.sectionId).maybeSingle(),
      db.from("session_terms").select("id, name").eq("school_id", schoolId).eq("id", termId).maybeSingle(),
      readCardStates(db, schoolId, termId, [studentId]),
      db
        .from("issued_documents")
        .select("id, number, replaces_id")
        .eq("school_id", schoolId)
        .eq("kind", "report_card")
        .eq("student_id", studentId)
        .eq("term_id", termId)
        .not("pdf_file_id", "is", null)
        .order("issued_at", { ascending: false }),
    ]);
  } catch (error) {
    console.error("[documents/card-issue] reading the card failed:", error);
    return { ok: false, error: couldntReach };
  }
  let sectionRow, termRow, cards;
  try {
    sectionRow = readData(section);
    termRow = readData(term);
    cards = (readData(printed) ?? []) as PrintedCard[];
  } catch (error) {
    console.error("[documents/card-issue] reading the card failed:", error);
    return { ok: false, error: couldntReach };
  }
  if (!sectionRow || !termRow) return { ok: false, error: e.cardTerm };

  // The child's records, with the grades of the stage whose card the Section prints, and that card.
  let records, layout;
  try {
    const level = (sectionRow.class_levels as { standard_level: number | null } | null)?.standard_level ?? null;
    [records, layout] = await Promise.all([
      readCardRecords(db, schoolId, { studentId, termId, today: input.today, stage: stageForLevel(level) }),
      readCardLayout(db, schoolId, level),
    ]);
  } catch (error) {
    console.error("[documents/card-issue] reading the card's records or layout failed:", error);
    return { ok: false, error: couldntReach };
  }
  if (!records) return { ok: false, error: CARD_ISSUE_WORDS.notThen };
  if (!look.prefix) return { ok: false, error: e.noPrefix };
  if (!layout) return { ok: false, error: CARD_ISSUE_WORDS.noStage };

  const standing = standingCard(cards);
  const body = fillLayout(layout.body, withTyped(records, states.get(studentId)?.typed ?? {}), { keepOnIssue: true, blankLines: true });

  // 2 and 3. Numbered, printed and filed, in the standing card's place.
  const done = await numberPrintAndFile(
    db,
    {
      schoolId,
      userId: input.userId,
      kind: "report_card",
      title: CARD_ISSUE_WORDS.title(termRow.name),
      studentId,
      layoutId: layout.layoutId,
      sourceDocumentId: null,
      replaces: standing ? { id: standing.id, number: standing.number } : null,
      termId,
      body,
      look,
    },
    couldntReach,
  );
  if (!done.ok) return done;
  const seen = await db.from("issued_documents").select("family_visible_from").eq("school_id", schoolId).eq("id", done.issue.id).maybeSingle();
  if (seen.error) console.error("[documents/card-issue] reading whether the family sees the card failed:", seen.error);
  const shown = seen.error || !seen.data ? null : Boolean(seen.data.family_visible_from);
  return { ok: true, issueId: done.issue.id, number: done.issue.number, replaced: standing?.number ?? null, shown };
}
