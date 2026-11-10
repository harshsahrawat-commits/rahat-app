import ConversationRow from "../../messages/ConversationRow";
import type { ConversationNames } from "../../messages/names";
import { ON_RECORD_WORDS } from "@/lib/requests/on-record";
import type { RequestSummary } from "@/lib/requests/read";

const words = ON_RECORD_WORDS.child;
const FOCUS = "focus:outline-none focus-visible:outline-2 focus-visible:outline-primary focus-visible:outline-offset-2";

/**
 * The child's page's conversations (requests, capability 3, R6): the
 * person's own about the child, open ones first, each opening in Messages,
 * and "Write about Aarav", which opens New message about the child with the
 * child's family and teachers offered first (/messages/new?child=). The page
 * reads them (lib/requests/read.ts, readRequestsAbout) and decides whether
 * the part shows (lib/requests/on-record.ts). Server-rendered; a plain link,
 * not Next.js's Link, which can stall on a long page (#252).
 */
export default function ChildConversations({
  school,
  studentId,
  first,
  requests,
  names,
  staffId,
  today,
  mayWrite,
}: {
  school: string;
  studentId: string;
  first: string;
  requests: readonly RequestSummary[];
  names: ConversationNames;
  staffId: string;
  today: string;
  mayWrite: boolean;
}) {
  return (
    <section aria-labelledby="conversations-heading" className="mt-10">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h2 id="conversations-heading" className="font-heading font-semibold text-text text-[26px] leading-[1.2] tracking-tight">
          {words.heading}
        </h2>
        {mayWrite ? (
          <a
            href={`/${school}/messages/new?child=${studentId}`}
            className={`inline-flex items-center justify-center rounded-md border border-edge bg-bg px-5 py-2.5 min-h-[44px] text-[18px] font-medium text-text transition-colors duration-150 hover:border-muted ${FOCUS}`}
          >
            {words.write(first)}
          </a>
        ) : null}
      </div>
      <p className="mt-2 max-w-[70ch] text-muted text-[15px] leading-[1.55]">{words.intro(first)}</p>
      {requests.length > 0 ? (
        <ul className="mt-4 divide-y divide-border rounded-md border border-border bg-surface">
          {requests.map((r) => (
            <ConversationRow key={r.id} r={r} school={school} staffId={staffId} today={today} names={names} showChild={false} />
          ))}
        </ul>
      ) : (
        <p className="mt-4 text-text text-[18px] leading-[1.55]">{words.none(first)}</p>
      )}
    </section>
  );
}
