import { notFound } from "next/navigation";
import { todayInIndia } from "@/lib/attendance/register";
import { PAGE_GUTTER, PROSE } from "@/lib/page-frame";
import { isId } from "@/lib/requests/compose";
import { DAY_AFTER_WORDS, SOMEONE_INSIDE } from "@/lib/leaving/day-after-card";
import { ASK_ADMIN_WORDS } from "@/lib/requests/ask-admin";
import { ASK_CHANGE_WORDS, offersAskChange, pageIdFrom } from "@/lib/staff-page/ask-change";
import { COVER_WORDS, colleaguesToAsk, coverDayOk, registerHref } from "@/lib/requests/cover";
import { NAMED_ROLES } from "@/lib/attendance/naming";
import { MESSAGES_WORDS } from "@/lib/requests/messages";
import { NOTICE_REPLY_WORDS, offersReply, replyTitle } from "@/lib/requests/notice-reply";
import { readRequestDepartments, readRequestPeople, withDepartments } from "@/lib/requests/read";
import { staffForPage } from "@/lib/school/staff-actor";
import { readData } from "@/lib/supabase/read-guard";
import { readSectionLabel } from "../names";
import { staffNotices } from "../../notices/received";
import { readLeaverCards } from "../../leaving-notice-reads";
import { staffLateWork } from "../../requests-reads";
import { LATE_COMPOSE_WORDS, LATE_ITEM_WORDS, lateAskee, lateAskRoute } from "@/lib/requests/late";
import NewMessageForm from "./NewMessageForm";

export const metadata = { title: "New message — Rahat" };

const words = MESSAGES_WORDS.compose;

/**
 * New message, for every member of staff (requests, capability 3, R4; the
 * owner's answer 20 of 9 November 2026: "'New message' picks from the people
 * they may write to"). The picker is the address book the database answers
 * for the person (request_people(), migration 20261110150000): the office and
 * every colleague on Rahat; and, about a child (?child=), that child's
 * parents when the child is within the person's reach for notices and a
 * parent is on Rahat, and the child's Class teacher and subject teachers
 * first. Nobody is offered a leaver, a child or themselves, and sending
 * checks the choice again. The school's other departments come right after
 * the office (request_departments(), migration 20261121180000): those
 * switched on with someone on Rahat in them besides the person, each with
 * what it is for.
 *
 * The child is found on the form (GET /api/notices/children, the children
 * within the person's reach for notices), or arrives in the address from a
 * child's page; one of another school, or not a child's id, is left out.
 * The school is the one in the address (#34).
 *
 * COVER (R8): from a register's "Ask a colleague to take it"
 * (?register=<Section>&day=<day>), the same form asks one colleague to take
 * that Section's attendance on that day, today or within two weeks: something
 * to do, needed by that day, closed by Rahat once the register is taken
 * (lib/requests/cover.ts). Only colleagues are offered. A Section that is not
 * the school's, or a day outside that window, opens the ordinary form.
 *
 * ASK THE ADMIN (R9): from "Your responsibilities" on the home page
 * (?setup=1), the same form writes to the school's admin only, as something
 * to do titled "My responsibilities", nothing about a child
 * (lib/requests/ask-admin.ts). A school with no admin on Rahat says so.
 *
 * REPLY TO A NOTICE (R10): from "Reply to <sender>" on a notice that reached
 * the person from another member of staff (?notice=), the same form writes
 * to that sender only, a question titled "Re: <the notice's title>", nothing
 * about a child (lib/requests/notice-reply.ts). A sender no longer on Rahat
 * is said so; a notice that did not reach the person opens the ordinary form.
 *
 * ASK IN MESSAGES (R10's second part): from "Ask in Messages" on a notice to
 * one child's parents (?child=<id>&from=notice), the ordinary form about that
 * child, with the family chosen and the words typed on the notice carried
 * over by the browser (lib/requests/notice-ask.ts), never through the address.
 *
 * REQUEST CHANGE (the memory page plan, P6): from "Request change" on her own
 * staff page (?page=<her staff id>; lib/staff-page/ask-change.ts), the same
 * form writes to the school's admin only, as something to do titled "My page",
 * nothing about a child. Not for the admin, who changes the records in School
 * set-up; any other id opens the ordinary form.
 *
 * ASK THE ADMIN ABOUT A LEAVER (the leaving plan, L14): from the principal's
 * day-after card in Waiting for you (?leaver=<staff id>;
 * lib/leaving/day-after-card.ts), the same form writes to the school's admin
 * only, a question titled "After <name> left", saying who left, when and how
 * many things still point at them, never what they are. It opens only while
 * that card is the principal's (leaver_cards()); otherwise the ordinary form.
 *
 * ASK ABOUT LATE WORK: from "Ask <name>" on a late item in Waiting for you
 * (?late=<request>; lib/requests/late.ts), for the one above or the principal
 * who may not open the late conversation: the same form writes to whoever has
 * it (or the department nobody in which has taken it) only, a question titled
 * "About: <its title>". A salary question nobody has taken is asked of Finance
 * for its Payslips job, so only those who look after salaries read the new
 * conversation (lateAskRoute(); audit F-034 b and F-129). A request that is
 * not late work waiting for the person opens the ordinary form.
 */
