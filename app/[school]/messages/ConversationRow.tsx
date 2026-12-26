import { sentInWords } from "@/lib/notices/compose";
import { handlingLine, isYourTurn, MESSAGES_WORDS, withWhom } from "@/lib/requests/messages";
import type { RequestSummary } from "@/lib/requests/read";
import { dayInWords } from "@/lib/school/dates";
import { childOf, type ConversationNames } from "./names";

const words = MESSAGES_WORDS;

/**
 * One conversation in a staff list (requests, capability 3): its title, with
 * whom and what about, whose turn it is or how it ended, and, for a
 * department's message, who is handling it ("Ms Kapoor is handling this",
 * "Nobody handling yet"; never "taken", by the owner's decision of 21
 * November 2026); it opens the
 * whole conversation on the Messages page. The Messages page lists every
 * conversation with it (R4), and a record's page those about the record (R6:
 * the child's page, the register day), so a row reads the same everywhere.
 *
 * `showChild` leaves out "About Aarav Mehta" on the child's own page, where
 * every row is about the same child. `waited` says how long a department's
 * open message has waited, on a head's "Everything open". A plain link, not Next.js's Link, which
 * can stall on a long page (#252). Server-rendered.
 */
export default function ConversationRow({
  r,
  school,
  staffId,
  today,
  names,
  showChild = true,
  waited = null,
}: {
  r: RequestSummary;
  school: string;
  staffId: string;
  today: string;
  names: ConversationNames;
  showChild?: boolean;
  waited?: string | null;
}) {
  const child = showChild ? childOf(r) : null;
  const childName = child ? names.children.get(child) : undefined;
  const turn = isYourTurn(r, staffId, today, names.myDepartments, names.admin);
  const held = handlingLine(r, staffId, names.staff);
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
          {waited ? <span className="font-medium text-text">{waited}</span> : null}
          {held ? <span className="text-muted">{held}</span> : null}
          <span className="text-text">{sentInWords(r.lastMessageAt)}</span>
        </div>
      </a>
    </li>
  );
}
