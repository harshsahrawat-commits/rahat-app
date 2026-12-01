/**
 * Signing, as "Waiting for you" reads it (the signing tail's S2b;
 * lib/waiting/signing-items.ts): each signing whose turn is the signed-in
 * person's, and each of their own that everyone has signed, waiting for their
 * tap. Cached per request, so the layout and the home page share one read.
 *
 * The person's own read: signings_waiting_for_me() answers only for them
 * (migration 20261111060000). A failed read throws, as every page read does
 * (readData).
 */

import { cache } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { staffForPage } from "@/lib/school/staff-actor";
import type { Database } from "@/lib/supabase/database.types";
import { readData } from "@/lib/supabase/read-guard";
import type { SigningToDo } from "@/lib/waiting/signing-items";

/** Who sent it, when the person's name is gone from the staff list. */
const SOMEONE = "A colleague";

export const signingsWaitingForMe = cache(async (slug: string): Promise<SigningToDo[]> => {
  const actor = await staffForPage(slug);
  if (!actor) return [];
  const [waiting, passed] = await Promise.all([
    actor.supabase.rpc("signings_waiting_for_me", { p_school_id: actor.schoolId }).then((r) => readData(r) ?? []),
    // On the person's own signings, a place a leaver held that her post's next holder now signs (L7a). Read apart
    // because the app before L7a showed every row of signings_waiting_for_me() that is not "complete" as "Sign".
    actor.supabase.rpc("signings_passed_for_me", { p_school_id: actor.schoolId }).then((r) => readData(r) ?? []),
  ]);
  return signingToDos(waiting, passed);
});

type SigningRow = Database["public"]["Functions"]["signings_waiting_for_me"]["Returns"][number];

/**
 * The person's signing items, oldest first: each row of
 * signings_waiting_for_me() is theirs to sign or to complete, and each row of
 * signings_passed_for_me() tells them a place on their own signing passed.
 */
export function signingToDos(waiting: readonly SigningRow[], passed: readonly SigningRow[]): SigningToDo[] {
  const item = (r: SigningRow, waitingFor: SigningToDo["waitingFor"]): SigningToDo => ({
    signingId: r.signing_id,
    title: r.title,
    waitingFor,
    role: r.role_label,
    sentByName: r.sent_by_name || SOMEONE,
    sentAt: r.sent_at,
  });
  // An issuer who holds the leaver's place themselves signs it: the Sign item says all.
  const toSign = new Set(waiting.filter((r) => r.waiting_for !== "complete").map((r) => r.signing_id));
  return [
    ...waiting.map((r) => item(r, r.waiting_for === "complete" ? "complete" : "sign")),
    ...passed.filter((r) => !toSign.has(r.signing_id)).map((r) => item(r, "passed")),
  ].sort((a, b) =>
    a.sentAt.localeCompare(b.sentAt),
  );
}

/**
 * Of these Workspace documents, the ones whose issue is collecting
 * signatures now. A document sent to be issued and then sent for signing
 * stays "sent to be issued" until the signing completes and files the PDF
 * (finish_issue()), so the issuer's list leaves it out meanwhile: the signing
 * is its item then.
 */
export async function documentsBeingSigned(db: SupabaseClient<Database>, schoolId: string, documentIds: readonly string[]): Promise<Set<string>> {
  if (documentIds.length === 0) return new Set();
  const issues =
    readData(
      await db
        .from("issued_documents")
        .select("id, source_document_id")
        .eq("school_id", schoolId)
        .in("source_document_id", [...documentIds])
        .is("pdf_file_id", null),
    ) ?? [];
  if (issues.length === 0) return new Set();
  const open =
    readData(
      await db
        .from("document_signings")
        .select("issue_id")
        .eq("school_id", schoolId)
        .in("issue_id", issues.map((i) => i.id))
        .is("completed_at", null)
        .is("withdrawn_at", null),
    ) ?? [];
  const signing = new Set(open.map((g) => g.issue_id));
  return new Set(issues.filter((i) => signing.has(i.id) && i.source_document_id).map((i) => i.source_document_id as string));
}
