import type { Procedure } from "@/lib/adapting/plan";
import { FLOW_COPY, flowOf } from "@/lib/adapting/procedure-flow";

/**
 * A procedure's steps drawn as a flow diagram (Harsh, 28 November 2026):
 * boxes joined by arrows, and an "If" step as a question whose Yes goes down
 * to what to do and whose No goes round it to the next step. What each box
 * says is decided in lib/adapting/procedure-flow.ts, and the PDF draws the
 * same (lib/adapting/plan-print.ts). The boxes hold the page's own text, so a
 * long word wraps and never leaves its box; the steps in words stand beside
 * the drawing, so a screen reader hears its name and then those.
 */
export default function ProcedureFlow({ procedure }: { procedure: Procedure }) {
  return (
    <figure role="img" aria-label={FLOW_COPY.drawn(procedure.name)} className="w-full pr-10 text-center text-[14px] leading-[1.35] text-text">
      {flowOf(procedure.steps).map((s) =>
        s.asks === null ? (
          <div key={s.n}>
            <Box n={s.n}>{s.does}</Box>
            <Down />
          </div>
        ) : (
          <div key={s.n}>
            <div className="relative px-9 py-3">
              <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true" className="absolute inset-0 h-full w-full overflow-visible fill-primary-tint stroke-text">
                <polygon points="8,0 92,0 100,50 92,100 8,100 0,50" vectorEffect="non-scaling-stroke" />
              </svg>
              <span className="relative [overflow-wrap:anywhere]">
                <b className="font-semibold">{s.n}</b> {s.asks}
              </span>
              {/* No: out of the question's side and down past what to do. */}
              <span className="absolute -right-8 bottom-0 left-full top-1/2 border-r border-t border-text pr-1.5 pt-0.5 text-right">{FLOW_COPY.no}</span>
            </div>
            <div className="relative">
              <Down word={FLOW_COPY.yes} />
              <Box>{s.does}</Box>
              <Down long />
              <span aria-hidden="true" className="absolute -right-8 bottom-5 left-1/2 top-0 border-b border-r border-text" />
            </div>
          </div>
        ),
      )}
      <div className="mx-auto w-24 rounded-full border border-text bg-bg px-3 py-1.5">{FLOW_COPY.end}</div>
    </figure>
  );
}

function Box({ n, children }: { n?: number; children: string }) {
  return (
    <div className="rounded-md border border-text bg-bg px-3 py-2.5 [overflow-wrap:anywhere]">
      {n === undefined ? null : <b className="font-semibold">{n} </b>}
      {children}
    </div>
  );
}

/** An arrow down to the next box, with "Yes" beside it under a question. */
function Down({ word, long = false }: { word?: string; long?: boolean }) {
  return (
    <div className={`relative mx-auto w-0 border-l border-text ${long ? "h-9" : "h-7"}`}>
      {word ? <span className="absolute left-2 top-0.5">{word}</span> : null}
      <span aria-hidden="true" className="absolute -left-[5.5px] bottom-0 border-x-[5px] border-t-[7px] border-x-transparent border-t-text" />
    </div>
  );
}
