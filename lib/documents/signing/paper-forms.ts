/**
 * A family's form signed on paper (should-have a80; Harsh, 22 December 2026,
 * option a; migration 20261223060000): the answers a slip can carry, and
 * which notices offer "Signed on paper" to the signed-in member of staff.
 * The database decides who may record a family's slip
 * (record_signed_on_paper()); paper_form_notices() says which of the notices
 * a page shows carry a form families sign and reached a family whose answer
 * this person follows, so the button shows only where pressing it can work.
 */

import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/database.types";
import { readData } from "@/lib/supabase/read-guard";
import type { SignedCopyRow } from "@/lib/parent/documents";

type PaperRpcRow = Database["public"]["Functions"]["child_forms_signed_on_paper"]["Returns"][number];

/** The answers ticked on a slip, as the database keeps them. */
export const PAPER_ANSWERS = ["consent", "no_consent"] as const;
export type PaperAnswer = (typeof PAPER_ANSWERS)[number];

export const isPaperAnswer = (a: unknown): a is PaperAnswer => a === "consent" || a === "no_consent";

/** Of the notices given, those where this person may record a family's slip; a failed read throws. */
export async function paperFormNotices(db: SupabaseClient<Database>, noticeIds: readonly string[]): Promise<Set<string>> {
  if (noticeIds.length === 0) return new Set();
  return new Set(readData(await db.rpc("paper_form_notices", { p_notices: [...noticeIds] })) ?? []);
}

/**
 * A child's forms signed on paper (child_forms_signed_on_paper(), the newest
 * for each notice), as rows of "Signed forms": the slip's answer, and when
 * the school recorded it.
 */
export function toPaperForms(rows: readonly PaperRpcRow[]): SignedCopyRow[] {
  return rows.map((r) => ({ id: r.paper_id, number: r.issue_number, title: r.issue_title, completedAt: r.recorded_at, answers: [r.answer], paper: true }));
}

/** The forms signed on Rahat and on paper together, newest first. */
export function withPaperForms(signed: readonly SignedCopyRow[], paper: readonly SignedCopyRow[]): SignedCopyRow[] {
  return [...signed, ...paper].sort((a, b) => Date.parse(b.completedAt) - Date.parse(a.completedAt));
}
