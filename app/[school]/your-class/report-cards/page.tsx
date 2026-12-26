/**
 * "Report cards" in Your Class (the documents' core, pull request 11, part
 * a): the Class teacher looks over every child's report card for a term,
 * each filled from the register, the published marks and the remarks, before
 * she sends them to the principal (the brief's eleventh pull request; the
 * mock-up of 3 November 2026).
 *
 * The page lists the children placed in the Section today, by roll number,
 * with what each card still lacks ("1 place left empty: Parent's feedback"),
 * and shows one child's card filled in on the right, read-only, in the
 * school's letterhead and font. The card is the active version of the
 * stage's report card the Class prints (the four NCERT stages,
 * stageForLevel), or Rahat's card while the admin has chosen none. A record
 * Rahat doesn't keep reads "No record yet", in grey; a missing mark or
 * remark is put right where it lives, in Marks or Remarks.
 *
 * Part b (the owner's answers 1a and 2a of 3 November 2026): above the
 * card she types the places Rahat keeps no record of, as the card's layout
 * has them (the child's words, the parent's feedback, the result of the
 * year; CardTyping), and a place left empty prints as a blank line. She
 * sends every ready card to the principal with a note (SendCards); each
 * row then says where its card stands: with the principal, sent back (the
 * principal's note shown above the card), or issued. While a card is with
 * the principal, or once it is issued, what is typed on it is not changed
 * here (lib/documents/card-journey.ts).
 *
 * Every card is read through the Class teacher's own sign-in
 * (lib/documents/section-cards.ts), so she sees only what she may already
 * see. Only someone who is a Class teacher today reaches it, and a person
 * with two Sections picks one (?section=); ?term= picks a term of the
 * current session and ?child= the card on the right. Plain links (#252).
 */

import Link from "next/link";
import { isAdminRole } from "@/lib/roles";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import RahatEditor from "@/components/documents/editor/RahatEditor";
import { todayInIndia } from "@/lib/attendance/register";
import { maySend, readCardStates, typedFieldsIn, withTyped } from "@/lib/documents/card-journey";
import { readCardTerms } from "@/lib/documents/card-records";
import { fieldFor } from "@/lib/documents/fields";
import { emptyPlaces, fillLayout } from "@/lib/documents/fill";
import { hpcLayoutBody, stageForLevel } from "@/lib/documents/hpc";
import { readLayoutBodies, readReportCardLayouts } from "@/lib/documents/layouts";
import { readDocumentLook } from "@/lib/documents/look-read";
import { readSectionCards } from "@/lib/documents/section-cards";
import { PAGE_GUTTER, PROSE } from "@/lib/page-frame";
import { dayInWords } from "@/lib/school/dates";
import { staffForPage } from "@/lib/school/staff-actor";
import { REPORT_CARDS_COPY as COPY, YOUR_CLASS_COPY } from "../copy";
import { readMyClassSections } from "../read";
import { readCardSetting } from "../progress-card/read";
import { progressCardWayIn } from "../progress-card/view";
import CardTyping from "./CardTyping";
import SendCards from "./SendCards";

export const metadata: Metadata = { title: COPY.tabTitle };

const H1 = "font-heading font-semibold text-text text-[32px] leading-[1.15] tracking-tight";
const H2 = "font-heading font-semibold text-text text-[22px] leading-[1.3] tracking-tight";
const LINK = "text-primary underline-offset-4 hover:underline";

type Search = { section?: string | string[]; term?: string | string[]; child?: string | string[] };

const one = (v: string | string[] | undefined) => (typeof v === "string" ? v : undefined);

/** "3 November 2026", the day in India a moment fell on. */
const dayOf = (moment: string) => dayInWords(todayInIndia(new Date(moment)));

