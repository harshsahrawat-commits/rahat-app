import type { DiaryRow } from "@/components/memory/my-memory";
import type { FamilyCalendar } from "@/lib/calendar/parent";
import type { ShownRange } from "@/lib/my-calendar/build";
import type { FamilyDay } from "@/lib/my-calendar/family";
import type { FamilyCarry } from "@/lib/documents/signing/family-items";
import type { SentPicture } from "@/lib/feedback/picture";
import type { FamilyNotice } from "@/lib/notices/parent-items";
import type { FamilyLists } from "@/lib/parent/waiting";
import type { FamilyMessage } from "@/lib/requests/family-messages";
import type { RequestPerson, RequestSummary } from "@/lib/requests/read";
import type { ChildRides } from "@/lib/transport/riders";
import type { ChildLeave } from "@/lib/children-leave/leave";
import type { ChildCollect } from "@/lib/early-collection/read";
import type { ChildDetails } from "@/lib/parent/details";
import type { Confirmation, DetailCheck } from "@/lib/parent/confirmation";
import type { Consent, ConsentAsked, ConsentRefusal } from "@/lib/parent/consent";
import type { ChildRules } from "@/lib/attendance-rules/parent";
import type { ChildTest } from "./attendance-rule-view";
import { NO_ANSWER } from "@/components/app/save-form";
import type { ChildAttendance } from "./attendance-view";
import type { ChildDocuments } from "./documents-view";
import type { FamilyCertificateRequest } from "@/lib/documents/family-certificates";
import type { PackageRow } from "@/lib/leaving/transfer-package";
import type { ChildRemarks } from "./remarks-view";
import type { FamilyGroup } from "@/lib/parent/groups";
import type { FamilyVisit } from "@/lib/parent/medical-visits";
import type { FamilyClubRound } from "@/lib/parent/club-choices";
import type { ChildFees } from "@/lib/parent/fees";
import type { TaxYear } from "@/lib/fees/tax";
import type { ChildHomework } from "@/lib/parent/homework";
import type { ChildResults } from "./results-view";
import type { ChildRecord, ChildRow, GuideSchool, Loaded, PendingRow } from "./parent-view";

/**
 * The parent surface's ONLY data path.
 *
 * API-first is a constraint on this surface, not a style: the
 * /api/parent/* endpoints are the contract the Android app will reuse, and a
 * screen that reaches past them into Postgres forks that contract on day one —
 * invisibly, until the two surfaces disagree about what a parent may see. So
 * nothing under app/parent/ imports a Supabase client or names a table, and
 * `parent-view.test.ts` scans the directory to keep it that way.
 *
 * These functions run in the browser (they are imported only by client
 * components), which is what makes the cookie the session: `credentials:
 * "same-origin"` sends it, `cache: "no-store"` stops one family's register
 * being served to the next person on a shared phone, and relative paths keep
 * both properties true without an origin to configure.
 *
 * REFUSALS TRAVEL UNREWRITTEN. Every endpoint already answers in calm
 * microcopy that was weighed for what it may and may not reveal — a 404 that
 * must not admit a child exists, a denial that must not become an oracle. This
 * module passes those words through and adds none of its own, except for the
 * one case an endpoint cannot answer: it never replied at all.
 */

/** The only sentence this module writes, for the only case no endpoint can. */
export const UNREACHABLE = "Couldn't reach Rahat. Check your connection and try again.";

type Envelope = { ok?: unknown; error?: unknown } & Record<string, unknown>;

/**
 * One request, one answer. Anything that is not a JSON envelope saying `ok` —
 * an HTML error page from an edge proxy, a dropped connection, a body that
 * never parses — is the same answer to a parent: it didn't work, try again.
 */
async function request<T>(
  path: string,
  pick: (body: Envelope) => T,
  init: RequestInit = {},
): Promise<Loaded<T>> {
  let body: Envelope;
  let status: number;
  try {
    const response = await fetch(path, {
      ...init,
      // A family's register is private and must never come from a cache — not
      // the browser's, not a proxy's. The endpoints send `private, no-store`;
      // this is the same rule stated from the other end.
      cache: "no-store",
      credentials: "same-origin",
    });
    status = response.status;
    body = (await response.json()) as Envelope;
  } catch (e) {
    console.error(`[parent] ${path} failed:`, e);
    return { ok: false, error: UNREACHABLE };
  }

  if (body?.ok !== true) {
    const error = typeof body?.error === "string" ? body.error : UNREACHABLE;
    if (body?.moved === true) return { ok: false, error, moved: true };
    // The endpoints answer 404 only when the address isn't the family's; the page then says so, not "Couldn't load" (#419).
    return status === 404 && error !== UNREACHABLE ? { ok: false, error, notYours: true } : { ok: false, error };
  }

  return { ok: true, value: pick(body) };
}

/** POST with a JSON body. Same-origin, so the middleware's origin guard passes. */
function post(payload: unknown): RequestInit {
  return {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  };
}

/** Everything waiting for this parent's answer, across every school. */
export function fetchPending(): Promise<Loaded<PendingRow[]>> {
  return request("/api/parent/pending", (b) => (b.pending ?? []) as PendingRow[]);
}

/**
 * Whether the consent page is still to be answered, for each confirmed child,
 * with the page's words when it will be shown (GET /api/parent/consent).
 * `change` asks for the words even when everything is answered.
 */
export function fetchConsent(change = false): Promise<Loaded<Consent>> {
  return request(`/api/parent/consent${change ? "?change" : ""}`, (b) => ({
    languages: (b.languages ?? []) as Consent["languages"],
    children: (b.children ?? []) as Consent["children"],
  }));
}

