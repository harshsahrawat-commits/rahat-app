/**
 * The right-hand side of the Subjects page: for the session shown, each Class
 * in the school's order with the subjects taught to the whole Section and each
 * named choice. A Class's name leads to its own page, where they are set. The
 * Class whose page the admin opened last says "Last opened" (habits,
 * capability 4), in its place in the school's order.
 *
 * Only reads: it renders on the server. When something must come first (a
 * session, the Classes, the subjects), it says what and links there.
 */

import Link from "next/link";
import { RECENT_COPY } from "@/lib/habits/copy";
import type { Terms } from "@/lib/terms";
import { subjectsCopy } from "./copy";
import type { ClassSubjectsSummary } from "./logic";
import SessionSwitcher, { type SessionPill } from "../ui/SessionSwitcher";

export type ClassSummaryView = { id: string; name: string; summary: ClassSubjectsSummary };

const H2 = "font-heading font-semibold text-text text-[26px] leading-[1.2] tracking-tight";
const LINK =
  "text-text underline underline-offset-4 decoration-1 decoration-muted/40 hover:decoration-muted";

export default function TaughtInEachClass({
  school,
  terms,
  sessions,
  shown,
  currentId,
  classes,
  hasSubjects,
  lastOpenedId = null,
}: {
  school: string;
  terms: Terms;
  sessions: readonly SessionPill[];
  shown: SessionPill | null;
  currentId: string | null;
  classes: readonly ClassSummaryView[];
  hasSubjects: boolean;
  /** The Class whose page the admin opened last, if any. */
  lastOpenedId?: string | null;
}) {
  const words = subjectsCopy(terms);
  const copy = words.taught;
  const base = `/${school}/admin`;

  return (
    // The list is its own container: each Class's row splits into its name and its subjects only when
    // the list itself has the room (#649), whether it sits beside Your subjects or below them, with
    // Rahat's panel open or closed.
    <section aria-labelledby="taught-heading" className="@container mt-12 min-w-0 @min-[44rem]:mt-0">
      <h2 id="taught-heading" className={H2}>
        {copy.heading}
      </h2>

      {!shown ? (
        <p className="mt-3 text-[15px] leading-[1.55] text-muted">
          {copy.noSession}{" "}
          <Link href={`${base}/session`} className={LINK}>
            {copy.noSessionLink}
          </Link>
        </p>
      ) : (
        <>
          {sessions.length > 1 ? (
            <SessionSwitcher
              className="mt-4"
              sessions={sessions}
              shownId={shown.id}
              currentId={currentId}
              basePath={`${base}/subjects`}
              label={words.sessionNav}
              currentMark={words.currentMark}
            />
          ) : (
            <p className="mt-2 text-[15px] text-muted">
              {shown.id === currentId ? `${shown.name} ${words.currentMark}` : shown.name}
            </p>
          )}

          {classes.length === 0 ? (
            <p className="mt-5 text-[15px] leading-[1.55] text-muted">
              {copy.noClasses}{" "}
              <Link href={`${base}/classes`} className={LINK}>
                {copy.noClassesLink}
              </Link>
            </p>
          ) : !hasSubjects ? (
            <p className="mt-5 text-[15px] leading-[1.55] text-muted">{copy.noSubjects}</p>
          ) : (
            <ul
              aria-label={copy.listLabel(shown.name)}
              className="mt-5 divide-y divide-border rounded-md border border-border bg-surface"
            >
              {classes.map((c) => {
                const { whole, choices } = c.summary;
                const empty = whole.length === 0 && choices.length === 0;
                return (
                  <li
                    key={c.id}
                    className="px-4 py-3 sm:px-5 @min-[30rem]:grid @min-[30rem]:grid-cols-[minmax(8rem,14rem)_minmax(0,1fr)] @min-[30rem]:items-start @min-[30rem]:gap-6"
                  >
                    <h3 className="flex flex-wrap items-center gap-x-3 font-heading font-semibold text-[18px] leading-[1.3]">
                      <Link
                        href={`${base}/subjects/${c.id}?session=${encodeURIComponent(shown.id)}`}
                        className={`inline-flex min-h-[44px] items-center ${LINK}`}
                      >
                        {c.name}
                      </Link>
                      {c.id === lastOpenedId ? (
                        <span className="rounded-full border border-border bg-bg px-2 py-0.5 font-body text-[13px] font-normal text-muted">
                          {RECENT_COPY.lastOpened}
                        </span>
                      ) : null}
                    </h3>
                    <div className="pb-2 text-[15px] leading-[1.55] text-text @min-[30rem]:py-2.5">
                      {whole.length > 0 ? <p>{copy.whole(whole)}</p> : null}
                      {choices.map((ch) => (
                        <p key={ch.name}>{copy.choice(ch.name, ch.subjects)}</p>
                      ))}
                      {empty ? <p className="text-muted">{copy.none}</p> : null}
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </>
      )}
    </section>
  );
}