export default async function ReportCardsPage({ params, searchParams }: { params: Promise<{ school: string }>; searchParams: Promise<Search> }) {
  const { school } = await params;
  const asked = await searchParams;
  const actor = await staffForPage(school);
  if (!actor) notFound();
  const sections = await readMyClassSections(actor);

  if (sections.length === 0) {
    return (
      <section className={`${PAGE_GUTTER} py-10 md:py-14`}>
        <h1 className={H1}>{COPY.heading}</h1>
        <div className={`mt-4 ${PROSE}`}>
          <p className="text-text text-[18px] leading-[1.55]">{YOUR_CLASS_COPY.notClassTeacher}</p>
          {isAdminRole(actor.role) ? (
            <p className="mt-2 text-muted text-[18px] leading-[1.55]">
              {YOUR_CLASS_COPY.notClassTeacherAdmin.before}
              <Link href={`/${school}/admin/staff/class-teachers`} className="text-text underline underline-offset-4 decoration-1 decoration-muted/40 hover:decoration-muted">
                {YOUR_CLASS_COPY.notClassTeacherAdmin.link}
              </Link>
              {YOUR_CLASS_COPY.notClassTeacherAdmin.after}
            </p>
          ) : (
            <p className="mt-2 text-muted text-[18px] leading-[1.55]">{YOUR_CLASS_COPY.notClassTeacherHint}</p>
          )}
        </div>
      </section>
    );
  }

  const chosen = sections.length === 1 ? sections[0] : sections.find((s) => s.id === one(asked.section));
  if (!chosen) {
    return (
      <section className={`${PAGE_GUTTER} py-10 md:py-14`}>
        <h1 className={H1}>{COPY.heading}</h1>
        <p className="mt-3 text-text text-[20px]">{YOUR_CLASS_COPY.which}</p>
        <ul className="mt-6 flex flex-wrap gap-3">
          {sections.map((s) => (
            <li key={s.id}>
              <a
                href={`/${school}/your-class/report-cards?section=${s.id}`}
                className="flex min-h-[64px] min-w-[8rem] items-center rounded-md border border-border bg-bg px-4 py-3 text-[18px] font-medium text-text hover:border-muted hover:underline underline-offset-4 decoration-muted"
              >
                {s.label}
              </a>
            </li>
          ))}
        </ul>
      </section>
    );
  }

  const { supabase, schoolId } = actor;
  const today = todayInIndia();
  const base = `/${school}/your-class/report-cards?${sections.length > 1 ? `section=${chosen.id}&` : ""}`;
  const yourClass = `/${school}/your-class${sections.length > 1 ? `?section=${chosen.id}` : ""}`;
  const [{ terms, first }, look, layouts, cardSetting] = await Promise.all([
    readCardTerms(supabase, schoolId, today),
    readDocumentLook(supabase, schoolId),
    readReportCardLayouts(supabase, schoolId),
    readCardSetting(actor, chosen.id, today),
  ]);
  const termId = terms.find((t) => t.id === one(asked.term))?.id ?? first;
  const cardWayIn = progressCardWayIn(school, chosen.id, cardSetting?.covered === true, termId ?? undefined);

  const header = (
    <>
      <a href={yourClass} className={`${LINK} text-[15px]`}>
        {COPY.back}
      </a>
      <h1 className={`mt-3 ${H1}`}>{COPY.title(chosen.label)}</h1>
    </>
  );

  if (!termId) {
    return (
      <section className={`${PAGE_GUTTER} py-10 md:py-14`}>
        {header}
        <p className={`mt-4 text-text text-[18px] leading-[1.55] ${PROSE}`}>{COPY.noTerms}</p>
      </section>
    );
  }

  const cards = await readSectionCards(supabase, schoolId, { sectionId: chosen.id, termId, today });
  if (!cards) notFound();
  const stage = stageForLevel(cards.section.standardLevel);
  if (!stage) {
    return (
      <section className={`${PAGE_GUTTER} py-10 md:py-14`}>
        {header}
        <p className={`mt-4 text-text text-[18px] leading-[1.55] ${PROSE}`}>{COPY.noStage(chosen.label)}</p>
      </section>
    );
  }

  // The card the Class prints: the stage's version in use, else Rahat's own.
  const active = layouts.find((l) => l.stage === stage)?.active ?? null;
  const bodies = active ? await readLayoutBodies(supabase, schoolId, [active.id]) : new Map();
  const layout = (active ? bodies.get(active.id) : null) ?? hpcLayoutBody(stage);

  // What is typed on each card and where it stands; the typed places fill the card like any record.
  const states = await readCardStates(
    supabase,
    schoolId,
    termId,
    cards.children.filter((c) => c.records !== null).map((c) => c.studentId),
  );
  const rows = cards.children.map((c) => {
    const state = states.get(c.studentId) ?? null;
    const records = c.records ? withTyped(c.records, state?.typed ?? {}) : null;
    return { ...c, records, state, empty: records ? emptyPlaces(layout, records) : null };
  });
  const ready = rows.filter((r) => r.records !== null && maySend(r.state ?? undefined));
  const typedPlaces = typedFieldsIn(layout);
  const complete = rows.filter((r) => r.empty?.length === 0).length;
  const withEmpty = rows.filter((r) => r.empty !== null && r.empty.length > 0).length;
  const notThen = rows.filter((r) => r.empty === null).length;
  const open = rows.find((r) => r.studentId === one(asked.child)) ?? rows.find((r) => r.records !== null) ?? rows[0] ?? null;
  const filled = open?.records ? fillLayout(layout, open.records) : null;
  const linkTo = (o: { term?: string; child?: string }) =>
    `${base}term=${o.term ?? termId}${o.child ? `&child=${o.child}` : ""}`;

  return (
    <section className={`${PAGE_GUTTER} py-10 md:py-14`}>
      {header}

      {terms.length > 1 ? (
        <nav aria-label={COPY.term} className="mt-5 flex flex-wrap items-center gap-2">
          <span className="mr-1 text-[15px] font-medium text-muted">{COPY.term}</span>
          {terms.map((t) => (
            <a
              key={t.id}
              href={linkTo({ term: t.id, child: open?.studentId })}
              aria-current={t.id === termId ? "page" : undefined}
              className={`inline-flex min-h-[44px] items-center rounded-full border px-4 text-[15px] font-medium ${
                t.id === termId ? "border-primary bg-current-page shadow-current-page text-text" : "border-border bg-bg text-text hover:border-muted"
              }`}
            >
              {t.name}
            </a>
          ))}
        </nav>
      ) : null}

      <p className={`mt-5 text-text text-[18px] leading-[1.55] ${PROSE}`}>
        {rows.length === 0 ? COPY.noChildren : COPY.summary(rows.length, complete, withEmpty, notThen)}
      </p>
      {!active ? <p className={`mt-2 text-muted text-[15px] leading-[1.5] ${PROSE}`}>{COPY.rahatsCard}</p> : null}

      {rows.some((r) => r.records !== null) ? (
        <SendCards
          key={termId}
          school={school}
          sectionId={chosen.id}
          termId={termId}
          studentIds={ready.map((r) => r.studentId)}
          empty={ready.filter((r) => (r.empty?.length ?? 0) > 0).length}
          again={ready.filter((r) => r.state?.request?.status === "sent_back").length}
        />
      ) : null}

      {rows.length > 0 ? (
        <div className="mt-8 grid items-start gap-10 xl:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
          <section aria-labelledby="children">
            <h2 id="children" className={H2}>
              {COPY.children}
            </h2>
            <table className="mt-3 w-full border-collapse text-left text-[15px]">
              <thead>
                <tr className="border-b border-border text-muted">
                  <th scope="col" className="w-14 py-2 pr-3 font-medium">
                    {COPY.roll}
                  </th>
                  <th scope="col" className="py-2 pr-3 font-medium">
                    {COPY.name}
                  </th>
                  <th scope="col" className="py-2 font-medium">
                    {COPY.card}
                  </th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => {
                  const here = r.studentId === open?.studentId;
                  return (
                    <tr key={r.studentId} className={`border-b border-border align-top ${here ? "bg-surface" : ""}`}>
                      <td className="py-3 pr-3 tabular-nums text-muted">{r.rollNo ?? YOUR_CLASS_COPY.dash}</td>
                      <td className="py-3 pr-3">
                        <a href={linkTo({ child: r.studentId })} aria-current={here ? "true" : undefined} className={`font-medium text-text ${LINK}`}>
                          {r.name}
                        </a>
                      </td>
                      <td className="py-3 text-text">
                        {r.empty === null ? (
                          <span className="text-muted">{COPY.notThen}</span>
                        ) : r.empty.length === 0 ? (
                          COPY.complete
                        ) : (
                          COPY.empty(r.empty)
                        )}
                        {here ? <span className="text-muted"> · {COPY.open}</span> : null}
                        {r.state?.request ? (
                          <span className="mt-1 block text-[14px] font-medium text-muted">{COPY.status[r.state.request.status]}</span>
                        ) : null}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            <p className="mt-3 text-muted text-[15px] leading-[1.5]">{COPY.putRight}</p>
            {cardWayIn ? (
              // A Class that keeps a progress card has no marks: its Learning areas come from the shared progress cards (audit F-162).
              <p className="mt-2 text-muted text-[15px] leading-[1.5]">
                {COPY.putRightCard.before}
                <a href={cardWayIn} className={LINK}>
                  {COPY.putRightCard.link}
                </a>
                {COPY.putRightCard.after}
              </p>
            ) : null}
          </section>

          {open ? (
            <section aria-labelledby="card">
              <h2 id="card" className={H2}>
                {COPY.cardOf(open.name)}
              </h2>
              {filled ? (
                <>
                  {open.state?.request?.status === "sent_back" && open.state.request.reply ? (
                    <div className="mt-3 rounded-md bg-primary-tint px-4 py-3 text-[16px] leading-[1.5] text-text">
                      <p className="font-medium">{COPY.sentBack(open.state.request.repliedByName ?? "", dayOf(open.state.request.at))}</p>
                      <p className="whitespace-pre-line">{COPY.quoted(open.state.request.reply)}</p>
                    </div>
                  ) : null}
                  {typedPlaces.length > 0 ? (
                    <div className="mt-3">
                      <CardTyping
                        key={`${termId}:${open.studentId}`}
                        school={school}
                        studentId={open.studentId}
                        termId={termId}
                        places={typedPlaces.map((field) => ({ field, label: fieldFor(field)?.label ?? field, body: open.state?.typed[field] ?? "" }))}
                        locked={
                          open.state?.request?.status === "waiting" ? "waiting" : open.state?.request?.status === "issued" ? "issued" : null
                        }
                      />
                    </div>
                  ) : null}
                  <p className="mt-1 mb-3 text-muted text-[15px]">{COPY.emptyHint}</p>
                  <RahatEditor
                    // The editor takes its body once, when it opens: what is typed is in the key, so a save redraws the card.
                    key={`${termId}:${open.studentId}:${JSON.stringify(open.state?.typed ?? {})}`}
                    body={filled as never}
                    editable={false}
                    font={look.font}
                    letterhead={look.letterhead}
                    label={COPY.cardOf(open.name)}
                  />
                </>
              ) : (
                <p className="mt-3 text-text text-[18px] leading-[1.55]">{COPY.notThenCard(open.name)}</p>
              )}
            </section>
          ) : null}
        </div>
      ) : null}
    </section>
  );
}
