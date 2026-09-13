import Link from "next/link";
import {
  computeTrend,
  getStudentTrajectory,
  type AssessmentLike,
  type MarkLike,
  type TrajectoryRow,
} from "@/lib/analysis-trajectory";
import { formatDate } from "@/lib/dates";

/**
 * Per-student performance rollup on the profile page. Three blocks:
 *
 *   1. Line chart — student percent (wine) vs class average (muted) across
 *      all non-archived assessments in chronological order. Student line
 *      breaks at absent points; the class line breaks at assessments with
 *      no submitted marks. No gridlines, no tooltip — every extra mark
 *      adds noise the table below already covers.
 *
 *   2. Per-assessment table — assessment / date / score / % / class avg /
 *      rank. Assessment name is a Link to the marks-entry page for that
 *      assessment. Horizontal scroll on mobile; the table itself stays
 *      compact instead of stacking, so it reads like a report card.
 *
 *   3. Summary line — "Above class average in X of Y assessments graded."
 *      plus the trend word ("improving", "declining", "stable") computed
 *      from the Step 1 helper. Sub-3-assessment cases honestly say "Not
 *      enough assessments to call a trend yet."
 *
 * Server component — no interactivity beyond the table-row Links. All
 * derivation lives in lib/analysis-trajectory.ts (100% test-covered).
 */
export default function PerformanceSection({
  assessments,
  classMarks,
  studentId,
  classId,
  school,
}: {
  assessments: AssessmentLike[];
  classMarks: MarkLike[];
  studentId: string;
  classId: string;
  school: string;
}) {
  const trajectory = getStudentTrajectory(assessments, classMarks, studentId);

  if (trajectory.length === 0) {
    return (
      <section className="mt-12">
        <h2 className="font-heading font-semibold text-text text-[22px] md:text-[24px] leading-[1.2] tracking-tight">
          Performance
        </h2>
        <p className="mt-4 text-muted text-[15px]">
          No assessments graded yet.
        </p>
      </section>
    );
  }

  const trend = computeTrend(trajectory);
  const submittedRows = trajectory.filter((r) => r.status === "submitted");
  const aboveCount = submittedRows.filter(
    (r) =>
      r.percent !== null && r.classAvg !== null && r.percent > r.classAvg,
  ).length;

  return (
    <section className="mt-12">
      <h2 className="font-heading font-semibold text-text text-[22px] md:text-[24px] leading-[1.2] tracking-tight">
        Performance
      </h2>

      {/* A chart with a single data point is just two isolated dots — there's
          no trajectory to visualize. Wait for a second assessment before
          rendering anything chart-shaped; the table + summary already convey
          everything for the one-assessment case. */}
      {trajectory.length >= 2 ? (
        <div className="mt-6">
          <Chart trajectory={trajectory} />
          <Legend />
        </div>
      ) : null}

      <div className="mt-8">
        <PerformanceTable
          trajectory={trajectory}
          classId={classId}
          school={school}
        />
      </div>

      <Summary
        trajectory={trajectory}
        submittedRows={submittedRows}
        aboveCount={aboveCount}
        trend={trend}
      />
    </section>
  );
}

// ---- Chart ----

