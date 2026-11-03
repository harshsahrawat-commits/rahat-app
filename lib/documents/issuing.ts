/**
 * Issue, end to end, on the server (the documents' core, pull request 10,
 * part a; docs/documents-plan.md, decision 8): the principal or the admin
 * issues a Workspace document, and Rahat
 *   1. checks the document, the kind and the child, as the person reads them;
 *   2. makes a check code and numbers and dates the issue with its hash
 *      (start_issue(), as the person, which decides who may issue and writes
 *      the ledger line);
 *   3. prints the PDF once: the newest saved version, the number and date
 *      filled in, the school's letterhead at the top when the document has
 *      none, and the strip with the code and QR along the bottom of every
 *      page (the owner's answer 1a of 3 November 2026);
 *   4. keeps the PDF in the private bucket and files it on the issue
 *      (record_server_file() and finish_issue(), which only the service role
 *      may call): from then on the PDF never changes and the code checks;
 *   5. shows it to the child's family when the issuer left the box ticked
 *      (release_issued_document(), as the person; answer 2b), and always
 *      when it corrects a copy the family already has.
 *
 * A correction names the copy it replaces (part c; the owner's answer of
 * 3 November 2026, "Yes, it replaces it"): start_issue() checks that copy
 * is printed, of the same kind and child, and not replaced yet, and the
 * check page then says "replaced" for it once the new one is printed.
 *
 * The code is never stored, so printing has one more try inside the same
 * request. If both fail, the issue stays numbered but unprinted: it is not
 * valid, the check page knows nothing of it, and the issuer is told to issue
 * again, which takes the next number.
 *
 * Server only: it uses the secret key for steps 4 and the printer.
 */

import { createHash, randomUUID } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createAdminClient } from "@/lib/supabase/admin";
import type { Database } from "@/lib/supabase/database.types";
import { readData } from "@/lib/supabase/read-guard";
import { dayInWords } from "@/lib/school/dates";
import { checkDocumentBody } from "./editor/schema";
import { childRule, issuedBody, ISSUE_KINDS, type IssueKind } from "./issue";
import { hashCheckCode, issueStrip, makeCheckCode, STRIP_MARGIN } from "./issue-print";
import { readDocumentLook } from "./look-read";
import { printablePage } from "./print/page";
import { printPdf } from "./print/pdf";
import { readDocument } from "./reads";
import { cleanFileName, cleanText, TITLE_MAX, WORKSPACE_BUCKET } from "./rules";
import { ISSUE_WORDS } from "./words";

type Db = SupabaseClient<Database>;

export type IssueInput = {
  schoolId: string;
  userId: string;
  documentId: string;
  kind: unknown;
  studentId: string | null;
  title: unknown;
  showFamily: boolean;
  /** The issued copy this one corrects, or null for a separate document. */
  replaces?: string | null;
};

export type IssueOutcome =
  | { ok: true; issueId: string; number: string; issuedOn: string; studentId: string | null; warning: string | null }
  | { ok: false; error: string };

const e = ISSUE_WORDS.errors;

/** Where an issued PDF is kept: the school's issued folder, which only Rahat's server writes. */
export const issuedPath = (schoolId: string, issueId: string) => `${schoolId}/issued/${issueId}.pdf`;

/** The database's refusal of start_issue() in words; `replacing` names the copy a correction replaces. */
function startRefusal(error: { hint?: string | null; code?: string }, replacing: string | null): string | null {
  if (error.hint === "documents_not_issuer" || error.code === "42501") return e.notIssuer;
  if (error.hint === "documents_no_prefix") return e.noPrefix;
  if (error.hint === "documents_kind") return e.kind;
  if (error.hint === "documents_title") return e.title;
  if (error.hint === "documents_card_standing") return e.cardStanding;
  if (error.hint === "report_card_term") return e.cardTerm;
  // Most often a colleague corrected it a moment ago.
  if (error.hint === "documents_issue" && replacing) return e.replaced(replacing);
  return null;
}

/** Whether a document's body has anything on it. */
function hasContent(body: Record<string, unknown>): boolean {
  return Array.isArray(body.content) && body.content.length > 0;
}

