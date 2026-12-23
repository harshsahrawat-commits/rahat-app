/**
 * A family's form signed on paper (should-have a80; Harsh, 22 December 2026,
 * option a; migration 20261223060000): the answers a slip can carry, and
 * which notices offer "Signed on paper" to the signed-in member of staff,
 * and which slips they may mark a mistake.
 * The database decides who may record a family's slip
 * (record_signed_on_paper()); paper_form_families() says, for the notices a
 * page shows, which waiting families' answers this person follows and
 * whether each has signed already (on Rahat, or on paper, with only a file
 * still to come), so the button shows only where pressing it can work.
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

/** A notice's waiting families whose slip this person may record, by the child, with whether each signed already. */
export type PaperFamilies = ReadonlyMap<string, PaperSigned>;

/**
 * For each of the notices given that carries a form families sign, the
 * waiting families whose answer this person follows; a notice with none is
 * left out. Read a page at a time in a fixed order, so a whole-school notice
 * of a big school is listed whole (read-pages.ts). A failed read throws.
 */
export async function paperFormFamilies(db: SupabaseClient<Database>, noticeIds: readonly string[]): Promise<Map<string, PaperFamilies>> {
  const byNotice = new Map<string, Map<string, PaperSigned>>();
  if (noticeIds.length === 0) return byNotice;
  const rows = await everyPage((from, to) =>
    db.rpc("paper_form_families", { p_notices: [...noticeIds] }).order("notice_id").order("student_id").range(from, to),
  );
  for (const r of rows) {
    const families = byNotice.get(r.notice_id) ?? new Map<string, PaperSigned>();
    families.set(r.student_id, r.signed_on === "rahat" || r.signed_on === "paper" ? r.signed_on : null);
    byNotice.set(r.notice_id, families);
  }
  return byNotice;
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
