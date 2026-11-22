"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { fetchAttendance, fetchAttendanceRules } from "./parent-api";
import { RULE_WORDS, ruleLines } from "./attendance-rule-view";
import type { ChildRules } from "@/lib/attendance-rules/parent";
import {
  attendanceView,
  monthsShownFirst,
  type ChildAttendance,
  type RegisterCell,
  type RegisterMonth,
} from "./attendance-view";
import type { Loaded } from "./parent-view";
import { PARENT_COPY } from "./copy";
import { PROSE } from "@/lib/page-frame";

const COPY = PARENT_COPY.attendance;

const WEEKDAYS = [
  COPY.weekdays.mon,
  COPY.weekdays.tue,
  COPY.weekdays.wed,
  COPY.weekdays.thu,
  COPY.weekdays.fri,
  COPY.weekdays.sat,
  COPY.weekdays.sun,
];

/**
 * One child's attendance, drawn as the class register: a calendar per month
 * with a mark against each day.
 *
 * WHAT IT SHOWS is decided in attendance-view.ts. This component fetches, holds
 * the chosen year, and draws.
 *
 * THE MARKS DIFFER BY SHAPE, NOT ONLY BY COLOUR: a day in school is a quiet
 * filled square, an absence is a solid one, a leave is an outline, and a day
 * nobody marked is bare. Every cell also says itself in words, and the list of
 * recent absences underneath repeats the part that matters as plain text.
 *
 * CHANGING THE YEAR DOES NOT BLANK THE SECTION. The register already on screen
 * stays until the new one arrives, the same rule the home keeps on a refresh.
 */
export default function AttendanceSection({ studentId, childName }: { studentId: string; childName: string }) {
  const [year, setYear] = useState<string | null>(null);
  const [result, setResult] = useState<Loaded<ChildAttendance> | null>(null);
  const [showAll, setShowAll] = useState(false);

  useEffect(() => {
    let live = true;
    void fetchAttendance(studentId, year).then((next) => {
      if (live) setResult(next);
    });
    return () => {
      live = false;
    };
  }, [studentId, year]);

  return (
    // "register" is where every item about the child's attendance opens (lib/waiting/child-attendance.ts).
    <section id="register" aria-labelledby="attendance-heading" className="scroll-mt-6">
      <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
        <h2
          id="attendance-heading"
          className="font-heading font-semibold text-text text-[26px] leading-[1.2] tracking-tight"
        >
          {COPY.heading}
        </h2>

        {result?.ok && result.value.years.length > 1 ? (
          <label className="flex items-center gap-3 text-muted text-[15px]">
            {COPY.year}
            <select
              value={result.value.year ?? ""}
              onChange={(event) => {
                setShowAll(false);
                setYear(event.target.value);
              }}
              className="bg-bg border border-border rounded-md text-text text-[15px] min-h-[44px] px-3 cursor-pointer"
            >
              {result.value.years.map((option) => (
                <option key={option} value={option}>
                  {option}
                </option>
              ))}
            </select>
          </label>
        ) : null}
      </div>

      <AttendanceRules studentId={studentId} childName={childName} />

      {result === null ? (
        <p role="status" aria-live="polite" className="mt-5 text-muted text-[18px]">
          {PARENT_COPY.loading}
        </p>
      ) : !result.ok ? (
        // The endpoint's own words, unrewritten.
        <p className="mt-5 text-muted text-[18px] leading-[1.6]">{result.error}</p>
      ) : (
        <Register attendance={result.value} showAll={showAll} onShowAll={() => setShowAll(true)} />
      )}
    </section>
  );
}

/**
 * The attendance rules of the child's Class this school year and where the
 * child stands against each (the owner's answer 1a; attendance-rule-view.ts).
 * Nothing at all for a Class with no rule; a read that failed says so in the
 * endpoint's words rather than passing for "no rule".
 */