/** The parent's answer. A refusal names the line of the page it belongs to, so it shows in the parent's language. */
export async function answerConsent(asked: ConsentAsked): Promise<{ ok: true } | { ok: false; error: string; field: ConsentRefusal | null }> {
  try {
    const response = await fetch("/api/parent/consent", { ...post(asked), cache: "no-store", credentials: "same-origin" });
    const answer = (await response.json()) as Envelope;
    if (answer?.ok === true) return { ok: true };
    const field = CONSENT_FIELDS.find((f) => f === answer?.field) ?? null;
    return { ok: false, error: typeof answer?.error === "string" ? answer.error : UNREACHABLE, field };
  } catch (e) {
    console.error("[parent] answering the consent page failed:", e);
    return { ok: false, error: UNREACHABLE, field: null };
  }
}
const CONSENT_FIELDS: readonly ConsentRefusal[] = ["who", "adult", "changed", "failed"];

/** What a read of the family answers: the children, whether the person is also
 *  staff, and the name the school recorded for them, when there is one (#446). */
export type FamilyRead = Loaded<ChildRow[]> & { staff: boolean; name?: string };

/**
 * The browser event each read of the family is announced with, so the side
 * menu (ParentSideMenu.tsx) shows the children as soon as a page knows them: a
 * parent who has just said yes sees each child appear in the menu without
 * reloading. It carries the read itself, so nothing is asked twice.
 */
export const FAMILY_READ = "rahat:family-read";

/** Every child this parent has already confirmed, across every school, and
 *  whether the person is also on a school's staff (the parent pages send a
 *  member of staff with no family here to their own home, #202). */
export async function fetchChildren(): Promise<FamilyRead> {
  const answer = await request("/api/parent/children", (b) => ({
    children: (b.children ?? []) as ChildRow[],
    staff: b.staff === true,
    name: typeof b.name === "string" && b.name.trim() !== "" ? b.name.trim() : undefined,
  }));
  const read: FamilyRead = answer.ok
    ? { ok: true, value: answer.value.children, staff: answer.value.staff, name: answer.value.name }
    : { ...answer, staff: false };
  if (typeof window !== "undefined") window.dispatchEvent(new CustomEvent(FAMILY_READ, { detail: read }));
  return read;
}

/** One child's identity record. 404s for anyone else's child and for an id
 *  that never existed, identically — that is the endpoint's design. */
export function fetchChild(studentId: string): Promise<Loaded<ChildRecord>> {
  // Encoded, not interpolated: an id arrives from a list, but a path built by
  // concatenation is one bad value away from addressing a different endpoint.
  return request(
    `/api/parent/children/${encodeURIComponent(studentId)}`,
    (b) => b.child as ChildRecord,
  );
}

/**
 * One child's attendance for one school year, one answer per day. With no year
 * the endpoint picks the newest the child has, and says which in its reply.
 */
export function fetchAttendance(
  studentId: string,
  year: string | null,
): Promise<Loaded<ChildAttendance>> {
  const query = year ? `?year=${encodeURIComponent(year)}` : "";
  return request(
    `/api/parent/children/${encodeURIComponent(studentId)}/attendance${query}`,
    (b) => b.attendance as ChildAttendance,
  );
}

/**
 * The attendance rules of one child's Class this school year, where the child
 * stands against each, and the school days still to come, which the leave
 * form counts a leave against (docs/attendance-rules.md).
 */
export function fetchAttendanceRules(studentId: string): Promise<Loaded<ChildRules>> {
  return request(`/api/parent/children/${encodeURIComponent(studentId)}/attendance-rules`, (b) => b.rules as ChildRules);
}

/** One child's tests from today on, for the leave form to name a test inside a leave. Never a mark. */
export function fetchChildTests(studentId: string): Promise<Loaded<ChildTest[]>> {
  return request(`/api/parent/children/${encodeURIComponent(studentId)}/tests`, (b) => {
    const tests = (b.tests as { tests?: unknown } | undefined)?.tests;
    return Array.isArray(tests) ? (tests as ChildTest[]) : [];
  });
}

/** One child's homework: what the teachers of his classes set, by due day, from 30 days back onwards. */
export function fetchHomework(studentId: string): Promise<Loaded<ChildHomework>> {
  return request(
    `/api/parent/children/${encodeURIComponent(studentId)}/homework`,
    (b) => b.homework as ChildHomework,
  );
}

/** Where a worksheet or photo on a piece of the child's homework opens. */
export function homeworkFileAt(studentId: string, fileId: string): string {
  return `/api/parent/children/${encodeURIComponent(studentId)}/homework/files/${encodeURIComponent(fileId)}`;
}

/** Where a photo or PDF the family handed in for the child opens. */
export function handedInFileAt(studentId: string, fileId: string): string {
  return `/api/parent/children/${encodeURIComponent(studentId)}/homework/handed-in/${encodeURIComponent(fileId)}`;
}

const handInAt = (studentId: string, homeworkId: string) =>
  `/api/parent/children/${encodeURIComponent(studentId)}/homework/${encodeURIComponent(homeworkId)}/hand-in`;

/** A one-time link to upload one photo or PDF of finished homework; the bytes then go with sendFileBytes. */
export function askHandInLink(studentId: string, homeworkId: string, input: { type: string; size: number }): Promise<Loaded<{ fileId: string; url: string }>> {
  return request(`${handInAt(studentId, homeworkId)}/files/link`, (b) => ({ fileId: String(b.fileId), url: String(b.url) }), post(input));
}

/** Keeps the file just sent with that link as the parent's; the teacher gets it only with handInHomework. */
export function keepHandInFile(
  studentId: string,
  homeworkId: string,
  input: { fileId: string; type: string; name: string },
): Promise<Loaded<{ fileId: string; name: string }>> {
  return request(`${handInAt(studentId, homeworkId)}/files`, (b) => ({ fileId: String(b.fileId), name: String(b.name) }), post(input));
}

