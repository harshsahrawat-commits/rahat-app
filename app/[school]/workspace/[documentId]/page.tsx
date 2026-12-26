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
 * (lib/documents/requests.ts). "Issue" in Waiting for you opens
 * the page with Issue already open (?issue=1). "Correct it" on an issued
 * copy, here or on the child's page, opens it with that copy named
 * (?correct=<id>, part c), so the next Issue replaces it, from this
 * document or from a copy of it the person saves.
 *
 * Whoever may issue can instead send it for signing (the signing tail's
 * S2): the school's current staff who have started at the school are read
 * here to choose the signers from (a colleague added before their first day
 * is not, #1580), and an issue collecting signatures shows above the page with Open the
 * signing. A certificate about a child who has left starts as their
 * transfer certificate (S3): the Class teacher of the child's last Section,
 * the person who prepared it and the principal are suggested as signers.
 */

import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { readCertificateRequests } from "@/lib/documents/certificate-request-reads";
import { issueNoteFor, officeActsOn } from "@/lib/documents/certificate-requests";
import { ISSUE_KINDS } from "@/lib/documents/issue";
import { readCorrecting, readIssuesOf, readIssueStart, readStandingRelievingLetter } from "@/lib/documents/issued";
import { isSchoolDocumentKind } from "@/lib/documents/school-documents";
import { readDocumentLook } from "@/lib/documents/look-read";
import { currentStaff, listVersions, readDocument, readOriginalUpload, readSlidesTemplateId, signersAmong } from "@/lib/documents/reads";
import { can } from "@/lib/permissions/check";
import { isAdminRole } from "@/lib/roles";
import { readLeaverSigners, transferCertificateSigners } from "@/lib/admissions/leaving";
import { relievingLetterSigners } from "@/lib/leaving/relieving-letter";
import { excerptLine } from "@/lib/leaving/working-files";
import { readData } from "@/lib/supabase/read-guard";
import { readRelievingSigners } from "@/lib/leaving/relieving-letter-read";
import { NO_REQUEST, readRequestState } from "@/lib/documents/requests";
import { isUuid } from "@/lib/school/sessions";
import { staffForPage } from "@/lib/school/staff-actor";
import { PAGE_GUTTER } from "@/lib/page-frame";
import DocumentPage from "./DocumentPage";

export const metadata: Metadata = { title: "Workspace — Rahat" };

// Issue runs as a request to this page and prints the PDF with headless
// Chromium, once more if the first try fails, so it keeps Vercel's default of
// five minutes (maxDuration), as the Calendar page states it.
export const maxDuration = 300;

export default async function WorkspaceDocumentPage({
  params,
  searchParams,
}: {
  params: Promise<{ school: string; documentId: string }>;
  searchParams: Promise<{ share?: string | string[]; issue?: string | string[]; correct?: string | string[] }>;
}) {
  const { school, documentId } = await params;
  const { share, issue, correct } = await searchParams;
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
  const [request, correcting] = await Promise.all([
    isDocument && !view.deletedAt && !view.isTemplate ? readRequestState(actor.supabase, { ...where, isOwner }) : Promise.resolve(NO_REQUEST),
    // The copy "Correct it" names, while it can still be replaced; otherwise the page opens as it would.
    // A relieving letter with none named offers the letter that stands about its person, wherever that
    // was issued from: only one can stand, so a second letter is its correction (audit F-062).
    isDocument && !view.deletedAt && typeof correct === "string" && isUuid(correct)
      ? readCorrecting(actor.supabase, { schoolId: actor.schoolId, issueId: correct.toLowerCase() })
      : isDocument && !view.deletedAt && !view.isTemplate && view.staffId
        ? readStandingRelievingLetter(actor.supabase, { schoolId: actor.schoolId, staffId: view.staffId, documentId: view.id })
        : Promise.resolve(null),
  ]);
  // The school's current staff: whom the owner shares with, and whom the issuer asks to sign. And for
  // a presentation, which deck is the school's slide template (the slides plan, pull request 7).
  const isLiveDeck = view.kind === "slides" && !view.deletedAt;
  const [staff, started, issues, templateId, originalId, excerpt] = await Promise.all([
    (isOwner || isDocument) && !view.deletedAt ? currentStaff(actor.supabase, { schoolId: actor.schoolId }) : Promise.resolve([]),
    isDocument && !view.deletedAt
      ? readIssueStart(actor.supabase, {
          schoolId: actor.schoolId,
          layoutId: view.layoutId,
          studentId: view.studentId ?? request.open?.child?.id ?? correcting?.studentId ?? null,
          staffId: view.staffId,
        })
      : Promise.resolve(null),
    isDocument ? readIssuesOf(actor.supabase, where) : Promise.resolve([]),
    isLiveDeck ? readSlidesTemplateId(actor.supabase, actor.schoolId) : Promise.resolve(null),
    // The upload a document, sheet or presentation was made from, when its page is the person's to open (#813).
    // It only chooses between Open the original and Save the original, so a failed read falls back to Save,
    // which still gives the person the file, rather than take the whole page down.
    view.kind !== "upload" && view.file
      ? readOriginalUpload(actor.supabase, { schoolId: actor.schoolId, fileId: view.file.id }).catch((e: unknown) => {
          console.error("[documents] couldn't find the original upload's page:", e);
          return null;
        })
      : Promise.resolve(null),
    // A passage Rahat sent from a leaver's working file (F-068) says so under its title, with Rahat's reason.
    // Asked for every document, not by its "From …" title, which its holder may rename. The line only
    // tells, so a failed read leaves it out, as Open the original falls back above, rather than take the
    // whole page down.
    isDocument
      ? Promise.resolve(actor.supabase.rpc("file_excerpt_from", { p_document: view.id }))
          .then((r) => excerptLine(readData(r)?.[0] ?? null))
          .catch((e: unknown) => {
            console.error("[documents] couldn't read where a leaver's passage came from:", e);
            return null;
          })
      : Promise.resolve(null),
  ]);
  // A correction starts as the kind of the copy it replaces, when the document carries none of its own.
  const issueStart =
    started && !started.kind && correcting && isSchoolDocumentKind(correcting.kind) ? { ...started, kind: correcting.kind } : started;
  const colleagues = staff.filter((x) => x.userId !== user.id).map(({ userId, name }) => ({ userId, name }));
  const candidates = isOwner ? colleagues : [];
  // Whom "@" offers while a document is edited (audit F-272): the school's current staff, the person left out.
  const mentionable = isDocument && !view.deletedAt ? colleagues : [];
  // Whom the issuer can ask to sign: the current staff who have started at the school. A colleague added before
  // their first day is left out of the list and of the suggestions below until that day (#1580).
  const signable = signersAmong(staff);
  // Whether this presentation is the school's slide template, and whether its owner may make it so
  // (the admin or the principal; the database decides).
  const slidesTemplate = isLiveDeck
    ? { isThis: templateId === view.id, mayChoose: isOwner && (isAdminRole(actor.role) || actor.role === "principal") }
    : null;
  // A certificate about a child who has left starts as their transfer certificate (S3): its Issue
  // panel opens with the Class teacher, the person who prepared it and the principal as signers.
  const leaver =
    issueStart?.mayIssue && issueStart.kind === "certificate" && issueStart.child
      ? await readLeaverSigners(actor.supabase, { schoolId: actor.schoolId, studentId: issueStart.child.id })
      : null;
  // A relieving letter (L11b) starts with the principal as its signer, the admin's tap issuing it.
  const relieving = issueStart?.mayIssue && issueStart.staff ? await readRelievingSigners(actor.supabase, { schoolId: actor.schoolId, staffId: issueStart.staff.id }) : null;
  const signingSuggestion = relieving
    ? relievingLetterSigners({ me: user.id, principal: relieving.principal, leaver: relieving.leaver, staff: signable })
    : leaver
    ? transferCertificateSigners({
        me: user.id,
        iAmPrincipal: actor.role === "principal",
        classTeacher: leaver.classTeacher,
        preparedBy: view.ownerId,
        principal: leaver.principal,
        staff: signable,
      })
    : null;

  // Made for a family's request (the office plan's A3): Request issue starts by telling the principal who asked and what
  // for. Whoever issues every kind has no Request issue (DocumentPage.tsx); whoever issues only some still sends the rest.
  const issuesEveryKind = issueStart?.mayIssue === true && ISSUE_KINDS.every((k) => issueStart.kinds.includes(k));
  const askedFor =
    isDocument && issueStart?.child && !issuesEveryKind && can(actor, "pupils.admit")
      ? (await readCertificateRequests(actor, issueStart.child.id)).find((r) => r.documentId === view.id && officeActsOn(r))
      : undefined;
  const requestNote = askedFor ? issueNoteFor(askedFor) : "";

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
        mentionable={mentionable}
        signers={issueStart?.mayIssue ? signable : []}
        signingSuggestion={signingSuggestion}
        requestNote={requestNote}
        font={look.font}
        letterhead={look.letterhead}
        headingColour={look.headingColour}
        issueStart={issueStart}
        issues={issues}
        request={request}
        openShare={isOwner && !view.deletedAt && share === "1"}
        openIssue={issue === "1"}
        correcting={correcting}
        slidesTemplate={slidesTemplate}
        originalId={originalId}
        fromLeaver={excerpt}
      />
    </section>
  );
}
