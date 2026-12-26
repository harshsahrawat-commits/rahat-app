"use client";

/**
 * New updates in Rahat on the parent side (Harsh's answer F-285, 5 December
 * 2026; docs/adapting-plan.md, section 5.8, row F3): every update the Rahat
 * team released at the schools of the family's children, for everyone or for
 * the families, newest first. A new one also reaches the family under For
 * your information for 30 days, and that item opens this page.
 *
 * Updates are kept per school, so the page holds one part for each school the
 * family has a child at, under the school's name when there is more than one,
 * as Feedback and ideas does (FamilyFeedback.tsx). Everything arrives through
 * the parent endpoints: the children (and so the schools) from GET
 * /api/parent/children, and each school's updates from GET
 * /api/parent/updates, which reads them through my_rahat_updates(), with a
 * thank-you on each that answers this parent's own feedback (b68).
 */

import { useEffect, useState } from "react";
import { PAGE_GUTTER, PROSE } from "@/lib/page-frame";
import { UPDATES_WORDS as WORDS } from "@/lib/updates/words";
import { PARENT_COPY } from "./copy";
import { fetchChildren, fetchUpdates, type RahatUpdateRow } from "./parent-api";
import { groupChildren, type ChildGroup, type Loaded } from "./parent-view";

export default function FamilyUpdates() {
  const [groups, setGroups] = useState<Loaded<ChildGroup[]> | null>(null);

  useEffect(() => {
    let live = true;
    void fetchChildren().then((read) => {
      // Only a school where a child of theirs is still there, as the database reads it.
      if (live) setGroups(read.ok ? { ok: true, value: groupChildren(read.value.filter((c) => c.atSchool)) } : read);
    });
    return () => {
      live = false;
    };
  }, []);

  return (
    <section className={`${PAGE_GUTTER} py-10 sm:py-14`}>
      <h1 className="font-heading font-semibold text-text text-[32px] leading-[1.1] tracking-tight">{WORDS.heading}</h1>
      <p className={`mt-3 text-muted text-[18px] leading-[1.6] ${PROSE}`}>{WORDS.lead}</p>
      {groups === null ? (
        <p role="status" aria-live="polite" className="mt-10 text-muted text-[18px]">
          {PARENT_COPY.loading}
        </p>
      ) : !groups.ok ? (
        <div className="mt-10 max-w-[720px]">
          <h2 className="font-heading font-semibold text-text text-[26px] leading-[1.2] tracking-tight">{PARENT_COPY.failed.heading}</h2>
          {/* The endpoint's own words, unrewritten. */}
          <p className="mt-3 text-muted text-[18px] leading-[1.6]">{groups.error}</p>
        </div>
      ) : groups.value.length === 0 ? (
        <p className={`mt-10 text-[18px] leading-[1.55] text-muted ${PROSE}`}>{WORDS.noChildThere}</p>
      ) : (
        groups.value.map((g) => <SchoolUpdates key={g.schoolId} group={g} named={groups.value.length > 1} />)
      )}
    </section>
  );
}

/** One school's updates. */
function SchoolUpdates({ group, named }: { group: ChildGroup; named: boolean }) {
  const [rows, setRows] = useState<Loaded<RahatUpdateRow[]> | null>(null);

  useEffect(() => {
    let live = true;
    void fetchUpdates(group.schoolId).then((read) => {
      if (live) setRows(read);
    });
    return () => {
      live = false;
    };
  }, [group.schoolId]);

  return (
    <div className="mt-10">
      {named && group.schoolName ? (
        <h2 className="font-heading font-semibold text-text text-[26px] leading-[1.2] tracking-tight">{group.schoolName}</h2>
      ) : null}
      {rows === null ? (
        <p role="status" aria-live="polite" className="mt-4 text-muted text-[18px]">
          {PARENT_COPY.loading}
        </p>
      ) : !rows.ok ? (
        <p className="mt-4 text-[18px] leading-[1.55] text-muted">{rows.error}</p>
      ) : rows.value.length === 0 ? (
        <p className={`mt-4 text-[18px] leading-[1.55] text-muted ${PROSE}`}>{WORDS.none}</p>
      ) : (
        <ul className={`${named && group.schoolName ? "mt-6" : "mt-8"} grid gap-5 xl:grid-cols-2`}>
          {rows.value.map((u) => (
            <li key={u.id} className="rounded-xl border border-border bg-surface p-5">
              <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                <h3 className="font-heading text-[22px] font-semibold leading-[1.3] text-text">{u.title}</h3>
                {u.release === "beta" ? (
                  <span className="rounded-full border border-border px-2.5 py-0.5 text-[14px] text-muted">{WORDS.beta}</span>
                ) : null}
              </div>
              <p className="mt-1 text-[15px] text-muted">
                {u.release === "beta" ? `${WORDS.releasedOn(u.released_at)} · ${WORDS.betaHint}` : WORDS.releasedOn(u.released_at)}
              </p>
              <p className="mt-3 whitespace-pre-line text-[18px] leading-[1.55] text-text">{u.words}</p>
              {u.thanked ? <p className="mt-3 text-[16px] font-medium text-text">{WORDS.thanks}</p> : null}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
