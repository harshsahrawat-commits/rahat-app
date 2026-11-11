/**
 * The documents sent to be issued, as "Waiting for you" and "For your
 * information" read them (the documents' core, pull request 10, part b;
 * lib/waiting/issue-request-items.ts): the ones waiting for the signed-in
 * person to issue, and what became of the ones they sent in the last 30 days.
 * Cached per request, so the layout and the home page share one set of reads.
 *
 * Both are the person's own reads. issue_requests_waiting() answers only the
 * requests the person may issue (documents_may_issue()); the row rule on
 * document_issue_requests shows each sender their own. A failed read throws,
 * as every page read does (readData).
 */

import { cache } from "react";
import { addDays, todayInIndia } from "@/lib/attendance/register";
import { namesFor } from "@/lib/documents/reads";
import { staffForPage } from "@/lib/school/staff-actor";
import { readData } from "@/lib/supabase/read-guard";
import { INFO_DAYS } from "@/lib/waiting/information";
import type { MyRequest, RequestToIssue } from "@/lib/waiting/issue-request-items";
import { documentsBeingSigned } from "./signing-reads";

/** Who sent or answered, when the person's name is gone from the staff list. */
const SOMEONE = "A colleague";

/** The requests waiting for the person at the school in the address to issue, the oldest first. */
export const requestsToIssue = cache(async (slug: string): Promise<RequestToIssue[]> => {
  const actor = await staffForPage(slug);
  if (!actor) return [];
  const waiting = readData(await actor.supabase.rpc("issue_requests_waiting", { p_school_id: actor.schoolId })) ?? [];
  if (waiting.length === 0) return [];
  // One the issuer sent for signing waits as its signing until that completes.
  const signing = await documentsBeingSigned(actor.supabase, actor.schoolId, waiting.map((r) => r.document_id));
  const rows = waiting.filter((r) => !signing.has(r.document_id));
  if (rows.length === 0) return [];
  const names = await namesFor(actor.supabase, actor.schoolId, rows.map((r) => r.sent_by));
  return rows.map((r) => ({
    id: r.id,
    documentId: r.document_id,
    title: r.title,
    note: r.note,
    sentByName: (r.sent_by && names.get(r.sent_by)) || SOMEONE,
    sentAt: r.sent_at,
  }));
});

/**
 * The requests the person sent that are still open or closed in the last 30
 * days, with the document's standing and the issue's number where the person
 * may read them (row-level security leaves either out otherwise).
 */
export const myIssueRequests = cache(async (slug: string): Promise<MyRequest[]> => {
  const actor = await staffForPage(slug);
  if (!actor) return [];
  const {
    data: { user },
  } = await actor.supabase.auth.getUser();
  if (!user) return [];
  const since = `${addDays(todayInIndia(), -(INFO_DAYS + 1))}T00:00:00+05:30`;
  const rows =
    readData(
      await actor.supabase
        .from("document_issue_requests")
        .select(
          "id, document_id, title, sent_at, closed_at, closed_by, outcome, reply, workspace_documents(deleted_at), issued_documents(number)",
        )
        .eq("school_id", actor.schoolId)
        .eq("sent_by", user.id)
        .or(`closed_at.is.null,closed_at.gte.${since}`),
    ) ?? [];
  if (rows.length === 0) return [];
  const names = await namesFor(actor.supabase, actor.schoolId, rows.map((r) => r.closed_by));
  return rows.map((r) => ({
    id: r.id,
    documentId: r.document_id,
    title: r.title,
    sentAt: r.sent_at,
    closedAt: r.closed_at,
    outcome: r.outcome as MyRequest["outcome"],
    reply: r.reply,
    closedByName: (r.closed_by && names.get(r.closed_by)) || SOMEONE,
    number: r.issued_documents?.number ?? null,
    documentOpen: r.workspace_documents !== null && r.workspace_documents.deleted_at === null,
  }));
});