/** Hands the child's homework in with these files, in this order, in place of the ones the page showed as handed in; refused with `moved` when others are there now. */
export function handInHomework(studentId: string, homeworkId: string, files: readonly string[], shown: readonly string[]): Promise<Loaded<null>> {
  return request(handInAt(studentId, homeworkId), () => null, post({ files, shown }));
}

/** One child's results: every test the school has shared, in every session, newest first. */
export function fetchResults(studentId: string): Promise<Loaded<ChildResults>> {
  return request(
    `/api/parent/children/${encodeURIComponent(studentId)}/results`,
    (b) => b.results as ChildResults,
  );
}

/** One child's remarks: those the Class teacher has shared after each parent-teacher meeting, newest meeting first. */
export function fetchRemarks(studentId: string): Promise<Loaded<ChildRemarks>> {
  return request(
    `/api/parent/children/${encodeURIComponent(studentId)}/remarks`,
    (b) => b.remarks as ChildRemarks,
  );
}

/** One child's house, clubs and teams today (GroupsSection.tsx). */
export function fetchGroups(studentId: string): Promise<Loaded<FamilyGroup[]>> {
  return request(
    `/api/parent/children/${encodeURIComponent(studentId)}/groups`,
    (b) => (b.groups ?? []) as FamilyGroup[],
  );
}

/** One child's visits to the medical room, newest first (MedicalRoomSection.tsx). */
export function fetchMedicalVisits(studentId: string): Promise<Loaded<FamilyVisit[]>> {
  return request(`/api/parent/children/${encodeURIComponent(studentId)}/medical-visits`, (b) => (b.visits ?? []) as FamilyVisit[]);
}

/** The clubs the school asks this child's family to choose from, and what it chose so far; null when it asks nothing (ClubChoices.tsx). */
export function fetchClubChoices(studentId: string): Promise<Loaded<FamilyClubRound | null>> {
  return request(
    `/api/parent/children/${encodeURIComponent(studentId)}/club-choices`,
    (b) => (b.round ?? null) as FamilyClubRound | null,
  );
}

/** The child's clubs in order, the first choice first; none means no club this time. */
export function saveClubChoices(studentId: string, choice: { round: string; clubs: string[] }): Promise<Loaded<null>> {
  return request(`/api/parent/children/${encodeURIComponent(studentId)}/club-choices`, () => null, post(choice));
}

/** A child's documents: what the school issued and showed the family (DocumentsSection.tsx). */
export function fetchDocuments(studentId: string): Promise<Loaded<ChildDocuments>> {
  return request(
    `/api/parent/children/${encodeURIComponent(studentId)}/documents`,
    (b) => ({ documents: (b.documents ?? []) as ChildDocuments["documents"], signed: (b.signed ?? []) as ChildDocuments["signed"] }),
  );
}

/** A child's bus to school and home; null when there is nothing to show (BusSection.tsx). */
export function fetchBus(studentId: string): Promise<Loaded<ChildRides | null>> {
  return request(`/api/parent/children/${encodeURIComponent(studentId)}/bus`, (b) => (b.bus ?? null) as ChildRides | null);
}

/** A leaving child's school transfer package: each part and its standing issue; empty when the child is not leaving (L8c). */
export function fetchTransferPackage(studentId: string): Promise<Loaded<PackageRow[]>> {
  return request(`/api/parent/children/${encodeURIComponent(studentId)}/transfer-package`, (b) => (b.parts ?? []) as PackageRow[]);
}

/** Where one of a child's documents downloads from, as the PDF printed on issue. */
export function documentPdfHref(studentId: string, issueId: string): string {
  return `/api/parent/children/${encodeURIComponent(studentId)}/documents/${encodeURIComponent(issueId)}/pdf`;
}

/** The school's welcome guide for every school where this parent has said yes,
 *  with each child's Class teacher and book list (docs/admissions.md, step 11). */
export function fetchGuide(): Promise<Loaded<GuideSchool[]>> {
  return request("/api/parent/guide", (b) => (b.schools ?? []) as GuideSchool[]);
}

/** The School calendar of every child this parent has said yes to: their Classes' days, each once. */
export function fetchCalendar(): Promise<Loaded<FamilyCalendar>> {
  return request("/api/parent/calendar", (b) => ({
    today: String(b.today ?? ""),
    children: (b.children ?? []) as FamilyCalendar["children"],
    days: (b.days ?? []) as FamilyCalendar["days"],
  }));
}

/** The family's own calendar: a week or month of their children's school days, deadlines and meetings (GET /api/parent/my-calendar). */
export type FamilyMyCalendar = { today: string; range: ShownRange; days: FamilyDay[] };

export function fetchMyCalendar(view: string, on: string): Promise<Loaded<FamilyMyCalendar>> {
  const query = new URLSearchParams({ view, on }).toString();
  return request(`/api/parent/my-calendar?${query}`, (b) => ({
    today: String(b.today ?? ""),
    range: b.range as ShownRange,
    days: (b.days ?? []) as FamilyDay[],
  }));
}

/** "I can't come" for one child on one day of a meeting or class, or taking it back. */
export function answerMeeting(meetingId: string, studentId: string, on: string, cantCome: boolean): Promise<Loaded<null>> {
  return request(`/api/parent/meetings/${encodeURIComponent(meetingId)}/answer`, () => null, post({ studentId, on, cantCome }));
}

/** The parent's yes, for one child. */
export function confirmChild(
  schoolId: string,
  studentId: string,
): Promise<Loaded<null>> {
  return request(
    "/api/parent/pending/confirm",
    () => null,
    post({ schoolId, studentId }),
  );
}

/**
 * The parent's no, for one SCHOOL.
 *
 * Not one child: the person answering is saying "this is not my family", which
 * cannot be true of one sibling and false of another (founder ruling,
 * 2026-08-05). The endpoint stamps every link of this parent's guardian row at
 * that school and stops at the school boundary.
 *
 * Resolves with the endpoint's own message, which the terminal screen shows
 * verbatim.
 */
