import { notFound } from "next/navigation";
import { readParentsOnRecord } from "@/lib/admissions/parent-sign-in-state";
import { todayInIndia } from "@/lib/attendance/register";
import { registersIKeep } from "@/lib/attendance/takers";
import { sentInWords } from "@/lib/notices/compose";
import { PAGE_GUTTER } from "@/lib/page-frame";
import { can } from "@/lib/permissions/check";
import { ASK_ADMIN_WORDS, offersSetup } from "@/lib/requests/ask-admin";
import { lateWorkLine } from "@/lib/requests/late";
import { isId } from "@/lib/requests/compose";
import { COVER_WORDS, goesToRegisterOnAccept, offersIllDoIt, opensRegister, registerHref, registerRequestActions, takesRegisterWhenAsked } from "@/lib/requests/cover";
import {
  acceptedLine,
  actionsFor,
  authorOf,
  closingLine,
  departmentInWords,
  isDepartmentKind,
  isDepartmentRequest,
  isOfficeRequest,
  mayHand,
  mayRelease,
  MESSAGES_WORDS,
  withWhom,
} from "@/lib/requests/messages";
import { quietWarning } from "@/lib/requests/quiet";
import {
  readConfirmedParentUsers,
  readConversation,
  staffMe,
  readDepartmentPeopleToday,
  readHandToToday,
  type DepartmentPerson,
  type RequestMessage,
  type RequestSummary,
} from "@/lib/requests/read";
import { keptLine } from "@/lib/requests/standing";
import { signInFix, type SignInFix as Fix } from "@/lib/requests/sign-in-fix";
import { isAdminRole } from "@/lib/roles";
import { dayInWords } from "@/lib/school/dates";
import { staffForPage } from "@/lib/school/staff-actor";
import { readSchoolSettings } from "@/lib/settings/read";
import { ABSENCE_WORDS, dayName, firstNameOf, isAbsenceNote, registerOffer, type RegisterOffer } from "@/lib/requests/absence";
import { readData } from "@/lib/supabase/read-guard";
import { childOf, readNames, readSectionLabel } from "../names";
import ClaimOnOpen from "./ClaimOnOpen";
import ConversationControls from "./ConversationControls";
import HandingControls from "./HandingControls";
import RegisterNoteControls from "./RegisterNoteControls";
import PreparedReply from "./PreparedReply";
import { readPreparedReply } from "./prepared";
import { readMyStandingAnswers, type ShownStandingAnswer } from "./standing";
import SignInFix from "./SignInFix";

export const metadata = { title: "Conversation — Rahat" };

const words = MESSAGES_WORDS;
const talk = MESSAGES_WORDS.conversation;

/** How long after sending the quiet-hours line still shows on ?sent=1: it speaks of "now". */
const QUIET_LINE_MINUTES = 15;

