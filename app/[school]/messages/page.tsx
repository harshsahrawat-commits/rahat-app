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
  waitingCount,
  type InboxView,
} from "@/lib/requests/messages";
import { readMyDepartments, readRequests, type RequestSummary } from "@/lib/requests/read";
import { isAdminRole } from "@/lib/roles";
import { staffForPage } from "@/lib/school/staff-actor";
import ConversationRow from "./ConversationRow";
import { readNames, type ConversationNames } from "./names";

export const metadata = { title: "Messages — Rahat" };

const words = MESSAGES_WORDS;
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
 * they read every department's.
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
  searchParams: Promise<{ view?: string | string[] }>;
}) {
  const { school } = await params;
  const asked = await searchParams;
  const actor = await staffForPage(school);
  if (!actor) notFound();

  const today = todayInIndia();
  const [requests, myDepartments] = await Promise.all([
    readRequests(actor.supabase, [actor.schoolId], { staffId: actor.staffId, childIds: new Set() }),
    readMyDepartments(actor.supabase, actor.schoolId, actor.staffId, today),
  ]);
  const admin = isAdminRole(actor.role);
  // Only a department switched on still receives messages; one switched off keeps what reached it before.
  const mine = [...myDepartments.values()].filter((d) => d.on).map((d) => d.name);
  // The views show for someone in a department that is on, the admin, and whoever has a department's message in the list.
  const inbox = admin || mine.length > 0 || requests.some(isDepartmentRequest);
  const view: InboxView = inbox ? inboxView(asked.view) : "all";
  const shown = inView(requests, view, actor.staffId);
  const names = await readNames(actor, shown, myDepartments);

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

      {inbox ? <Views school={school} view={view} waiting={waitingCount(requests)} /> : null}

      {shown.length === 0 ? (
        <p className="mt-8 text-text text-[18px] leading-[1.55]">
          {view === "waiting" ? words.noneWaiting : view === "mine" ? words.noneMine : words.none}
        </p>
      ) : view === "waiting" ? (
        byDepartment(shown).map((g) => (
          <section key={g.key} aria-label={g.heading} className="mt-8">
            <h2 className="font-heading font-semibold text-text text-[20px] leading-[1.3]">{words.groupHeading(g.heading, g.items.length)}</h2>
            <Rows list={g.items} school={school} staffId={actor.staffId} today={today} names={names} className="mt-3" />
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
}: {
  list: readonly RequestSummary[];
  school: string;
  staffId: string;
  today: string;
  names: ConversationNames;
  className: string;
}) {
  return (
    <ul className={`${className} divide-y divide-border rounded-md border border-border bg-surface`}>
      {list.map((r) => (
        <ConversationRow key={r.id} r={r} school={school} staffId={staffId} today={today} names={names} />
      ))}
    </ul>
  );
}

/** The three views of the list, as tabs: All, Nobody handling yet (with how many), You're handling. */
function Views({ school, view, waiting }: { school: string; view: InboxView; waiting: number }) {
  return (
    <nav aria-label={words.viewsLabel} className="mt-6 border-b border-border">
      <ul className="flex flex-wrap gap-2">
        {INBOX_VIEWS.map((v) => (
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