export function denyInvitation(schoolId: string): Promise<Loaded<string>> {
  return request(
    "/api/parent/pending/deny",
    (b) => String(b.message ?? ""),
    post({ schoolId }),
  );
}

/** The parent's two lists, as GET /api/parent/waiting answers them. Rahat records no parent's visits, so there is no "New" start. */
export type ParentLists = FamilyLists;

/**
 * "Waiting for you" and "For your information", for every child, across every
 * school (lib/parent/waiting.ts). Each page asks once as it opens (ParentLists.tsx).
 */
export function fetchWaiting(): Promise<Loaded<ParentLists>> {
  return request("/api/parent/waiting", (b) => ({
    today: String(b.today ?? ""),
    children: (b.children ?? []) as ParentLists["children"],
    waiting: (b.waiting ?? []) as ParentLists["waiting"],
    information: (b.information ?? []) as ParentLists["information"],
    meetingsToday: (b.meetingsToday ?? { readAt: new Date().toISOString(), slots: [] }) as ParentLists["meetingsToday"],
  }));
}

/** The parent cleared an item, so it leaves their lists for good. */
export function clearListItem(schoolId: string, key: string): Promise<Loaded<null>> {
  return request("/api/parent/cleared", () => null, post({ schoolId, key }));
}

/** Clear all: every one of these leaves the parent's lists for good, or none does. */
export function clearListItems(items: readonly { schoolId: string; key: string }[]): Promise<Loaded<null>> {
  return request("/api/parent/cleared", () => null, post({ items: items.map(({ schoolId, key }) => ({ schoolId, key })) }));
}

/** The family's notices from the last year, newest first, for the Notices page (#448). */
export function fetchNotices(): Promise<Loaded<FamilyNotice[]>> {
  return request("/api/parent/notices", (b) => (b.notices ?? []) as FamilyNotice[]);
}

/** One notice the school sent the family. 404s for anyone else's and for an id that never existed, identically. */
export function fetchNotice(noticeId: string): Promise<Loaded<FamilyNotice>> {
  return request(`/api/parent/notices/${encodeURIComponent(noticeId)}`, (b) => b.notice as FamilyNotice);
}

/**
 * One notice with what it carries for each child it reached: a document, a
 * form to sign, a file asked for (the signing tail's S4 and S6); and, when it
 * carries a form to sign, whether the parent keeps a photo of their signature
 * at its school (My details).
 */
export type NoticePage = { notice: FamilyNotice; carries: FamilyCarry[]; photo: boolean };

export function fetchNoticePage(noticeId: string): Promise<Loaded<NoticePage>> {
  return request(`/api/parent/notices/${encodeURIComponent(noticeId)}`, (b) => ({
    notice: b.notice as FamilyNotice,
    carries: (b.carries ?? []) as FamilyCarry[],
    photo: b.photo === true,
  }));
}

/** Where the document a notice carries downloads, for one of the children it reached. */
export function noticeDocumentHref(noticeId: string, studentId: string): string {
  return `/api/parent/notices/${encodeURIComponent(noticeId)}/document?student=${encodeURIComponent(studentId)}`;
}

/** Where the family's signed copy of a form downloads. */
export function signedCopyHref(studentId: string, copyId: string): string {
  return `/api/parent/children/${encodeURIComponent(studentId)}/signed/${encodeURIComponent(copyId)}/pdf`;
}

/** Where the photo of a slip the family signed in ink downloads (a80). */
export function paperSlipHref(studentId: string, paperId: string): string {
  return `/api/parent/children/${encodeURIComponent(studentId)}/paper/${encodeURIComponent(paperId)}`;
}

/** A code to sign the form a notice carries, for one child, emailed to the address the parent signs in with; answers that address. */
export function askSigningCode(noticeId: string, studentId: string): Promise<Loaded<{ email: string | null }>> {
  return request(`/api/parent/notices/${encodeURIComponent(noticeId)}/sign/code`, (b) => ({ email: typeof b.email === "string" ? b.email : null }), post({ studentId }));
}

/** One signature on the family's copy of the form: the answer, the typed name, the code, and whether to place their signature photo. */
export function signForm(
  noticeId: string,
  input: { studentId: string; answer: "consent" | "no_consent"; typedName: string; code: string; useImage: boolean },
): Promise<Loaded<{ completed: boolean; warning: string | null }>> {
  return request(
    `/api/parent/notices/${encodeURIComponent(noticeId)}/sign`,
    (b) => ({ completed: b.completed === true, warning: typeof b.warning === "string" ? b.warning : null }),
    post(input),
  );
}

/** Finish the family's signed copy when every signature is in but the last step failed. */
export function finishForm(noticeId: string, studentId: string): Promise<Loaded<null>> {
  return request(`/api/parent/notices/${encodeURIComponent(noticeId)}/sign/finish`, () => null, post({ studentId }));
}

/** A one-time link to upload the file a notice asks the family for, for one child (S6). */
export function askFileLink(
  noticeId: string,
  input: { studentId: string; type: string; size: number },
): Promise<Loaded<{ fileId: string; url: string }>> {
  return request(
    `/api/parent/notices/${encodeURIComponent(noticeId)}/file/link`,
    (b) => ({ fileId: String(b.fileId), url: String(b.url) }),
    post(input),
  );
}

/**
 * Sends a file's bytes to the one-time upload address that link gave, as
 * Supabase Storage's signed upload takes them: a PUT of the raw bytes with
 * their type. The address is the token; the page holds no Supabase client.
 */
export async function sendFileBytes(url: string, file: Blob, type: string): Promise<Loaded<null>> {
  try {
    const response = await fetch(url, {
      method: "PUT",
      headers: { "content-type": type, "x-upsert": "false", "cache-control": "max-age=3600" },
      body: file,
      cache: "no-store",
    });
    return response.ok ? { ok: true, value: null } : { ok: false, error: UNREACHABLE };
  } catch (e) {
    console.error("[parent] sending a file failed:", e);
    return { ok: false, error: UNREACHABLE };
  }
}