/**
 * One conversation, for a member of staff who is one of its two sides
 * (requests, capability 3, R4; the owner's answers 20 and 21 of 9 November
 * 2026): what it is and with whom, every message in order with Rahat's own
 * lines among them, and, while it is open, what their side may press. Either
 * side writes again and marks it done; the asker takes it back; the
 * recipient declines with a reason and takes on something to do ("I'll do
 * it"). Each is one server action (app/actions/requests.ts), and the database
 * checks every rule again. A closed conversation says how it closed.
 *
 * A department's request (the office's included) is handled by the first
 * person in the department to open it (ClaimOnOpen), with no button to
 * press (the owner, 21 November 2026); anyone else in it is told who is
 * handling it and may still write. The admin, reading a department they are
 * not in, is told nobody is handling it yet and that answering makes it
 * theirs: opening it to look does not. Its asker, a member of staff, is told
 * who is handling it once someone is. The department's head, and the admin,
 * hand it to someone else in the department today ("Hand to"); whoever is
 * handling it, the head and the admin put it back for the others ("Back to
 * the others"; HandingControls, D4 part two).
 * Just after sending (?sent=1) the asker is told whom it went to, and,
 * inside the school's quiet hours, when they are likely to see it.
 *
 * The office's side of an open conversation about a child carries what Rahat
 * found wrong with the child's parent's sign-in, with "Send again" for a
 * sign-in never used (R9; lib/requests/sign-in-fix.ts). A colleague's open
 * conversation addressed to the admin offers them the School set-up pages and
 * the Rahat bar, where the change is made (R9; lib/requests/ask-admin.ts);
 * one the admin reads as a reader of a department does not (#935).
 *
 * A cover request (R8: "Could you take 4-A's attendance today?") says that
 * Rahat closes it once that register is taken, and offers its recipient the
 * register; their Accept opens it. Someone who doesn't normally take
 * that register can take it on its day once they have pressed Accept
 * (#718): before that, and on an earlier day, the register isn't offered to
 * them, and a cover for a later day says when it opens. Someone it is not
 * for, who is not a teacher, is offered Reply and Decline only (#1263).
 *
 * A family's absence note (R7, lib/requests/absence.ts) offers its recipient
 * the day's register under the messages, while it can still change: "Add to
 * today's register note" for a reason, "Mark Aarav present" for "was at
 * school" (RegisterNoteControls); after that it says so and proposes nothing.
 *
 * A reply Rahat prepared on it (R12, lib/requests/prepared.ts), or one the
 * person asked Rahat for, shows above the buttons while the conversation is
 * open, when it was written since the last message (PreparedReply).
 *
 * Under the person's own typed answer to a parent's question, when Rahat
 * keeps it for the other parents of that Section or teaching group who ask
 * the same, a line says so, until when, and how often it was given again
 * (R13, lib/requests/standing.ts). Only its author reads it.
 *
 * Anyone else, a conversation of another school, or an address that is not a
 * conversation's id gets "This page doesn't exist": row-level security hides
 * it, so Rahat never says whether it exists (#228). The school is the one in
 * the address (#34).
 */
