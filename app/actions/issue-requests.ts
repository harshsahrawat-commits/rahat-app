"use server";

/**
 * "Send to be issued", from a Workspace document's page (the documents' core,
 * pull request 10, part b): a member of staff who may not issue sends the
 * document to the principal and the school's admin; the sender, or the
 * document's owner, takes it back while it waits; whoever may issue it sends
 * it back with a note. Issuing it is Issue (./issue.ts), which closes the
 * request once the PDF is filed (finish_issue()).
 *
 * The database decides who may (migration 20261103140000); the checks here
 * come first only so a refusal arrives in plain words (lib/documents/words.ts,
 * REQUEST_WORDS). The work itself is lib/documents/requests.ts.
 *
 * The school comes from the address (#34).
 */

import { revalidatePath } from "next/cache";
import { sendBack, sendToBeIssued, takeBack } from "@/lib/documents/requests";
import { DOCUMENTS_WORDS, ISSUE_WORDS } from "@/lib/documents/words";
import { isUuid } from "@/lib/school/sessions";
import { staffForAction } from "@/lib/school/staff-actor";

type Answer = { ok: true } | { ok: false; error: string };

const words = DOCUMENTS_WORDS;

/** The member of staff, signed in, at the school in the address; or the reason in words. */
async function signedIn(slug: string) {
  const result = await staffForAction(slug);
  if (!result.ok) {
    return {
      ok: false as const,
      error: result.refusal === "sign_in" ? words.signIn : result.refusal === "not_staff" ? words.refusals.not_staff : words.refusals.try_again,
    };
  }
  const {
    data: { user },
  } = await result.actor.supabase.auth.getUser();
  if (!user) return { ok: false as const, error: words.signIn };
  return { ok: true as const, actor: result.actor };
}

/** The document's page and the school's pages (home and the bell's list), refreshed after a change. */
function refresh(slug: string, documentId: string) {
  revalidatePath(`/${slug}/workspace/${documentId}`);
  revalidatePath(`/${slug}`, "layout");
}

export async function sendDocumentToBeIssued(
  slug: string,
  input: { documentId: string; kind: string; studentId?: string | null; title: string; note?: string | null },
): Promise<Answer> {
  if (!isUuid(input?.documentId)) return { ok: false, error: ISSUE_WORDS.errors.gone };
  const studentId = input.studentId ? String(input.studentId).toLowerCase() : null;
  if (studentId !== null && !isUuid(studentId)) return { ok: false, error: ISSUE_WORDS.errors.child };
  const g = await signedIn(slug);
  if (!g.ok) return g;
  const documentId = input.documentId.toLowerCase();
  const done = await sendToBeIssued(g.actor.supabase, {
    documentId,
    kind: input.kind,
    studentId,
    title: input.title,
    note: input.note ?? null,
  });
  if (done.ok) refresh(slug, documentId);
  return done;
}

export async function takeBackIssueRequest(slug: string, input: { requestId: string; documentId: string }): Promise<Answer> {
  if (!isUuid(input?.requestId) || !isUuid(input?.documentId)) return { ok: false, error: ISSUE_WORDS.errors.gone };
  const g = await signedIn(slug);
  if (!g.ok) return g;
  const documentId = input.documentId.toLowerCase();
  const done = await takeBack(g.actor.supabase, input.requestId.toLowerCase());
  // Refreshed either way: a refusal most often means it was issued or sent back a moment ago.
  refresh(slug, documentId);
  return done;
}

export async function sendBackIssueRequest(
  slug: string,
  input: { requestId: string; documentId: string; reply: string },
): Promise<Answer> {
  if (!isUuid(input?.requestId) || !isUuid(input?.documentId)) return { ok: false, error: ISSUE_WORDS.errors.gone };
  const g = await signedIn(slug);
  if (!g.ok) return g;
  const documentId = input.documentId.toLowerCase();
  const done = await sendBack(g.actor.supabase, { requestId: input.requestId.toLowerCase(), reply: input.reply });
  refresh(slug, documentId);
  return done;
}
