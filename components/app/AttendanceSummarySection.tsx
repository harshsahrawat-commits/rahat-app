import {
  getAttendanceSummary,
  type AttendanceLike,
} from "@/lib/analysis-trajectory";
import { formatDate } from "@/lib/dates";

/**
 * Read-only attendance rollup on the student profile page. Renders a four-stat
 * row (Present / Absent / Approved leave / Medical leave) and the last five
 * absences in date order. All editing still happens on the class-level
 * Attendance page; this section is the per-student record a teacher reaches
 * for before a parent meeting.
 *
 * Server component — no interactivity. The page fetches attendance rows in
 * its own Promise.all and hands them down. Aggregation lives in
 * getAttendanceSummary so the same shape stays unit-tested.
 */
export default function AttendanceSummarySection({
  attendance,
  studentId,
}: {
  attendance: AttendanceLike[];
  studentId: string;
}) {
  const summary = getAttendanceSummary(attendance, studentId);

  if (summary.totalDays === 0) {
    return (
      <section className="mt-12">
        <h2 className="font-heading font-semibold text-text text-[22px] md:text-[24px] leading-[1.2] tracking-tight">
          Attendance
        </h2>
        <p className="mt-4 text-muted text-[15px]">
          No attendance marked yet.
        </p>
      </section>
    );
  }

  const pct = (n: number) => Math.round((n / summary.totalDays) * 100);

  const stats: Array<{ label: string; count: number }> = [
    { label: "Present", count: summary.present },
    { label: "Absent", count: summary.absent },
    { label: "Approved leave", count: summary.approvedLeave },
    { label: "Medical leave", count: summary.medicalLeave },
  ];

  return (
    <section className="mt-12">
      <h2 className="font-heading font-semibold text-text text-[22px] md:text-[24px] leading-[1.2] tracking-tight">
        Attendance
      </h2>

      <p className="mt-3 text-muted text-[13px]">
        Across {summary.totalDays} school{" "}
        {summary.totalDays === 1 ? "day" : "days"} marked
      </p>

      <dl className="mt-5 grid grid-cols-2 md:grid-cols-4 gap-x-6 gap-y-5">
        {stats.map((s) => (
          <div key={s.label}>
            <dt className="text-muted text-[13px]">{s.label}</dt>
            <dd className="mt-1 flex items-baseline gap-2">
              <span className="font-mono text-text text-[24px] tabular-nums leading-none">
                {s.count}
              </span>
              <span className="text-muted text-[13px] tabular-nums">
                ({pct(s.count)}%)
              </span>
            </dd>
          </div>
        ))}
      </dl>

      <p className="mt-10 text-muted text-[13px]">Recent absences</p>

      {summary.recentAbsences.length === 0 ? (
        <p className="mt-3 text-muted text-[15px]">No absences recorded.</p>
      ) : (
        <ul className="mt-3 divide-y divide-border border-y border-border">
          {summary.recentAbsences.map((a) => (
            <li
              key={a.day}
              className="flex flex-col gap-1 py-3 sm:flex-row sm:items-baseline sm:gap-6"
            >
              <span className="text-text text-[15px] tabular-nums sm:w-[160px] shrink-0">
                {formatDate(a.day)}
              </span>
              <span className="text-muted text-[14px]">
                {statusLabel(a.status)}
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function statusLabel(
  status: "absent" | "approved_leave" | "medical_leave",
): string {
  if (status === "approved_leave") return "Approved leave";
  if (status === "medical_leave") return "Medical leave";
  return "Absent";
}
