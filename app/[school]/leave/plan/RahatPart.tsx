/**
 * What only Rahat's own plan for a long leave has (docs/leave.md, "The plan
 * for a long leave"; ../rahat-plan-read.ts): at the top, that Rahat wrote it
 * and its summary, or why the plan by the school's rules shows instead; below
 * the classes, who sets and marks each paper, what each meeting and event
 * needs, and who could hold their other responsibilities meanwhile. All of it
 * is said, none of it is applied.
 */

import { todayInIndia } from "@/lib/attendance/register";
import type { PlanChange } from "@/lib/leave/rahat-plan";
import { datesInWords, dayInWords } from "@/lib/leave/view";
import { PROSE } from "@/lib/page-frame";
import { andList } from "../../admin/subjects/copy";
import { LEAVE_COPY } from "../copy";
import type { RahatPlanView } from "../rahat-plan-read";
import WritePlan from "./WritePlan";

const R = LEAVE_COPY.plan.rahat;
const H2 = "font-heading text-[26px] font-semibold text-text";
const CARD = "rounded-md border border-border bg-surface px-4 py-3";
const NOTE = `mt-2 text-[15px] leading-[1.55] text-muted ${PROSE}`;
const LINE = `mt-2 text-[16px] leading-[1.55] text-text ${PROSE}`;

const inWords = (changes: readonly PlanChange[]) => andList(changes.map((c) => R.what[c]));

/** Whose plan the page shows, and why; with the way to have it written or written again. */
export function RahatNotice({ slug, staffId, startsOn, rahat, partlyFree }: { slug: string; staffId: string; startsOn: string; rahat: RahatPlanView; /** The classes, in words, that a colleague is free for in part. */ partlyFree: string[] }) {
  const { state } = rahat;
  const changed = state === "outdated" || rahat.since.length > 0;
  return (
    <section aria-labelledby="rahat-heading" className={`mt-6 ${CARD}`}>
      <h2 id="rahat-heading" className="text-[17px] font-semibold text-text">
        {R.heading}
      </h2>
      {state === "written" ? <p className={LINE}>{rahat.summary}</p> : null}
      {state === "written" && partlyFree.length > 0 ? <p className={LINE}>{R.partlyFree(andList(partlyFree))}</p> : null}
      {state === "written" && rahat.writtenAt ? <p className={NOTE}>{R.written(dayInWords(todayInIndia(new Date(rahat.writtenAt))))}</p> : null}
      {state === "written" && rahat.since.length > 0 ? <p className={LINE}>{R.since(inWords(rahat.since))}</p> : null}
      {state === "outdated" ? (
        <p className={LINE}>
          {R.changed(inWords(rahat.stops))} {R.byRules}
        </p>
      ) : null}
      {state === "failed" ? <p className={LINE}>{R.failed}</p> : null}
      {state === "writing" ? <p className={LINE}>{R.writing}</p> : null}
      {state === "written" && rahat.writing ? <p className={LINE}>{R.writingAgain}</p> : null}
      {(changed || state === "failed") && !rahat.canWrite && !rahat.writing ? <p className={NOTE}>{R.noMoreToday}</p> : null}
      <WritePlan key={rahat.writtenAt ?? "none"} slug={slug} staffId={staffId} startsOn={startsOn} atOnce={state === "none" && rahat.canWrite} again={rahat.canWrite && (changed || state === "failed")} saidFailed={state === "failed"} saidWriting={rahat.writing} shown={state === "written"} beingWritten={rahat.writing} />
    </section>
  );
}

const when = (from: string, to: string | null) => datesInWords(from, to ?? from);

export default function RahatPart({ rahat }: { rahat: RahatPlanView }) {
  return (
    <div className="mt-10 grid gap-x-12 gap-y-10 lg:grid-cols-2">
      {rahat.papers.length > 0 ? (
        <section aria-labelledby="papers-heading">
          <h2 id="papers-heading" className={H2}>
            {R.papers.heading}
          </h2>
          <ul className="mt-3 grid gap-3">
            {rahat.papers.map((p) => (
              <li key={p.groupId} className={CARD}>
                <p className="text-[17px] font-semibold leading-[1.35] text-text">{R.papers.line(p.label, p.who)}</p>
                <ul className="mt-1 text-[15px] leading-[1.45] text-text">
                  {p.what.map((w, i) => (
                    <li key={i}>{[w.name, w.startsOn ? when(w.startsOn, w.endsOn) : null, w.marksDueOn ? R.papers.marksDue(dayInWords(w.marksDueOn)) : null].filter(Boolean).join(" · ")}</li>
                  ))}
                </ul>
                <p className="mt-1 text-[15px] leading-[1.45] text-muted">{p.reason || R.papers.hasTheClass}</p>
              </li>
            ))}
          </ul>
          <p className={NOTE}>{R.papers.note}</p>
        </section>
      ) : null}
      {rahat.events.length > 0 ? (
        <section aria-labelledby="events-heading">
          <h2 id="events-heading" className={H2}>
            {R.events.heading}
          </h2>
          <ul className="mt-3 grid gap-3">
            {rahat.events.map((e) => (
              <li key={e.id} className={CARD}>
                <p className="text-[17px] font-semibold leading-[1.35] text-text">{`${e.name}: ${e.who ?? R.events.nobody}`}</p>
                <p className="mt-1 text-[15px] leading-[1.45] text-text">{when(e.startsOn, e.endsOn)}</p>
                <p className="mt-1 text-[15px] leading-[1.45] text-muted">{e.what}</p>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      {rahat.duties.length > 0 ? (
        <section aria-labelledby="duties-heading">
          <h2 id="duties-heading" className={H2}>
            {R.duties.heading}
          </h2>
          <ul className="mt-3 grid gap-3">
            {rahat.duties.map((d) => (
              <li key={d.id} className={CARD}>
                <p className="text-[17px] font-semibold leading-[1.35] text-text">{`${d.label}: ${d.who ?? R.duties.nobody}`}</p>
                <p className="mt-1 text-[15px] leading-[1.45] text-muted">{d.reason}</p>
              </li>
            ))}
          </ul>
          <p className={NOTE}>{R.duties.note}</p>
        </section>
      ) : null}
    </div>
  );
}