/** Gives the file just sent with that link to the notice, for that child. */
export function giveFile(noticeId: string, input: { studentId: string; fileId: string; type: string; name: string }): Promise<Loaded<null>> {
  return request(`/api/parent/notices/${encodeURIComponent(noticeId)}/file`, () => null, post(input));
}

/** Where the family's newest upload to a notice downloads, for one child. */
export function familyUploadHref(noticeId: string, studentId: string): string {
  return `/api/parent/notices/${encodeURIComponent(noticeId)}/file?student=${encodeURIComponent(studentId)}`;
}

/** The parent's photo of their handwritten signature at one of their children's schools (S6); url is a ten-minute link, null when they keep none. */
export type SignaturePhotoAt = { schoolId: string; schoolName: string; url: string | null };

/** The parent's signature photo at each school their children are at, for My details. */
export function fetchSignaturePhotos(): Promise<Loaded<SignaturePhotoAt[]>> {
  return request("/api/parent/signature", (b) => (Array.isArray(b.schools) ? b.schools : []) as SignaturePhotoAt[]);
}

/** A one-time link to upload a photo of the parent's signature at one school; the bytes then go with sendFileBytes. */
export function askPhotoLink(input: { schoolId: string; type: string; size: number }): Promise<Loaded<{ fileId: string; url: string }>> {
  return request("/api/parent/signature/link", (b) => ({ fileId: String(b.fileId), url: String(b.url) }), post(input));
}

/** Keeps the photo just sent with that link as the parent's signature at that school. */
export function keepSignaturePhoto(input: { schoolId: string; fileId: string; type: string }): Promise<Loaded<null>> {
  return request("/api/parent/signature", () => null, post(input));
}

/** Done: the notice leaves the family's lists, for every child it reached. */
export function markNoticeDone(noticeId: string): Promise<Loaded<null>> {
  return request(`/api/parent/notices/${encodeURIComponent(noticeId)}/done`, () => null, post({}));
}

/** The family's reply to a notice that asked for one; the first reply counts for the family. */
export function replyToNotice(noticeId: string, text: string): Promise<Loaded<null>> {
  return request(`/api/parent/notices/${encodeURIComponent(noticeId)}/reply`, () => null, post({ text }));
}

// ── Messages: the family's conversations with the school (requests, capability 3, R5) ──

/** The family's conversations, open ones first, then the newest, with today in India. */
export type FamilyRequests = { today: string; requests: RequestSummary[] };

export function fetchRequests(): Promise<Loaded<FamilyRequests>> {
  return request("/api/parent/requests", (b) => ({
    today: String(b.today ?? ""),
    requests: (b.requests ?? []) as RequestSummary[],
  }));
}

/** One conversation: what it is, its messages (each saying whether this parent wrote it), and the quiet-hours line just after sending. */
export type FamilyConversation = { request: RequestSummary; messages: FamilyMessage[]; quiet: string | null };

/** One of the family's conversations. 404s for anyone else's and for an id that never existed, identically. */
export function fetchConversation(requestId: string, justSent = false): Promise<Loaded<FamilyConversation>> {
  return request(`/api/parent/requests/${encodeURIComponent(requestId)}${justSent ? "?sent=1" : ""}`, (b) => ({
    request: b.request as RequestSummary,
    messages: (b.messages ?? []) as FamilyMessage[],
    quiet: typeof b.quiet === "string" ? b.quiet : null,
  }));
}

/** Who the parent may write to about one child, in the picker's order. */
export function fetchRequestPeople(childId: string): Promise<Loaded<RequestPerson[]>> {
  return request(`/api/parent/requests/people?child=${encodeURIComponent(childId)}`, (b) => (b.people ?? []) as RequestPerson[]);
}

/** A parent's new question about one child. The key is the form's own, so a second press sends once. */
export function sendFamilyRequest(message: {
  requestKey: string;
  childId: string;
  toKind: "staff" | "office";
  toStaffId: string | null;
  title: string;
  body: string;
  /** The kept answer this question follows, after "Not what you asked?" (R13). */
  kept?: string;
}): Promise<Loaded<{ id: string }>> {
  return request("/api/parent/requests", (b) => ({ id: String(b.id) }), post(message));
}

/** The family's step on a conversation: a reply (with the button's code when one was pressed), Done, taking it back, "I'll do it", or "Decline". */
export type FamilyStep =
  | { action: "reply"; messageKey: string; body: string; choice?: string }
  | { action: "done" }
  | { action: "withdraw" }
  | { action: "accept" }
  | { action: "decline"; reason: string; words?: string | null };

export function stepOnRequest(requestId: string, step: FamilyStep): Promise<Loaded<null>> {
  return request(`/api/parent/requests/${encodeURIComponent(requestId)}`, () => null, post(step));
}

/**
 * A parent tells the school about a day their child was marked absent (R7):
 * a reason, which tells and closes, or "present", which asks the Class
 * teacher to check the register. The key is the press's own, so a retry
 * sends once.
 */
export function tellAbsence(note: {
  requestKey: string;
  childId: string;
  day: string;
  answer: "unwell" | "family" | "travelling" | "other" | "present";
  words?: string;
}): Promise<Loaded<{ id: string; recipientName: string; quiet: string | null }>> {
  return request(
    "/api/parent/requests/absence",
    (b) => ({ id: String(b.id), recipientName: String(b.recipientName ?? ""), quiet: typeof b.quiet === "string" ? b.quiet : null }),
    post(note),
  );
}

// ── A child's leave, told ahead of the day (docs/children-leave.md) ──

