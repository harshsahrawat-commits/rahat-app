import { PROSE } from "@/lib/page-frame";
import { NIGHT_COPY, type NightView } from "./night-view";

/**
 * Last night's reading, at the top of a school's case file (A6 part 2): the
 * owner's brief and what to look at on the left, this morning's questions
 * and the contradictions found on the right. Read only; the words are built
 * in night-view.ts.
 */
export default function LastNight({ view }: { view: NightView }) {
  const h3 = "text-[18px] font-semibold text-text";
  const muted = "text-[15px] leading-[1.5] text-muted";
  const list = "mt-2 list-disc space-y-1.5 pl-5 text-[16px] leading-[1.5] text-text";
  return (
    <section aria-labelledby="case-night" className="mt-12">
      <h2 id="case-night" className="font-heading text-[24px] font-semibold leading-[1.25] tracking-tight text-text">
        {NIGHT_COPY.title}
      </h2>
      <p className={`${PROSE} mt-2 text-[18px] leading-[1.55] text-muted`}>{NIGHT_COPY.lead}</p>
      {view.status ? <p className="mt-4 text-[16px] leading-[1.5] text-text">{view.status}</p> : null}
      {view.saved ? (
        <div className="mt-6 rounded-md border border-border p-5 sm:p-6">
          <h3 className="text-[20px] font-semibold text-text">{view.saved.heading}</h3>
          <p className={`mt-1 ${muted}`}>{view.sorted}</p>
          <div className="mt-6 grid gap-x-16 gap-y-8 xl:grid-cols-2">
            <div className="space-y-6">
              {view.saved.brief.map((part) => (
                <div key={part.title}>
                  <h4 className={h3}>{part.title}</h4>
                  {part.lines.length ? (
                    <ul className={list}>
                      {part.lines.map((line, i) => (
                        <li key={i}>{line}</li>
                      ))}
                    </ul>
                  ) : (
                    <p className={`mt-2 ${muted}`}>{NIGHT_COPY.nothing}</p>
                  )}
                </div>
              ))}
              {view.saved.toLookAt.length ? (
                <div>
                  <h4 className={h3}>{NIGHT_COPY.toLookAt}</h4>
                  <ul className={list}>
                    {view.saved.toLookAt.map((line, i) => (
                      <li key={i}>{line}</li>
                    ))}
                  </ul>
                </div>
              ) : null}
            </div>
            <div className="space-y-6">
              <div>
                <h4 className={h3}>{NIGHT_COPY.questions}</h4>
                <p className={`mt-1 ${muted}`}>{NIGHT_COPY.questionsLead}</p>
                {view.saved.questions.length ? (
                  <ol className="mt-3 space-y-4">
                    {view.saved.questions.map((q) => (
                      <li key={q.id} className="rounded-md border border-border p-4">
                        <p className={muted}>{q.to}</p>
                        <p className="mt-1 text-[17px] leading-[1.5] text-text">{q.text}</p>
                        {q.why ? <p className={`mt-1 ${muted}`}>{NIGHT_COPY.whyAsk(q.why)}</p> : null}
                        {q.unsure ? <p className="mt-1 text-[15px] leading-[1.5] text-text">{NIGHT_COPY.lookClosely(q.unsure)}</p> : null}
                      </li>
                    ))}
                  </ol>
                ) : (
                  <p className={`mt-2 ${muted}`}>{NIGHT_COPY.noQuestions}</p>
                )}
              </div>
              <div>
                <h4 className={h3}>{NIGHT_COPY.contradictions}</h4>
                {view.saved.contradictions.length ? (
                  <ul className="mt-2 space-y-3">
                    {view.saved.contradictions.map((c, i) => (
                      <li key={i}>
                        <p className="text-[16px] leading-[1.5] text-text">{c.about}</p>
                        <ul className="mt-1 list-disc pl-5 text-[15px] leading-[1.5] text-muted">
                          {c.findings.map((f, j) => (
                            <li key={j}>{f}</li>
                          ))}
                        </ul>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className={`mt-2 ${muted}`}>{NIGHT_COPY.noContradictions}</p>
                )}
              </div>
            </div>
          </div>
        </div>
      ) : null}
    </section>
  );
}
