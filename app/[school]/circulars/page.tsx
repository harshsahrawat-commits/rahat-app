import { notFound } from "next/navigation";
import { isCbse } from "@/lib/attendance-rules/setup";
import { todayInIndia } from "@/lib/attendance/register";
import { CIRCULAR_COPY as words, couldntCheckToday, stillReading } from "@/lib/board-circulars/items";
import { classesInWords } from "@/lib/board-circulars/judgments";
import { circularMatches, readLastBoardCheck, type BoardCircular } from "@/lib/board-circulars/read";
import { PAGE_GUTTER, PROSE } from "@/lib/page-frame";
import { staffForPage } from "@/lib/school/staff-actor";
import { readData } from "@/lib/supabase/read-guard";
import { RECEIVE_CODE, staffBoardCircularsForLists } from "../circulars-read";

export const metadata = { title: "Board circulars — Rahat" };

const FOCUS = "focus:outline-none focus-visible:outline-2 focus-visible:outline-primary focus-visible:outline-offset-2";

/**
 * Board circulars, for whoever receives them at a CBSE school: the principal,
 * the vice principal and the admin by default (docs/board-circulars.md; the
 * owner, 31 October 2026). Every circular Rahat kept in the last year, the
 * newest first, each in its two plain lines with whether the school must act
 * and by when, the Classes it concerns and Rahat's own copy to open. A search
 * finds words in the titles and the lines (?q=).
 *
 * Row-level security answers which circulars (boards_i_follow()); someone
 * without the tick is turned away, as the menu never shows them the page. A
 * failed read of the circulars says so in place of the list, never an empty
 * list (#1133); any other failed read throws to the "couldn't load" screen.
 * When the watcher's check of CBSE's page failed today, a line says so
 * (board_checks), so an empty morning is never read as a quiet one.
 * Plain links, not Next.js's Link (#252).
 */
export default async function BoardCircularsPage({
  params,
  searchParams,
}: {
  params: Promise<{ school: string }>;
  searchParams: Promise<{ q?: string | string[] }>;
}) {
  const { school } = await params;
  const asked = await searchParams;
  const actor = await staffForPage(school);
  if (!actor || !actor.codes.includes(RECEIVE_CODE)) notFound();

  const today = todayInIndia();
  const [row, circulars, lastCheck] = await Promise.all([
    actor.supabase.from("schools").select("board").eq("id", actor.schoolId).maybeSingle().then(readData),
    // A failed read says so on the page in place of the list (#1133), never as no circulars.
    staffBoardCircularsForLists(school),
    readLastBoardCheck(actor.supabase),
  ]);
  const cbse = isCbse(row?.board);
  const q = (Array.isArray(asked.q) ? asked.q[0] : asked.q)?.trim().slice(0, 100) ?? "";
  const shown = q ? circulars.circulars.filter((c) => circularMatches(c, q)) : circulars.circulars;

  return (
    <section className={`${PAGE_GUTTER} py-12 md:py-16`}>
      <h1 className="font-heading font-semibold text-text text-[32px] leading-[1.15] tracking-tight">{words.title}</h1>
      <p className={`mt-3 text-muted text-[18px] leading-[1.55] ${PROSE}`}>{cbse ? words.intro : words.notCbse}</p>

      {cbse && couldntCheckToday(lastCheck, today) ? (
        <p role="status" className={`mt-4 text-primary-hover text-[18px] leading-[1.55] ${PROSE}`}>
          {words.couldntCheck}
        </p>
      ) : null}

      {cbse ? (
        <>
          <form method="get" role="search" className="mt-6 flex flex-wrap items-center gap-3">
            <label htmlFor="circular-search" className="sr-only">
              {words.search}
            </label>
            <input
              id="circular-search"
              name="q"
              type="search"
              defaultValue={q}
              maxLength={100}
              placeholder={words.search}
              className={`min-h-[44px] w-full max-w-[32rem] rounded-md border border-border bg-surface px-3 text-[18px] text-text ${FOCUS}`}
            />
            <button
              type="submit"
              className={`inline-flex min-h-[44px] items-center rounded-md border border-border bg-surface px-5 text-[18px] font-medium text-text hover:bg-text/[0.06] ${FOCUS}`}
            >
              {words.searchButton}
            </button>
            {q ? (
              <a href={`/${school}/circulars`} className={`inline-flex min-h-[44px] items-center text-[16px] font-medium text-primary underline underline-offset-4 ${FOCUS}`}>
                {words.clearSearch}
              </a>
            ) : null}
          </form>

          {circulars.failed ? (
            <p role="status" className="mt-8 text-error text-[18px] leading-[1.55]">
              {words.couldntRead.page}
            </p>
          ) : shown.length === 0 ? (
            <p className="mt-8 text-text text-[18px] leading-[1.55]">{q ? words.noneFound(q) : words.none}</p>
          ) : (
            <ul className="mt-8 divide-y divide-border rounded-md border border-border bg-surface">
              {shown.map((c) => (
                <CircularRow key={c.id} c={c} today={today} />
              ))}
            </ul>
          )}
        </>
      ) : null}
    </section>
  );
}

/** One circular: its standing, its lines, its Classes and Rahat's copy. */
function CircularRow({ c, today }: { c: BoardCircular; today: string }) {
  const r = c.reading;
  const standing = !r ? null : r.action === "by_date" && r.actBy ? words.actBy(r.actBy) : r.action === "no_date" ? words.actNoDate : words.information;
  const due = r?.action === "by_date" && r.actBy !== null && r.actBy >= today;
  const classes = r ? classesInWords(r.stages, r.everyClass) : null;
  return (
    <li id={`circular-${c.id}`} className="scroll-mt-24 px-5 py-5">
      <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1">
        <h2 className="font-heading font-semibold text-text text-[20px] leading-[1.3]">{c.title}</h2>
        {standing ? (
          <span className={`text-[16px] font-medium ${due ? "text-primary-hover" : "text-muted"}`}>{standing}</span>
        ) : null}
      </div>
      <p className="mt-1 text-muted text-[15px] leading-[1.5]">
        {words.source}
        {c.publishedOn ? ` · ${words.dated(c.publishedOn)}` : ""}
        {classes ? ` · ${classes}` : ""}
      </p>
      {r ? (
        <div className={`mt-3 space-y-1 text-text text-[18px] leading-[1.55] ${PROSE}`}>
          {r.summary.split("\n").map((line, i) => (
            <p key={i}>{line}</p>
          ))}
          {r.aboutAssessment ? <p className="text-muted">{words.assessment}</p> : null}
        </div>
      ) : (
        <p className={`mt-3 text-muted text-[18px] leading-[1.55] ${PROSE}`}>
          {!c.hasCopy ? words.noCopy : stillReading(c, today) ? words.reading : words.unread}
        </p>
      )}
      {c.hasCopy ? (
        <p className="mt-3">
          <a
            href={`/api/circulars/${c.id}/pdf`}
            target="_blank"
            rel="noopener"
            aria-label={words.openCopyLabel(c.title)}
            className={`inline-flex min-h-[44px] items-center text-[16px] font-medium text-primary underline decoration-primary/40 underline-offset-4 hover:decoration-primary ${FOCUS}`}
          >
            {words.openCopy}
          </a>
        </p>
      ) : null}
    </li>
  );
}