function AttendanceRules({ studentId, childName }: { studentId: string; childName: string }) {
  const [rules, setRules] = useState<Loaded<ChildRules> | null>(null);
  useEffect(() => {
    let live = true;
    void fetchAttendanceRules(studentId).then((next) => {
      if (live) setRules(next);
    });
    return () => {
      live = false;
    };
  }, [studentId]);

  if (rules === null) return null;
  if (!rules.ok) return <p className="mt-5 text-muted text-[15px] leading-[1.6]">{rules.error}</p>;
  if (rules.value.rules.length === 0) return null;
  return (
    <ul aria-label={RULE_WORDS.heading} className="mt-5 flex max-w-[60rem] flex-col gap-3">
      {rules.value.rules.map((rule) => {
        const lines = ruleLines(childName, rule);
        return (
          <li key={rule.id} className="rounded-md border border-border bg-bg px-5 py-4">
            <p className="text-text text-[16px] font-semibold leading-[1.5]">{lines.rule}</p>
            <p className={`mt-1 text-[18px] leading-[1.55] ${lines.needsCare ? "text-primary-hover" : "text-text"}`}>{lines.standing}</p>
            {lines.away ? <p className="mt-1 text-muted text-[15px] leading-[1.55]">{lines.away}</p> : null}
            {lines.source ? <p className="mt-1 text-muted text-[14px] leading-[1.5]">{lines.source}</p> : null}
          </li>
        );
      })}
    </ul>
  );
}