function Chart({ trajectory }: { trajectory: TrajectoryRow[] }) {
  const W = 1000;
  const H = 240;
  // Asymmetric horizontal padding — left side carries the Y-axis labels
  // ("0%", "50%", "100%"), right side just needs a small breath of margin.
  const padLeft = 56;
  const padRight = 24;
  const padTop = 20;
  const padBottom = 40;
  const plotW = W - padLeft - padRight;
  const plotH = H - padTop - padBottom;

  const n = trajectory.length;
  const xFor = (i: number) =>
    n === 1 ? padLeft + plotW / 2 : padLeft + (i / (n - 1)) * plotW;
  const yFor = (pct: number) => padTop + plotH - (pct / 100) * plotH;

  // Three Y-axis reference points — 0%, 50%, 100%. Few enough that the
  // chart stays calm; enough that the eye can read any data point's
  // approximate value without reaching for the table.
  const yTicks = [0, 50, 100];

  const studentPath = pathFromPoints(
    trajectory.map((r, i) =>
      r.status === "submitted" && r.percent !== null
        ? { x: xFor(i), y: yFor(r.percent) }
        : null,
    ),
  );

  const classAvgPath = pathFromPoints(
    trajectory.map((r, i) =>
      r.classAvg !== null ? { x: xFor(i), y: yFor(r.classAvg) } : null,
    ),
  );

  return (
    <svg
      viewBox={`0 0 ${W} ${H}`}
      className="w-full block"
      style={{ aspectRatio: `${W} / ${H}` }}
      preserveAspectRatio="xMidYMid meet"
      role="img"
      aria-label="Performance over time: student percent versus class average"
    >
      {/* Y-axis gridlines — drawn first so all data sits on top */}
      {yTicks.map((pct) => (
        <line
          key={`grid-${pct}`}
          x1={padLeft}
          x2={W - padRight}
          y1={yFor(pct)}
          y2={yFor(pct)}
          stroke="var(--color-border)"
          strokeWidth="1"
        />
      ))}

      {/* Y-axis labels — sit just left of the plot area */}
      {yTicks.map((pct) => (
        <text
          key={`y-label-${pct}`}
          x={padLeft - 8}
          y={yFor(pct) + 4}
          fontSize="11"
          fill="var(--color-muted)"
          textAnchor="end"
        >
          {pct}%
        </text>
      ))}

      {/* Class average — drawn first so the student line sits on top */}
      {classAvgPath ? (
        <path
          d={classAvgPath}
          fill="none"
          stroke="var(--color-muted)"
          strokeWidth="1"
        />
      ) : null}

      {trajectory.map((r, i) =>
        r.classAvg !== null ? (
          <circle
            key={`c-${r.assessmentId}`}
            cx={xFor(i)}
            cy={yFor(r.classAvg)}
            r="3"
            fill="var(--color-muted)"
          />
        ) : null,
      )}

      {/* Student line */}
      {studentPath ? (
        <path
          d={studentPath}
          fill="none"
          stroke="var(--color-primary)"
          strokeWidth="2"
        />
      ) : null}

      {trajectory.map((r, i) =>
        r.status === "submitted" && r.percent !== null ? (
          <circle
            key={`s-${r.assessmentId}`}
            cx={xFor(i)}
            cy={yFor(r.percent)}
            r="4"
            fill="var(--color-primary)"
          />
        ) : null,
      )}

      {/* X-axis labels */}
      {trajectory.map((r, i) => (
        <g key={`x-${r.assessmentId}`}>
          <text
            x={xFor(i)}
            y={H - 18}
            fontSize="11"
            fill="var(--color-muted)"
            textAnchor="middle"
          >
            {r.name}
          </text>
          {r.status === "absent" ? (
            <text
              x={xFor(i)}
              y={H - 4}
              fontSize="9"
              fontStyle="italic"
              fill="var(--color-muted)"
              textAnchor="middle"
            >
              absent
            </text>
          ) : null}
        </g>
      ))}
    </svg>
  );
}

function Legend() {
  return (
    <div className="mt-3 flex items-center gap-6 text-[12px] text-muted">
      <span className="inline-flex items-center gap-2">
        <span
          aria-hidden
          className="inline-block w-3 h-[2px] bg-primary rounded-full"
        />
        Student
      </span>
      <span className="inline-flex items-center gap-2">
        <span
          aria-hidden
          className="inline-block w-3 h-[1px] bg-muted rounded-full"
        />
        Class average
      </span>
    </div>
  );
}

/**
 * Build an SVG `d` attribute from a list of nullable points. `null` entries
 * break the line — the next non-null point starts a fresh sub-path with
 * `M`, so the student's line truly disappears at absent assessments rather
 * than interpolating through.
 */
function pathFromPoints(
  points: Array<{ x: number; y: number } | null>,
): string {
  let d = "";
  let inSegment = false;
  for (const p of points) {
    if (p === null) {
      inSegment = false;
      continue;
    }
    d += inSegment ? `L ${p.x} ${p.y} ` : `M ${p.x} ${p.y} `;
    inSegment = true;
  }
  return d.trim();
}

