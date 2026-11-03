/**
 * One document of the Workspace (the documents' core brief, pull request 4;
 * the owner's answers 2a, 3a and 4a of 2 November 2026): the A4 page in the
 * school's document font, with its letterhead where the document places it
 * (pull request 7), and one panel beside it that switches between
 * Comments and Versions. Editing starts on opening a document the person may
 * edit, unless a colleague is editing it; then the page says who, follows
 * their saves, and offers Take over after one question.
 *
 * Row-level security decides who may open it (document_access()): a
 * document that is not the person's to open is "not found", whether or not
 * it exists. The sharing box is the owner's, and opens at once from the
 * list's Share (?share=1).
 *
 * The principal and the school's admin also see Issue (pull request 10):
 * what Issue already knows, and what has been issued from the document so
 * far, are read here as the person (lib/documents/issued.ts). Everyone else
 * who may edit it sees Send to be issued (part b): whether it waits to be
 * issued, or was sent back and with what note, is read here too
 * (lib/documents/requests.ts). "Open and issue" in Waiting for you opens
 * the page with Issue already open (?issue=1).
 */

import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { readIssuesOf, readIssueStart } from "@/lib/documents/issued";
import { readDocumentLook } from "@/lib/documents/look-read";
import { listVersions, readDocument, shareCandidates } from "@/lib/documents/reads";
import { NO_REQUEST, readRequestState } from "@/lib/documents/requests";
import { isUuid } from "@/lib/school/sessions";
import { staffForPage } from "@/lib/school/staff-actor";
import { PAGE_GUTTER } from "@/lib/page-frame";
import DocumentPage from "./DocumentPage";

export const metadata: Metadata = { title: "Workspace — Rahat" };

// Issue runs as a request to this page and prints the PDF with headless
// Chromium, once more if the first try fails, so it gets more than the
// default time on Vercel (maxDuration), as the download route does.
export const maxDuration = 120;

export default async function WorkspaceDocumentPage({
  params,
  searchParams,
}: {
  params: Promise<{ school: string; documentId: string }>;
  searchParams: Promise<{ share?: string | string[]; issue?: string | string[] }>;
}) {
  const { school, documentId } = await params;
  const { share, issue } = await searchParams;
  if (!isUuid(documentId)) notFound();
  const actor = await staffForPage(school);
  if (!actor) notFound();
  const {
    data: { user },
  } = await actor.supabase.auth.getUser();
  if (!user) notFound();

  const where = { schoolId: actor.schoolId, documentId, userId: user.id };
  const [view, versions, look] = await Promise.all([
    readDocument(actor.supabase, where),
    listVersions(actor.supabase, where),
    readDocumentLook(actor.supabase, actor.schoolId),
  ]);
  if (!view) notFound();
  const isOwner = view.access === "own";
  const isDocument = view.kind === "document";
  // Read first: a document sent to be issued about a child is issued by whoever may issue for that child.
  const request =
    isDocument && !view.deletedAt && !view.isTemplate
      ? await readRequestState(actor.supabase, { ...where, isOwner })
      : NO_REQUEST;
  const [candidates, issueStart, issues] = await Promise.all([
    isOwner && !view.deletedAt ? shareCandidates(actor.supabase, { schoolId: actor.schoolId, userId: user.id }) : Promise.resolve([]),
    isDocument && !view.deletedAt
      ? readIssueStart(actor.supabase, {
          schoolId: actor.schoolId,
          layoutId: view.layoutId,
          studentId: view.studentId ?? request.open?.child?.id ?? null,
        })
      : Promise.resolve(null),
    isDocument ? readIssuesOf(actor.supabase, where) : Promise.resolve([]),
  ]);

  return (
    <section className={`${PAGE_GUTTER} py-8 md:py-10`}>
      <DocumentPage
        // A different document is a different page: nothing carries over.
        key={view.id}
        school={school}
        me={user.id}
        view={view}
        versions={versions}
        candidates={candidates}
        font={look.font}
        letterhead={look.letterhead}
        issueStart={issueStart}
        issues={issues}
        request={request}
        openShare={isOwner && !view.deletedAt && share === "1"}
        openIssue={issue === "1"}
      />
    </section>
  );
}
