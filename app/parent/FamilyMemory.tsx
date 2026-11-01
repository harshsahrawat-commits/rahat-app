"use client";

/**
 * My memory on the parent side (the memory plan, pull request 5; decision 5:
 * parents keep notes and preferences, private to them). A diary is kept per
 * school, so the page holds one part for each school the parent has a child
 * at, under the school's name when there is more than one: a note box (about
 * nothing in particular or one of their children there), "Your notes" newest
 * first, and "What I prefer". What is no longer true waits under a closed
 * line.
 *
 * Everything arrives through the parent endpoints, like every other parent
 * page: the children (and so the schools) from GET /api/parent/children, each
 * school's diary from GET /api/parent/memory. After a save or a change the
 * page reads that school's diary again.
 */

import { useCallback, useEffect, useState } from "react";
import { todayInIndia } from "@/lib/attendance/register";
import { NOTES_COPY } from "@/components/memory/copy";
import type { DiaryRow } from "@/components/memory/my-memory";
import { PAGE_GUTTER, PROSE } from "@/lib/page-frame";
import { PARENT_COPY } from "./copy";
import MemoryBox from "./MemoryBox";
import MemoryNote from "./MemoryNote";
import { parentMemory, type ParentNote } from "./memory-view";
import { fetchChildren, fetchMemory } from "./parent-api";
import { groupChildren, type ChildGroup, type Loaded } from "./parent-view";

const COPY = PARENT_COPY.memory;

export default function FamilyMemory() {
  const [groups, setGroups] = useState<Loaded<ChildGroup[]> | null>(null);

  useEffect(() => {
    let live = true;
    void fetchChildren().then((read) => {
      if (live) setGroups(read.ok ? { ok: true, value: groupChildren(read.value) } : read);
    });
    return () => {
      live = false;
    };
  }, []);

  return (
    <section className={`${PAGE_GUTTER} py-10 sm:py-14`}>
      <h1 className="font-heading font-semibold text-text text-[32px] leading-[1.1] tracking-tight">{COPY.heading}</h1>
      <p className={`mt-3 text-muted text-[18px] leading-[1.6] ${PROSE}`}>{COPY.intro}</p>
      {groups === null ? (
        <p role="status" aria-live="polite" className="mt-10 text-muted text-[18px]">
          {PARENT_COPY.loading}
        </p>
      ) : !groups.ok ? (
        <Failed error={groups.error} />
      ) : (
        groups.value.map((g) => <SchoolMemory key={g.schoolId} group={g} named={groups.value.length > 1} />)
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

/** One school's diary: its note box, its notes and its preferences. */
function SchoolMemory({ group, named }: { group: ChildGroup; named: boolean }) {
  const [rows, setRows] = useState<Loaded<DiaryRow[]> | null>(null);
  const today = todayInIndia();

  const load = useCallback(async () => {
    setRows(await fetchMemory(group.schoolId));
  }, [group.schoolId]);

  useEffect(() => {
    void load();
  }, [load]);

  const memory = rows?.ok ? parentMemory(rows.value) : null;
  const children = group.children.map((c) => ({ id: c.id, fullName: c.fullName }));

  return (
    <div className="mt-10">
      {named && group.schoolName ? (
        <h2 className="font-heading font-semibold text-text text-[26px] leading-[1.2] tracking-tight">{group.schoolName}</h2>
      ) : null}
      <div className={`${named && group.schoolName ? "mt-6 " : ""}grid items-start gap-12 xl:grid-cols-[minmax(0,3fr)_minmax(20rem,2fr)]`}>
        <div className="min-w-0">
          <h3 className="text-[22px] font-semibold leading-[1.25] text-text">{COPY.writeHeading}</h3>
          <div className="mt-4">
            <MemoryBox schoolId={group.schoolId} kind="note" childOptions={children} today={today} onSaved={load} />
          </div>
          <h3 className="mt-10 text-[22px] font-semibold leading-[1.25] text-text">{COPY.listHeading}</h3>
          {rows === null ? (
            <p role="status" aria-live="polite" className="mt-3 text-muted text-[18px]">
              {PARENT_COPY.loading}
            </p>
          ) : !rows.ok ? (
            <Failed error={rows.error} />
          ) : (
            <Notes notes={memory!.notes} closed={memory!.notesClosed} empty={COPY.none} today={today} onChanged={load} />
          )}
        </div>
        <aside className="min-w-0">
          <h3 className="text-[22px] font-semibold leading-[1.25] text-text">{COPY.preferencesHeading}</h3>
          <p className="mt-1 text-[15px] leading-[1.5] text-muted">{COPY.preferencesLead}</p>
          {memory ? <Notes notes={memory.preferences} closed={memory.preferencesClosed} empty={COPY.preferencesNone} today={today} onChanged={load} /> : null}
          <div className="mt-4 rounded-xl border border-border bg-surface p-5 sm:p-6">
            <MemoryBox schoolId={group.schoolId} kind="preference" childOptions={[]} today={today} onSaved={load} />
          </div>
        </aside>
      </div>
    </div>
  );
}

function Notes({
  notes,
  closed,
  empty,
  today,
  onChanged,
}: {
  notes: ParentNote[];
  closed: ParentNote[];
  empty: string;
  today: string;
  onChanged: () => Promise<void>;
}) {
  return (
    <div className="mt-3">
      {notes.length > 0 ? (
        <ul className="divide-y divide-border rounded-xl border border-border">
          {notes.map((n) => (
            <MemoryNote key={n.view.entryId} note={n} readers={COPY.onlyYou} today={today} onChanged={onChanged} />
          ))}
        </ul>
      ) : (
        <p className="text-[15px] leading-[1.5] text-muted">{empty}</p>
      )}
      {closed.length > 0 ? (
        <details className="mt-3">
          <summary className="inline-flex min-h-[44px] cursor-pointer items-center text-[15px] font-medium text-primary hover:text-primary-hover">
            {NOTES_COPY.showClosed(closed.length)}
          </summary>
          <ul className="mt-2 divide-y divide-border rounded-xl border border-border">
            {closed.map((n) => (
              <MemoryNote key={n.view.entryId} note={n} readers={COPY.onlyYou} today={today} onChanged={onChanged} />
            ))}
          </ul>
        </details>
      ) : null}
    </div>
  );
}
