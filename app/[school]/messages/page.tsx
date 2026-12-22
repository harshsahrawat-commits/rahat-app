import { notFound } from "next/navigation";
import { todayInIndia } from "@/lib/attendance/register";
import { PAGE_GUTTER, PROSE } from "@/lib/page-frame";
import {
  byDepartment,
  inboxView,
  INBOX_VIEWS,
  inView,
  isDepartmentRequest,
  MESSAGES_WORDS,
  onStaffLists,
  waitingCount,
  type InboxView,
} from "@/lib/requests/messages";
import { readMyDepartments, readRequests, staffMe, type RequestSummary } from "@/lib/requests/read";
import { isAdminRole } from "@/lib/roles";
import { staffForPage } from "@/lib/school/staff-actor";
import { familiesWaitingForOffice, OFFICE_TODAY_WORDS } from "@/lib/school/office-today";
import ConversationRow from "./ConversationRow";
import { readNames, type ConversationNames } from "./names";

export const metadata = { title: "Messages — Rahat" };

const words = MESSAGES_WORDS;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const FOCUS = "focus:outline-none focus-visible:outline-2 focus-visible:outline-primary focus-visible:outline-offset-2";

/**
 * Messages, for every member of staff (requests, capability 3, R4; the
 * owner's answer 20 of 9 November 2026): every conversation they sent or
 * received, with colleagues, the office and families, open ones first, then
 * the newest; each opens the whole conversation, and "New message" starts
 * one. A row marked "Your turn" is one that waits on them, by the same rule
 * as "Waiting for you" and the bell (lib/requests/news.ts).
 *
 * Someone in a department (the Office, Finance; docs/departments.md) reads
 * the messages sent to it here too, and the admin reads every department's
 * (migration 20261121180000). Two more views show them: "Nobody handling
 * yet", grouped by department, with how many, and "You're handling"
 * (?view=). Each row says who is handling it. A line under the intro says
 * which departments' messages reach the person, and the admin's says that
 * they read every department's. A department's head, and the admin, have a
 * third view, "Everything open": every open message to the departments they
 * run, grouped by department, the longest waiting first, each with how long
 * it has waited (D4, part two); they hand one on from the conversation.
 *
 * Row-level security answers which conversations (lib/requests/read.ts): the
 * person's own as asker or recipient, and their departments'. The principal
 * reads no one else's. A failed read throws to the "couldn't load" screen,
 * never an empty list. The school is the one in the address (#34). Plain
 * links, not Next.js's Link, which can stall on a long page (#252).
 */
