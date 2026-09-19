import Link from "next/link";
import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { readData } from "@/lib/supabase/read-guard";
import { canAccessClass, currentSchoolId } from "@/lib/supabase/access";
import { formatDate } from "@/lib/dates";
import {
  computeStats,
  bucketize,
  studentsBelowThreshold,
  bucketIsBelowPassMark,
  countBelowPassMark,
  PASS_MARK_PCT,
  pct,
  type Bucket,
} from "@/lib/analysis";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  if (!(await canAccessClass(id))) {
    return { title: "Page not found — Rahat" };
  }
  return { title: "Analysis — Rahat" };
}

type AssessmentRow = {
  id: string;
  name: string;
  max_marks: number;
  conducted_on: string | null;
  created_at: string;
};

export default async function AnalysisPage({
  params,
  searchParams,
}: {
  params: Promise<{ school: string; id: string }>;
  searchParams: Promise<{ assessment?: string }>;
}) {
  const { school, id } = await params;
  const { assessment: assessmentParam } = await searchParams;
  const supabase = await createClient();

  // Defense-in-depth: scope every read by school_id even though RLS
  // already enforces it, matching the student-profile page.
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) notFound();

  const schoolId = await currentSchoolId();
  if (!schoolId) notFound();

  const assessmentsData = readData(
    await supabase
      .from("assessments")
      .select("id, name, max_marks, conducted_on, created_at")
      .eq("class_id", id)
      .eq("school_id", schoolId)
      .is("archived_at", null)
      .order("conducted_on", { ascending: false, nullsFirst: false })
      .order("created_at", { ascending: false }),
  );

  const assessments: AssessmentRow[] = assessmentsData ?? [];

  if (assessments.length === 0) {
    return (
      <section className="px-6 md:px-10 py-10 md:py-14">
        <div className="max-w-[1080px] mx-auto">
          <Header />
          <div className="mt-8 bg-surface border border-border rounded-md p-8 text-center">
            <h3 className="font-heading font-semibold text-text text-[18px] md:text-[20px]">
              Add an assessment first.
            </h3>
            <p className="mt-3 text-muted text-[15px] max-w-[460px] mx-auto">
              Once you record marks for an assessment, you&rsquo;ll see the
              class average, distribution, and the students who need attention
              here.{" "}
              <Link
                href={`/${school}/classes/${id}/marks`}
                className="text-primary underline underline-offset-4 hover:no-underline"
              >
                Go to marks
              </Link>
              .
            </p>
          </div>
        </div>
      </section>
    );
  }

  // Pick the requested assessment, falling back to the most recent one.
  const selected =
    assessments.find((a) => a.id === assessmentParam) ?? assessments[0]!;

  const [marksResult, studentsResult] = await Promise.all([
    supabase
      .from("marks")
      .select("student_id, obtained_marks, status")
      .eq("assessment_id", selected.id)
      .eq("school_id", schoolId),
    supabase
      .from("class_roster")
      .select("id, roll_no, full_name, position")
      .eq("class_id", id)
      .eq("school_id", schoolId)
      .is("archived_at", null)
      .order("position", { ascending: true }),
  ]);

  const allMarks = readData(marksResult) ?? [];
  const submitted = allMarks
    .filter(
      (m): m is { student_id: string; obtained_marks: number; status: string } =>
        m.status === "submitted" && m.obtained_marks !== null,
    )
    .map((m) => ({
      student_id: m.student_id,
      obtained_marks: Number(m.obtained_marks),
    }));
  const absentCount = allMarks.filter((m) => m.status === "absent").length;

  const stats = computeStats(submitted.map((m) => m.obtained_marks));
  const buckets = bucketize(
    submitted.map((m) => m.obtained_marks),
    selected.max_marks,
  );
  const atRiskIds = studentsBelowThreshold(submitted, selected.max_marks);
  const studentMap = new Map(
    (readData(studentsResult) ?? []).map((s) => [s.id, s] as const),
  );
  const atRisk = atRiskIds
    .map((sid) => {
      const student = studentMap.get(sid);
      const mark = submitted.find((m) => m.student_id === sid);
      return student && mark ? { student, mark } : null;
    })
    .filter(
      (x): x is {
        student: NonNullable<ReturnType<typeof studentMap.get>>;
        mark: { student_id: string; obtained_marks: number };
      } => x !== null,
    );

  return (
    <section className="px-6 md:px-10 py-10 md:py-14">
      <div className="max-w-[1080px] mx-auto">
        <Header />

        <div
          className="mt-6 flex gap-2 overflow-x-auto pb-2"
          role="tablist"
          aria-label="Assessments"
        >
          {assessments.map((a) => {
            const active = a.id === selected.id;
            return (
              <Link
                key={a.id}
                href={`/${school}/classes/${id}/analysis?assessment=${a.id}`}
                role="tab"
                aria-selected={active}
                className={`whitespace-nowrap px-4 py-2 rounded-md border text-[14px] transition-colors ${
                  active
                    ? "bg-primary text-white border-primary"
                    : "bg-bg text-muted border-border hover:border-muted/60"
                }`}
              >
                {a.name}
              </Link>
            );
          })}
        </div>

        <div className="mt-8 flex items-baseline gap-3 flex-wrap">
          <h3 className="font-heading font-semibold text-text text-[24px] md:text-[28px] leading-[1.2] tracking-tight">
            {selected.name}
          </h3>
          <p className="text-muted text-[15px]">
            Out of {selected.max_marks}
            {selected.conducted_on
              ? ` · ${formatDate(selected.conducted_on)}`
              : ""}
          </p>
        </div>

        {submitted.length === 0 ? (
          <div className="mt-8 bg-surface border border-border rounded-md p-8 text-center">
            <h3 className="font-heading font-semibold text-text text-[18px] md:text-[20px]">
              No marks recorded yet.
            </h3>
            <p className="mt-3 text-muted text-[15px]">
              Enter marks for this assessment to see the breakdown.{" "}
              <Link
                href={`/${school}/classes/${id}/marks/${selected.id}`}
                className="text-primary underline underline-offset-4 hover:no-underline"
              >
                Enter marks
              </Link>
              .
            </p>
          </div>
        ) : (
          <>
            {stats ? (
              <div className="mt-6 grid grid-cols-2 md:grid-cols-5 gap-3">
                <StatCard
                  label="Average"
                  value={`${formatNum(stats.mean)} / ${selected.max_marks}`}
                  sub={`${pct(stats.mean, selected.max_marks)}%`}
                />
                <StatCard
                  label="Median"
                  value={`${formatNum(stats.median)} / ${selected.max_marks}`}
                />
                <StatCard
                  label="Highest"
                  value={`${formatNum(stats.highest)} / ${selected.max_marks}`}
                />
                <StatCard
                  label="Lowest"
                  value={`${formatNum(stats.lowest)} / ${selected.max_marks}`}
                />
                <StatCard
                  label="Submitted"
                  value={String(stats.count)}
                  sub={
                    absentCount > 0
                      ? `${absentCount} absent`
                      : undefined
                  }
                />
              </div>
            ) : null}

            <div className="mt-10">
              <h4 className="font-heading font-semibold text-text text-[17px] md:text-[18px]">
                Distribution
              </h4>
              <DistributionChart buckets={buckets} />
            </div>

            <div className="mt-10">
              <h4 className="font-heading font-semibold text-text text-[17px] md:text-[18px]">
                Students below 40%
              </h4>
              {atRisk.length === 0 ? (
                <p className="mt-3 text-muted text-[15px]">
                  No students below 40% on this assessment.
                </p>
              ) : (
                <ul className="mt-4 divide-y divide-border border border-border rounded-md overflow-hidden bg-bg">
                  {atRisk.map(({ student, mark }) => (
                    <li
                      key={student.id}
                      className="grid grid-cols-[80px_1fr_auto] gap-3 items-center px-4 py-3"
                    >
                      <span className="text-muted text-[14px] tabular-nums">
                        {student.roll_no || "—"}
                      </span>
                      <span className="text-text text-[15px] truncate">
                        {student.full_name}
                      </span>
                      <span className="text-muted text-[14px] tabular-nums">
                        {formatNum(mark.obtained_marks)} / {selected.max_marks}
                        <span className="ml-2 text-text/80 text-[13px]">
                          {pct(mark.obtained_marks, selected.max_marks)}%
                        </span>
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </>
        )}
      </div>
    </section>
  );
}

function Header() {
  return (
    <div>
      <h2 className="font-heading font-semibold text-text text-[22px] md:text-[24px] leading-[1.2] tracking-tight">
        Result analysis
      </h2>
      <p className="mt-2 text-muted text-[15px]">
        Class averages and the students who need attention.
      </p>
    </div>
  );
}

function StatCard({
  label,
  value,
  sub,
}: {
  label: string;
  value: string;
  sub?: string;
}) {
  return (
    <div className="bg-bg border border-border rounded-md px-4 py-3">
      <p className="text-muted text-[12px]">{label}</p>
      <p className="mt-1 text-text text-[20px] font-medium tabular-nums">
        {value}
      </p>
      {sub ? (
        <p className="text-muted text-[12px] tabular-nums mt-0.5">{sub}</p>
      ) : null}
    </div>
  );
}

// The two bar shades, named once so the legend swatches can never drift from
// the bars they explain. Deliberately far apart: a teacher has to tell them
// apart at a glance, and empty buckets are a third, paler shade (bg-border).
const BELOW_BAR = "bg-text/70";
const PASSING_BAR = "bg-text/25";

function DistributionChart({ buckets }: { buckets: Bucket[] }) {
  // Tallest bucket determines the visual scale. min=1 so an all-empty chart
  // doesn't divide by zero and so a single-student class still draws *something*.
  const max = Math.max(1, ...buckets.map((b) => b.count));
  const totalStudents = buckets.reduce((sum, b) => sum + b.count, 0);
  const maxMarks = buckets[buckets.length - 1]?.to ?? 0;
  const belowCount = countBelowPassMark(buckets, maxMarks);

  return (
    <div className="mt-3 bg-bg border border-border rounded-md p-5">
      <div
        className="grid gap-3 items-end h-[180px]"
        style={{
          gridTemplateColumns: `repeat(${buckets.length}, minmax(0, 1fr))`,
        }}
      >
        {buckets.map((b, i) => {
          const heightPct = (b.count / max) * 100;
          const isBelow = bucketIsBelowPassMark(b, maxMarks);
          return (
            <div
              key={i}
              className="flex flex-col items-center justify-end h-full"
            >
              <span
                className={`text-[15px] font-medium tabular-nums mb-1.5 ${
                  b.count === 0 ? "text-muted/40" : "text-text"
                }`}
              >
                {b.count}
              </span>
              <div
                className={`w-full rounded-t-sm ${
                  b.count === 0
                    ? "bg-border"
                    : isBelow
                      ? BELOW_BAR
                      : PASSING_BAR
                }`}
                style={{
                  height: `${Math.max(2, heightPct)}%`,
                  minHeight: 2,
                }}
                aria-label={`${b.count} ${
                  b.count === 1 ? "student" : "students"
                } between ${formatNum(b.from)} and ${formatNum(b.to)} marks${
                  isBelow ? `, below the ${PASS_MARK_PCT}% pass mark` : ""
                }`}
              />
            </div>
          );
        })}
      </div>
      <div
        className="grid gap-3 mt-3 pt-3 border-t border-border"
        style={{
          gridTemplateColumns: `repeat(${buckets.length}, minmax(0, 1fr))`,
        }}
        aria-hidden="true"
      >
        {buckets.map((b, i) => {
          const fromPct = maxMarks > 0 ? Math.round((b.from / maxMarks) * 100) : 0;
          const toPct = maxMarks > 0 ? Math.round((b.to / maxMarks) * 100) : 0;
          return (
            <div key={i} className="text-center">
              <p className="text-text text-[12px] tabular-nums">
                {formatNum(b.from)}&ndash;{formatNum(b.to)}
              </p>
              <p className="text-muted text-[11px] tabular-nums mt-0.5">
                {fromPct}&ndash;{toPct}%
              </p>
            </div>
          );
        })}
      </div>
      {/* The legend never says "darker": that is relative, and when nobody is
          below the pass mark there is no darker bar to compare against — the
          passing bars became the darkest thing on the chart and read as failing.
          Swatches show the actual shade; with nobody below, we just say so. */}
      {totalStudents > 0 ? (
        <div className="mt-4 text-muted text-[12px] flex flex-wrap items-center gap-x-4 gap-y-1">
          {belowCount > 0 ? (
            <>
              <span className="inline-flex items-center gap-1.5">
                <span
                  aria-hidden="true"
                  className={`inline-block h-2.5 w-2.5 rounded-[2px] ${BELOW_BAR}`}
                />
                Below the {PASS_MARK_PCT}% pass mark
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span
                  aria-hidden="true"
                  className={`inline-block h-2.5 w-2.5 rounded-[2px] ${PASSING_BAR}`}
                />
                {PASS_MARK_PCT}% and above
              </span>
            </>
          ) : (
            <span>No one is below the {PASS_MARK_PCT}% pass mark.</span>
          )}
          <span>
            {totalStudents} {totalStudents === 1 ? "student" : "students"} graded.
          </span>
        </div>
      ) : null}
    </div>
  );
}

function formatNum(n: number): string {
  // Whole numbers render as integers; non-integers get one decimal.
  return Number.isInteger(n) ? String(n) : n.toFixed(1);
}