/** Prints once, and once more if the first try fails (a cold Chromium can time out). */
async function printTwice(html: string, footer: string): Promise<Uint8Array | null> {
  for (let attempt = 1; attempt <= 2; attempt++) {
    try {
      return await printPdf(html, { footer });
    } catch (error) {
      console.error(`[documents/issue] printing failed (try ${attempt} of 2):`, error);
    }
  }
  return null;
}

export async function issueDocument(db: Db, input: IssueInput, couldntReach: string): Promise<IssueOutcome> {
  const { schoolId, userId, documentId } = input;
  if (!(ISSUE_KINDS as readonly unknown[]).includes(input.kind)) return { ok: false, error: e.kind };
  const kind = input.kind as IssueKind;
  const title = cleanText(input.title, TITLE_MAX);
  if (!title) return { ok: false, error: e.title };

  // 1. The document, the look and the school, as the person reads them.
  let view, look, school;
  try {
    [view, look, school] = await Promise.all([
      readDocument(db, { schoolId, documentId, userId }),
      readDocumentLook(db, schoolId),
      db.from("schools").select("current_session_id").eq("id", schoolId).maybeSingle(),
    ]);
  } catch (error) {
    console.error("[documents/issue] reading the document failed:", error);
    return { ok: false, error: couldntReach };
  }
  if (!view || view.kind !== "document" || view.deletedAt) return { ok: false, error: e.gone };
  if (view.lock && !view.lock.byMe) return { ok: false, error: e.editing(view.lock.name) };
  let sessionId: string | null;
  try {
    sessionId = readData(school)?.current_session_id ?? null;
  } catch (error) {
    console.error("[documents/issue] reading the school failed:", error);
    return { ok: false, error: couldntReach };
  }
  if (!sessionId) return { ok: false, error: e.noSession };
  if (!look.prefix) return { ok: false, error: e.noPrefix };
  const checked = checkDocumentBody(view.body);
  if (!checked.ok || !hasContent(checked.body)) return { ok: false, error: e.empty };

  // The child: the one the document was made for, else the one the issuer chose.
  const studentId = view.studentId ?? input.studentId;
  const rule = childRule(kind);
  if (rule === "required" && !studentId) return { ok: false, error: e.child };
  if (rule === "none" && studentId) return { ok: false, error: e.kind };

  // The school's document it came from, named only while that version is in use and of this kind.
  let layoutId: string | null = null;
  if (view.layoutId) {
    try {
      const layout = readData(await db.from("document_layouts").select("kind, status").eq("id", view.layoutId).maybeSingle());
      if (layout && layout.status === "active" && layout.kind === kind) layoutId = view.layoutId;
    } catch (error) {
      console.error("[documents/issue] reading the school's document failed:", error);
      return { ok: false, error: couldntReach };
    }
  }

  // The copy a correction replaces, as the person reads it: its number for
  // the words, and whether the family has it, so they get the correction too.
  let replacing: { id: string; number: string; shown: boolean } | null = null;
  if (input.replaces) {
    try {
      const old = readData(
        await db
          .from("issued_documents")
          .select("id, number, family_visible_from")
          .eq("school_id", schoolId)
          .eq("id", input.replaces)
          .maybeSingle(),
      );
      if (!old) return { ok: false, error: e.gone };
      replacing = { id: old.id, number: old.number, shown: old.family_visible_from !== null };
    } catch (error) {
      console.error("[documents/issue] reading the copy it replaces failed:", error);
      return { ok: false, error: couldntReach };
    }
  }
  const showFamily = input.showFamily || replacing?.shown === true;

  // 2 to 4. Numbered, printed once and filed.
  const printed = await numberPrintAndFile(
    db,
    {
      schoolId,
      userId,
      kind,
      title,
      studentId,
      layoutId,
      sourceDocumentId: documentId,
      replaces: replacing,
      termId: null,
      body: checked.body,
      look,
    },
    couldntReach,
  );
  if (!printed.ok) return printed;
  const issue = printed.issue;

  // 5. The family, when the box was left ticked.
  let warning: string | null = null;
  if (showFamily && studentId) {
    const { error } = await db.rpc("release_issued_document", { p_issue: issue.id });
    if (error) {
      console.error("[documents/issue] showing it to the family failed:", error);
      warning = e.notShown(issue.number);
    }
  }
  return { ok: true, issueId: issue.id, number: issue.number, issuedOn: issue.issuedOn, studentId, warning };
}