export default async function ConversationPage({
  params,
  searchParams,
}: {
  params: Promise<{ school: string; requestId: string }>;
  searchParams: Promise<{ sent?: string | string[] }>;
}) {
  const { school, requestId } = await params;
  const { sent } = await searchParams;
  const actor = await staffForPage(school);
  if (!actor) notFound();
  const {
    data: { user },
  } = await actor.supabase.auth.getUser();
  if (!user || !isId(requestId)) notFound();
  // A question the person's own family wrote from the parent side opens as theirs: never claimed, declined or answered as the office (#934).
  const conversation = await readConversation(actor.supabase, requestId, await staffMe(actor.supabase, actor.staffId));
  if (!conversation || conversation.request.schoolId !== actor.schoolId) notFound();

  const r = conversation.request;
  const names = await readNames(actor, [r]);
  const child = childOf(r);
  const childName = child ? names.children.get(child) : undefined;
  const actions = actionsFor(r, actor.staffId);
  const justSent = sent === "1" && r.side === "asker" && r.state === "open";
  const quiet = justSent && conversation.messages.length === 1 ? await quietLine(actor, r) : null;
  const closing = closingLine(r);
  const accepted = acceptedLine(r, { userId: user.id, names: names.staff });
  const office = isOfficeRequest(r) ? r.recipient : null;
  // A department's request, on its receiving side or to its asker: who is handling it.
  const shared = isDepartmentKind(r.recipient) && r.state === "open" ? r.recipient! : null;
  const inDepartment = shared?.departmentId ? names.myDepartments.has(shared.departmentId) : false;
  // Who runs a department's list: its head today, or the admin (hand_request() and release_request() check again).
  const admin = isAdminRole(actor.role);
  const runs = (departmentId: string) => admin || names.myDepartments.get(departmentId)?.head === true;
  // Opening it makes the person handle it (ClaimOnOpen), and the claim redraws the page; until it
  // does, "Hand back" already shows for them, and the database refuses it if the claim lost.
  const claimsOnOpen = shared !== null && isDepartmentRequest(r) && shared.claimedBy === null && inDepartment && r.askerStaffId !== actor.staffId;
  const canHand = mayHand(r, runs);
  const canRelease = mayRelease(r, actor.staffId, runs) || claimsOnOpen;
  // "Hand to" offers the department's people today, leaving out the person, its asker, whoever is
  // handling it and, on a family's message, a member of staff who is the child's own parent.
  const handTo: DepartmentPerson[] = canHand && shared?.departmentId ? await handToPeople(actor, r, shared.departmentId, shared.claimedBy) : [];
  // A cover request: the Section's register it closes by, and where it opens.
  const today = todayInIndia();
  const coverLabel = r.closesBy === "register" && r.aboutSectionId && r.aboutOn ? await readSectionLabel(actor, r.aboutSectionId) : null;
  const register = coverLabel && r.aboutSectionId && r.aboutOn ? registerHref(school, r.aboutSectionId, r.aboutOn, today) : null;
  // Whether its recipient keeps that register anyway (its Class teacher, the admin), or takes it on its day once they pressed Accept (#718),
  // which only a teacher does (Harsh, 8 December 2026).
  const coverOf =
    r.closesBy === "register" && r.side === "recipient" && r.aboutSectionId && r.aboutOn
      ? {
          takesIt: (await registersIKeep(actor.supabase)).has(r.aboutSectionId),
          accepted: r.recipient?.accepted === true,
          teacher: takesRegisterWhenAsked(actor.role),
          day: r.aboutOn,
          today,
        }
      : null;
  // Someone not a teacher whom it reached anyway is offered neither Accept, which would open nothing, nor Done, which would close
  // it as if the register were taken (Harsh, 8 December 2026; #1263): only Reply and Decline.
  const notForThem = r.state === "open" && coverOf !== null && !offersIllDoIt(coverOf);
  const shown = coverOf !== null ? registerRequestActions(actions, coverOf) : actions;
  // A family's absence note: what it offers about the day's register.
  const registerNote = await registerFor(actor, r, child, conversation.messages);
  // The reply Rahat prepared since the last message, while the person may still write.
  const prepared = actions.reply ? await readPreparedReply(actor.supabase, actor.schoolId, r) : null;
  // The office's side, about a child: what Rahat found wrong with the child's parent's sign-in (R9).
  const fix = office && r.state === "open" && child && can(actor, "pupils.admit") ? await preparedSignInFix(actor, child) : null;
  const setup = offersSetup(r, admin, actor.staffId);
  // The person's typed answers kept for other parents (R13): only a recipient answering a family's question has any.
  const standing = r.side === "recipient" && r.askerKind === "family" ? await readMyStandingAnswers(actor, r.id) : new Map<string, ShownStandingAnswer>();
  const now = Date.now();

  const details = [
    isAbsenceNote(r) ? words.absenceNote : words.kinds[r.kind],
    withWhom(r),
    childName ? words.about(childName) : null,
    r.neededBy ? words.neededBy(dayInWords(r.neededBy) ?? r.neededBy) : null,
  ].filter(Boolean);

  return (
    <section className={`${PAGE_GUTTER} py-12 md:py-16`}>
      <a href={`/${school}/messages`} className="text-[15px] text-muted hover:text-text underline underline-offset-4 decoration-muted/40">
        {talk.back}
      </a>
      {justSent ? (
        <div role="status" className="mt-4 max-w-[860px] rounded-md border border-border bg-primary-tint px-5 py-3 text-[18px] leading-[1.5] text-text">
          <p>{talk.sent(sentTo(r))}</p>
          {quiet ? <p className="mt-1 text-[15px] text-muted">{quiet}</p> : null}
        </div>
      ) : null}

      <h1 className="mt-4 font-heading font-semibold text-text text-[32px] leading-[1.15] tracking-tight">{r.title}</h1>
      <p className="mt-2 text-muted text-[15px] leading-[1.5]">{details.join(" · ")}</p>
      {r.state === "open" && coverLabel && r.aboutOn ? (
        <p className="mt-1 text-muted text-[15px] leading-[1.5]">{COVER_WORDS.conversation.closesByRegister(coverLabel, r.aboutOn, today)}</p>
      ) : null}
      {r.state === "open" ? (
        <p className="mt-1 text-muted text-[15px] leading-[1.5]">
          {/* Late work never closes itself for silence: it moves up the line once late (lib/requests/late.ts). */}
          {lateWorkLine(r) ?? talk.closes(dayInWords(r.expiresOn) ?? r.expiresOn)}
        </p>
      ) : null}
      {r.state === "open" && coverLabel && register && coverOf && opensRegister(coverOf) ? (
        <a
          href={register}
          aria-label={`${COVER_WORDS.conversation.openRegister} of ${coverLabel}`}
          className="mt-4 inline-flex min-h-[44px] items-center rounded-md border border-edge bg-bg px-4 py-2 text-[15px] font-medium text-text hover:border-muted focus:outline-none focus-visible:outline-2 focus-visible:outline-primary focus-visible:outline-offset-2"
        >
          {COVER_WORDS.conversation.openRegister}
        </a>
      ) : null}
      {notForThem && coverLabel ? <p className="mt-3 text-[15px] text-text">{COVER_WORDS.conversation.notATeacher(coverLabel)}</p> : null}
      {r.state === "open" && coverLabel && coverOf && !coverOf.takesIt && coverOf.teacher && coverOf.accepted && coverOf.day > today ? (
        <p className="mt-3 text-[15px] text-text">{COVER_WORDS.conversation.opensOnTheDay(coverLabel, coverOf.day, today)}</p>
      ) : null}
      {shared && isDepartmentRequest(r) ? (
        shared.claimedBy === null ? (
          inDepartment ? (
            <ClaimOnOpen school={school} requestId={r.id} department={departmentInWords(shared)} />
          ) : admin ? (
            // Only the admin, outside the department, handles it by answering. Anyone else who reads it here never
            // does; a question their own family wrote reads as theirs and never comes here (#934).
            <p className="mt-3 max-w-[860px] text-[15px] text-text">{talk.nobodyHandlingOutside(departmentInWords(shared))}</p>
          ) : null
        ) : shared.claimedBy === actor.staffId ? (
          <p className="mt-3 text-[15px] text-text">{talk.handlingYou(departmentInWords(shared))}</p>
        ) : (
          <p role="note" className="mt-3 max-w-[860px] rounded-md border border-edge bg-surface px-4 py-2.5 text-[15px] text-text">
            {talk.handlingOther(names.staff.get(shared.claimedBy) ?? words.aColleagueStart)}
          </p>
        )
      ) : shared && r.side === "asker" && shared.claimedBy !== null ? (
        <p className="mt-3 text-[15px] text-text">{talk.handlingForAsker(names.staff.get(shared.claimedBy) ?? words.aColleagueStart)}</p>
      ) : null}
      {shared && (canHand || canRelease) ? (
        <HandingControls
          school={school}
          requestId={r.id}
          department={departmentInWords(shared)}
          people={handTo}
          canHand={canHand}
          canRelease={canRelease}
          holdsIt={shared.claimedBy === actor.staffId || claimsOnOpen}
        />
      ) : null}

      {fix && child ? <SignInFix school={school} studentId={child} first={firstName(childName ?? "")} fix={fix} /> : null}
      {setup ? (
        <aside aria-label={ASK_ADMIN_WORDS.conversation.heading} className="mt-6 max-w-[860px] rounded-md border border-border bg-surface px-5 py-4">
          <p className="text-[15px] font-medium text-muted">{ASK_ADMIN_WORDS.conversation.heading}</p>
          <p className="mt-1 text-[18px] leading-[1.5] text-text">{ASK_ADMIN_WORDS.conversation.lead}</p>
          <div className="mt-3 flex flex-wrap gap-3">
            <a href={`/${school}/admin/staff`} className={SETUP_LINK}>
              {ASK_ADMIN_WORDS.conversation.staff}
            </a>
            <a href={`/${school}/admin/teaching`} className={SETUP_LINK}>
              {ASK_ADMIN_WORDS.conversation.teaching}
            </a>
          </div>
          <p className="mt-3 text-[15px] leading-[1.5] text-muted">{ASK_ADMIN_WORDS.conversation.bar}</p>
        </aside>
      ) : null}

      <ol className="mt-8 flex max-w-[860px] flex-col gap-4">
        {conversation.messages.map((m) => (
          <Message key={m.id} m={m} r={r} userId={user.id} kept={standing.get(m.id)} now={now} />
        ))}
      </ol>

      {registerNote ? (
        <RegisterNoteControls
          school={school}
          offer={registerNote.offer}
          where={registerNote.where}
          dayLabel={registerNote.dayLabel}
          childName={childName ? firstNameOf(childName) : ABSENCE_WORDS.staff.theChild}
          askerName={r.askerName}
        />
      ) : null}

      {prepared ? <PreparedReply school={school} card={prepared} /> : null}

      {accepted && r.state === "open" ? <p className="mt-4 max-w-[860px] text-[15px] font-medium text-text">{accepted}</p> : null}
      {r.state !== "open" ? (
        <div className="mt-6 max-w-[860px] border-t border-border pt-4 text-[18px] leading-[1.5] text-text">
          {closing ? <p>{closing}</p> : null}
          {r.closedAt ? <p className="mt-1 text-[15px] text-muted">{talk.closedOn(sentInWords(r.closedAt))}</p> : null}
        </div>
      ) : prepared ? null : (
        // While Rahat's prepared reply waits, its card's Send, Edit and
        // Decline are the page's one set of buttons; declining it brings
        // these back (#765).
        <ConversationControls
          school={school}
          requestId={r.id}
          actions={shown}
          acceptLabel={coverOf ? COVER_WORDS.conversation.accept : undefined}
          afterAccept={coverOf && goesToRegisterOnAccept(coverOf) ? register : null}
          replyLabel={r.side === "recipient" && !conversation.messages.some((m) => m.side === "recipient") ? talk.firstReply : talk.reply}
        />
      )}
    </section>
  );
}

