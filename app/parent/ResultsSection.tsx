"use client";

import { useEffect, useId, useRef, useState, type PointerEvent } from "react";
import { fetchResults } from "./parent-api";
import {
  EVERY_SESSION,
  chartGeometry,
  dayInIndia,
  outOf,
  pickSession,
  shortDay,
  subjectCharts,
  testsShown,
  trend,
  type ChildResults,
  type ResultRow,
  type SubjectChart,
} from "./results-view";
import type { Loaded } from "./parent-view";
import { PARENT_COPY } from "./copy";
import { formatDate } from "@/lib/dates";
import { percentOf } from "@/lib/marks/sheet";
import { PROSE } from "@/lib/page-frame";

const COPY = PARENT_COPY.results;

/**
 * The class average's line is `chart-average`, a grey, so the child's line in
 * the school's wine is the one that stands out and the average reads as
 * context (app/globals.css). The child's line also carries dots and the
 * average's none, so the two never rest on colour alone. Every word on the
 * chart is at least 15px, as on every screen (docs/product-look.md).
 */

const HEIGHT = 240;
/** Room for the 0% / 50% / 100% ticks, the latest value, the sessions' names and the days. */
const FRAME = { left: 52, right: 52, top: 28, bottom: 46 };

/**
 * A child's results on their page: easy to read first, complete underneath
 * (the owner, 29 October 2026). What shows is decided in results-view.ts; this
 * component fetches, holds the chosen session and draws.
 *
 * One small chart per subject: the child's percentage in each shared test as
 * a line with a dot per test, the class average as a grey line, the latest
 * value written at its dot, and two sentences above that say it in words. A
 * pointer over a chart, or the keyboard on one of its tests, shows that test's
 * mark and class average. Under the charts, every test in full, which is also
 * the charts' table for anyone who cannot see them.
 *
 * Changing the session does not refetch: the endpoint sends every session.
 */
