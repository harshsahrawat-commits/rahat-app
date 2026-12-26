import type { Metadata } from "next";
import { notFound } from "next/navigation";
import Button from "@/components/ui/Button";
import Input from "@/components/ui/Input";
import { longDay, todayInIndia } from "@/lib/attendance/register";
import { receivedAt } from "@/lib/admissions/applications";
import { medicalRoomForPage, readOpenVisits, readVisitsOn, type NamedVisit } from "@/lib/medical-room/reads";
import { dayCount, daysAround, dayShown, endingLine, familyLine, finishedByLine, reasonLine, VISIT_COPY } from "@/lib/medical-room/visits";
import { PAGE_GUTTER, PROSE } from "@/lib/page-frame";
import { isUuid } from "@/lib/school/sessions";
import { readSchoolSettings } from "@/lib/settings/read";
import { readData } from "@/lib/supabase/read-guard";
import { termsFor } from "@/lib/terms";
import { markTime } from "@/lib/waiting/child-attendance";
import { emergencyRows } from "../students/[studentId]/copy";
import { studentsCopy } from "../students/copy";
import { readChildrenByIds, searchChildren } from "../students/read";
import { MEDICAL_ROOM_COPY as w } from "./copy";
import FinishVisit from "./FinishVisit";
import NewVisit from "./NewVisit";
import WrongEntry from "./WrongEntry";

// The Medical room (Harsh, 22 December 2026: "Let's build medical room and
// library"): Ms Joseph (nurse) finds Aarav, sees at once what he is allergic
// to, what he takes and whom to phone, and writes his visit in a few taps.
// Below, whoever is still in the medical room, and any day's visits.
//
// Only for whoever works in the medical room today, who writes, and the
// admin, who reads (medicalRoomForPage(), lib/medical-room/reads.ts); everyone
// else finds it not there, and a teacher reads a visit on the child's page.
//
// What is open lives in the address (?q=, ?child=, ?day=), and every link is a
// plain one, as on the Students page (#252).
export const metadata: Metadata = { title: `${w.title} — Rahat` };

const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";
const H2 = "font-heading font-semibold text-text text-[22px] leading-tight";
const LINK = "inline-flex min-h-[44px] items-center text-[16px] text-text underline underline-offset-4 decoration-muted/40 hover:decoration-text";

