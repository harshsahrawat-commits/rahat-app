/**
 * An instruction with a template (the signing tail's S5; docs/documents.md,
 * section 4, "An instruction with a template"): a notice to staff that carries one of
 * the sender's Workspace templates. When it is sent, send_notice_carrying()
 * (migration 20261111060000) copies the template into the Workspace of each
 * member of staff it reached (notice_copies). Each of them writes in their
 * own copy and submits it: Rahat's server prints the copy as a PDF, exactly
 * as Download makes one, and gives it in answer (give_notice_file()), which
 * marks the notice done for them. The sender sees who has submitted, with
 * each file.
 *
 * Here: the templates "Write a notice" offers, the check of what the sender
 * chose, a recipient's own copy and submission, and the sender's list of
 * submissions. Every read is the person's own, so row rules decide:
 * notice_copies and the person's own notice_files rows (given_by), and
 * notice_files_given() for the sender.
 */

import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/database.types";
import { readData } from "@/lib/supabase/read-guard";
import { listWorkspace } from "./reads";

type Db = SupabaseClient<Database>;

/** A template "Write a notice" offers: the person's own, or one shared with them (its owner named). */
export type AttachableTemplate = { id: string; title: string; owner: string | null };

/** The person's Workspace templates that are Rahat documents: their own first, then those shared with them, each newest first. */
export async function readAttachableTemplates(db: Db, w: { schoolId: string; userId: string }): Promise<AttachableTemplate[]> {
  const workspace = await listWorkspace(db, w);
  return [
    ...workspace.mine.filter((d) => d.isTemplate && d.kind === "document").map((d) => ({ id: d.id, title: d.title, owner: null })),
    ...workspace.shared.filter((d) => d.isTemplate && d.kind === "document").map((d) => ({ id: d.id, title: d.title, owner: d.ownerName })),
  ];
}

/** What the sender chose to attach to a notice to staff. */
export type TemplateCarry = { templateId: string };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const STAFF_AUDIENCES = new Set(["staff", "staff_classes", "staff_subject", "staff_department"]);

export type TemplateRefusal = "template" | "toStaff" | "needsDeadline";

/**
 * The template checked before anything is sent: a document id, a notice to
 * staff, and a deadline, since the notice is done only once each person
 * submits their copy and a notice with no deadline asks for no Done.
 */
export function checkTemplateCarry(
  carry: unknown,
  notice: { audience: string; dueOn: string | null },
): { ok: true; carry: TemplateCarry } | { ok: false; refusal: TemplateRefusal } {
  if (!carry || typeof carry !== "object") return { ok: false, refusal: "template" };
  const { templateId } = carry as Record<string, unknown>;
  if (typeof templateId !== "string" || !UUID.test(templateId)) return { ok: false, refusal: "template" };
  if (!STAFF_AUDIENCES.has(notice.audience)) return { ok: false, refusal: "toStaff" };
  if (!notice.dueOn) return { ok: false, refusal: "needsDeadline" };
  return { ok: true, carry: { templateId: templateId.toLowerCase() } };
}

/** A member of staff's own copy of the template a notice carries, and their newest submission of it. */
export type MyCopy = {
  documentId: string;
  /** The template's title, as the copy was named. */
  title: string;
  /** Their newest submission, or null before the first. */
  submitted: { rowId: string; givenAt: string } | null;
};

/** The person's own copy of the notice's template, or null when it carries none for them. */
export async function readMyCopy(db: Db, noticeId: string, userId: string): Promise<MyCopy | null> {
  const [copy, attachment, given] = await Promise.all([
    db.from("notice_copies").select("document_id").eq("notice_id", noticeId).maybeSingle(),
    db.from("notice_attachments").select("template_title").eq("notice_id", noticeId).maybeSingle(),
    db
      .from("notice_files")
      .select("id, given_at")
      .eq("notice_id", noticeId)
      .eq("given_by", userId)
      .not("staff_id", "is", null)
      .order("given_at", { ascending: false })
      .limit(1),
  ]);
  const row = readData(copy);
  if (!row) return null;
  const title = readData(attachment)?.template_title ?? "";
  const newest = (readData(given) ?? [])[0];
  return { documentId: row.document_id, title, submitted: newest ? { rowId: newest.id, givenAt: newest.given_at } : null };
}

/** One member of staff's newest submission, as the notice's sender sees it. */
export type Submission = { rowId: string; staffId: string; name: string | null; fileName: string; givenAt: string };

/**
 * The submissions on the sender's notice, newest first, one per person (the
 * newest counts, as give_notice_file() keeps them). notice_files_given()
 * answers the sender only for staff's files.
 */
export async function readSubmissions(db: Db, noticeId: string): Promise<Submission[]> {
  const rows = readData(await db.rpc("notice_files_given", { p_notice: noticeId })) ?? [];
  const newest = new Map<string, Submission>();
  for (const r of rows) {
    if (!r.staff_id) continue;
    const seen = newest.get(r.staff_id);
    if (seen && seen.givenAt >= r.given_at) continue;
    newest.set(r.staff_id, { rowId: r.file_row_id, staffId: r.staff_id, name: r.name, fileName: r.original_name, givenAt: r.given_at });
  }
  return [...newest.values()].sort((a, b) => b.givenAt.localeCompare(a.givenAt));
}

/** The template the sender's notice carries and who has submitted their copy; null for a notice that carries none. */
export type NoticeTemplate = { title: string; submissions: Submission[] };

export async function readNoticeTemplate(db: Db, noticeId: string): Promise<NoticeTemplate | null> {
  const attachment = readData(await db.from("notice_attachments").select("template_title").eq("notice_id", noticeId).maybeSingle());
  if (!attachment?.template_title) return null;
  return { title: attachment.template_title, submissions: await readSubmissions(db, noticeId) };
}

/** Where a submission's PDF is kept: a folder only Rahat's server writes, never the uploads the clock erases. */
export const submissionPath = (schoolId: string, noticeId: string, name: string) => `${schoolId}/notices/${noticeId}/${name}.pdf`;
