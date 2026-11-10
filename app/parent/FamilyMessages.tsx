"use client";

import { useEffect, useState } from "react";
import { sentInWords } from "@/lib/notices/compose";
import { PAGE_GUTTER, PROSE } from "@/lib/page-frame";
import {
  conversationHref,
  FAMILY_MESSAGES_WORDS,
  familyWithWhom,
  isFamilyTurn,
  newMessageHref,
  requestChild,
} from "@/lib/requests/family-messages";
import { MESSAGES_WORDS } from "@/lib/requests/messages";
import type { RequestSummary } from "@/lib/requests/read";
import { dayInWords } from "@/lib/school/dates";
import { PARENT_COPY } from "./copy";
import { useFamily } from "./FamilyGate";
import { fetchRequests, type FamilyRequests } from "./parent-api";
import type { Loaded } from "./parent-view";

const words = FAMILY_MESSAGES_WORDS;
const FOCUS = "focus:outline-none focus-visible:outline-2 focus-visible:outline-primary focus-visible:outline-offset-2";

/**
 * Messages, for a family (requests, capability 3, R5; the owner's answer 20
 * of 9 November 2026): every conversation with their children's school, the
 * ones a parent started and the ones the school sent the family, open ones
 * first, then the newest; each opens the whole conversation, and New message
 * starts one. A row marked "Your turn" waits on the family, by the same rule
 * as their "Waiting for you" and the bell (lib/requests/news.ts).
 *
 * Any confirmed parent of the child reads the family's conversations as one
 * side; row-level security answers which, through GET /api/parent/requests,
 * like every other parent page. A failed read says so in the endpoint's
 * words, never an empty list. Plain links, not Next.js's Link, which can
 * stall on a long page (#252).
 */
export default function FamilyMessages() {
  const family = useFamily();
  const [list, setList] = useState<Loaded<FamilyRequests> | null>(null);

  useEffect(() => {
    let live = true;
    void fetchRequests().then((result) => {
      if (live) setList(result);
    });
    return () => {
      live = false;
    };
  }, []);

  const names = new Map(family.children.map((c) => [c.id, c.fullName]));

  return (
    <section className={`${PAGE_GUTTER} py-10 sm:py-14`}>
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="font-heading font-semibold text-text text-[32px] leading-[1.1] tracking-tight">{words.title}</h1>
        <a
          href={newMessageHref(family.children.length === 1 ? family.children[0]!.id : null)}
          className={`inline-flex items-center justify-center bg-primary text-on-primary font-medium rounded-md transition-colors duration-150 hover:bg-primary-hover min-h-[44px] px-5 py-2.5 text-[18px] ${FOCUS}`}
        >
          {words.newMessage}
        </a>
      </div>
      <p className={`mt-3 text-muted text-[18px] leading-[1.6] ${PROSE}`}>{words.intro}</p>

      {list === null ? (
        <p role="status" aria-live="polite" className="mt-10 text-muted text-[18px]">
          {PARENT_COPY.loading}
        </p>
      ) : !list.ok ? (
        <div className="mt-10 max-w-[720px]">
          <h2 className="font-heading font-semibold text-text text-[26px] leading-[1.2] tracking-tight">{PARENT_COPY.failed.heading}</h2>
          {/* The endpoint's own words, unrewritten. */}
          <p className="mt-3 text-muted text-[18px] leading-[1.6]">{list.error}</p>
        </div>
      ) : list.value.requests.length === 0 ? (
        <p className="mt-10 text-text text-[18px] leading-[1.6]">{words.none}</p>
      ) : (
        <ul className="mt-8 divide-y divide-border rounded-md border border-border bg-surface">
          {list.value.requests.map((r) => (
            <Row key={r.id} r={r} today={list.value.today} childName={names.get(requestChild(r) ?? "") ?? null} />
          ))}
        </ul>
      )}
    </section>
  );
}

/** One conversation: its title, with whom and which child, and whose turn or how it ended. */
function Row({ r, today, childName }: { r: RequestSummary; today: string; childName: string | null }) {
  const turn = isFamilyTurn(r, today);
  const details = [
    familyWithWhom(r),
    childName ? words.about(childName) : null,
    r.kind === "task" ? MESSAGES_WORDS.kinds.task : null,
    r.neededBy && r.state === "open" ? MESSAGES_WORDS.neededBy(dayInWords(r.neededBy) ?? r.neededBy) : null,
  ].filter(Boolean);
  return (
    <li>
      <a
        href={conversationHref(r.id)}
        className="flex flex-wrap items-start justify-between gap-x-8 gap-y-2 px-5 py-4 transition-colors duration-150 hover:bg-text/[0.06] focus:outline-none focus-visible:outline-2 focus-visible:outline-primary focus-visible:-outline-offset-2"
      >
        <div className="min-w-0">
          <p className={`text-text text-[18px] leading-[1.4] [overflow-wrap:anywhere] ${turn ? "font-semibold" : "font-medium"}`}>{r.title}</p>
          <p className="mt-1 text-muted text-[15px] leading-[1.5]">{details.join(" · ")}</p>
        </div>
        <div className="flex shrink-0 flex-wrap items-center gap-x-4 gap-y-1 text-[15px] leading-[1.5]">
          {turn ? (
            <span className="inline-flex items-center gap-1.5 font-semibold text-primary">
              <span aria-hidden="true" className="size-2 rounded-full bg-primary" />
              {words.yourTurn}
            </span>
          ) : r.state !== "open" ? (
            <span className="rounded-md border border-edge px-2 py-0.5 font-medium text-muted">{MESSAGES_WORDS.states[r.state]}</span>
          ) : null}
          <span className="text-text">{sentInWords(r.lastMessageAt)}</span>
        </div>
      </a>
    </li>
  );
}