// ---- Table ----

function PerformanceTable({
  trajectory,
  classId,
  school,
}: {
  trajectory: TrajectoryRow[];
  classId: string;
  school: string;
}) {
  return (
    <div className="overflow-x-auto -mx-6 md:mx-0">
      <table className="w-full min-w-[640px] text-[14px] px-6 md:px-0">
        <thead>
          <tr className="border-b border-border text-left">
            <Th>Assessment</Th>
            <Th>Date</Th>
            <Th>Score</Th>
            <Th>%</Th>
            <Th>Class avg</Th>
            <Th last>Rank</Th>
          </tr>
        </thead>
        <tbody>
          {trajectory.map((row) => (
            <tr
              key={row.assessmentId}
              className="border-b border-border/40 last:border-b-0"
            >
              <Td>
                <Link
                  href={`/${school}/classes/${classId}/marks/${row.assessmentId}`}
                  className="text-text hover:underline underline-offset-4 decoration-muted"
                >
                  {row.name}
                </Link>
              </Td>
              <Td muted tabular>
                {formatDate(row.date)}
              </Td>
              <Td tabular>
                {row.status === "submitted" && row.score !== null ? (
                  <span className="font-mono">
                    {row.score} / {row.maxMarks}
                  </span>
                ) : row.status === "absent" ? (
                  <span className="text-muted">Absent</span>
                ) : (
                  <span className="text-muted">—</span>
                )}
              </Td>
              <Td tabular>
                {row.percent !== null ? (
                  <span className="font-mono">{Math.round(row.percent)}%</span>
                ) : (
                  <span className="text-muted">—</span>
                )}
              </Td>
              <Td muted tabular>
                {row.classAvg !== null ? (
                  <span className="font-mono">
                    {Math.round(row.classAvg)}%
                  </span>
                ) : (
                  <span>—</span>
                )}
              </Td>
              <Td tabular last>
                {row.rank !== null ? (
                  <span className="font-mono">
                    {row.rank} of {row.total}
                  </span>
                ) : (
                  <span className="text-muted">—</span>
                )}
              </Td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Th({ children, last }: { children: React.ReactNode; last?: boolean }) {
  return (
    <th
      className={`font-medium text-muted text-[12px] pb-2 ${last ? "" : "pr-4"} whitespace-nowrap`}
    >
      {children}
    </th>
  );
}

function Td({
  children,
  muted,
  tabular,
  last,
}: {
  children: React.ReactNode;
  muted?: boolean;
  tabular?: boolean;
  last?: boolean;
}) {
  return (
    <td
      className={`py-3 ${last ? "" : "pr-4"} ${muted ? "text-muted" : ""} ${tabular ? "tabular-nums" : ""} whitespace-nowrap`}
    >
      {children}
    </td>
  );
}

// ---- Summary ----

function Summary({
  trajectory,
  submittedRows,
  aboveCount,
  trend,
}: {
  trajectory: TrajectoryRow[];
  submittedRows: TrajectoryRow[];
  aboveCount: number;
  trend: "improving" | "declining" | "stable";
}) {
  if (submittedRows.length === 0) {
    const allAbsent = trajectory.every((r) => r.status === "absent");
    return (
      <p className="mt-4 text-muted text-[14px]">
        {allAbsent
          ? "Absent for all graded assessments."
          : "No marks entered for this student yet."}
      </p>
    );
  }

  const aboveCountText = (
    <strong className="font-semibold text-text">
      {aboveCount} of {submittedRows.length}
    </strong>
  );
  const assessmentWord = submittedRows.length === 1 ? "assessment" : "assessments";

  if (submittedRows.length < 3) {
    return (
      <p className="mt-4 text-muted text-[14px]">
        Above class average in {aboveCountText} {assessmentWord} graded. Not
        enough assessments to call a trend yet.
      </p>
    );
  }

  return (
    <p className="mt-4 text-muted text-[14px]">
      Above class average in {aboveCountText} {assessmentWord} graded. Recent
      trend:{" "}
      <strong className="font-semibold text-text">{trend}</strong>.
    </p>
  );
}
