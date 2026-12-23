/**
 * A family's form signed on paper (should-have a80; Harsh, 22 December 2026,
 * option a; migration 20261223060000): the answers a slip can carry, and
 * which notices offer "Signed on paper" to the signed-in member of staff,
 * and which slips they may mark a mistake.
 * The database decides who may record a family's slip
 * (record_signed_on_paper()); paper_form_families() says, for the notices a
 * page shows, which waiting families' answers this person follows and
 * whether each has signed already (on Rahat, or on paper, with only a file
 * still to come), so the button shows only where pressing it can work, and
 * which families' slip stands on a notice that still takes one, so a slip
 * saved with the wrong answer can be recorded again (record_again, #1779,
 * migration 20261224175500).
 */

import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/database.types";
import type { SignedCopyRow } from "@/lib/parent/documents";
import { everyPage } from "./read-pages";

type PaperRpcRow = Database["public"]["Functions"]["child_forms_signed_on_paper"]["Returns"][number];

/** The answers ticked on a slip, as the database keeps them. */
export const PAPER_ANSWERS = ["consent", "no_consent"] as const;
export type PaperAnswer = (typeof PAPER_ANSWERS)[number];

export const isPaperAnswer = (a: unknown): a is PaperAnswer => a === "consent" || a === "no_consent";

/** A waiting family's form: still to sign (null), or signed already, on Rahat or on paper, with a file still to come. */
export type PaperSigned = "rahat" | "paper" | null;

/**
 * The families whose answer to a notice this person follows, by the child,
 * with whether each signed already: every family still waiting, and, on a
 * notice still open, those done by a slip that stands ("paper"). The
 * waiting list looks up only its own families.
 */
export type PaperFamilies = ReadonlyMap<string, PaperSigned>;

/** For the notices a page shows: the families above, and the children whose slip this person may record again, by notice. */
export type PaperForms = { families: Map<string, PaperFamilies>; again: Map<string, ReadonlySet<string>> };

/**
 * For each of the notices given that carries a form families sign, the
 * families whose answer this person follows, and those whose slip stands on
 * a notice that still takes one (record_again); a notice with none is left
 * out of each. Read a page at a time in a fixed order, so a whole-school
 * notice of a big school is listed whole (read-pages.ts). Given a child, only
 * that child's rows are sent back, so a child's page asks once rather than for
 * every family of a whole-school notice. A failed read throws.
 */
export async function paperFormsOf(db: SupabaseClient<Database>, noticeIds: readonly string[], child?: string): Promise<PaperForms> {
  const families = new Map<string, Map<string, PaperSigned>>();
  const again = new Map<string, Set<string>>();
  if (noticeIds.length === 0) return { families, again };
  const rows = await everyPage((from, to) => {
    const read = db.rpc("paper_form_families", { p_notices: [...noticeIds] });
    return (child ? read.eq("student_id", child) : read).order("notice_id").order("student_id").range(from, to);
  });
  for (const r of rows) {
    const these = families.get(r.notice_id) ?? new Map<string, PaperSigned>();
    these.set(r.student_id, r.signed_on === "rahat" || r.signed_on === "paper" ? r.signed_on : null);
    families.set(r.notice_id, these);
    if (r.record_again === true) again.set(r.notice_id, (again.get(r.notice_id) ?? new Set<string>()).add(r.student_id));
  }
  return { families, again };
}

/** The families of paperFormsOf() alone, for a page that offers only the first slip. */
export async function paperFormFamilies(db: SupabaseClient<Database>, noticeIds: readonly string[]): Promise<Map<string, PaperFamilies>> {
  return (await paperFormsOf(db, noticeIds)).families;
}

/**
 * A child's forms signed on paper (child_forms_signed_on_paper(): for each
 * notice the slip that stands, the newest not marked a mistake, and, for
 * whoever may mark a slip, the older ones it replaced), as rows of "Signed
 * forms": the slip's answer, when the school recorded it, whether a newer
 * slip replaced it, and whether this person may mark it a mistake.
 */
export function toPaperForms(rows: readonly PaperRpcRow[]): SignedCopyRow[] {
  return rows.map((r) => ({
    id: r.paper_id,
    number: r.issue_number,
    title: r.issue_title,
    completedAt: r.recorded_at,
    answers: [r.answer],
    paper: true,
    ...(r.can_mark_mistake ? { canMarkMistake: true as const } : {}),
    ...(r.replaced ? { replaced: true as const } : {}),
  }));
}

/**
 * A child's forms signed on paper as the family's own page shows them: only
 * the slip that stands for each notice, and nothing to mark. A parent who also
 * works at the school and recorded a slip, or is its admin, is sent the older
 * slips too (child_forms_signed_on_paper() gives them to whoever may mark one
 * a mistake), but on the family's side every parent sees the answer that
 * counts, as every other family does.
 */
export function familyPaperForms(rows: readonly PaperRpcRow[]): SignedCopyRow[] {
  return toPaperForms(rows.filter((r) => !r.replaced).map((r) => ({ ...r, can_mark_mistake: false })));
}

/** The forms signed on Rahat and on paper together, newest first. */
export function withPaperForms(signed: readonly SignedCopyRow[], paper: readonly SignedCopyRow[]): SignedCopyRow[] {
  return [...signed, ...paper].sort((a, b) => Date.parse(b.completedAt) - Date.parse(a.completedAt));
}