/** A document numbered, printed and filed: its id, number and day of issue (YYYY-MM-DD). */
export type PrintedIssue = { id: string; number: string; issuedOn: string };

export type PrintInput = {
  schoolId: string;
  userId: string;
  /** A Workspace document's kind, or a report card (pull request 11). */
  kind: IssueKind | "report_card";
  title: string;
  studentId: string | null;
  /** The school's document it was made from, while that version is in use. */
  layoutId: string | null;
  /** The Workspace document it was issued from; a report card has none. */
  sourceDocumentId: string | null;
  /** The printed copy it replaces. */
  replaces: { id: string; number: string } | null;
  /** A report card's term (pull request 11). */
  termId: string | null;
  /** The page, filled, with places for the number and date of issue. */
  body: unknown;
  look: Awaited<ReturnType<typeof readDocumentLook>>;
};

/**
 * Issue's steps 2 to 4, shared by a Workspace document and a report card:
 * numbered and dated with the check code's hash (start_issue(), as the
 * person), printed once with the strip, and kept and filed with the secret
 * key (record_server_file(), finish_issue()). From then on the PDF never
 * changes and the code checks.
 */
export async function numberPrintAndFile(
  db: Db,
  input: PrintInput,
  couldntReach: string,
): Promise<{ ok: true; issue: PrintedIssue } | { ok: false; error: string }> {
  const { schoolId, userId, title, look } = input;
  const code = makeCheckCode();
  const { data: started, error: startError } = await db.rpc("start_issue", {
    p_school_id: schoolId,
    p_kind: input.kind,
    p_title: title,
    p_student: input.studentId,
    p_layout: input.layoutId,
    p_source_document: input.sourceDocumentId,
    p_replaces: input.replaces?.id ?? null,
    p_code_hash: hashCheckCode(code),
    ...(input.termId ? { p_term: input.termId } : {}),
  });
  if (startError) {
    const said = startRefusal(startError, input.replaces?.number ?? null);
    if (!said) console.error("[documents/issue] start_issue failed:", startError);
    return { ok: false, error: said ?? couldntReach };
  }
  const issue = (Array.isArray(started) ? started[0] : started) as { id: string; number: string; issued_on: string } | undefined;
  if (!issue) {
    console.error("[documents/issue] start_issue answered nothing");
    return { ok: false, error: couldntReach };
  }
  const issuedOn = dayInWords(issue.issued_on) ?? issue.issued_on;

  // 3. The PDF, printed once.
  let bytes: Uint8Array | null = null;
  try {
    const html = await printablePage({
      title,
      body: issuedBody(input.body, { number: issue.number, date: issuedOn }),
      font: look.font,
      letterhead: look.letterhead,
      strip: STRIP_MARGIN,
    });
    const footer = await issueStrip({ number: issue.number, schoolName: look.schoolName, issuedOn, code, font: look.font });
    bytes = await printTwice(html, footer);
  } catch (error) {
    console.error("[documents/issue] preparing the page failed:", error);
  }
  if (!bytes) return { ok: false, error: e.notPrinted(issue.number) };

  // 4. Kept and filed; from here the PDF never changes.
  try {
    const admin = createAdminClient();
    const path = issuedPath(schoolId, issue.id);
    const stored = await admin.storage.from(WORKSPACE_BUCKET).upload(path, bytes, { contentType: "application/pdf", upsert: false });
    if (stored.error) throw stored.error;
    const fileId = randomUUID();
    const recorded = await admin.rpc("record_server_file", {
      p_school_id: schoolId,
      p_file_id: fileId,
      p_storage_path: path,
      p_content_type: "application/pdf",
      p_size_bytes: bytes.byteLength,
      p_sha256: createHash("sha256").update(bytes).digest("hex"),
      p_original_name: cleanFileName(`${issue.number.replaceAll("/", "-")} ${title}.pdf`),
      p_uploaded_by: userId,
    });
    if (recorded.error) throw recorded.error;
    const finished = await admin.rpc("finish_issue", { p_issue: issue.id, p_file: fileId });
    if (finished.error) throw finished.error;
  } catch (error) {
    console.error("[documents/issue] keeping the PDF failed:", error);
    return { ok: false, error: e.notPrinted(issue.number) };
  }
  return { ok: true, issue: { id: issue.id, number: issue.number, issuedOn: issue.issued_on } };
}
