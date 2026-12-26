/**
 * "About the child", beside the remark being written (the owner, 30 October
 * 2026, answers 7 and 8): plain facts that jog the teacher's memory without
 * setting her against the child, so it compares the child only with
 * themselves. The child's published results in the subjects she teaches them,
 * this year and before (every subject for staff who already see them: the
 * Class teacher, the principal, the counsellor); attendance this year, with
 * any three or more days away in a row; what she wrote at earlier meetings;
 * the teacher's own notes about the child, read by nobody else (the memory
 * plan's Q4, the owner, 30 October 2026); and, for the child's Class teacher,
 * the principal and the admin only, the child's brothers and sisters at the
 * school, by name and Class only (audit F-013: "subject teachers should not
 * be specifically told about it").
 *
 * Never here: other subjects' marks for a subject teacher, the class average
 * or a rank, other teachers' remarks, the notes on the child's record, a
 * sibling's marks or remarks, and family details. Achievements, dated illnesses and a photo join it as their
 * flows are built (step-1 remarks plan).
 *
 * No hooks: it renders on the server.
 */

import { formatDate } from "@/lib/dates";
import { formatMarks } from "@/lib/marks/sheet";
import type { ResultTest } from "@/lib/remarks/about";
import { REMARKS_COPY } from "./copy";
import type { AboutChild as About } from "./read";

const COPY = REMARKS_COPY.about;
const H3 = "font-heading font-semibold text-text text-[20px] leading-[1.25]";

function markText(t: ResultTest): string {
  if (t.absent) return COPY.absent;
  if (t.obtained === null) return REMARKS_COPY.dash;
  return COPY.mark(formatMarks(t.obtained), formatMarks(t.maxMarks));
}

export default function AboutChild({ firstName, about }: { firstName: string; about: About }) {
  return (
    <aside aria-label={COPY.heading(firstName)} className="rounded-md border border-border bg-bg p-5 lg:p-6">
      <h2 className="font-heading font-semibold text-text text-[24px] leading-[1.2] tracking-tight">{COPY.heading(firstName)}</h2>
      <p className="mt-1 text-[15px] leading-[1.5] text-muted">{COPY.hint}</p>

      <section aria-label={COPY.results} className="mt-6">
        <h3 className={H3}>{COPY.results}</h3>
        {about.seesEverySubject ? null : <p className="mt-1 text-[15px] text-muted">{COPY.resultsYours}</p>}
        {about.results.length === 0 ? (
          <p className="mt-2 text-[15px] text-muted">{COPY.noResults}</p>
        ) : (
          about.results.map((year) => (
            <div key={year.session} className="mt-3">
              <p className="text-[15px] font-medium text-muted">{year.session}</p>
              <dl className="mt-1 flex flex-col gap-2">
                {year.subjects.map((s) => (
                  <div key={s.subject}>
                    <dt className="text-[15px] font-medium text-text">{s.subject}</dt>
                    <dd className="text-[15px] leading-[1.6] text-text">
                      {s.tests.map((t, i) => (
                        <span key={t.id} className="tabular-nums">
                          {i > 0 ? <span className="text-muted"> · </span> : null}
                          {t.name} <span className={t.absent ? "text-primary-hover" : ""}>{markText(t)}</span>
                          {t.conductedOn ? <span className="text-muted">{` (${formatDate(t.conductedOn)})`}</span> : null}
                        </span>
                      ))}
                    </dd>
                  </div>
                ))}
              </dl>
            </div>
          ))
        )}
      </section>

      {about.attendance ? (
        <section aria-label={COPY.attendance} className="mt-6">
          <h3 className={H3}>{COPY.attendance}</h3>
          {about.attendance.present + about.attendance.absent + about.attendance.onLeave === 0 ? (
            <p className="mt-2 text-[15px] text-muted">{COPY.noAttendance}</p>
          ) : (
            <>
              <p className="mt-2 text-[15px] text-text tabular-nums">{COPY.attendanceCounts(about.attendance)}</p>
              {about.attendance.stretches.length > 0 ? (
                <ul className="mt-1 flex flex-col gap-1">
                  {about.attendance.stretches.map((s) => (
                    <li key={s.from} className="text-[15px] text-text tabular-nums">
                      {COPY.stretch(s.from, s.to, s.days)}
                    </li>
                  ))}
                </ul>
              ) : null}
            </>
          )}
        </section>
      ) : null}

      <section aria-label={COPY.earlier} className="mt-6">
        <h3 className={H3}>{COPY.earlier}</h3>
        {about.earlier.length === 0 ? (
          <p className="mt-2 text-[15px] text-muted">{COPY.noEarlier}</p>
        ) : (
          <ul className="mt-2 flex flex-col gap-3">
            {about.earlier.map((r) => (
              <li key={r.id}>
                <p className="text-[15px] text-muted">
                  {COPY.writtenOn(r.writtenAt)}
                  {r.subject ? `, ${r.subject}` : ""}
                  {" · "}
                  {COPY.sharedOn(r.sharedAt)}
                </p>
                <p className="mt-0.5 whitespace-pre-line text-[15px] leading-[1.55] text-text">{r.body}</p>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section aria-label={COPY.notes} className="mt-6">
        <h3 className={H3}>{COPY.notes}</h3>
        <p className="mt-1 text-[15px] text-muted">{COPY.notesHint}</p>
        {about.notes.length === 0 ? (
          <p className="mt-2 text-[15px] text-muted">{COPY.noNotes(firstName)}</p>
        ) : (
          <ul className="mt-2 flex flex-col gap-3">
            {about.notes.map((n) => (
              <li key={n.entryId}>
                {n.promise ? <p className="text-[15px] font-medium text-text">{n.promise}</p> : null}
                <p className="whitespace-pre-line text-[15px] leading-[1.55] text-text">{n.body}</p>
                <p className="mt-0.5 text-[15px] leading-[1.5] text-muted">{n.meta}</p>
              </li>
            ))}
          </ul>
        )}
      </section>

      {about.siblings.length > 0 ? (
        <section aria-label={COPY.family} className="mt-6">
          <h3 className={H3}>{COPY.family}</h3>
          <ul className="mt-2 flex flex-col gap-1">
            {about.siblings.map((s) => (
              <li key={`${s.name}-${s.label ?? ""}-${s.leftOn ?? ""}`} className="text-[15px] text-text">
                {COPY.sibling(s)}
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </aside>
  );
}