/** One message: the person's own on the right in the wine tint, the other side's on the left, Rahat's lines in grey between. */
function Message({ m, r, userId, kept, now }: { m: RequestMessage; r: RequestSummary; userId: string; kept?: ShownStandingAnswer; now: number }) {
  const who = authorOf(m, userId, r);
  const when = sentInWords(m.sentAt);
  if (m.side === "rahat") {
    return (
      <li className="self-center text-center text-[15px] leading-[1.5] text-muted">
        <p>{m.body}</p>
        <p className="mt-0.5">{when}</p>
      </li>
    );
  }
  const mine = who === talk.you;
  return (
    <li className={`flex max-w-[680px] flex-col gap-1 ${mine ? "self-end items-end" : "self-start items-start"}`}>
      <p className="text-[15px] leading-[1.5] text-muted">
        <span className="font-medium text-text">{who}</span> · {when}
      </p>
      <p
        className={`whitespace-pre-wrap rounded-xl border px-4 py-3 text-[18px] leading-[1.55] text-text ${
          mine ? "border-transparent bg-primary-tint" : "border-border bg-surface"
        }`}
      >
        {m.body}
      </p>
      {kept ? <p className="max-w-[560px] text-right text-[15px] leading-[1.5] text-muted">{keptLine(kept.kept, kept.parents, now)}</p> : null}
    </li>
  );
}