export default function ResultsSection({ studentId, childName }: { studentId: string; childName: string }) {
  const [result, setResult] = useState<Loaded<ChildResults> | null>(null);
  const [chosen, setChosen] = useState<string | null>(null);
  const sessionId = useId();

  useEffect(() => {
    let live = true;
    setResult(null);
    setChosen(null);
    void fetchResults(studentId).then((next) => {
      if (live) setResult(next);
    });
    return () => {
      live = false;
    };
  }, [studentId]);

  const sessions = result?.ok ? result.value.sessions : [];
  const session = pickSession(sessions, chosen);
  const tests = result?.ok ? testsShown(result.value, session) : [];
  const every = session === EVERY_SESSION;

  return (
    // "results" is where an item about a shared or corrected result will open.
    <section id="results" aria-labelledby="results-heading" className="scroll-mt-6">
      <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
        <h2 id="results-heading" className="font-heading font-semibold text-text text-[26px] leading-[1.2] tracking-tight">
          {COPY.heading}
        </h2>
        {sessions.length > 1 ? (
          // The label sits beside the choice rather than round it, so its name is the one word "Session".
          <div className="flex items-center gap-3 text-muted text-[15px]">
            <label htmlFor={sessionId}>{COPY.session}</label>
            <select
              id={sessionId}
              value={session ?? ""}
              onChange={(event) => setChosen(event.target.value)}
              className="bg-bg border border-border rounded-md text-text text-[15px] min-h-[44px] px-3 cursor-pointer"
            >
              {sessions.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
              <option value={EVERY_SESSION}>{COPY.everySession}</option>
            </select>
          </div>
        ) : null}
      </div>

      {result === null ? (
        <p role="status" aria-live="polite" className="mt-5 text-muted text-[18px]">
          {PARENT_COPY.loading}
        </p>
      ) : !result.ok ? (
        // The endpoint's own words, unrewritten.
        <p className="mt-5 text-muted text-[18px] leading-[1.6]">{result.error}</p>
      ) : tests.length === 0 ? (
        <p className={`mt-5 text-text text-[18px] leading-[1.6] ${PROSE}`}>{COPY.none}</p>
      ) : (
        <>
          <p className={`mt-2 text-muted text-[15px] leading-[1.55] ${PROSE}`}>{COPY.hint}</p>
          <Legend childName={childName} />
          {/* The whole width (#94): as many charts a row as the column has room for, each at least
              about 380px wide, measured on the column itself, since the menu and the rail take their share. */}
          <div className="@container">
            <ul className="mt-5 grid gap-5 @3xl:grid-cols-2 @6xl:grid-cols-3">
              {subjectCharts(tests).map((chart) => (
                <li key={chart.subject} className="min-w-0">
                  <SubjectCard chart={chart} every={every} />
                </li>
              ))}
            </ul>
          </div>
          <TestList tests={tests} every={every} />
        </>
      )}
    </section>
  );
}

/** What each mark on the charts means: the child's line, the class average's, and absent. */
function Legend({ childName }: { childName: string }) {
  return (
    <ul className="mt-4 flex flex-wrap gap-x-7 gap-y-2 text-[15px] text-text">
      <li className="flex items-center gap-2">
        <svg width="24" height="12" aria-hidden="true">
          <line x1="0" x2="24" y1="6" y2="6" strokeWidth={2} strokeLinecap="round" className="stroke-primary" />
          <circle cx="12" cy="6" r="4" className="fill-primary" />
        </svg>
        {childName}
      </li>
      <li className="flex items-center gap-2">
        <svg width="24" height="12" aria-hidden="true">
          <line x1="0" x2="24" y1="6" y2="6" strokeWidth={2} strokeLinecap="round" className="stroke-chart-average" />
        </svg>
        {COPY.classAverage}
      </li>
      <li className="flex items-center gap-2">
        <svg width="12" height="12" aria-hidden="true">
          <circle cx="6" cy="6" r="4" fill="none" strokeWidth={2} className="stroke-primary" />
        </svg>
        {COPY.absent}
      </li>
    </ul>
  );
}

/** One subject: the latest mark and the trend in words, the average across the tests shown, and the chart. */
function SubjectCard({ chart, every }: { chart: SubjectChart; every: boolean }) {
  const direction = trend(chart);
  const { latest, previous } = chart;
  return (
    <article aria-label={chart.subject} className="rounded-md border border-border bg-bg px-4 pt-4 pb-2">
      <h3 className="font-heading font-semibold text-text text-[20px] leading-[1.25]">{chart.subject}</h3>
      <p className="mt-1 text-text text-[15px] leading-[1.5]">
        {latest?.percent != null
          ? COPY.latest(latest.mark, latest.percent, latest.name) +
            (direction && previous?.percent != null ? COPY.trend[direction](previous.percent) : COPY.trend.first)
          : COPY.allAbsent}
      </p>
      {chart.childPercent !== null && (chart.marked > 1 || chart.classPercent !== null) ? (
        <p className="text-muted text-[15px] leading-[1.5]">
          {/* With one test the "Across" part would only repeat the mark above it. */}
          {chart.marked > 1 ? `${COPY.across(chart.marked, chart.childPercent)} ` : null}
          {chart.classPercent !== null ? COPY.classAcross(chart.classPercent) : null}
        </p>
      ) : null}
      <SubjectPlot chart={chart} every={every} />
    </article>
  );
}

/** The chart itself, drawn to the width of its card. */
function SubjectPlot({ chart, every }: { chart: SubjectChart; every: boolean }) {
  const box = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(480);
  const [active, setActive] = useState<number | null>(null);

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const measure = () => setWidth(Math.max(260, Math.floor(el.clientWidth)));
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const { points } = chart;
  const g = chartGeometry(points, width, HEIGHT, FRAME);
  const base = g.y(0);
  const right = width - FRAME.right;
  const latestIndex = chart.latest ? points.findIndex((p) => p.testId === chart.latest!.testId) : -1;
  const averages = points.filter((p) => p.averagePercent !== null).length;

  // The crosshair finds the nearest test, wherever the pointer is over the chart.
  const follow = (event: PointerEvent<SVGSVGElement>) => {
    const x = event.clientX - event.currentTarget.getBoundingClientRect().left;
    let nearest = 0;
    g.xs.forEach((xi, i) => {
      if (Math.abs(xi - x) < Math.abs(g.xs[nearest]! - x)) nearest = i;
    });
    setActive(nearest);
  };

  const shown = active === null ? null : points[active];
  const shownX = active === null ? 0 : g.xs[active]!;

  return (
    <div ref={box} className="relative mt-3">
      <svg
        width={width}
        height={HEIGHT}
        role="group"
        aria-label={COPY.chartLabel(chart.subject)}
        onPointerMove={follow}
        onPointerLeave={() => setActive(null)}
        className="block"
      >
        {/* 0%, 50% and 100%: hairlines, quiet. */}
        {[0, 50, 100].map((v) => (
          <g key={v}>
            <line x1={FRAME.left} x2={right} y1={g.y(v)} y2={g.y(v)} strokeWidth={1} className="stroke-border" />
            <text x={FRAME.left - 8} y={g.y(v)} dy="0.35em" textAnchor="end" className="fill-muted text-[15px] tabular-nums">
              {`${v}%`}
            </text>
          </g>
        ))}

        {/* Every session: a hairline where each new session starts, and its name. */}
        {every
          ? g.sessionStarts.map((s, i) => (
              <g key={s.session}>
                {i > 0 ? <line x1={s.x} x2={s.x} y1={FRAME.top - 20} y2={base} strokeWidth={1} className="stroke-edge" /> : null}
                <text x={s.x + 4} y={FRAME.top - 10} className="fill-muted text-[15px]">
                  {s.session}
                </text>
              </g>
            ))
          : null}

        {shown ? <line x1={shownX} x2={shownX} y1={FRAME.top} y2={base} strokeWidth={1} className="stroke-edge" /> : null}

        {g.averagePath ? <path d={g.averagePath} fill="none" className="stroke-chart-average" strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" /> : null}
        {/* A lone class average has no line to draw, so it gets a small mark of its own. */}
        {averages === 1
          ? points.map((p, i) =>
              p.averagePercent === null ? null : <circle key={p.testId} cx={g.xs[i]} cy={g.y(p.averagePercent)} r={3} className="fill-chart-average" />,
            )
          : null}
        {g.childPath ? <path d={g.childPath} fill="none" strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" className="stroke-primary" /> : null}

        {points.map((p, i) =>
          p.percent !== null ? (
            // A ring in the page's colour keeps each dot clear where the lines cross.
            <circle key={p.testId} cx={g.xs[i]} cy={g.y(p.percent)} r={active === i ? 5.5 : 4} strokeWidth={2} className="fill-primary stroke-bg" />
          ) : p.absent ? (
            <circle key={p.testId} cx={g.xs[i]} cy={base + 12} r={4} fill="none" strokeWidth={2} className="stroke-primary" />
          ) : null,
        )}

        {/* The latest value, written once at its dot: beside it at the end of the line, above it otherwise. */}
        {latestIndex >= 0 && chart.latest?.percent != null ? (
          <text
            x={latestIndex === points.length - 1 ? g.xs[latestIndex]! + 10 : g.xs[latestIndex]}
            y={latestIndex === points.length - 1 ? g.y(chart.latest.percent) : g.y(chart.latest.percent) - 12}
            dy="0.35em"
            textAnchor={latestIndex === points.length - 1 ? "start" : "middle"}
            className="fill-text text-[15px] font-medium tabular-nums"
          >
            {`${chart.latest.percent}%`}
          </text>
        ) : null}

        {/* The first and last days the tests were held. */}
        {points.length > 0 ? (
          <text x={g.xs[0]} y={base + 32} textAnchor={points.length === 1 ? "middle" : "start"} className="fill-muted text-[15px]">
            {every ? formatDate(points[0]!.heldOn) : shortDay(points[0]!.heldOn)}
          </text>
        ) : null}
        {points.length > 1 ? (
          <text x={g.xs[points.length - 1]} y={base + 32} textAnchor="end" className="fill-muted text-[15px]">
            {every ? formatDate(points[points.length - 1]!.heldOn) : shortDay(points[points.length - 1]!.heldOn)}
          </text>
        ) : null}

        {/* Each test's column, for the keyboard: focusing one shows it as the pointer does. */}
        {points.map((p, i) => (
          <rect
            key={p.testId}
            x={g.xs[i]! - g.column / 2}
            y={FRAME.top}
            width={g.column}
            height={base - FRAME.top + 20}
            fill="transparent"
            tabIndex={0}
            role="img"
            aria-label={COPY.pointLabel({
              test: p.name,
              day: formatDate(p.heldOn),
              mark: p.percent === null ? p.mark : COPY.point(p.mark, p.percent),
              average: p.average && p.averagePercent !== null ? COPY.point(p.average, p.averagePercent) : null,
            })}
            onFocus={() => setActive(i)}
            onBlur={() => setActive(null)}
            className="outline-none focus-visible:stroke-primary"
            strokeWidth={1}
          />
        ))}
      </svg>

      {shown ? (
        <div
          role="presentation"
          className="pointer-events-none absolute z-10 w-max max-w-[320px] rounded-md border border-border bg-surface px-3 py-2 shadow-sm"
          style={{
            top: FRAME.top,
            ...(shownX > width / 2 ? { right: width - shownX + 12 } : { left: shownX + 12 }),
          }}
        >
          <p className="text-muted text-[15px] leading-[1.4]">{`${shown.name} · ${formatDate(shown.heldOn)}`}</p>
          <p className="mt-1 flex items-center gap-2 text-text text-[15px] font-semibold tabular-nums">
            <svg width="14" height="4" aria-hidden="true">
              <line x1="0" x2="14" y1="2" y2="2" strokeWidth={2} className="stroke-primary" />
            </svg>
            {shown.percent === null ? shown.mark : COPY.point(shown.mark, shown.percent)}
          </p>
          <p className="mt-0.5 flex items-center gap-2 text-text text-[15px] tabular-nums">
            <svg width="14" height="4" aria-hidden="true">
              <line x1="0" x2="14" y1="2" y2="2" strokeWidth={2} className="stroke-chart-average" />
            </svg>
            <span className="text-muted">{COPY.classAverage}</span>
            {shown.average && shown.averagePercent !== null ? COPY.point(shown.average, shown.averagePercent) : COPY.averageLater}
          </p>
        </div>
      ) : null}
    </div>
  );
}

/** Every test shown, newest first, in full. */
function TestList({ tests, every }: { tests: ResultRow[]; every: boolean }) {
  const L = COPY.list;
  const cell = "px-3 py-2.5 text-left align-top";
  const head = `${cell} font-medium`;
  return (
    <div className="mt-10">
      <h3 className="font-heading font-semibold text-text text-[20px]">{L.heading}</h3>
      <div className="mt-3 overflow-x-auto rounded-md border border-border bg-bg">
        <table className="w-full border-collapse text-[15px]">
          <thead>
            <tr className="border-b border-border text-muted">
              <th scope="col" className={head}>{L.heldOn}</th>
              <th scope="col" className={head}>{L.test}</th>
              <th scope="col" className={head}>{L.mark}</th>
              <th scope="col" className={head}>{L.average}</th>
              <th scope="col" className={head}>{L.shared}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border text-text">
            {tests.map((t) => (
              <tr key={t.testId}>
                {/* The day, then the term (and the session, in every-session view) beneath it. */}
                <td className={`${cell} whitespace-nowrap`}>
                  {formatDate(t.conductedOn)}
                  {t.term || every ? (
                    <span className="block text-muted">{[t.term, every ? t.session : null].filter(Boolean).join(" · ")}</span>
                  ) : null}
                </td>
                {/* The test, then its subject and part of assessment beneath it. */}
                <th scope="row" className={`${cell} font-medium`}>
                  {t.name}
                  <span className="block font-normal text-muted">{[t.subject, t.component].filter(Boolean).join(" · ")}</span>
                </th>
                {/* The mark as the teacher wrote it, with its percentage, as the class average beside it. */}
                <td className={`${cell} whitespace-nowrap tabular-nums`}>
                  {t.absent
                    ? COPY.absent
                    : t.obtainedMarks === null
                      ? COPY.dash
                      : `${outOf(t.obtainedMarks, t.maxMarks)} (${percentOf(t.obtainedMarks, t.maxMarks)}%)`}
                </td>
                <td className={`${cell} tabular-nums`}>
                  {t.classAverage === null ? (
                    <span className="text-muted">{COPY.averageLater}</span>
                  ) : (
                    `${outOf(t.classAverage, t.maxMarks)} (${percentOf(t.classAverage, t.maxMarks)}%)`
                  )}
                </td>
                <td className={cell}>
                  {dayInIndia(t.firstSharedAt)}
                  {t.correctedAt ? <span className="block font-medium">{L.corrected(dayInIndia(t.correctedAt))}</span> : null}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
