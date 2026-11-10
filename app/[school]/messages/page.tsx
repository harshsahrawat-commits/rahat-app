import { notFound } from "next/navigation";
import { todayInIndia } from "@/lib/attendance/register";
import { sentInWords } from "@/lib/notices/compose";
import { PAGE_GUTTER, PROSE } from "@/lib/page-frame";
import {
  inView,
  isOfficeRequest,
  isYourTurn,
  MESSAGES_WORDS,
  notTakenCount,
  officeLine,
  officeView,
  OFFICE_VIEWS,
  withWhom,
  type OfficeView,
} from "@/lib/requests/messages";
import { readRequests, type RequestSummary } from "@/lib/requests/read";
import { dayInWords } from "@/lib/school/dates";
import { staffForPage } from "@/lib/school/staff-actor";
import { childOf, readNames, type ConversationNames } from "./names";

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
 * A clerk of the office (whoever admits children today) reads the office's
 * shared requests here too, with two views of them: "Not taken" and "Mine"
 * (?view=), and on each row who has taken it.
 *
 * Row-level security answers which conversations (lib/requests/read.ts): the
 * person's own as asker or recipient, and the office's for its clerks. The
 * principal and the admin read no one else's. A failed read throws to the
 * "couldn't load" screen, never an empty list. The school is the one in the
 * address (#34). Plain links, not Next.js's Link, which can stall on a long
 * page (#252).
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

  const requests = await readRequests(actor.supabase, [actor.schoolId], { staffId: actor.staffId, childIds: new Set() });
  const office = actor.codes.includes("pupils.admit") || requests.some(isOfficeRequest);
  const view: OfficeView = office ? officeView(asked.view) : "all";
  const shown = inView(requests, view, actor.staffId);
  const names = await readNames(actor, shown);
  const today = todayInIndia();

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

      {office ? <Views school={school} view={view} notTaken={notTakenCount(requests)} /> : null}

      {shown.length > 0 ? (
        <ul className="mt-8 divide-y divide-border rounded-md border border-border bg-surface">
          {shown.map((r) => (
            <Row key={r.id} r={r} school={school} staffId={actor.staffId} today={today} names={names} />
          ))}
        </ul>
      ) : (
        <p className="mt-8 text-text text-[18px] leading-[1.55]">
          {view === "not-taken" ? words.noneNotTaken : view === "mine" ? words.noneMine : words.none}
        </p>
      )}
    </section>
  );
}

/** The office's three views of the list, as tabs: All, Not taken (with how many), Mine. */
function Views({ school, view, notTaken }: { school: string; view: OfficeView; notTaken: number }) {
  return (
    <nav aria-label={words.viewsLabel} className="mt-6 border-b border-border">
      <ul className="flex flex-wrap gap-2">
        {OFFICE_VIEWS.map((v) => (
          <li key={v}>
            <a
              href={v === "all" ? `/${school}/messages` : `/${school}/messages?view=${v}`}
              aria-current={v === view ? "page" : undefined}
              className={`-mb-px inline-flex min-h-[44px] items-center gap-2 border-b-2 px-3 text-[18px] ${
                v === view ? "border-primary font-medium text-text" : "border-transparent text-muted hover:text-text"
              } ${FOCUS}`}
            >
              {words.views[v]}
              {v === "not-taken" && notTaken > 0 ? (
                <span className="rounded-full bg-primary px-2 text-[15px] font-semibold leading-[1.5] text-on-primary">{notTaken}</span>
              ) : null}
            </a>
          </li>
        ))}
      </ul>
    </nav>
  );
}

/** One conversation: its title, with whom and what about, and whose turn or how it ended. */
function Row({
  r,
  school,
  staffId,
  today,
  names,
}: {
  r: RequestSummary;
  school: string;
  staffId: string;
  today: string;
  names: ConversationNames;
}) {
  const child = childOf(r);
  const childName = child ? names.children.get(child) : undefined;
  const turn = isYourTurn(r, staffId, today);
  const held = officeLine(r, staffId, names.staff);
  const details = [
    withWhom(r),
    childName ? words.about(childName) : null,
    r.kind === "task" ? words.kinds.task : null,
    r.neededBy && r.state === "open" ? words.neededBy(dayInWords(r.neededBy) ?? r.neededBy) : null,
  ].filter(Boolean);
  return (
    <li>
      <a
        href={`/${school}/messages/${r.id}`}
        className={`flex flex-wrap items-start justify-between gap-x-8 gap-y-2 px-5 py-4 transition-colors duration-150 hover:bg-text/[0.06] focus:outline-none focus-visible:outline-2 focus-visible:outline-primary focus-visible:-outline-offset-2`}
      >
        <div className="min-w-0">
          <p className={`text-text text-[18px] leading-[1.4] ${turn ? "font-semibold" : "font-medium"}`}>{r.title}</p>
          <p className="mt-1 text-muted text-[15px] leading-[1.5]">{details.join(" · ")}</p>
        </div>
        <div className="flex shrink-0 flex-wrap items-center gap-x-4 gap-y-1 text-[15px] leading-[1.5]">
          {turn ? (
            <span className="inline-flex items-center gap-1.5 font-semibold text-primary">
              <span aria-hidden="true" className="size-2 rounded-full bg-primary" />
              {words.yourTurn}
            </span>
          ) : r.state !== "open" ? (
            <span className="rounded-md border border-edge px-2 py-0.5 font-medium text-muted">{words.states[r.state]}</span>
          ) : null}
          {held ? <span className="text-muted">{held}</span> : null}
          <span className="text-text">{sentInWords(r.lastMessageAt)}</span>
        </div>
      </a>
    </li>
  );
}