/**
 * What a family's absence note offers about the day's register, from the
 * mark as it stands, to whoever takes the child's register on that day
 * (may_take_register(); audit F-046), whomever the note was sent to, their
 * own family's note included (#934); null for any other conversation and
 * for anyone else. A failed read throws, as every page read does.
 */
async function registerFor(
  actor: NonNullable<Awaited<ReturnType<typeof staffForPage>>>,
  r: RequestSummary,
  child: string | null,
  messages: readonly RequestMessage[],
): Promise<{ offer: RegisterOffer; where: { sectionId: string; studentId: string; day: string } | null; dayLabel: string } | null> {
  // Whoever takes the child's register that day has the offer, below, whomever the note was sent to: a Class
  // teacher keeps it on a note their own family sent, which Rahat sends to the office or a co-Class teacher (#934).
  if (!isAbsenceNote(r) || !child) return null;
  const today = todayInIndia();
  const mark = readData(
    await actor.supabase
      .from("attendance")
      .select("section_id, status, notes")
      .eq("school_id", actor.schoolId)
      .eq("student_id", child)
      .eq("day", r.aboutOn)
      .maybeSingle(),
  );
  // The buttons follow the child's own register on that day: the Section of
  // the mark, or of the child's place that day while nobody has marked them.
  const sectionId =
    mark?.section_id ??
    readData(
      await actor.supabase
        .from("enrollments")
        .select("section_id")
        .eq("school_id", actor.schoolId)
        .eq("student_id", child)
        .lte("valid_from", r.aboutOn)
        .or(`valid_to.is.null,valid_to.gte.${r.aboutOn}`)
        .limit(1)
        .maybeSingle(),
    )?.section_id;
  if (!sectionId || !readData(await actor.supabase.rpc("may_take_register", { p_section: sectionId, p_day: r.aboutOn }))) return null;
  const reason = messages.find((m) => m.side === "asker")?.body ?? null;
  return {
    offer: registerOffer(r, mark, reason, today, actor.staffId),
    where: mark ? { sectionId: mark.section_id, studentId: child, day: r.aboutOn } : null,
    dayLabel: dayName(r.aboutOn, today),
  };
}

