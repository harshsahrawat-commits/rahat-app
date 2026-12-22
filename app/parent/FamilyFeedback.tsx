"use client";

/**
 * Feedback and ideas on the parent side (docs/adapting-plan.md, section 5.8,
 * pull request F1; the owner, 28 November 2026): a parent tells the Rahat
 * team, in their own words, what would make Rahat better or what is not
 * working, and reads back what they have sent. Only the Rahat team reads it:
 * nobody at the school does, the admin and the principal included.
 *
 * Feedback is kept per school, so the page holds one part for each school the
 * parent has a child at, under the school's name when there is more than one,
 * as My memory does (FamilyMemory.tsx): the box, then what they sent there.
 *
 * Everything arrives through the parent endpoints, like every other parent
 * page: the children (and so the schools) from GET /api/parent/children, and
 * each school's list from GET /api/parent/feedback. After a Send the page
 * reads that school's list again. A picture of the page the parent was on goes
 * with the words when they opened this page from the side menu (row F1b): one
 * of a child, a notice or a message is offered only in that school's box. A line
 * leads to New updates in Rahat (/parent/updates), what the Rahat team released
 * at the family's schools.
 */

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import FeedbackForm from "@/components/app/FeedbackForm";
import FeedbackPictureLink from "@/components/app/FeedbackPictureLink";
import { sentFeedback } from "@/lib/feedback/rules";
import { FEEDBACK_WORDS as WORDS } from "@/lib/feedback/words";
import { UPDATES_WORDS } from "@/lib/updates/words";
import { PAGE_GUTTER, PROSE } from "@/lib/page-frame";
import { PARENT_COPY } from "./copy";
import { fetchChildren, fetchFeedback, sendFeedback, type SentFeedbackRow } from "./parent-api";
import { groupChildren, MESSAGES_PATH, type ChildGroup, type Loaded } from "./parent-view";

export default function FamilyFeedback() {
  const [groups, setGroups] = useState<Loaded<ChildGroup[]> | null>(null);

  useEffect(() => {
    let live = true;
    void fetchChildren().then((read) => {
      // Only a school where a child of theirs is still there: from the day
      // after a child's last day his school turns this away (the leaving plan, Part 8).
      if (live) setGroups(read.ok ? { ok: true, value: groupChildren(read.value.filter((c) => c.atSchool)) } : read);
    });
    return () => {
      live = false;
    };
  }, []);

  return (
    <section className={`${PAGE_GUTTER} py-10 sm:py-14`}>
      <h1 className="font-heading font-semibold text-text text-[32px] leading-[1.1] tracking-tight">{WORDS.heading}</h1>
      <p className={`mt-3 text-muted text-[18px] leading-[1.6] ${PROSE}`}>{WORDS.intro}</p>
      <p className={`mt-3 text-muted text-[18px] leading-[1.6] ${PROSE}`}>
        {`${WORDS.aboutSchool} `}
        <Link href={MESSAGES_PATH} className="text-primary underline underline-offset-4 hover:text-primary-hover">
          {WORDS.messages}
        </Link>
        .
      </p>
      <p className={`mt-3 text-muted text-[18px] leading-[1.6] ${PROSE}`}>
        {`${UPDATES_WORDS.fromFeedbackFamily} `}
        <Link href="/parent/updates" className="text-primary underline underline-offset-4 hover:text-primary-hover">
          {UPDATES_WORDS.fromFeedbackLink}
        </Link>
        .
      </p>
      {groups === null ? (
        <p role="status" aria-live="polite" className="mt-10 text-muted text-[18px]">
          {PARENT_COPY.loading}
        </p>
      ) : !groups.ok ? (
        <Failed error={groups.error} />
      ) : (
        groups.value.map((g) => <SchoolFeedback key={g.schoolId} group={g} named={groups.value.length > 1} />)
      )}
    </section>
  );
}

function Failed({ error }: { error: string }) {
  return (
    <div className="mt-10 max-w-[720px]">
      <h2 className="font-heading font-semibold text-text text-[26px] leading-[1.2] tracking-tight">{PARENT_COPY.failed.heading}</h2>
      {/* The endpoint's own words, unrewritten. */}
      <p className="mt-3 text-muted text-[18px] leading-[1.6]">{error}</p>
    </div>
  );
}

/** One school's part: the box, and what the parent sent there. */
function SchoolFeedback({ group, named }: { group: ChildGroup; named: boolean }) {
  const [rows, setRows] = useState<Loaded<SentFeedbackRow[]> | null>(null);
  const headingId = `feedback-sent-${group.schoolId}`;

  const load = useCallback(async () => {
    setRows(await fetchFeedback(group.schoolId));
  }, [group.schoolId]);

  useEffect(() => {
    void load();
  }, [load]);

  const sent = rows?.ok ? sentFeedback(rows.value) : null;

  return (
    <div className="mt-10">
      {named && group.schoolName ? (
        <h2 className="font-heading font-semibold text-text text-[26px] leading-[1.2] tracking-tight">{group.schoolName}</h2>
      ) : null}
      <div className={`${named && group.schoolName ? "mt-6 " : ""}grid gap-x-16 gap-y-12 xl:grid-cols-[minmax(0,6fr)_minmax(0,5fr)]`}>
        <div className="min-w-0">
          <FeedbackForm
            side="parent"
            school={group.schoolId}
            send={async ({ words, key }) => {
              const answer = await sendFeedback({ schoolId: group.schoolId, key, words });
              return answer.ok ? { ok: true } : { ok: false, error: answer.error };
            }}
            onSent={load}
          />
        </div>
        <section aria-labelledby={headingId} className="min-w-0">
          <h3 id={headingId} className="font-heading text-[24px] font-semibold leading-[1.25] tracking-tight text-text">
            {WORDS.sentTitle}
          </h3>
          {rows === null ? (
            <p role="status" aria-live="polite" className="mt-4 text-muted text-[18px]">
              {PARENT_COPY.loading}
            </p>
          ) : !rows.ok ? (
            <p className="mt-4 text-[18px] leading-[1.55] text-muted">{rows.error}</p>
          ) : sent && sent.length > 0 ? (
            <ul className="mt-4 flex flex-col gap-4">
              {sent.map((s) => (
                <li key={s.id} className="rounded-xl border border-border bg-surface p-5">
                  <p className="text-[15px] text-muted">{WORDS.sentOn(s.sentOn)}</p>
                  <p className="mt-2 whitespace-pre-line text-[18px] leading-[1.55] text-text">{s.words}</p>
                  {s.picture ? <FeedbackPictureLink picture={s.picture} /> : null}
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-4 text-[18px] leading-[1.55] text-muted">{WORDS.sentNone}</p>
          )}
        </section>
      </div>
    </div>
  );
}
