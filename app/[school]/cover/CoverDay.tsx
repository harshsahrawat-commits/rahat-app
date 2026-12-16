"use client";

/**
 * One day of cover for the person who arranges it (docs/timetable.md, "The
 * Cover page"): each absent teacher with their lessons that day in the
 * person's Sections, in the order the day runs. A period that needs cover
 * opens on Rahat's suggestion, tagged "Rahat" with its one-line reason (the
 * owner's product rule); the person may choose anyone else free then, as a
 * substitute (who teaches the subject) or to supervise. Nothing is a cover
 * until "Confirm" saves them all in one press, all or nothing
 * (confirm_cover(), migration 20261115060000), and the database checks again
 * that everyone is free then and not away.
 *
 * A confirmed cover can be changed (the new choice replaces it on Confirm)
 * or called off; a teacher can be marked back, which calls off the covers of
 * periods still to come. A period already over today shows what happened and
 * offers nothing.
 *
 * After those away come the teachers whose last day has passed, each with
 * her lessons that day nobody has taken over (L6b, #1106): they are chosen
 * and confirmed in the same way, with no absence behind them, until the
 * admin gives the lessons to another teacher in the timetable.
 *
 * A teacher away on approved leave shows "On leave", never its kind
 * (docs/leave.md). Marking her back ends her leave, so only she or whoever
 * approves her leave is offered it (withdraw_absence() refuses anyone else,
 * leave_not_yours); anyone else reads who ends it.
 */

import { useId, useState } from "react";
import { addDays } from "@/lib/calendar/days";
import { cancelCover, confirmCovers, withdrawAbsence } from "@/app/actions/cover";
import type { AbsentTeacher, CoverRow, DayPeriod } from "@/lib/timetable/cover-day";
import type { CoverKind, CoverSuggestion } from "@/lib/timetable/suggest";
import type { Terms } from "@/lib/terms";
import { clockInIndia, clockInWords } from "@/lib/timetable/times";
import { PrimaryButton, SecondaryButton, TextButton } from "../admin/ui/buttons";
import { FormMessage } from "../admin/ui/fields";
import { absenceSaid, coverCopy, dayNamed, type CoverCopy } from "./copy";
import type { CoverLabels } from "./read";
import { useCoverAction } from "./voice";

type Choice = { staffId: string; kind: CoverKind };

type Props = {
  slug: string;
  terms: Terms;
  day: string;
  today: string;
  periods: readonly DayPeriod[];
  teachers: readonly AbsentTeacher[];
  names: Record<string, string>;
  labels: CoverLabels;
  /** Of those away on leave, whose leave the person may end: their own, or one they approve today. */
  mayEndLeaveOf: readonly string[];
};

const SELECT =
  "min-h-[44px] w-full max-w-[22rem] rounded-md border border-edge bg-bg px-3 pr-8 text-[16px] text-text focus:outline-none focus-visible:outline-2 focus-visible:outline-primary focus-visible:outline-offset-2";

/** The choices a page opens on: Rahat's suggestion for each period that needs cover. */
function opening(teachers: readonly AbsentTeacher[]): Record<string, Choice | null> {
  const out: Record<string, Choice | null> = {};
  for (const t of teachers)
    for (const r of t.rows) if (r.status === "needs") out[r.lessonId] = r.suggestion ? { staffId: r.suggestion.staffId, kind: r.suggestion.kind } : null;
  return out;
}