/** The leaves the school holds for one child, and today in India, which says what each can still do. */
export function fetchChildLeaves(studentId: string): Promise<Loaded<{ today: string; leaves: ChildLeave[] }>> {
  return request(`/api/parent/children/${encodeURIComponent(studentId)}/leaves`, (b) => ({
    today: String(b.today ?? ""),
    leaves: Array.isArray(b.leaves) ? (b.leaves as ChildLeave[]) : [],
  }));
}

/** The answer to a telling the endpoint refused: its words, and the field they are about when there is one. */
export type LeaveTold = { ok: true; id: string } | { ok: false; error: string; field: string | null; stale?: true };

/**
 * A parent tells the school their child will be away: the days, the reason
 * (null only for a leave that starts today, its reason to follow) and their
 * own words. Nobody approves it. The key is the press's own, so a retry
 * tells once. A refusal names the field it is about, which the shared
 * `request()` drops, so this one reads the answer itself.
 */
export function tellChildLeave(
  studentId: string,
  telling: { requestKey: string; startsOn: string; endsOn: string; reason: string | null; words: string },
): Promise<LeaveTold> {
  return postLeave(`/api/parent/children/${encodeURIComponent(studentId)}/leaves`, telling, "telling the school of a leave");
}

/** Gives the reason of a leave told on its first day without one; a refusal names its field, as a telling's does. */
export function giveChildLeaveReason(studentId: string, leaveId: string, given: { reason: string; words: string }): Promise<LeaveTold> {
  return postLeave(`/api/parent/children/${encodeURIComponent(studentId)}/leaves/${encodeURIComponent(leaveId)}/reason`, given, "giving a leave's reason");
}

async function postLeave(address: string, body: unknown, what: string): Promise<LeaveTold> {
  try {
    const response = await fetch(address, { ...post(body), cache: "no-store", credentials: "same-origin" });
    const answer = (await response.json()) as Envelope;
    if (answer?.ok === true) return { ok: true, id: String(answer.id ?? "") };
    return {
      ok: false,
      error: typeof answer?.error === "string" ? answer.error : UNREACHABLE,
      field: typeof answer?.field === "string" ? answer.field : null,
      ...(answer?.stale === true ? { stale: true } : {}),
    };
  } catch (e) {
    console.error(`[parent] ${what} failed:`, e);
    return { ok: false, error: UNREACHABLE, field: null };
  }
}

/** The details the family holds the pen on for one child, with every change saved (lib/parent/details.ts). */
export function fetchChildDetails(studentId: string): Promise<Loaded<ChildDetailsRead>> {
  return request(`/api/parent/children/${encodeURIComponent(studentId)}/details`, toDetailsRead);
}

function toDetailsRead(b: Record<string, unknown>): ChildDetailsRead {
  return {
    today: String(b.today ?? ""),
    signedIn: String(b.signedIn ?? ""),
    details: b.details as ChildDetails,
    confirmation: (b.confirmation ?? null) as Confirmation | null,
    checks: Array.isArray(b.checks) ? (b.checks as DetailCheck[]) : [],
  };
}

/** A child's details as the family's page reads them, with whether they are confirmed and the school's open checks. */
export type ChildDetailsRead = { today: string; signedIn: string; details: ChildDetails; confirmation: Confirmation | null; checks: DetailCheck[] };

/** One change to a child's details: one of the child's or a parent's, an emergency contact, or a standing health fact. */
export type DetailChangeAsked =
  | { kind: "detail"; field: string; value: string | null; who: string; parent?: string }
  | { kind: "emergency"; position: 1 | 2; name: string; relation: string | null; phone: string | null; who: string }
  | { kind: "health"; field: string; value: string | null; who: string }
  | { kind: "confirm"; who: string; seen: string | null };

/** What a change answers: saved, or refused in words naming the detail it is about. */
export type DetailSaved = { ok: true; now?: ChildDetailsRead } | { ok: false; error: string; field: string | null };

/**
 * Saves one change to a child's details. It applies at once (audit F-004).
 * A refusal names the detail it is about, which the shared `request()` drops,
 * so this one reads the answer itself, as a leave's telling does.
 */
export async function changeChildDetail(studentId: string, change: DetailChangeAsked): Promise<DetailSaved> {
  try {
    const response = await fetch(`/api/parent/children/${encodeURIComponent(studentId)}/details`, { ...post(change), cache: "no-store", credentials: "same-origin" });
    const answer = (await response.json()) as Envelope;
    if (answer?.ok === true) {
      const now = (answer as { now?: unknown }).now;
      return now ? { ok: true, now: toDetailsRead(now as Record<string, unknown>) } : { ok: true };
    }
    return { ok: false, error: typeof answer?.error === "string" ? answer.error : UNREACHABLE, field: typeof answer?.field === "string" ? answer.field : null };
  } catch (e) {
    console.error("[parent] changing a child's details failed:", e);
    return { ok: false, error: UNREACHABLE, field: null };
  }
}

/** One step of setting a parent's own contact email: a code to the new address, the code typed back, or none any more. */
/** `who` is the parent picked under "Who is this?", as for any other change (DetailChangeAsked). */
export type ContactEmailAsked = ({ step: "send"; email: string } | { step: "check"; code: string } | { step: "remove" }) & { who: string };

/** What a step answers: the address (or none, once removed), or a refusal in words naming the field it is about. */
export type ContactEmailAnswer = { ok: true; email: string | null } | { ok: false; error: string; field: "email" | "code" | "who" | null };

/**
 * A parent's own contact email, from their child's page (the families plan,
 * reading 5; audit F-011 b). A new address is used only once the code Rahat
 * emails to it is typed back. Reads the answer itself, as a change to the
 * details does, so a refusal keeps the field it is about.
 */
