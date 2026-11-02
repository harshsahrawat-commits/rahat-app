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
 */

import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { readDocumentLook } from "@/lib/documents/look-read";
import { listVersions, readDocument, shareCandidates } from "@/lib/documents/reads";
import { isUuid } from "@/lib/school/sessions";
import { staffForPage } from "@/lib/school/staff-actor";
import { PAGE_GUTTER } from "@/lib/page-frame";
import DocumentPage from "./DocumentPage";

export const metadata: Metadata = { title: "Workspace — Rahat" };

export default async function WorkspaceDocumentPage({
  params,
  searchParams,
}: {
  params: Promise<{ school: string; documentId: string }>;
  searchParams: Promise<{ share?: string | string[] }>;
}) {
  const { school, documentId } = await params;
  const { share } = await searchParams;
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
  const candidates = isOwner && !view.deletedAt ? await shareCandidates(actor.supabase, { schoolId: actor.schoolId, userId: user.id }) : [];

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
        openShare={isOwner && !view.deletedAt && share === "1"}
      />
    </section>
  );
}