export default async function NewMessagePage({
  params,
  searchParams,
}: {
  params: Promise<{ school: string }>;
  searchParams: Promise<{
    child?: string | string[];
    register?: string | string[];
    day?: string | string[];
    setup?: string | string[];
    notice?: string | string[];
    from?: string | string[];
    late?: string | string[];
    leaver?: string | string[];
    page?: string | string[];
  }>;
}) {
  const { school } = await params;
  const { child, register, day, setup, notice, from, late, leaver, page } = await searchParams;
  const actor = await staffForPage(school);
  if (!actor) notFound();
  const today = todayInIndia();

  // A cover request for a Section's register, when the address names one of the school's.
  const coverSection = typeof register === "string" && isId(register) && coverDayOk(day, today) ? register.toLowerCase() : null;
  const coverLabel = coverSection ? await readSectionLabel(actor, coverSection) : null;
  if (coverSection && coverLabel && typeof day === "string") {
    // Teachers only (Harsh, 8 December 2026): the same Teacher and Principal kinds who may be named for a day.
    const teacherStaffIds = new Set(
      (readData(await actor.supabase.from("staff").select("id").eq("school_id", actor.schoolId).in("role", [...NAMED_ROLES])) ?? []).map((t) => t.id),
    );
    const people = colleaguesToAsk(await readRequestPeople(actor.supabase, actor.schoolId, "staff", null), {
      meStaffId: actor.staffId,
      teacherStaffIds,
    });
    const cover = COVER_WORDS.compose;
    const back = registerHref(school, coverSection, day, today);
    return (
      <section className={`${PAGE_GUTTER} py-12 md:py-16`}>
        <a href={back} className="text-[15px] text-muted hover:text-text underline underline-offset-4 decoration-muted/40">
          {cover.back(coverLabel)}
        </a>
        <h1 className="mt-4 font-heading font-semibold text-text text-[32px] leading-[1.15] tracking-tight">{cover.title(coverLabel)}</h1>
        <p className={`mt-3 text-muted text-[18px] leading-[1.55] ${PROSE}`}>{cover.intro(coverLabel, day, today)}</p>
        <NewMessageForm
          school={school}
          schoolId={actor.schoolId}
          people={people}
          about={null}
          today={today}
          cover={{ sectionId: coverSection, label: coverLabel, day, back }}
        />
      </section>
    );
  }

  // The school's admins on Rahat, as the address book offers them.
  const adminPeople = async () => {
    const admins = new Set(
      (
        readData(
          await actor.supabase
            .from("staff")
            .select("id")
            .eq("school_id", actor.schoolId)
            .eq("role", "admin")
            .or(`left_on.is.null,left_on.gte.${today}`),
        ) ?? []
      ).map((a) => a.id),
    );
    return (await readRequestPeople(actor.supabase, actor.schoolId, "staff", null)).filter(
      (p) => p.kind === "staff" && p.staffId !== null && admins.has(p.staffId),
    );
  };

  // "Ask the admin" from Your responsibilities: the school's admins only, as something to do.
  if (setup === "1") {
    const ask = ASK_ADMIN_WORDS.compose;
    const back = `/${school}`;
    const people = await adminPeople();
    return (
      <section className={`${PAGE_GUTTER} py-12 md:py-16`}>
        <a href={back} className="text-[15px] text-muted hover:text-text underline underline-offset-4 decoration-muted/40">
          {ask.back}
        </a>
        <h1 className="mt-4 font-heading font-semibold text-text text-[32px] leading-[1.15] tracking-tight">{ask.heading}</h1>
        {people.length > 0 ? (
          <>
            <p className={`mt-3 text-muted text-[18px] leading-[1.55] ${PROSE}`}>{ask.intro}</p>
            <NewMessageForm school={school} schoolId={actor.schoolId} people={people} about={null} today={today} setup={{ back }} />
          </>
        ) : (
          <p className={`mt-3 text-text text-[18px] leading-[1.55] ${PROSE}`}>
            {ask.none}{" "}
            <a href={`/${school}/messages/new`} className="underline underline-offset-4 decoration-muted/60 hover:decoration-text">
              {words.title}
            </a>
          </p>
        )}
      </section>
    );
  }

  // "Request change" on her own staff page: the school's admins only, as something to do titled "My page".
  // Another person's id opens the ordinary form: only she asks for changes to her page.
  const pageId = pageIdFrom(page);
  if (pageId && pageId === actor.staffId && offersAskChange(actor.role, true)) {
    const ask = ASK_CHANGE_WORDS;
    const back = `/${school}/staff/${pageId}`;
    const people = await adminPeople();
    return (
      <section className={`${PAGE_GUTTER} py-12 md:py-16`}>
        <a href={back} className="text-[15px] text-muted hover:text-text underline underline-offset-4 decoration-muted/40">
          {ask.back}
        </a>
        <h1 className="mt-4 font-heading font-semibold text-text text-[32px] leading-[1.15] tracking-tight">{ask.heading}</h1>
        {people.length > 0 ? (
          <>
            <p className={`mt-3 text-muted text-[18px] leading-[1.55] ${PROSE}`}>{ask.intro}</p>
            <NewMessageForm school={school} schoolId={actor.schoolId} people={people} about={null} today={today} setup={{ back, title: ask.title }} />
          </>
        ) : (
          <p className={`mt-3 text-text text-[18px] leading-[1.55] ${PROSE}`}>
            {ASK_ADMIN_WORDS.compose.none}{" "}
            <a href={`/${school}/messages/new`} className="underline underline-offset-4 decoration-muted/60 hover:decoration-text">
              {words.title}
            </a>
          </p>
        )}
      </section>
    );
  }

  // "Ask the admin" from the principal's day-after card: the school's admins only, while that card is theirs.
  const leaverId = typeof leaver === "string" && isId(leaver) ? leaver.toLowerCase() : null;
  const card = leaverId ? (await readLeaverCards(actor)).find((c) => c.staff_id === leaverId && c.reached_as === "principal") : undefined;
  if (card) {
    const ask = DAY_AFTER_WORDS.compose;
    const back = `/${school}`;
    const name = card.name?.trim() || SOMEONE_INSIDE;
    const people = await adminPeople();
    return (
      <section className={`${PAGE_GUTTER} py-12 md:py-16`}>
        <a href={back} className="text-[15px] text-muted hover:text-text underline underline-offset-4 decoration-muted/40">
          {ask.back}
        </a>
        <h1 className="mt-4 font-heading font-semibold text-text text-[32px] leading-[1.15] tracking-tight">{ask.heading(name)}</h1>
        {people.length > 0 ? (
          <>
            <p className={`mt-3 text-muted text-[18px] leading-[1.55] ${PROSE}`}>{ask.intro(name, card.left_on, card.things)}</p>
            <NewMessageForm
              school={school}
              schoolId={actor.schoolId}
              people={people}
              about={null}
              today={today}
              reply={{ back, title: ask.title(name), legend: ask.toLegend, hint: ask.toHint }}
            />
          </>
        ) : (
          <p className={`mt-3 text-text text-[18px] leading-[1.55] ${PROSE}`}>
            {ask.none}{" "}
            <a href={`/${school}/messages/new`} className="underline underline-offset-4 decoration-muted/60 hover:decoration-text">
              {ask.other}
            </a>
          </p>
        )}
      </section>
    );
  }

  // "Reply to <sender>" from a notice that reached the person: its sender only.
  const replyTo = typeof notice === "string" && isId(notice) ? notice.toLowerCase() : null;
  const reached = replyTo ? ((await staffNotices(school)) ?? []).find((r) => r.notice_id === replyTo && offersReply(r)) : undefined;
  if (reached) {
    const reply = NOTICE_REPLY_WORDS.compose;
    const back = `/${school}/notices/${reached.notice_id}`;
    const people = (await readRequestPeople(actor.supabase, actor.schoolId, "staff", null)).filter(
      (p) => p.kind === "staff" && p.staffId === reached.sender_staff_id,
    );
    return (
      <section className={`${PAGE_GUTTER} py-12 md:py-16`}>
        <a href={back} className="text-[15px] text-muted hover:text-text underline underline-offset-4 decoration-muted/40">
          {reply.back}
        </a>
        <h1 className="mt-4 font-heading font-semibold text-text text-[32px] leading-[1.15] tracking-tight">
          {reply.heading(reached.sender_name)}
        </h1>
        {people.length > 0 ? (
          <>
            <p className={`mt-3 text-muted text-[18px] leading-[1.55] ${PROSE}`}>{reply.intro(reached.title, reached.sender_name)}</p>
            <NewMessageForm
              school={school}
              schoolId={actor.schoolId}
              people={people}
              about={null}
              today={today}
              reply={{ back, title: replyTitle(reached.title) }}
            />
          </>
        ) : (
          <p className={`mt-3 text-text text-[18px] leading-[1.55] ${PROSE}`}>
            {reply.gone(reached.sender_name)}{" "}
            <a href={`/${school}/messages/new`} className="underline underline-offset-4 decoration-muted/60 hover:decoration-text">
              {reply.other}
            </a>
          </p>
        )}
      </section>
    );
  }

  // "Ask <name>" from a late item: whoever has the late work only.
  const lateId = typeof late === "string" && isId(late) ? late.toLowerCase() : null;
  const lateRow = lateId ? ((await staffLateWork(school)) ?? []).find((r) => r.request_id === lateId) : undefined;
  const askee = lateRow ? lateAskee(lateRow) : null;
  if (lateRow && askee) {
    const ask = LATE_COMPOSE_WORDS;
    const back = `/${school}`;
    const book = await readRequestPeople(actor.supabase, actor.schoolId, "staff", null);
    // The department as late_work_i_see() gives it; the office is the address book's own entry.
    const departments = lateRow.holder_staff_id === null && lateRow.department_name !== "The office" ? await readRequestDepartments(actor.supabase, actor.schoolId) : [];
    const people =
      lateRow.holder_staff_id !== null
        ? book.filter((p) => p.kind === "staff" && p.staffId === lateRow.holder_staff_id)
        : lateRow.department_name === "The office"
          ? book.filter((p) => p.kind === "office")
          : departments.filter((d) => d.departmentId === lateRow.department_id);
    // A salary question nobody in Finance has taken: asked for its Payslips job, so only those who look after salaries read it (F-129).
    const route = lateAskRoute(lateRow);
    return (
      <section className={`${PAGE_GUTTER} py-12 md:py-16`}>
        <a href={back} className="text-[15px] text-muted hover:text-text underline underline-offset-4 decoration-muted/40">
          {ask.back}
        </a>
        <h1 className="mt-4 font-heading font-semibold text-text text-[32px] leading-[1.15] tracking-tight">{ask.heading(askee)}</h1>
        {people.length === 1 ? (
          <>
            <p className={`mt-3 text-muted text-[18px] leading-[1.55] ${PROSE}`}>
              {ask.intro(lateRow.title, LATE_ITEM_WORDS.daysLate(lateRow.school_days_late), route.to)}
            </p>
            <NewMessageForm
              school={school}
              schoolId={actor.schoolId}
              people={people}
              about={null}
              today={today}
              reply={{ back, title: LATE_ITEM_WORDS.askTitle(lateRow.title), legend: ask.toLegend, hint: ask.toHint, toJob: route.toJob }}
            />
          </>
        ) : (
          <p className={`mt-3 text-text text-[18px] leading-[1.55] ${PROSE}`}>
            {ask.gone(askee)}{" "}
            <a href={`/${school}/messages/new`} className="underline underline-offset-4 decoration-muted/60 hover:decoration-text">
              {ask.other}
            </a>
          </p>
        )}
      </section>
    );
  }

  const asked = typeof child === "string" && isId(child) ? child.toLowerCase() : null;
  const about = asked
    ? readData(
        await actor.supabase
          .from("students")
          .select("id, full_name")
          .eq("school_id", actor.schoolId)
          .eq("id", asked)
          .is("archived_at", null)
          .maybeSingle(),
      )
    : null;
  const [book, departments] = await Promise.all([
    readRequestPeople(actor.supabase, actor.schoolId, "staff", about?.id ?? null),
    readRequestDepartments(actor.supabase, actor.schoolId),
  ]);
  const people = withDepartments(book, departments);

  return (
    <section className={`${PAGE_GUTTER} py-12 md:py-16`}>
      <a href={`/${school}/messages`} className="text-[15px] text-muted hover:text-text underline underline-offset-4 decoration-muted/40">
        {words.back}
      </a>
      <h1 className="mt-4 font-heading font-semibold text-text text-[32px] leading-[1.15] tracking-tight">{words.title}</h1>
      <p className={`mt-3 text-muted text-[18px] leading-[1.55] ${PROSE}`}>{words.intro}</p>
      <NewMessageForm
        school={school}
        schoolId={actor.schoolId}
        people={people}
        about={about ? { id: about.id, name: about.full_name } : null}
        today={today}
        fromNotice={from === "notice" && about !== null}
      />
    </section>
  );
}