const SETUP_LINK =
  "inline-flex min-h-[44px] items-center rounded-md border border-edge bg-bg px-4 py-2 text-[15px] font-medium text-text hover:border-muted focus:outline-none focus-visible:outline-2 focus-visible:outline-primary focus-visible:outline-offset-2";

const firstName = (name: string) => name.trim().split(/\s+/)[0] || "the child";

/**
 * What is wrong with the child's parent's sign-in, read through the clerk's
 * own client (whoever admits children reads the school's parents), and the
 * sign-in's own dates with the secret key (lib/admissions/parent-sign-in-state.ts).
 * A failed read leaves it out: it is a help beside the conversation, not the
 * conversation.
 */
async function preparedSignInFix(actor: NonNullable<Awaited<ReturnType<typeof staffForPage>>>, studentId: string): Promise<Fix | null> {
  try {
    return signInFix(await readParentsOnRecord(actor.supabase, actor.schoolId, studentId));
  } catch (e) {
    console.error("[messages] couldn't read the parent's sign-in for the office:", e instanceof Error ? e.message : "unknown error");
    return null;
  }
}

/** Whom it went to, as "Sent to …" says it: "Ritu Sharma, Class teacher of 3-A", "the office". */
function sentTo(r: RequestSummary): string {
  if (!r.recipient || r.recipient.kind === "office") return "the office";
  return r.recipient.label ? `${r.recipient.name}, ${r.recipient.label}` : r.recipient.name;
}

/**
 * The quiet-hours line just after sending, when it went inside the school's
 * quiet hours and is still fresh; the line speaks of now. A failed read of
 * the settings leaves it out: the request was sent either way.
 */
async function quietLine(actor: NonNullable<Awaited<ReturnType<typeof staffForPage>>>, r: RequestSummary): Promise<string | null> {
  const sentAt = new Date(r.sentAt);
  if (Date.now() - sentAt.getTime() > QUIET_LINE_MINUTES * 60_000) return null;
  try {
    const settings = await readSchoolSettings(actor.supabase, actor.schoolId);
    return quietWarning(sentAt, settings.quietHours, r.recipient?.name ?? "The office");
  } catch (e) {
    console.error("[messages] couldn't read the quiet hours for the sender's line:", e instanceof Error ? e.message : "unknown error");
    return null;
  }
}

/**
 * Whom "Hand to" offers: the department's people today whom hand_request()
 * takes (readHandToToday(): never the asker or, for a family's message, the
 * child's own parents, and for a salary question only those who look after
 * salaries, audit F-129), but the person and whoever has it.
 */
async function handToPeople(
  actor: NonNullable<Awaited<ReturnType<typeof staffForPage>>>,
  r: RequestSummary,
  departmentId: string,
  claimedBy: string | null,
): Promise<DepartmentPerson[]> {
  const [people, parents, takes] = await Promise.all([
    readDepartmentPeopleToday(actor.supabase, actor.schoolId, departmentId, todayInIndia()),
    r.askerKind === "family" && r.askerStudentId ? readConfirmedParentUsers(actor.supabase, actor.schoolId, r.askerStudentId) : Promise.resolve(new Set<string>()),
    readHandToToday(actor.supabase, r.id),
  ]);
  return people.filter(
    (p) => takes.has(p.staffId) && p.staffId !== actor.staffId && p.staffId !== r.askerStaffId && p.staffId !== claimedBy && !parents.has(p.userId),
  );
}
