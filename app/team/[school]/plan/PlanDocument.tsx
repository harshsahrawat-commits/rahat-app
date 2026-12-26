import { ANSWER_WORDS, sentence, splitProcedures, withSource, type WeekTwoPlan } from "@/lib/adapting/plan";
import { dayWords } from "./plan-view";
import ProcedureFlow from "./ProcedureFlow";

/**
 * One version of the week-two plan as the school's heads read it
 * (docs/adapting-plan.md, section 5.5): the same parts, in the same order and
 * words, as planText() in lib/adapting/plan.ts writes, laid out as a page the
 * owner shows them. A part with nothing in it is left out, except who handles
 * finance, which the plan never goes without (decision 19). A procedure is
 * drawn as a flow diagram with its steps beside it (28 November 2026). It carries no
 * name of who said what: the plan holds none.
 */
export default function PlanDocument({ plan }: { plan: WeekTwoPlan }) {
  const h2 = "mt-10 font-heading text-[24px] font-semibold leading-[1.25] tracking-tight text-text";
  const h3 = "mt-6 text-[18px] font-semibold text-text";
  const { rules, drawn } = splitProcedures(plan.procedures);
  const list = "mt-2 list-disc space-y-1.5 pl-5 text-[17px] leading-[1.55] text-text";
  return (
    <article className="max-w-[80ch]">
      <h2 className="font-heading text-[28px] font-semibold leading-[1.2] tracking-tight text-text">The plan for {plan.schoolName}</h2>
      <p className="mt-2 text-[15px] text-muted">Made on {dayWords(plan.madeOn)}.</p>

      <h3 className={h2}>What Rahat will set up</h3>
      {plan.setUp.map((part) => (
        <section key={part.heading}>
          <h4 className={h3}>{part.heading}</h4>
          <ul className={list}>
            {part.lines.map((l, i) => (
              <li key={i}>{withSource(l)}</li>
            ))}
          </ul>
        </section>
      ))}
      <h4 className={h3}>Who handles finance</h4>
      <ul className={list}>{plan.finance.length > 0 ? plan.finance.map((n, i) => <li key={i}>{n}</li>) : <li>Nobody yet.</li>}</ul>
      {plan.access.length > 0 ? (
        <>
          <h4 className={h3}>Who will be able to see what</h4>
          <ul className={list}>
            {plan.access.map((l, i) => (
              <li key={i}>{sentence(l)}</li>
            ))}
          </ul>
        </>
      ) : null}

      {plan.procedures.length > 0 ? (
        <>
          <h3 className={h2}>How this school does things</h3>
          {rules.length > 0 ? (
            <ul className={list}>
              {rules.map((l, i) => (
                <li key={i}>{withSource(l)}</li>
              ))}
            </ul>
          ) : null}
          {drawn.map((l, i) => (
            <section key={i}>
              <h4 className={h3}>{l.procedure.name}</h4>
              <p className="mt-2 text-[17px] leading-[1.55] text-text">{withSource(l)}</p>
              <div className="mt-4 grid items-start gap-x-10 gap-y-5 sm:grid-cols-[minmax(0,20rem)_minmax(0,1fr)]">
                <ProcedureFlow procedure={l.procedure} />
                <ol className="list-decimal space-y-2 pl-6 text-[17px] leading-[1.55] text-text [overflow-wrap:anywhere]">
                  {l.procedure.steps.map((step, j) => (
                    <li key={j}>{step}</li>
                  ))}
                </ol>
              </div>
            </section>
          ))}
        </>
      ) : null}

      {plan.choices.length > 0 ? (
        <>
          <h3 className={h2}>Where the school said two things</h3>
          <p className="mt-2 text-[17px] leading-[1.55] text-text">For each, please choose the one Rahat should follow.</p>
          {plan.choices.map((c, i) => (
            <section key={i}>
              <h4 className={h3}>{c.what}</h4>
              <ul className={list}>
                {c.accounts.map((l, j) => (
                  <li key={j}>{withSource(l)}</li>
                ))}
              </ul>
            </section>
          ))}
        </>
      ) : null}

      {plan.notYet.length > 0 ? (
        <>
          <h3 className={h2}>What Rahat does not do yet</h3>
          <ul className={list}>
            {plan.notYet.map((l, i) => (
              <li key={i}>{[withSource(l), l.why === null ? null : `Rahat would need: ${sentence(l.why)}`, ANSWER_WORDS[l.answer]].filter((p) => p !== null).join(" ")}</li>
            ))}
          </ul>
        </>
      ) : null}
    </article>
  );
}
