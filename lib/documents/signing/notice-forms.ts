/**
 * A form a notice to families carries, for the staff who send it (the
 * signing tail's S4c; docs/documents.md, section 4, "A form families
 * sign"): which issued documents "Write a notice" offers to
 * attach, the check of what the sender chose, and, on the notice's page, how
 * the families' signatures stand.
 *
 * Offered: the school's own documents, those naming no child and no member
 * of staff (a trip consent for Class 4, a circular; never a relieving
 * letter, 20261203090000), printed and not replaced by a printed
 * correction, newest first. A document about one child is that child's
 * family's and stays on the child's page. send_notice_carrying() (migration
 * 20261111060000) checks the same again and refuses anything else, so the
 * list is a convenience, never the rule.
 *
 * The consents: the notice's attachment, its families' signed copies and
 * each signature's answer are read with the sender's own client, so row
 * rules decide (signed_copy_readable(): the notice's sender, the admin, whoever
 * may read the child or issued the form); the children's names too, which
 * every member of staff finds (students_select_staff, migration
 * 20261003230000).
 */

import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/database.types";
import { readData } from "@/lib/supabase/read-guard";
import { everyPage, inPieces } from "./read-pages";

type Db = SupabaseClient<Database>;

/** An issued document "Write a notice" offers to attach. */
export type AttachableForm = { id: string; number: string; title: string; issuedOn: string };

/** How many the list offers: the newest, which is what a sender attaches. */
export const ATTACHABLE_LIMIT = 60;

/**
 * The columns an issued document a notice may carry leaves empty: it is about
 * no child and no member of staff (never a relieving letter, which
 * notice_attachments_not_staff() refuses, migration 20261203090000). The
 * tenant-isolation suite compares this list with what send_notice_carrying()
 * accepts on a real database.
 */
export const ABOUT_NOBODY = ["student_id", "staff_id"] as const;

/** The school's own printed documents that no printed correction replaced, newest first. */
export async function readAttachableForms(db: Db, schoolId: string): Promise<AttachableForm[]> {
  const rows =
    readData(
      await db
        .from("issued_documents")
        .select("id, number, title, issued_on")
        .eq("school_id", schoolId)
        // About nobody: neither a child nor a member of staff (ABOUT_NOBODY).
        .is(ABOUT_NOBODY[0], null)
        .is(ABOUT_NOBODY[1], null)
        .not("pdf_file_id", "is", null)
        .order("issued_at", { ascending: false })
        .order("number", { ascending: false })
        .limit(ATTACHABLE_LIMIT),
    ) ?? [];
  if (rows.length === 0) return [];
  const replaced = new Set(
    (
      readData(
        await db
          .from("issued_documents")
          .select("replaces_id")
          .eq("school_id", schoolId)
          .in(
            "replaces_id",
            rows.map((r) => r.id),
          )
          .not("pdf_file_id", "is", null),
      ) ?? []
    ).map((r) => r.replaces_id),
  );
  return rows.filter((r) => !replaced.has(r.id)).map((r) => ({ id: r.id, number: r.number, title: r.title, issuedOn: r.issued_on }));
}

/** What the sender chose to attach: the document, and whether each family signs it once, twice, or only reads it. */
/**
 * What a notice to families carries: an issued document, with whether each
 * family signs it once, twice or only reads it; the file each family is asked
 * to upload (S6); or both.
 */
export type NoticeCarry = { issueId: string | null; familiesSign: 1 | 2 | null; asksFile?: string | null };

/** The longest description of the file families are asked for, as send_notice_carrying() allows. */
export const ASKS_FILE_MAX = 120;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const FAMILY_AUDIENCES = new Set(["school", "classes", "section", "group", "student_group", "child"]);

export type CarryRefusal = "form" | "needsDeadline" | "toFamilies" | "file" | "fileNeedsDeadline" | "fileToFamilies";

/**
 * What the notice carries, checked before anything is sent, so a refusal
 * arrives beside its field: a document id or none, one or two signatures or
 * none (only with a document), a file named in up to 120 characters or none,
 * at least one of the two, a notice to families, and a deadline when families
 * sign or upload.
 */