export default async function MessagesPage({
  params,
  searchParams,
}: {
  params: Promise<{ school: string }>;
  searchParams: Promise<{ view?: string | string[]; from?: string | string[]; to?: string | string[] }>;
}) {
  const { school } = await params;
  const asked = await searchParams;
  const actor = await staffForPage(school);
  if (!actor) notFound();

  const today = todayInIndia();
  const [requests, myDepartments] = await Promise.all([
    // A question their own family wrote from the parent side lives there, not in their staff list (#934).
    staffMe(actor.supabase, actor.staffId).then(async (me) => (await readRequests(actor.supabase, [actor.schoolId], me)).filter((r) => onStaffLists(r, actor.staffId))),
    readMyDepartments(actor.supabase, actor.schoolId, actor.staffId, today),
  ]);
  const admin = isAdminRole(actor.role);
  // Only a department switched on still receives messages; one switched off keeps its closed ones, and the clock moves its open ones on.
  const mine = [...myDepartments.values()].filter((d) => d.on).map((d) => d.name);
  // The views show for someone in a department that is on, the admin, and whoever has a department's message in the list.
  const inbox = admin || mine.length > 0 || requests.some(isDepartmentRequest);
  // "Everything open" is for a department's head today and the admin, who run its list.
  const runs = (departmentId: string) => admin || myDepartments.get(departmentId)?.head === true;
  const heads = admin || [...myDepartments.values()].some((d) => d.head);
  const views = INBOX_VIEWS.filter((v) => v !== "open" || heads);
  const asksFor = inbox ? inboxView(asked.view) : "all";
  const view: InboxView = views.includes(asksFor) ? asksFor : "all";
  // The list reads every open message apart from the closed ones (readRequests, #949, #960), so the
  // closed ones never hide one that has waited long: "Nobody handling yet", its count and "Everything open".
  const open = inbox ? requests.filter((r) => r.state === "open") : [];
  // "The office today" opens "Nobody handling yet" narrowed to families' messages to the Office (lib/school/office-today.ts).
  const narrowTo = view === "waiting" && asked.from === "families" && typeof asked.to === "string" && UUID.test(asked.to) ? asked.to : null;
  const shown = narrowTo ? familiesWaitingForOffice(open, narrowTo) : inView(view === "waiting" || view === "open" ? open : requests, view, actor.staffId, runs);
  const names = await readNames(actor, shown, myDepartments);
  const now = Date.now();

  return (
    <section className={`${PAGE_GUTTER} py-12 md:py-16`}>
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="font-heading font-semibold text-text text-[32px] leading-[1.15] tracking-tight">{words.title}</h1>
        <a
          href={`/${school}/messages/new`}
          className={`inline-flex items-center justify-center bg-primary text-on-primary font-medium rounded-md transition-colors duration-150 hover:bg-primary-hover min-h-[44px] px-5 py-2.5 text-[18px] ${FOCUS}`}
        >
          {words.newMessage}
        </a>
      </div>
      <p className={`mt-3 text-muted text-[18px] leading-[1.55] ${PROSE}`}>{words.intro}</p>
      {mine.length > 0 ? <p className={`mt-2 text-muted text-[18px] leading-[1.55] ${PROSE}`}>{words.departmentsLine(mine)}</p> : null}
      {admin ? <p className={`mt-2 text-muted text-[18px] leading-[1.55] ${PROSE}`}>{words.adminLine}</p> : null}

      {inbox ? <Views school={school} views={views} view={view} waiting={waitingCount(open)} /> : null}
      {view === "open" ? <p className={`mt-6 text-muted text-[18px] leading-[1.55] ${PROSE}`}>{words.openLine(admin)}</p> : null}
      {narrowTo ? (
        <p className={`mt-6 text-muted text-[18px] leading-[1.55] ${PROSE}`}>
          {OFFICE_TODAY_WORDS.narrowed}{" "}
          <a href={`/${school}/messages?view=waiting`} className="font-medium text-primary underline decoration-primary/40 underline-offset-4 hover:decoration-primary">
            {OFFICE_TODAY_WORDS.showAll}
          </a>
        </p>
      ) : null}

      {shown.length === 0 ? (
        <p className="mt-8 text-text text-[18px] leading-[1.55]">
          {view === "waiting" ? words.noneWaiting : view === "mine" ? words.noneMine : view === "open" ? words.noneOpen(admin) : words.none}
        </p>
      ) : view === "waiting" || view === "open" ? (
        byDepartment(shown).map((g) => (
          <section key={g.key} aria-label={g.heading} className={view === "open" ? "mt-6" : "mt-8"}>
            <h2 className="font-heading font-semibold text-text text-[20px] leading-[1.3]">{words.groupHeading(g.heading, g.items.length)}</h2>
            <Rows
              list={g.items}
              school={school}
              staffId={actor.staffId}
              today={today}
              names={names}
              className="mt-3"
              waitedSince={view === "open" ? now : null}
            />
          </section>
        ))
      ) : (
        <Rows list={shown} school={school} staffId={actor.staffId} today={today} names={names} className="mt-8" />
      )}
    </section>
  );
}

/** A list of conversation rows. */
function Rows({
  list,
  school,
  staffId,
  today,
  names,
  className,
  waitedSince = null,
}: {
  list: readonly RequestSummary[];
  school: string;
  staffId: string;
  today: string;
  names: ConversationNames;
  className: string;
  /** For "Everything open": the time each row's wait is counted to. */
  waitedSince?: number | null;
}) {
  return (
    <ul className={`${className} divide-y divide-border rounded-md border border-border bg-surface`}>
      {list.map((r) => (
        <ConversationRow
          key={r.id}
          r={r}
          school={school}
          staffId={staffId}
          today={today}
          names={names}
          waited={waitedSince !== null && r.recipient ? words.waited(r.recipient.reachedAt, waitedSince) : null}
        />
      ))}
    </ul>
  );
}

/** The views of the list, as tabs: All, Nobody handling yet (with how many), You're handling, and for a head or the admin Everything open. */
function Views({ school, views, view, waiting }: { school: string; views: readonly InboxView[]; view: InboxView; waiting: number }) {
  return (
    <nav aria-label={words.viewsLabel} className="mt-6 border-b border-border">
      <ul className="flex flex-wrap gap-2">
        {views.map((v) => (
          <li key={v}>
            <a
              href={v === "all" ? `/${school}/messages` : `/${school}/messages?view=${v}`}
              aria-current={v === view ? "page" : undefined}
              className={`-mb-px inline-flex min-h-[44px] items-center gap-2 border-b-2 px-3 text-[18px] ${
                v === view ? "border-primary font-medium text-text" : "border-transparent text-muted hover:text-text"
              } ${FOCUS}`}
            >
              {words.views[v]}
              {v === "waiting" && waiting > 0 ? (
                <span className="rounded-full bg-primary px-2 text-[15px] font-semibold leading-[1.5] text-on-primary">{waiting}</span>
              ) : null}
            </a>
          </li>
        ))}
      </ul>
    </nav>
  );
}