export async function contactEmailStep(studentId: string, asked: ContactEmailAsked): Promise<ContactEmailAnswer> {
  try {
    const response = await fetch(`/api/parent/children/${encodeURIComponent(studentId)}/details/email`, { ...post(asked), cache: "no-store", credentials: "same-origin" });
    const answer = (await response.json()) as Envelope;
    if (answer?.ok === true) return { ok: true, email: typeof answer.email === "string" ? answer.email : null };
    const field = answer?.field === "email" || answer?.field === "code" || answer?.field === "who" ? answer.field : null;
    return { ok: false, error: typeof answer?.error === "string" ? answer.error : UNREACHABLE, field };
  } catch (e) {
    console.error("[parent] a contact email step failed:", e);
    return { ok: false, error: UNREACHABLE, field: null };
  }
}

/** Takes a leave back, or says the child is back: with no day, as much as can still be taken back. */
export function takeBackChildLeave(studentId: string, leaveId: string, backOn: string | null = null): Promise<Loaded<null>> {
  return request(
    `/api/parent/children/${encodeURIComponent(studentId)}/leaves/${encodeURIComponent(leaveId)}/back`,
    () => null,
    post(backOn ? { backOn } : {}),
  );
}

// ── Early collection: who may collect the child at reception (docs/early-collection.md) ──

/** A parent this sign-in may name as the one changing the list. */
export type CollectSpeaker = { id: string; name: string; relation: string | null };

/** Early collection on the family's page: null `collect` while the school's rule gives the family nothing to read. */
export type FamilyCollect = { today: string; signedIn: string; schoolId: string; collect: ChildCollect | null; speakers: CollectSpeaker[] };

export function fetchChildCollect(studentId: string): Promise<Loaded<FamilyCollect>> {
  return request(`/api/parent/children/${encodeURIComponent(studentId)}/early-collection`, (b) => ({
    today: String(b.today ?? ""),
    signedIn: String(b.signedIn ?? ""),
    schoolId: String(b.schoolId ?? ""),
    collect: (b.collect ?? null) as ChildCollect | null,
    speakers: Array.isArray(b.speakers) ? (b.speakers as CollectSpeaker[]) : [],
  }));
}

/**
 * What a change of the list answers: the child's early collection now (null: saved, read again by reloading), or the
 * refusal and what it is about, with the list as it now stands when it changed since the page read it (#1631).
 */
export type CollectChanged = { ok: true; collect: ChildCollect | null } | { ok: false; error: string; field: string | null; present?: ChildCollect };

/** At a school where the family keeps the list, a parent adds a person who may collect the child, or takes one off. */
export async function changeChildCollect(
  studentId: string,
  change: { kind: "add"; who: string; name: string; relation: string; phone: string } | { kind: "remove"; who: string; personId: string },
): Promise<CollectChanged> {
  try {
    const response = await fetch(`/api/parent/children/${encodeURIComponent(studentId)}/early-collection`, { ...post(change), cache: "no-store", credentials: "same-origin" });
    const answer = (await response.json()) as Envelope;
    if (answer?.ok === true) return { ok: true, collect: (answer.collect ?? null) as ChildCollect | null };
    const refused = { ok: false as const, error: typeof answer?.error === "string" ? answer.error : UNREACHABLE, field: typeof answer?.field === "string" ? answer.field : null };
    return answer?.present && typeof answer.present === "object" ? { ...refused, present: answer.present as ChildCollect } : refused;
  } catch (e) {
    console.error("[parent] changing the early collection list failed:", e);
    // No answer at all: the change may have been saved, so the words say to look before trying again (a second Add lists the person twice).
    return { ok: false, error: NO_ANSWER, field: null };
  }
}

// ── Leaving the school: the family's notice that the child is leaving (docs/leaving-plan.md, Part 1) ──

/** A notice the family gave, as the school holds it. */
export type FamilyLeavingNotice = {
  id: string;
  lastDay: string;
  reason: string;
  newSchool: string | null;
  toldByName: string;
  toldAt: string;
  takenBackAt: string | null;
  settledAt: string | null;
  settledLastDay: string | null;
};

/** What the family told the school about the child leaving, newest first, with today in India. */
export function fetchChildLeaving(studentId: string): Promise<Loaded<{ today: string; notices: FamilyLeavingNotice[] }>> {
  return request(`/api/parent/children/${encodeURIComponent(studentId)}/leaving`, (b) => ({
    today: String(b.today ?? ""),
    notices: Array.isArray(b.notices) ? (b.notices as FamilyLeavingNotice[]) : [],
  }));
}

/** "Inform school" that Aarav is leaving: a refusal names its field, as a leave's telling does. */
export function tellSchoolLeaving(studentId: string, telling: { requestKey: string; lastDay: string; reason: string; newSchool: string }): Promise<LeaveTold> {
  return postLeave(`/api/parent/children/${encodeURIComponent(studentId)}/leaving`, telling, "telling the school the child is leaving");
}

/** Takes the family's notice back, until the office records the leaving. */
export function takeBackLeaving(studentId: string, noticeId: string): Promise<Loaded<null>> {
  return request(`/api/parent/children/${encodeURIComponent(studentId)}/leaving/${encodeURIComponent(noticeId)}/take-back`, () => null, post({}));
}

// ── Ask for a certificate (the office plan's A3; docs/documents.md) ──

/** The certificates the family can ask for about the child, by name, and what they asked for, newest first. */
export type ChildCertificates = { certificates: string[]; requests: FamilyCertificateRequest[] };

export function fetchChildCertificates(studentId: string): Promise<Loaded<ChildCertificates>> {
  return request(`/api/parent/children/${encodeURIComponent(studentId)}/certificates`, (b) => ({
    certificates: Array.isArray(b.certificates) ? (b.certificates as string[]) : [],
    requests: Array.isArray(b.requests) ? (b.requests as FamilyCertificateRequest[]) : [],
  }));
}

/** Asks the school for a certificate: a refusal names its field, as a leave's telling does. */
export function askForCertificate(studentId: string, ask: { requestKey: string; certificate: string; purpose: string }): Promise<LeaveTold> {
  return postLeave(`/api/parent/children/${encodeURIComponent(studentId)}/certificates`, ask, "asking the school for a certificate");
}