export function checkCarry(carry: unknown, notice: { audience: string; dueOn: string | null }): { ok: true; carry: NoticeCarry } | { ok: false; refusal: CarryRefusal } {
  if (!carry || typeof carry !== "object") return { ok: false, refusal: "form" };
  const { issueId, familiesSign, asksFile } = carry as Record<string, unknown>;
  if (issueId !== null && issueId !== undefined && (typeof issueId !== "string" || !UUID.test(issueId))) return { ok: false, refusal: "form" };
  const issue = typeof issueId === "string" ? issueId.toLowerCase() : null;
  if (familiesSign !== null && familiesSign !== undefined && familiesSign !== 1 && familiesSign !== 2) return { ok: false, refusal: "form" };
  const signs = familiesSign === 1 || familiesSign === 2 ? familiesSign : null;
  if (signs !== null && issue === null) return { ok: false, refusal: "form" };
  if (asksFile !== null && asksFile !== undefined && typeof asksFile !== "string") return { ok: false, refusal: "file" };
  const ask = typeof asksFile === "string" ? asksFile.replace(/\s+/g, " ").trim() : "";
  if (ask.length > ASKS_FILE_MAX) return { ok: false, refusal: "file" };
  if (issue === null && ask === "") return { ok: false, refusal: "form" };
  if (!FAMILY_AUDIENCES.has(notice.audience)) return { ok: false, refusal: issue === null ? "fileToFamilies" : "toFamilies" };
  if (signs !== null && !notice.dueOn) return { ok: false, refusal: "needsDeadline" };
  if (ask !== "" && !notice.dueOn) return { ok: false, refusal: "fileNeedsDeadline" };
  return { ok: true, carry: { issueId: issue, familiesSign: signs, asksFile: ask === "" ? null : ask } };
}

/** One family's signed copy, as the notice's sender sees it. */
export type FamilyConsent = {
  copyId: string;
  studentId: string;
  /** The child's name; null when Rahat couldn't name them. */
  name: string | null;
  needed: 1 | 2;
  /** Each signature's answer, in order: "consent" or "no_consent". */
  answers: string[];
  /** When the copy was finished, or null while a signature is still to give (or the last step failed). */
  completedAt: string | null;
  /**
   * Set when the family's slip signed in ink was recorded instead
   * (forms_signed_on_paper, 20261223060000): the record's id, its photo's
   * address; copyId is then the same id, answers the one answer ticked on
   * paper and completedAt when it was recorded.
   */
  paperId?: string;
};

/** The form a notice carries and how its families' signatures stand; null for a notice that carries none. */
export type NoticeConsents = {
  issue: { id: string; number: string; title: string } | null;
  /** Null when the families only read it. */
  familiesSign: 1 | 2 | null;
  copies: FamilyConsent[];
};

/** The tallies the sender's panel leads with: finished copies, by their answers. */
export function consentTally(copies: readonly FamilyConsent[]): { signed: number; consent: number; noConsent: number; mixed: number; started: number } {
  let consent = 0;
  let noConsent = 0;
  let mixed = 0;
  let started = 0;
  for (const c of copies) {
    if (!c.completedAt) {
      // Begun: one signature of two in. A copy whose signatures are all in but not yet finished counts in neither.
      if (c.answers.length < c.needed) started += 1;
      continue;
    }
    const yes = c.answers.filter((a) => a === "consent").length;
    if (yes === c.answers.length) consent += 1;
    else if (yes === 0) noConsent += 1;
    else mixed += 1;
  }
  return { signed: consent + noConsent + mixed, consent, noConsent, mixed, started };
}

/** An ISO time to the microsecond, as Postgres keeps it, so two slips less than a millisecond apart order as the database orders them. */
function micros(iso: string): number {
  const fraction = /\.(\d+)/.exec(iso)?.[1] ?? "";
  return Date.parse(iso) * 1000 + Number(`${fraction}000000`.slice(3, 6));
}

/** A slip signed in ink as the notice's page reads it (forms_signed_on_paper). */
export type SlipRow = { id: string; student_id: string; answer: string; recorded_at: string; mistake_marked_at: string | null };

/**
 * Each child's slip that counts on a notice, as child_forms_signed_on_paper()
 * picks it (migration 20261223060000): never one marked a mistake (recorded
 * beside the wrong child), and of the rest the newest, the lower id first
 * when two were recorded at the same moment. A family whose every slip was
 * a mistake has none, and waits again.
 */
export function standingSlips<T extends SlipRow>(rows: readonly T[]): Map<string, T> {
  const out = new Map<string, T>();
  for (const p of rows) {
    if (p.mistake_marked_at != null) continue;
    const had = out.get(p.student_id);
    const at = micros(p.recorded_at);
    const hadAt = had ? micros(had.recorded_at) : Number.NEGATIVE_INFINITY;
    if (!had || at > hadAt || (at === hadAt && p.id < had.id)) out.set(p.student_id, p);
  }
  return out;
}

