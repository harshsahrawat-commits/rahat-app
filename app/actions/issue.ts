"use server";

/**
 * Issue, from a Workspace document's page (the documents' core, pull request
 * 10, part a; docs/documents-plan.md, decision 8; the owner's answers 1a and
 * 2b of 3 November 2026): the principal or the school's admin issues the
 * document, and may show an issued document about a child to the family
 * afterwards if it was not shown as it was issued.
 *
 * The database decides who may issue (documents_may_issue(), inside
 * start_issue() and release_issued_document()); the checks here come first
 * only so a refusal arrives in plain words (lib/documents/words.ts,
 * ISSUE_WORDS). The work itself is lib/documents/issuing.ts.
 *
 * The school comes from the address (#34).
 */

import { revalidatePath } from "next/cache";
import { todayInIndia } from "@/lib/attendance/register";
import { issueDocument } from "@/lib/documents/issuing";
import { DOCUMENTS_WORDS, ISSUE_WORDS } from "@/lib/documents/words";
import { emailLetterNote } from "@/lib/leaving/after-days";
import { isUuid } from "@/lib/school/sessions";
import { staffForAction } from "@/lib/school/staff-actor";

type Failure = { ok: false; error: string };

const words = DOCUMENTS_WORDS;

async function gate(slug: string) {
  const result = await staffForAction(slug);
  if (result.ok) return result;
  return {
    ok: false as const,
    error: result.refusal === "sign_in" ? words.signIn : result.refusal === "not_staff" ? words.refusals.not_staff : words.refusals.try_again,
  };
}

/** The document's page, refreshed after an issue so it lists it. */
function refreshDocument(slug: string, documentId: string) {
  revalidatePath(`/${slug}/workspace/${documentId}`);
}

export async function issueWorkspaceDocument(
  slug: string,
  input: { documentId: string; kind: string; studentId?: string | null; title: string; showFamily: boolean; replaces?: string | null },
): Promise<{ ok: true; number: string; issuedOn: string; warning: string | null; emailNote?: string } | Failure> {
  if (!isUuid(input?.documentId)) return { ok: false, error: ISSUE_WORDS.errors.gone };
  const studentId = input.studentId ? String(input.studentId).toLowerCase() : null;
  if (studentId !== null && !isUuid(studentId)) return { ok: false, error: ISSUE_WORDS.errors.child };
  // The issued copy a correction replaces (part c).
  const replaces = input.replaces ? String(input.replaces).toLowerCase() : null;
  if (replaces !== null && !isUuid(replaces)) return { ok: false, error: ISSUE_WORDS.errors.gone };
  const g = await gate(slug);
  if (!g.ok) return g;
  const {
    data: { user },
  } = await g.actor.supabase.auth.getUser();
  if (!user) return { ok: false, error: words.signIn };
  const documentId = input.documentId.toLowerCase();
  const done = await issueDocument(
    g.actor.supabase,
    {
      schoolId: g.actor.schoolId,
      userId: user.id,
      documentId,
      kind: input.kind,
      studentId,
      title: input.title,
      showFamily: input.showFamily === true,
      replaces,
    },
    words.refusals.try_again,
  );
  if (!done.ok) return done;
  refreshDocument(slug, documentId);
  // The child's page lists it, and the copy it replaces there now reads "Replaced by".
  if (done.studentId) revalidatePath(`/${slug}/students/${done.studentId}`);
  // A relieving letter issued after its person's days in Rahat are over goes to them by email (L13).
  const emailNote =
    input.kind === "letter" && !done.studentId ? await emailLetterNote(g.actor.supabase, { schoolId: g.actor.schoolId, issueId: done.issueId, today: todayInIndia() }) : null;
  return { ok: true, number: done.number, issuedOn: done.issuedOn, warning: done.warning, ...(emailNote ? { emailNote } : {}) };
}

/**
 * "Show it to the family", for a printed document about a child that was not
 * shown as it was issued: from the document's page or the child's (pull
 * request 10, part c), and both are refreshed.
 */
export async function showIssuedDocumentToFamily(
  slug: string,
  input: { issueId: string; documentId?: string | null; studentId?: string | null },
): Promise<{ ok: true } | Failure> {
  const documentId = input?.documentId ?? null;
  const studentId = input?.studentId ?? null;
  if (!isUuid(input?.issueId) || (documentId !== null && !isUuid(documentId)) || (studentId !== null && !isUuid(studentId))) {
    return { ok: false, error: ISSUE_WORDS.errors.gone };
  }
  const refresh = () => {
    if (documentId) refreshDocument(slug, documentId.toLowerCase());
    if (studentId) revalidatePath(`/${slug}/students/${studentId.toLowerCase()}`);
  };
  const g = await gate(slug);
  if (!g.ok) return g;
  const {
    data: { user },
  } = await g.actor.supabase.auth.getUser();
  if (!user) return { ok: false, error: words.signIn };
  const { error } = await g.actor.supabase.rpc("release_issued_document", { p_issue: input.issueId.toLowerCase() });
  if (error) {
    if (error.hint === "documents_not_issuer" || error.code === "42501") return { ok: false, error: ISSUE_WORDS.errors.notIssuer };
    if (error.hint === "documents_issue") {
      // Shown already by a colleague a moment ago, most likely: the refreshed page says so.
      refresh();
      return { ok: false, error: ISSUE_WORDS.errors.cantShow };
    }
    console.error("[documents/issue] showing it to the family failed:", error);
    return { ok: false, error: words.refusals.try_again };
  }
  refresh();
  return { ok: true };
}