export default function CoverDay({ slug, terms, day, today, periods, teachers, names, labels, mayEndLeaveOf }: Props) {
  const copy = coverCopy(terms);
  const period = new Map(periods.map((p) => [p.id, p] as const));
  const [chosen, setChosen] = useState(() => opening(teachers));
  // Covered periods the person opened with Change.
  const [changing, setChanging] = useState<ReadonlySet<string>>(new Set());
  const confirm = useCoverAction();

  const rows = teachers.flatMap((t) => t.rows);

  // When the page redraws after a save (a cover confirmed or called off, a
  // teacher back, someone else's change), a period whose state or Rahat's
  // suggestion moved opens again on the new suggestion; the person's other
  // unsaved choices stay.
  const state = Object.fromEntries(rows.map((r) => [r.lessonId, `${r.status}:${r.cover?.id ?? ""}:${r.suggestion?.staffId ?? ""}`]));
  const [seen, setSeen] = useState(state);
  const moved = Object.keys(state).filter((id) => seen[id] !== state[id]);
  if (moved.length > 0 || Object.keys(seen).length !== Object.keys(state).length) {
    const fresh = opening(teachers);
    setSeen(state);
    setChosen((was) => ({ ...was, ...Object.fromEntries(moved.map((id) => [id, fresh[id] ?? null])) }));
    setChanging((was) => new Set([...was].filter((id) => !moved.includes(id))));
  }
  const items = rows.flatMap((r) => {
    const c = chosen[r.lessonId];
    if (!c) return [];
    if (r.status === "needs") return [{ row: r, choice: c }];
    if (r.status === "covered" && changing.has(r.lessonId) && (c.staffId !== r.cover!.staffId || c.kind !== r.cover!.kind)) return [{ row: r, choice: c }];
    return [];
  });

  // One person in two classes at once, among what is chosen and the covers that stand.
  function twice(): string | null {
    const seen = new Map<string, string>();
    for (const r of rows) {
      const standing = r.status === "covered" && !changing.has(r.lessonId) ? r.cover!.staffId : null;
      const pick = items.find((i) => i.row.lessonId === r.lessonId)?.choice.staffId ?? standing;
      if (!pick) continue;
      const at = `${r.periodId}:${pick}`;
      if (seen.has(at)) return copy.choose.sameTwice(names[pick] ?? "", period.get(r.periodId)?.name ?? "");
      seen.set(at, r.lessonId);
    }
    return null;
  }

  function choose(row: CoverRow, staffId: string) {
    const c = row.choices.find((x) => x.staffId === staffId);
    setChosen((was) => ({ ...was, [row.lessonId]: c ? { staffId: c.staffId, kind: c.kind } : null }));
  }

  function submit() {
    if (confirm.pending) return;
    if (items.length === 0) return confirm.setError(copy.confirm.nothing);
    const clash = twice();
    if (clash) return confirm.setError(clash);
    // A period that ended while the page was open is no longer the person's to cover.
    if (day === today) {
      const now = clockInIndia();
      if (items.some((i) => (period.get(i.row.periodId)?.endsAt ?? "") <= now)) return confirm.setError(copy.errors.pastChosen);
    }
    const n = items.length;
    confirm.run(
      () => confirmCovers(slug, items.map((i) => ({ lessonId: i.row.lessonId, onDate: day, kind: i.choice.kind, staffId: i.choice.staffId }))),
      { doneMessage: copy.confirm.done(n), onDone: () => setChanging(new Set()) },
    );
  }

  const needs = rows.some((r) => r.status === "needs") || changing.size > 0;
  const away = teachers.filter((t) => !t.leftOn);
  const left = teachers.filter((t) => t.leftOn);

  const card = (t: AbsentTeacher) => (
        <section key={`${t.leftOn ? "left" : "away"}-${t.staffId}`} aria-labelledby={`${t.leftOn ? "left" : "away"}-${t.staffId}`} className="rounded-xl border border-border bg-surface p-5">
          <h3 id={`${t.leftOn ? "left" : "away"}-${t.staffId}`} className="font-heading text-[22px] font-semibold leading-[1.25] text-text">
            {names[t.staffId] ?? ""}
          </h3>
          {t.leftOn ? (
            <>
              <p className="mt-2 text-[16px] leading-[1.45] text-text">{copy.left.lastDay(dayNamed(t.leftOn), t.leftOn < today)}</p>
              {t.leftOn < today ? null : <p className="mt-1 text-[16px] leading-[1.45] text-muted">{copy.left.notYet(dayNamed(addDays(t.leftOn, 1)))}</p>}
            </>
          ) : null}
          <ul className="mt-2 space-y-2">
            {t.absences.map((a) => (
              <li key={a.id} className="flex flex-wrap items-center gap-x-4 gap-y-1">
                <p className="text-[16px] leading-[1.45] text-text">
                  {absenceSaid(a, (id) => period.get(id)?.name, today, periods.map((p) => p.id))}
                  {a.reason ? <span className="text-muted">{` · ${copy.reasons[a.reason as keyof typeof copy.reasons] ?? ""}`}</span> : null}
                  <span className="text-muted">{` · ${a.source === "leave" ? copy.onLeave : a.source === "self" ? copy.saidSelf : copy.markedBy(names[a.reportedBy] ?? "")}`}</span>
                </p>
                {a.withdrawnAt ? (
                  <p className="text-[16px] text-muted">{copy.back.since(clockInWords(a.withdrawnAt.slice(11, 16)))}</p>
                ) : a.source === "leave" && !mayEndLeaveOf.includes(t.staffId) ? (
                  <p className="text-[16px] text-muted">{copy.back.leaveEnds}</p>
                ) : (
                  <BackAfterAll
                    slug={slug}
                    absenceId={a.id}
                    name={names[t.staffId] ?? ""}
                    words={copy}
                    leave={a.source === "leave" ? (a.startsOn > today ? "ahead" : "running") : null}
                  />
                )}
              </li>
            ))}
          </ul>

          {t.rows.length === 0 ? (
            <p className="mt-4 text-[16px] text-muted">{copy.noLessons}</p>
          ) : (
            <table className="mt-4 w-full border-collapse text-left">
              <caption className="sr-only">{copy.table.label(names[t.staffId] ?? "")}</caption>
              <thead>
                <tr className="border-b border-border text-[14px] text-muted">
                  <th scope="col" className="w-[12rem] py-2 pr-4 font-medium">
                    {copy.table.period}
                  </th>
                  <th scope="col" className="w-[16rem] py-2 pr-4 font-medium">
                    {copy.table.lesson}
                  </th>
                  <th scope="col" className="py-2 font-medium">
                    {copy.table.cover}
                  </th>
                </tr>
              </thead>
              <tbody>
                {t.rows.map((r) => {
                  const p = period.get(r.periodId);
                  const lesson = labels.lessons[r.groupId] ?? "";
                  const open = r.status === "needs" || (r.status === "covered" && changing.has(r.lessonId));
                  return (
                    <tr key={r.lessonId} className="border-b border-border align-top last:border-b-0">
                      <th scope="row" className="py-3 pr-4 text-left font-normal">
                        <span className="block text-[16px] font-medium text-text">{p?.name}</span>
                        {p ? <span className="block text-[14px] text-muted">{copy.times(clockInWords(p.startsAt), clockInWords(p.endsAt))}</span> : null}
                      </th>
                      <td className="py-3 pr-4">
                        <span className="block text-[16px] text-text">{lesson}</span>
                        {r.roomId && labels.rooms[r.roomId] ? <span className="block text-[14px] text-muted">{labels.rooms[r.roomId]}</span> : null}
                      </td>
                      <td className="py-3">
                        {r.status === "over" ? (
                          <p className="text-[16px] text-muted">
                            {copy.over}
                            {r.cover ? ` · ${copy.coveredBy(names[r.cover.staffId] ?? "", r.cover.kind)}` : ""}
                          </p>
                        ) : open ? (
                          <Choose
                            row={r}
                            periodName={p?.name ?? ""}
                            lesson={lesson}
                            choice={chosen[r.lessonId] ?? null}
                            onChoose={(staffId) => choose(r, staffId)}
                            onKind={(kind) =>
                              setChosen((was) => {
                                const c = was[r.lessonId];
                                return c ? { ...was, [r.lessonId]: { ...c, kind } } : was;
                              })
                            }
                            words={copy}
                            names={names}
                            labels={labels}
                            keep={
                              r.status === "covered"
                                ? () =>
                                    setChanging((was) => {
                                      const next = new Set(was);
                                      next.delete(r.lessonId);
                                      return next;
                                    })
                                : null
                            }
                          />
                        ) : (
                          <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
                            <p className="text-[16px] text-text">{copy.coveredBy(names[r.cover!.staffId] ?? "", r.cover!.kind)}</p>
                            <TextButton
                              type="button"
                              onClick={() => {
                                setChosen((was) => ({ ...was, [r.lessonId]: { staffId: r.cover!.staffId, kind: r.cover!.kind } }));
                                setChanging((was) => new Set([...was, r.lessonId]));
                              }}
                            >
                              {copy.change}
                            </TextButton>
                            <CallOff slug={slug} coverId={r.cover!.id} name={names[r.cover!.staffId] ?? ""} periodName={p?.name ?? ""} lesson={lesson} words={copy} />
                          </div>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </section>
  );

  return (
    <div className="mt-8 space-y-8">
      {away.map(card)}
      {left.length > 0 ? (
        <section aria-labelledby="left-heading" className="space-y-8 pt-4">
          <div>
            <h2 id="left-heading" className="font-heading text-[26px] font-semibold text-text">
              {copy.left.heading}
            </h2>
            <p className="mt-3 max-w-[48rem] text-[16px] leading-[1.55] text-muted">{copy.left.hint}</p>
          </div>
          {left.map(card)}
        </section>
      ) : null}

      {needs ? (
        <div className="space-y-2">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
            <PrimaryButton type="button" busy={confirm.pending} onClick={submit}>
              {confirm.pending ? copy.confirm.pending : items.length > 0 ? copy.confirm.button(items.length) : copy.confirm.plain}
            </PrimaryButton>
            <FormMessage error={confirm.error} done={confirm.done} />
          </div>
          <p className="text-[15px] text-muted">{copy.confirm.hint}</p>
        </div>
      ) : confirm.done ? (
        <FormMessage done={confirm.done} />
      ) : null}
    </div>
  );
}

/** Rahat's suggestion for a period, in a line: who, and why. */
function SuggestionLine({ s, row, periodName, words, names, labels }: { s: CoverSuggestion | null; row: CoverRow; periodName: string; words: CoverCopy; names: Record<string, string>; labels: CoverLabels }) {
  const r = words.rahat;
  const why = !s
    ? r.nobody(periodName)
    : s.reason.knows === "section"
      ? r.section(periodName, labels.sections[s.reason.sectionId] ?? "")
      : s.reason.knows === "subject"
        ? r.subject(periodName, labels.subjects[row.groupId] ?? "")
        : r.fewest(periodName, s.reason.coversThisMonth);
  return (
    <p className="mt-2 text-[15px] leading-[1.5] text-muted">
      <span className="mr-2 inline-block rounded-sm border border-border px-1.5 py-0.5 text-[13px] font-medium text-text">{r.tag}</span>
      {s ? <span className="font-medium text-text">{`${names[s.staffId] ?? ""}. `}</span> : null}
      {why}
    </p>
  );
}

function Choose({
  row,
  periodName,
  lesson,
  choice,
  onChoose,
  onKind,
  words,
  names,
  labels,
  keep,
}: {
  row: CoverRow;
  periodName: string;
  lesson: string;
  choice: Choice | null;
  onChoose: (staffId: string) => void;
  onKind: (kind: CoverKind) => void;
  words: CoverCopy;
  names: Record<string, string>;
  labels: CoverLabels;
  /** For a cover being changed: put it back as it was. */
  keep: (() => void) | null;
}) {
  const c = words.choose;
  return (
    <div>
      {row.coverLeft ? <p className="mb-2 text-[15px] text-primary-hover">{words.leftSchool(names[row.coverLeft] ?? "")}</p> : null}
      <div className="flex flex-wrap items-center gap-2">
        <select aria-label={c.label(periodName, lesson)} value={choice?.staffId ?? ""} onChange={(e) => onChoose(e.target.value)} className={SELECT}>
          <option value="">{c.none}</option>
          {row.choices.map((x) => (
            <option key={x.staffId} value={x.staffId}>
              {`${x.name}${x.isPrincipal ? ` (${c.principal})` : ""}${x.full ? `, ${c.full(x.coversThatDay)}` : ""}`}
            </option>
          ))}
        </select>
        {choice ? (
          <select aria-label={`${c.kindLabel}: ${c.label(periodName, lesson)}`} value={choice.kind} onChange={(e) => onKind(e.target.value === "substitute" ? "substitute" : "supervision")} className={`${SELECT} max-w-[18rem]`}>
            <option value="substitute">{c.substitute}</option>
            <option value="supervision">{c.supervision}</option>
          </select>
        ) : null}
        {keep ? (
          <TextButton type="button" onClick={keep}>
            {words.keep}
          </TextButton>
        ) : null}
      </div>
      {row.status === "needs" ? <SuggestionLine s={row.suggestion} row={row} periodName={periodName} words={words} names={names} labels={labels} /> : null}
    </div>
  );
}

function CallOff({ slug, coverId, name, periodName, lesson, words }: { slug: string; coverId: string; name: string; periodName: string; lesson: string; words: CoverCopy }) {
  const [asking, setAsking] = useState(false);
  // Keyboard: opening the question puts the focus on its confirm, and Cancel puts it back on Call off (#861).
  const [cameBack, setCameBack] = useState(false);
  // The question is read with Cancel and the confirm, since the focus lands on Cancel and skips it.
  const questionId = useId();
  const action = useCoverAction();
  const w = words.callOff;
  if (!asking)
    return (
      <span className="inline-flex flex-wrap items-center gap-x-3">
        <TextButton
          type="button"
          autoFocus={cameBack}
          aria-label={w.aria(periodName, lesson)}
          onClick={() => {
            setAsking(true);
            setCameBack(false);
          }}
        >
          {w.button}
        </TextButton>
        <FormMessage error={action.error} done={action.done} />
      </span>
    );
  return (
    <span role="group" aria-label={w.aria(periodName, lesson)} className="inline-flex flex-wrap items-center gap-x-3 gap-y-1">
      <span id={questionId} className="text-[15px] text-text">
        {w.question(name)}
      </span>
      <SecondaryButton
        type="button"
        aria-describedby={questionId}
        busy={action.pending}
        onClick={() => action.run(() => cancelCover(slug, coverId), { doneMessage: w.done, onDone: () => setAsking(false), aloud: true, keepPlace: true })}
      >
        {action.pending ? w.pending : w.confirm}
      </SecondaryButton>
      <TextButton
        type="button"
        autoFocus
        aria-describedby={questionId}
        busy={action.pending}
        onClick={() => {
          setAsking(false);
          setCameBack(true);
        }}
      >
        {words.back.cancel}
      </TextButton>
      <FormMessage error={action.error} />
    </span>
  );
}

function BackAfterAll({
  slug,
  absenceId,
  name,
  words,
  leave,
}: {
  slug: string;
  absenceId: string;
  name: string;
  words: CoverCopy;
  /** Whether the absence is a leave's, and whether that leave has begun: one not begun is cancelled whole. */
  leave: "ahead" | "running" | null;
}) {
  const [asking, setAsking] = useState(false);
  // Keyboard: opening the question puts the focus on its confirm, and Cancel puts it back on Cancel absence (#861).
  const [cameBack, setCameBack] = useState(false);
  // The question is read with Cancel and the confirm, since the focus lands on Cancel and skips it.
  const questionId = useId();
  const action = useCoverAction();
  const w = words.back;
  if (!asking)
    return (
      <span className="inline-flex flex-wrap items-center gap-x-3">
        <TextButton
          type="button"
          autoFocus={cameBack}
          aria-label={w.aria(name)}
          onClick={() => {
            setAsking(true);
            setCameBack(false);
          }}
        >
          {w.button}
        </TextButton>
        <FormMessage error={action.error} done={action.done} />
      </span>
    );
  return (
    <span role="group" aria-label={w.aria(name)} className="inline-flex flex-wrap items-center gap-x-3 gap-y-1">
      <span id={questionId} className="text-[15px] text-text">
        {leave === "ahead" ? w.questionLeaveAhead(name) : leave === "running" ? w.questionLeave(name) : w.question(name)}
      </span>
      <SecondaryButton
        type="button"
        aria-describedby={questionId}
        busy={action.pending}
        onClick={() => action.run(() => withdrawAbsence(slug, absenceId), { doneMessage: w.done(name), onDone: () => setAsking(false), aloud: true, keepPlace: true })}
      >
        {action.pending ? w.pending : w.confirm}
      </SecondaryButton>
      <TextButton
        type="button"
        autoFocus
        aria-describedby={questionId}
        busy={action.pending}
        onClick={() => {
          setAsking(false);
          setCameBack(true);
        }}
      >
        {w.cancel}
      </TextButton>
      <FormMessage error={action.error} />
    </span>
  );
}
