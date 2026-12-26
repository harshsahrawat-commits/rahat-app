import { PROSE } from "@/lib/page-frame";
import { createClient } from "@/lib/supabase/server";
import { FitAnswerForm } from "./FitAnswerForm";
import { readTeamFitRows } from "./fit-read";
import { FIT_TEAM_COPY, teamFitList, type TeamFitView } from "./fit-view";

/**
 * The Rahat team's list of Fit my school requests, on the team's home
 * between the schools and Feedback and ideas (docs/fit-my-school.md; the
 * plan, section 5): what waits for the team's answer first, the soonest due
 * first, each with Rahat's reading and an answer form; then what the team
 * answered and the rest. FOR THE TEAM ONLY: the team's home checks first, and
 * team_fit_requests() refuses anyone else before anything is read (migration
 * 20261223010000), read a page at a time so no school's request drops off
 * (app/team/fit-read.ts). A failed read throws (readData), so the page shows
 * "couldn't load", never an empty list.
 */

const w = FIT_TEAM_COPY;

export async function FitRequests() {
  const supabase = await createClient();
  const list = teamFitList(await readTeamFitRows(supabase));
  return (
    <section aria-labelledby="fit-requests" className="mt-16">
      <h2 id="fit-requests" className="font-heading text-[24px] font-semibold leading-[1.25] tracking-tight text-text">
        {w.heading}
      </h2>
      <p className={`${PROSE} mt-3 text-[18px] leading-[1.55] text-muted`}>{w.lead}</p>
      <p className="mt-3 text-[18px] font-medium leading-[1.55] text-text">{w.waiting(list.waiting)}</p>

      {list.open.length === 0 && list.rest.length === 0 ? (
        <p className="mt-8 text-[18px] leading-[1.55] text-text">{w.none}</p>
      ) : (
        <div className="mt-8 grid gap-10 xl:grid-cols-2">
          <div>
            <h3 className="text-[18px] font-medium text-text">{w.openTitle}</h3>
            {list.open.length === 0 ? (
              <p className="mt-3 text-[15px] text-muted">{w.waiting(0)}</p>
            ) : (
              <ul aria-label={w.openTitle} className="mt-3 space-y-4">
                {list.open.map((r) => (
                  <Request key={r.id} r={r} />
                ))}
              </ul>
            )}
          </div>
          <div>
            <h3 className="text-[18px] font-medium text-text">{w.restTitle}</h3>
            {list.rest.length === 0 ? (
              <p className="mt-3 text-[15px] text-muted">{w.restNone}</p>
            ) : (
              <ul aria-label={w.restTitle} className="mt-3 space-y-4">
                {list.rest.map((r) => (
                  <Request key={r.id} r={r} />
                ))}
              </ul>
            )}
          </div>
        </div>
      )}
    </section>
  );
}

function Request({ r }: { r: TeamFitView }) {
  return (
    <li className="rounded-xl border border-border bg-surface p-5">
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <span className={`rounded-full border px-2.5 py-0.5 text-[14px] font-medium ${r.state === "sent" ? "border-primary text-primary-hover" : "border-border text-muted"}`}>
          {r.stateWords}
        </span>
        <span className="text-[15px] text-muted">{r.from}</span>
        <span className="text-[15px] text-muted">{r.sentOn}</span>
      </div>
      <p className="mt-3 text-[17px] leading-[1.5] text-text">{r.words}</p>
      {r.due ? <p className={`mt-2 text-[15px] ${r.late ? "font-medium text-primary-hover" : "text-muted"}`}>{r.due}</p> : null}

      <div className="mt-3 space-y-1 text-[15px] leading-[1.5]">
        <p className="font-medium text-text">{w.reading}</p>
        {r.rahatWords === null && r.rule === null && r.cards.length === 0 ? <p className="text-muted">{w.noReading}</p> : null}
        {r.rahatWords ? <p className="text-text">{r.rahatWords}</p> : null}
        {r.ruleWords ? (
          <p className="text-text">
            <span className="font-medium">{w.rule}</span> {r.ruleWords}
          </p>
        ) : null}
        {r.cards.length > 0 ? (
          <div className="text-text">
            <span className="font-medium">{w.cards}</span>
            <ul className="ml-5 list-disc">
              {r.cards.map((c, i) => (
                <li key={i}>{c}</li>
              ))}
            </ul>
          </div>
        ) : null}
      </div>

      {r.said.length > 0 ? (
        <div className="mt-3 border-t border-border pt-3 text-[15px] leading-[1.5]">
          <p className="font-medium text-text">{w.said}</p>
          <ul className="mt-1 space-y-1">
            {r.said.map((a, i) => (
              <li key={i} className="text-text">
                <span className="font-medium">
                  {a.who} ({a.kind}):
                </span>{" "}
                {a.words}
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      {r.mayAnswer ? <FitAnswerForm requestId={r.id} /> : null}
    </li>
  );
}