function Register({
  attendance,
  showAll,
  onShowAll,
}: {
  attendance: ChildAttendance;
  showAll: boolean;
  onShowAll: () => void;
}) {
  const view = attendanceView(attendance.days);

  // How many months fit across, read from the grid itself rather than guessed
  // from the window: the grid's width depends on the rail beside it. auto-fill
  // lists every track it made room for, empty ones included, which is the
  // number wanted. Measured before paint, so the first frame is already whole.
  const grid = useRef<HTMLDivElement>(null);
  const [columns, setColumns] = useState(1);
  useLayoutEffect(() => {
    const element = grid.current;
    if (!element) return;
    const measure = () => {
      const tracks = getComputedStyle(element).gridTemplateColumns.split(" ").filter(Boolean);
      setColumns(Math.max(1, tracks.length));
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, [view.kind]);

  if (view.kind === "none") {
    return <p className={`mt-5 text-muted text-[18px] leading-[1.6] ${PROSE}`}>{COPY.none}</p>;
  }

  const months = showAll ? view.months : view.months.slice(0, monthsShownFirst(columns));
  const hidden = view.months.length - months.length;

  return (
    <div>
      <p className="mt-4 font-heading text-text text-[26px] leading-[1.3] tabular-nums">
        {view.marked === 1
          ? view.present === 1
            ? COPY.onlyDayMarked
            : COPY.onlyDayMissed
          : `${COPY.inSchoolOn} ${view.present} ${COPY.ofThe} ${view.marked} ${COPY.daysMarked}`}
      </p>

      {view.away.length > 0 ? (
        <dl className="mt-3 flex flex-wrap gap-x-6 gap-y-1 text-[15px]">
          {view.away.map((entry) => (
            <div key={entry.label} className="flex items-baseline gap-2">
              <dt className="text-muted">{entry.label}</dt>
              <dd className="text-text tabular-nums">{entry.count}</dd>
            </div>
          ))}
        </dl>
      ) : null}

      <Key />

      {/* As many months in a row as the screen has room for: one on a phone,
          four on a wide monitor. auto-fill keeps every month the same width,
          so a last row of one does not stretch across the page. */}
      <div
        ref={grid}
        className="mt-6 grid grid-cols-[repeat(auto-fill,minmax(min(100%,280px),1fr))] gap-x-10 gap-y-10"
      >
        {months.map((month) => (
          <Month key={month.key} month={month} />
        ))}
      </div>

      {hidden > 0 ? (
        <button
          type="button"
          onClick={onShowAll}
          className="mt-8 text-muted hover:text-text underline underline-offset-4 decoration-1 decoration-muted/40 hover:decoration-muted transition-colors text-[15px] cursor-pointer min-h-[44px]"
        >
          {COPY.earlier}
        </button>
      ) : null}

      <h3 className="mt-10 text-muted text-[15px]">{COPY.recent}</h3>
      {view.recentAbsences.length === 0 ? (
        <p className="mt-3 text-muted text-[15px]">{COPY.noAbsences}</p>
      ) : (
        // A list of dates and reasons, not a table: held to a readable width so
        // the date and its reason stay close enough to read as one line.
        <ul className="mt-3 max-w-[640px] divide-y divide-border border-y border-border">
          {view.recentAbsences.map((absence) => (
            <li key={absence.date} className="flex items-baseline justify-between gap-6 py-3">
              <span className="text-text text-[15px] tabular-nums">{absence.day}</span>
              <span className="text-muted text-[15px]">{absence.reason}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** What each mark means, drawn with the marks themselves. */
function Key() {
  const entries: Array<{ label: string; mark: string }> = [
    { label: COPY.status.present, mark: MARK.present },
    { label: COPY.status.absent, mark: MARK.absent },
    { label: COPY.onLeave, mark: MARK.leave },
  ];
  return (
    <ul className="mt-6 flex flex-wrap gap-x-5 gap-y-2 text-muted text-[15px]" aria-hidden="true">
      {entries.map((entry) => (
        <li key={entry.label} className="flex items-center gap-2">
          <span className={`inline-block w-4 h-4 rounded-[4px] ${entry.mark}`} />
          {entry.label}
        </li>
      ))}
    </ul>
  );
}

const MARK = {
  present: "bg-surface border border-border",
  absent: "bg-primary border border-primary",
  leave: "border-2 border-primary",
} as const;

// Day numbers are small text, so each colour clears the 4.5:1 line on the
// page's pink (issue #120): the full muted grey for an unmarked day, never a
// faded one, and the darker wine inside a leave day's wine border.
function cellClass(cell: RegisterCell): string {
  if (cell.status === "present") return `${MARK.present} text-text`;
  if (cell.status === "absent") return `${MARK.absent} text-on-primary font-medium`;
  if (cell.status === null) return "text-muted";
  return `${MARK.leave} text-primary-hover font-medium`;
}

function Month({ month }: { month: RegisterMonth }) {
  return (
    <div>
      {/* The count sits under the month, not beside it, so a long month
          ("September 2026") never wraps and every month's days start level. */}
      <div className="flex flex-col gap-0.5">
        <h3 className="font-heading font-semibold text-text text-[18px]">{month.label}</h3>
        <p className="text-muted text-[15px] tabular-nums">
          {month.present} {COPY.of} {month.marked} {COPY.daysInSchool}
        </p>
      </div>

      <table className="mt-3 w-full table-fixed border-separate border-spacing-[3px]">
        <caption className="sr-only">{month.label}</caption>
        <thead>
          <tr>
            {WEEKDAYS.map((weekday, index) => (
              <th
                key={index}
                scope="col"
                className="pb-1 text-muted text-[15px] font-normal text-center"
              >
                {weekday}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {month.weeks.map((week, index) => (
            <tr key={index}>
              {week.map((cell, column) =>
                cell === null ? (
                  <td key={column} />
                ) : (
                  // The label sits on the cell, which is what a screen reader
                  // walking the table lands on; a bare span's label is ignored.
                  <td key={column} aria-label={cell.spoken} className="p-0">
                    <span
                      title={cell.spoken}
                      className={`flex items-center justify-center aspect-square rounded-[6px] text-[15px] tabular-nums ${cellClass(cell)}`}
                    >
                      {cell.dayOfMonth}
                    </span>
                  </td>
                ),
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