export default async function MedicalRoomPage({
  params,
  searchParams,
}: {
  params: Promise<{ school: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { school } = await params;
  const asked = await searchParams;
  const room = await medicalRoomForPage(school);
  if (!room) notFound();
  const { actor, writes } = room;
  const { supabase, schoolId } = actor;
  const today = todayInIndia();
  const day = dayShown(first(asked.day), today);
  const q = writes ? first(asked.q).trim().slice(0, 80) : "";
  const childAsked = writes && isUuid(first(asked.child)) ? first(asked.child).toLowerCase() : null;

  const [open, visits, settings, found, picked] = await Promise.all([
    readOpenVisits(actor),
    readVisitsOn(actor, day),
    readSchoolSettings(supabase, schoolId),
    q && !childAsked ? searchChildren(actor, q, today) : null,
    childAsked ? readPicked(actor, childAsked, today) : null,
  ]);
  const copy = studentsCopy(termsFor(settings));
  const around = daysAround(day, today);
  const alreadyHere = picked ? open.find((v) => v.student_id === picked.child.id && v.came_on === today) : undefined;
  const page = `/${school}/medical-room`;

  return (
    <section className={`${PAGE_GUTTER} py-8 sm:py-12`}>
      <h1 className="font-heading font-semibold text-text text-[32px] leading-[1.15]">{w.title}</h1>
      <p className={`mt-2 text-muted text-[18px] leading-[1.55] ${PROSE}`}>{writes ? w.intro : w.introReads}</p>

      {writes && !picked ? (
        <>
          <form method="get" action={page} role="search" className="mt-8 max-w-[760px]">
            <label htmlFor="visit-child" className="block text-text text-[18px] font-medium">
              {w.find.label}
            </label>
            <div className="mt-2 flex gap-3">
              <Input id="visit-child" name="q" type="search" defaultValue={q} placeholder={w.find.placeholder} autoComplete="off" className="flex-1" />
              <Button type="submit">{w.find.button}</Button>
            </div>
          </form>
          {found ? (
            found.children.length === 0 ? (
              <p className="mt-4 text-[18px] text-text">{w.find.none(q)}</p>
            ) : (
              <>
                {found.more ? <p className="mt-4 text-[15px] text-muted">{w.find.more}</p> : null}
                <ul className="mt-4 grid gap-2 lg:grid-cols-2 2xl:grid-cols-3">
                  {found.children.map((c) => (
                    <li key={c.id} className="rounded-md border border-border bg-bg">
                      <a
                        href={`${page}?child=${c.id}`}
                        aria-label={w.find.pick(c.name)}
                        className="flex min-h-[56px] flex-col justify-center rounded-md px-4 py-3 focus:outline-none focus-visible:outline-2 focus-visible:outline-primary"
                      >
                        <span className="truncate text-[18px] text-text underline-offset-4 hover:underline">{c.name}</span>
                        <span className="truncate text-[15px] text-muted tabular-nums">
                          {[copy.place(c.place), c.admissionNo ? copy.adm(c.admissionNo) : ""].filter(Boolean).join(" · ")}
                        </span>
                      </a>
                    </li>
                  ))}
                </ul>
              </>
            )
          ) : null}
        </>
      ) : null}

      {picked ? (
        <div className="mt-8 rounded-xl border border-border p-5 sm:p-6">
          <div className="flex flex-wrap items-baseline gap-x-6 gap-y-1">
            <h2 className="font-heading font-semibold text-text text-[26px] leading-[1.2]">{picked.child.name}</h2>
            <p className="text-[18px] text-muted">{copy.place(picked.child.place)}</p>
            <a href={page} className={LINK}>
              {w.picked.other}
            </a>
            <a href={`/${school}/students/${picked.child.id}`} className={LINK}>
              {w.picked.record}
            </a>
          </div>
          {/* Before anything is written: what the child is allergic to, has and takes, and whom to phone. */}
          {picked.card ? (
            <dl className="mt-4 grid gap-x-10 gap-y-4 rounded-md bg-surface p-4 sm:grid-cols-2 lg:grid-cols-3">
              {emergencyRows(picked.card).map(({ label, value }) => (
                <div key={label}>
                  <dt className="text-[15px] text-muted">{label}</dt>
                  <dd className="mt-0.5 whitespace-pre-line break-words text-[18px] text-text">{value || "—"}</dd>
                </div>
              ))}
            </dl>
          ) : null}
          <div className="mt-6">
            {alreadyHere ? (
              <div className="flex flex-col items-start gap-3">
                <p className="text-[18px] text-text">{w.picked.already(picked.child.name, markTime(alreadyHere.came_at) ?? "")}</p>
                <FinishVisit school={school} visitId={alreadyHere.id} child={picked.child.name} isToday />
              </div>
            ) : picked.mayAdd ? (
              <NewVisit key={picked.child.id} school={school} studentId={picked.child.id} mayBePrivate={picked.mayBePrivate} />
            ) : (
              <p className="text-[18px] text-text">{picked.card ? w.picked.notYours : w.picked.left}</p>
            )}
          </div>
        </div>
      ) : null}

      <section aria-labelledby="not-finished" className="mt-10">
        <h2 id="not-finished" className={H2}>
          {w.here.heading}
        </h2>
        {open.length === 0 ? (
          <p className="mt-2 text-[18px] text-muted">{w.here.none}</p>
        ) : (
          <ul className="mt-4 grid items-start gap-3 lg:grid-cols-2 2xl:grid-cols-3">
            {open.map((v) => (
              <li key={v.id} className="flex flex-col items-start gap-3 rounded-xl border border-border p-4">
                <div className="min-w-0">
                  <ChildName school={school} visit={v} />
                  <p className="text-[16px] text-text">{reasonLine(v.reason, v.details)}</p>
                  <p className="text-[15px] text-muted">{w.here.since(v.came_on === today ? (markTime(v.came_at) ?? "") : receivedAt(v.came_at))}</p>
                </div>
                {writes ? <FinishVisit school={school} visitId={v.id} child={v.child} isToday={v.came_on === today} /> : null}
              </li>
            ))}
          </ul>
        )}
      </section>

      <section aria-labelledby="day-visits" className="mt-10">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h2 id="day-visits" className={H2}>
              {day === today ? w.day.today : w.day.heading(longDay(day))}
            </h2>
            <p className="mt-1 text-[16px] text-muted">{dayCount(visits)}</p>
          </div>
          <form method="get" action={page} className="flex flex-wrap items-end gap-3">
            <a href={`${page}?day=${around.before}`} className={LINK}>
              {w.day.earlier}
            </a>
            {around.after ? (
              <a href={around.after === today ? page : `${page}?day=${around.after}`} className={LINK}>
                {w.day.later}
              </a>
            ) : null}
            <div>
              <label htmlFor="visits-day" className="block text-[15px] text-muted">
                {w.day.label}
              </label>
              <Input id="visits-day" name="day" type="date" defaultValue={day} max={today} className="mt-1" />
            </div>
            <Button type="submit">{w.day.show}</Button>
          </form>
        </div>
        {visits.length > 0 ? (
          <div className="mt-4 overflow-x-auto rounded-xl border border-border">
            <table className="w-full min-w-[980px] border-collapse text-left text-[16px]">
              <thead className="bg-surface text-[15px] text-muted">
                <tr>
                  {Object.entries(w.day.columns).map(([key, words]) => (
                    <th key={key} scope="col" className="px-4 py-3 font-medium">
                      {words}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {visits.map((v) => (
                  <VisitRow key={v.id} school={school} visit={v} today={today} writes={writes} />
                ))}
              </tbody>
            </table>
          </div>
        ) : null}
      </section>
    </section>
  );
}

type Reader = Parameters<typeof readChildrenByIds>[0];

/** The child picked to write a visit for, with his emergency card, whether a visit can be written and whether it may be private; null for no such child. */
async function readPicked(actor: Reader, studentId: string, today: string) {
  const [children, card, mayAdd, mayBePrivate] = await Promise.all([
    readChildrenByIds(actor, [studentId], today),
    actor.supabase.rpc("child_emergency_card", { p_student: studentId }).then(readData),
    actor.supabase.rpc("staff_may_add_medical_visit", { p_student: studentId }).then(readData),
    actor.supabase.rpc("medical_visit_may_be_private", { p_student: studentId }).then(readData),
  ]);
  const child = children.get(studentId);
  const facts = (card ?? [])[0];
  // The emergency card is there only while the child is at the school; without it the page says why nothing can be written.
  return child ? { child, card: facts ?? null, mayAdd: mayAdd === true, mayBePrivate: mayBePrivate === true } : null;
}

function ChildName({ school, visit }: { school: string; visit: NamedVisit }) {
  return (
    <p className="text-[18px] text-text">
      <a href={`/${school}/students/${visit.student_id}`} className="font-medium underline-offset-4 hover:underline">
        {visit.child}
      </a>
      {visit.section ? <span className="ml-2 text-[15px] text-muted">{visit.section}</span> : null}
    </p>
  );
}

function VisitRow({ school, visit: v, today, writes }: { school: string; visit: NamedVisit; today: string; writes: boolean }) {
  const time = markTime(v.came_at) ?? "";
  const told = familyLine(v);
  const finished = finishedByLine(v);
  const wrong = v.in_error_at !== null;
  // Struck out, never hidden: a wrong entry stays, marked, with who said so.
  const cell = `px-4 py-3 align-top ${wrong ? "text-muted line-through" : "text-text"}`;
  return (
    <tr className="border-t border-border">
      <td className={`${cell} whitespace-nowrap tabular-nums`}>{time}</td>
      <td className={cell}>
        <ChildName school={school} visit={v} />
      </td>
      <td className={`${cell} whitespace-pre-line break-words`}>{reasonLine(v.reason, v.details)}</td>
      <td className={`${cell} whitespace-pre-line break-words`}>{v.given ?? "—"}</td>
      <td className="px-4 py-3 align-top text-text">
        {wrong ? VISIT_COPY.wrongEntryBy(v.in_error_by_name ?? "", receivedAt(v.in_error_at!)) : endingLine(v, today)}
        {told ? <span className="block text-[15px] text-muted">{told}</span> : null}
      </td>
      <td className="min-w-[140px] px-4 py-3 align-top">
        <span className="block text-text">{v.written_by_name}</span>
        {finished ? <span className="block text-[15px] text-muted">{finished}</span> : null}
        {writes && !wrong ? <WrongEntry school={school} visitId={v.id} child={v.child} time={time} /> : null}
      </td>
    </tr>
  );
}