/** Takes the family's request back, until the school answers it. */
export function takeBackCertificate(studentId: string, requestId: string): Promise<Loaded<null>> {
  return request(`/api/parent/children/${encodeURIComponent(studentId)}/certificates/${encodeURIComponent(requestId)}/take-back`, () => null, post({}));
}

// ── My memory: the parent's own diary at each school (the memory plan, pull request 5) ──

/** The parent's diary at one school, newest first: the current version of each entry. */
export function fetchMemory(schoolId: string): Promise<Loaded<DiaryRow[]>> {
  return request(`/api/parent/memory?schoolId=${encodeURIComponent(schoolId)}`, (b) => (Array.isArray(b.entries) ? (b.entries as DiaryRow[]) : []));
}

/** A new note or preference. The key is the screen's own id for this save, so a repeated Save writes one entry. */
export function saveMemory(entry: {
  schoolId: string;
  key: string;
  kind: "note" | "preference";
  body: string;
  aboutOn: string | null;
  studentId: string | null;
}): Promise<Loaded<string>> {
  return request("/api/parent/memory", (b) => String(b.id), post(entry));
}

function patch(payload: unknown): RequestInit {
  return { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) };
}

/** New words for an entry; the old ones are kept, marked corrected. */
export function correctMemory(entryId: string, change: { key: string; body: string; aboutOn: string | null }): Promise<Loaded<string>> {
  return request(`/api/parent/memory/${encodeURIComponent(entryId)}`, (b) => String(b.id), patch({ action: "correct", ...change }));
}

/** No longer true from a day, or true again with null. */
export function closeMemory(entryId: string, until: string | null): Promise<Loaded<null>> {
  return request(`/api/parent/memory/${encodeURIComponent(entryId)}`, () => null, patch({ action: "close", until }));
}

/** Deletes an entry for good, every version of it. */
export function forgetMemory(entryId: string): Promise<Loaded<null>> {
  return request(`/api/parent/memory/${encodeURIComponent(entryId)}`, () => null, { method: "DELETE" });
}

// ── Feedback and ideas: what the parent sent the Rahat team at each school (docs/adapting-plan.md, section 5.8, F1) ──

/** One piece the parent sent, as the endpoint answers it. */
/** One piece the parent sent, with the picture of the page that went with it while they may still open it. */
export type SentFeedbackRow = { id: string; words: string; sent_at: string; picture?: SentPicture };

/** What the parent has sent the Rahat team about Rahat at one school, newest first. */
export function fetchFeedback(schoolId: string): Promise<Loaded<SentFeedbackRow[]>> {
  return request(`/api/parent/feedback?schoolId=${encodeURIComponent(schoolId)}`, (b) => (Array.isArray(b.sent) ? (b.sent as SentFeedbackRow[]) : []));
}

/** One new update in Rahat at a school, as GET /api/parent/updates gives it (F-285). */
/** One update, and whether it answers this parent's own feedback, so they read a thank-you on it (b68). */
export type RahatUpdateRow = { id: string; title: string; words: string; release: string; released_at: string; thanked?: boolean };

/** The new updates in Rahat the family reads at one school, newest first. */
export function fetchUpdates(schoolId: string): Promise<Loaded<RahatUpdateRow[]>> {
  return request(`/api/parent/updates?schoolId=${encodeURIComponent(schoolId)}`, (b) => (Array.isArray(b.updates) ? (b.updates as RahatUpdateRow[]) : []));
}

/** One piece of feedback or an idea. The key is the screen's own id for this Send, so a repeated Send writes one piece. */
export function sendFeedback(piece: { schoolId: string; key: string; words: string }): Promise<Loaded<null>> {
  return request("/api/parent/feedback", () => null, post(piece));
}

/** One child's fees (docs/fees.md, part 6): null when the school takes fees at the office. */
export function fetchFees(studentId: string): Promise<Loaded<{ today: string; fees: ChildFees | null }>> {
  return request(`/api/parent/children/${encodeURIComponent(studentId)}/fees`, (b) => ({
    today: typeof b.today === "string" ? b.today : "",
    fees: (b.fees ?? null) as ChildFees | null,
  }));
}

/** The note a payment for these months carries, such as NG4127-DEC, from the database. */
export function fetchPayNote(studentId: string, months: string[]): Promise<Loaded<string>> {
  const query = new URLSearchParams({ months: months.join(",") });
  return request(`/api/parent/children/${encodeURIComponent(studentId)}/fees/note?${query.toString()}`, (b) => String(b.note ?? ""));
}

/** The family's "I've paid": it then waits for the school to confirm. */
export function sendPaid(
  studentId: string,
  paid: { way: "upi" | "bank_transfer"; reference: string; paidOn: string; months: string[]; amount: string },
): Promise<Loaded<{ note: string }>> {
  return request(`/api/parent/children/${encodeURIComponent(studentId)}/fees/claim`, (b) => ({ note: String(b.note ?? "") }), post(paid));
}

/** The child's years for the fee certificate for income tax, the newest first (docs/fees.md, part 9); none when the school takes fees at the office. */
export function fetchTaxYears(studentId: string): Promise<Loaded<{ today: string; years: TaxYear[] }>> {
  return request(`/api/parent/children/${encodeURIComponent(studentId)}/fees/tax`, (b) => ({
    today: typeof b.today === "string" ? b.today : "",
    years: Array.isArray(b.years) ? (b.years as TaxYear[]) : [],
  }));
}

/** Makes the certificate for one year, or gives the one that is still right. Printing takes a few seconds. */
export function getTaxCertificate(studentId: string, year: number): Promise<Loaded<{ number: string }>> {
  return request(`/api/parent/children/${encodeURIComponent(studentId)}/fees/tax`, (b) => ({ number: String(b.number ?? "") }), post({ year }));
}