/**
 * The notice's form, its families' signed copies and the slips signed in ink
 * recorded on it (each family's newest, in place of a copy it had begun), as
 * the person may read them; `names` names the children those rows showed (Rahat's own key, passed
 * in so this stays testable). A notice carrying nothing answers null.
 */
export async function readNoticeConsents(
  db: Db,
  noticeId: string,
  names: (studentIds: string[]) => Promise<Map<string, string>>,
): Promise<NoticeConsents | null> {
  const attachment = readData(await db.from("notice_attachments").select("issue_id, families_sign").eq("notice_id", noticeId).maybeSingle());
  if (!attachment?.issue_id) return null;
  const familiesSign: 1 | 2 | null = attachment.families_sign === 1 || attachment.families_sign === 2 ? attachment.families_sign : null;
  // A whole-school notice of a big school has thousands of copies and slips:
  // each list is read a page at a time and named in pieces (read-pages.ts).
  const [issue, copies, papers] = await Promise.all([
    db.from("issued_documents").select("id, number, title").eq("id", attachment.issue_id).maybeSingle(),
    everyPage((from, to) =>
      db
        .from("signed_copies")
        .select("id, student_id, signatures_needed, completed_at, started_at")
        .eq("notice_id", noticeId)
        .order("started_at", { ascending: true })
        .order("id", { ascending: true })
        .range(from, to),
    ),
    // The slips signed in ink recorded on this notice; each family's standing one counts (standingSlips()).
    familiesSign
      ? everyPage((from, to) =>
          db
            .from("forms_signed_on_paper")
            .select("id, student_id, answer, recorded_at, mistake_marked_at")
            .eq("notice_id", noticeId)
            .order("recorded_at", { ascending: true })
            .order("id", { ascending: true })
            .range(from, to),
        )
      : Promise.resolve([]),
  ]);
  const issueRow = readData(issue);
  const paperOf = standingSlips(papers);
  // A family recorded on paper is answered by its slip: a copy it had begun on Rahat no longer counts.
  const copyRows = copies.filter((c) => !paperOf.has(c.student_id));
  const base = { issue: issueRow ? { id: issueRow.id, number: issueRow.number, title: issueRow.title } : null, familiesSign };
  if (copyRows.length === 0 && paperOf.size === 0) return { ...base, copies: [] };

  const [signatures, namePieces] = await Promise.all([
    Promise.all(
      inPieces(copyRows.map((c) => c.id)).map((ids) =>
        everyPage((from, to) =>
          db
            .from("document_signatures")
            .select("id, copy_id, copy_slot, answer")
            .in("copy_id", ids)
            .order("copy_id", { ascending: true })
            .order("copy_slot", { ascending: true })
            .order("id", { ascending: true })
            .range(from, to),
        ),
      ),
    ),
    Promise.all(inPieces([...new Set([...copyRows.map((c) => c.student_id), ...paperOf.keys()])]).map(names)),
  ]);
  const named = new Map(namePieces.flatMap((m) => [...m]));
  const answersOf = new Map<string, string[]>();
  for (const s of signatures.flat()) {
    if (!s.copy_id || !s.answer) continue;
    answersOf.set(s.copy_id, [...(answersOf.get(s.copy_id) ?? []), s.answer]);
  }
  const listed = copyRows.map(
    (c): FamilyConsent => ({
      copyId: c.id,
      studentId: c.student_id,
      name: named.get(c.student_id) ?? null,
      needed: c.signatures_needed === 2 ? 2 : 1,
      answers: answersOf.get(c.id) ?? [],
      completedAt: c.completed_at,
    }),
  );
  for (const [studentId, p] of paperOf) {
    listed.push({ copyId: p.id, paperId: p.id, studentId, name: named.get(studentId) ?? null, needed: 1, answers: [p.answer], completedAt: p.recorded_at });
  }
  // Finished ones first, newest first; then those still waiting, by name.
  listed.sort((a, b) => {
    if (a.completedAt && b.completedAt) return b.completedAt.localeCompare(a.completedAt);
    if (a.completedAt || b.completedAt) return a.completedAt ? -1 : 1;
    return (a.name ?? "").localeCompare(b.name ?? "");
  });
  return { ...base, copies: listed };
}
