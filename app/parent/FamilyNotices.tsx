"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { todayInIndia } from "@/lib/attendance/register";
import { sentInWords } from "@/lib/notices/compose";
import { marksWaiting, PARENT_NOTICE_COPY, type FamilyNotice } from "@/lib/notices/parent-items";
import { PAGE_GUTTER } from "@/lib/page-frame";
import { PARENT_COPY } from "./copy";
import { fetchNotices } from "./parent-api";
import { NOTICES_PATH, type Loaded } from "./parent-view";
import { useParentLists } from "./ParentLists";

/** The day of an ISO time in India, in words: "30 October 2026". */
const dayOf = (iso: string) => sentInWords(iso).replace(/ at .*$/, "");

/**
 * The family's notices (#448; the owner's choice (a), 31 October 2026): every
 * notice the school sent about any of the parent's children in the last year,
 * newest first, so last month's PTM circular can be found again once it has
 * left the home page. Each shows its title, which opens it, the day it was
 * sent, who sent it and which children it is for; "Urgent" or "Needs you" on
 * one still waiting for Done, for a reply, or, with no deadline, for this
 * parent to clear it from their list; and "Withdrawn" on one the sender took
 * back. Everything arrives through GET /api/parent/notices,
 * like every other parent page.
 */
export default function FamilyNotices() {
  const [notices, setNotices] = useState<Loaded<FamilyNotice[]> | null>(null);

  useEffect(() => {
    let live = true;
    void fetchNotices().then((result) => {
      if (live) setNotices(result);
    });
    return () => {
      live = false;
    };
  }, []);

  const copy = PARENT_COPY.notices;

  return (
    <section className={`${PAGE_GUTTER} py-10 sm:py-14`}>
      <h1 className="font-heading font-semibold text-text text-[32px] leading-[1.1] tracking-tight">{copy.heading}</h1>
      <p className="mt-3 text-muted text-[18px] leading-[1.6] max-w-[70ch]">{copy.intro}</p>

      {notices === null ? (
        <p role="status" aria-live="polite" className="mt-10 text-muted text-[18px]">
          {PARENT_COPY.loading}
        </p>
      ) : !notices.ok ? (
        <div className="mt-10 max-w-[720px]">
          <h2 className="font-heading font-semibold text-text text-[26px] leading-[1.2] tracking-tight">{PARENT_COPY.failed.heading}</h2>
          {/* The endpoint's own words, unrewritten. */}
          <p className="mt-3 text-muted text-[18px] leading-[1.6]">{notices.error}</p>
        </div>
      ) : notices.value.length === 0 ? (
        <p className="mt-10 text-text text-[18px]">{copy.none}</p>
      ) : (
        <List notices={notices.value} />
      )}
    </section>
  );
}

function List({ notices }: { notices: FamilyNotice[] }) {
  const today = todayInIndia();
  const { lists } = useParentLists();
  // The bell's list, so a notice cleared there loses its mark here too.
  const inList = lists?.ok ? new Set(lists.value.waiting.map((i) => i.key)) : null;
  const levels = PARENT_NOTICE_COPY.page.levels;
  // The same rows as the staff side's Sent list (app/[school]/notices/page.tsx).
  return (
    <ul className="mt-8 divide-y divide-border rounded-md border border-border bg-surface">
      {notices.map((n) => {
        const waiting = marksWaiting(n, today, inList);
        return (
          <li key={n.id}>
            <Link
              href={`${NOTICES_PATH}/${n.id}`}
              className="flex flex-wrap items-start justify-between gap-x-8 gap-y-2 px-5 py-4 transition-colors duration-150 hover:bg-text/[0.06] focus:outline-none focus-visible:outline-2 focus-visible:outline-primary focus-visible:-outline-offset-2"
            >
              <div className="min-w-0">
                <p className="font-medium text-text text-[18px] leading-[1.4] [overflow-wrap:anywhere]">{n.title}</p>
                <p className="mt-1 text-muted text-[15px] leading-[1.5]">
                  {PARENT_NOTICE_COPY.detail(n.senderName, n.children.map((c) => c.name))} · {dayOf(n.sentAt)}
                </p>
              </div>
              <div className="flex shrink-0 flex-wrap items-center gap-x-4 gap-y-1 text-[15px] leading-[1.5]">
                {n.withdrawnAt ? (
                  <span className="rounded-md border border-edge px-2 py-0.5 font-medium text-muted">{PARENT_COPY.notices.withdrawn}</span>
                ) : n.closedAt && !n.doneAt ? (
                  <span className="rounded-md border border-edge px-2 py-0.5 font-medium text-muted">{PARENT_COPY.notices.closed}</span>
                ) : waiting && n.level === "urgent" ? (
                  <span className="inline-flex items-center gap-1.5 font-semibold text-error">
                    <span aria-hidden="true" className="size-2 rounded-full bg-error" />
                    {levels.urgent}
                  </span>
                ) : waiting ? (
                  <span className="font-medium text-text">{levels.waiting}</span>
                ) : null}
              </div>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
