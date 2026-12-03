/**
 * A Section's report cards, for whoever issues them (the documents' core,
 * pull request 11, part b, second half; the owner's answer 2a of 3 November
 * 2026): every child placed in the Section today, by roll number, with where
 * their card for the term stands (waiting for you, sent back, issued as its
 * number, not sent yet), and one child's card filled in on the right,
 * read-only, in the school's letterhead and font, as the Class teacher sees
 * it before she sends it.
 *
 * Above the card: the Class teacher's note, when she sent it with one, and
 * the person's own note when they sent it back. "Issue this card" numbers,
 * prints and files it (lib/documents/card-issuing.ts), in place of the card
 * standing for the term if there is one ("Issue again, replacing …"; one
 * card per child per term); "Send back" returns a waiting card to the Class
 * teacher with a note on what to change (CardActions). "Issue all the cards
 * waiting" issues every waiting card in roll order, one by one (IssueAll).
 * Once a card is issued, "Download all for printing" saves every issued card
 * of the term as one PDF in roll order, for the parent-teacher meeting
 * (PrintAll; the owner's answer 3a).
 * The principal and the admin open any Section's cards, sent or not (the
 * brief's default), and may issue one the Class teacher hasn't sent.
 *
 * Every card is read through the person's own sign-in
 * (lib/documents/section-cards.ts), so they see only what they may already
 * see. Only someone who issues report cards reaches it (issuesCards), and
 * only for a Section in their reach this session (readIssuerSections);
 * ?term= picks a term of the current session and ?child= the card on the
 * right. Plain links (#252).
 */

import type { Metadata } from "next";
import { notFound } from "next/navigation";
import RahatEditor from "@/components/documents/editor/RahatEditor";
import { todayInIndia } from "@/lib/attendance/register";
import { CARD_ISSUE_WORDS } from "@/lib/documents/card-issuing";
import { readCardStates, withTyped } from "@/lib/documents/card-journey";
import { readCardLayout } from "@/lib/documents/card-layout";
import { readCardTerms } from "@/lib/documents/card-records";
import { fillLayout } from "@/lib/documents/fill";
import { issuesCards, readIssuerSections, readStandingCards } from "@/lib/documents/issuer-cards";
import { readDocumentLook } from "@/lib/documents/look-read";
import { readSectionCards } from "@/lib/documents/section-cards";
import { PAGE_GUTTER, PROSE } from "@/lib/page-frame";
import { staffForPage } from "@/lib/school/staff-actor";
import { seesClasses } from "../../classes/read";
import { ISSUER_CARDS_COPY as COPY } from "../copy";
import CardActions from "./CardActions";
import IssueAll from "./IssueAll";
import PrintAll from "./PrintAll";

export const metadata: Metadata = { title: COPY.tabTitle };

// Issue and Issue all run as requests to this page, and each prints a card's
// PDF with headless Chromium, a whole Section's cards for Issue all, so it
// keeps Vercel's default of five minutes, as the Calendar page states it.
export const maxDuration = 300;

const H1 = "font-heading font-semibold text-text text-[32px] leading-[1.15] tracking-tight";
const H2 = "font-heading font-semibold text-text text-[22px] leading-[1.3] tracking-tight";
const LINK = "text-primary underline-offset-4 hover:underline";

type Search = { term?: string | string[]; child?: string | string[] };

const one = (v: string | string[] | undefined) => (typeof v === "string" ? v : undefined);

export default async function IssuerSectionCardsPage({
  params,
  searchParams,
}: {
  params: Promise<{ school: string; sectionId: string }>;
  searchParams: Promise<Search>;
}) {
  const { school, sectionId } = await params;
  const asked = await searchParams;
  const actor = await staffForPage(school);
  if (!actor) notFound();

  if (!issuesCards(actor)) {
    return (
      <section className={`${PAGE_GUTTER} py-10 md:py-14`}>
        <h1 className={H1}>{COPY.heading}</h1>
        <div className={`mt-4 ${PROSE}`}>
          <p className="text-text text-[18px] leading-[1.55]">{COPY.notIssuer}</p>
          <p className="mt-2 text-muted text-[18px] leading-[1.55]">{COPY.notIssuerHint}</p>
        </div>
      </section>
    );
  }

  const { supabase, schoolId } = actor;
  const today = todayInIndia();
  const [sections, { terms, first }, look] = await Promise.all([
    readIssuerSections(actor),
    readCardTerms(supabase, schoolId, today),
    readDocumentLook(supabase, schoolId),
  ]);
  const chosen = sections.find((s) => s.id === sectionId.toLowerCase());
  if (!chosen) notFound();
  const termId = terms.find((t) => t.id === one(asked.term))?.id ?? first;

  // The principal and the admin came from the Section's page in Classes,
  // which holds its report cards (Harsh, 3 November 2026), so they go back
  // there; anyone else who issues goes back to the list of classes.
  const inClasses = seesClasses(actor.role);
  const back = inClasses
    ? `/${school}/classes/sections/${chosen.id}`
    : termId
      ? `/${school}/report-cards?term=${termId}`
      : `/${school}/report-cards`;
  const header = (
    <>
      <a href={back} className={`${LINK} text-[15px]`}>
        {inClasses ? COPY.backTo(chosen.label) : COPY.back}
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
  const layout = await readCardLayout(supabase, schoolId, cards.section.standardLevel);
  if (!layout) {
    return (
      <section className={`${PAGE_GUTTER} py-10 md:py-14`}>
        {header}
        <p className={`mt-4 text-text text-[18px] leading-[1.55] ${PROSE}`}>{CARD_ISSUE_WORDS.noStage}</p>
      </section>
    );
  }

  // Where each card stands: its way to the person, and the card issued for the term.
  const withCards = cards.children.filter((c) => c.records !== null).map((c) => c.studentId);
  const [states, standing] = await Promise.all([
    readCardStates(supabase, schoolId, termId, withCards),
    readStandingCards(actor, termId, withCards),
  ]);
  const rows = cards.children.map((c) => {
    const state = states.get(c.studentId) ?? null;
    return {
      ...c,
      records: c.records ? withTyped(c.records, state?.typed ?? {}) : null,
      request: state?.request ?? null,
      standing: standing.get(c.studentId) ?? null,
    };
  });
  const waiting = rows.filter((r) => r.records !== null && r.request?.status === "waiting");
  const issued = rows.filter((r) => r.standing !== null).length;
  const open = rows.find((r) => r.studentId === one(asked.child)) ?? waiting[0] ?? rows.find((r) => r.records !== null) ?? rows[0] ?? null;
  const filled = open?.records ? fillLayout(layout.body, open.records) : null;
  const linkTo = (o: { term?: string; child?: string }) =>
    `/${school}/report-cards/${chosen.id}?term=${o.term ?? termId}${o.child ? `&child=${o.child}` : ""}`;

  /** Where a child's card stands, in a line or two. */
  const standsAt = (r: (typeof rows)[number]) => {
    if (r.records === null) return [COPY.status.notThen];
    const lines: string[] = [];
    if (r.request?.status === "waiting") lines.push(COPY.status.waiting);
    else if (r.request?.status === "sent_back") lines.push(COPY.status.sent_back);
    if (r.standing) lines.push(COPY.status.issued(r.standing.number));
    if (lines.length === 0) lines.push(COPY.status.notSent);
    return lines;
  };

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
        {rows.length === 0 ? COPY.noChildren : COPY.summary(rows.length, waiting.length, issued)}
      </p>

      <IssueAll key={termId} school={school} sectionId={chosen.id} termId={termId} studentIds={waiting.map((r) => r.studentId)} />

      {issued > 0 ? <PrintAll key={`print:${termId}`} school={school} sectionId={chosen.id} termId={termId} label={chosen.label} /> : null}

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
                  const lines = standsAt(r);
                  return (
                    <tr key={r.studentId} className={`border-b border-border align-top ${here ? "bg-surface" : ""}`}>
                      <td className="py-3 pr-3 tabular-nums text-muted">{r.rollNo ?? COPY.dash}</td>
                      <td className="py-3 pr-3">
                        <a href={linkTo({ child: r.studentId })} aria-current={here ? "true" : undefined} className={`font-medium text-text ${LINK}`}>
                          {r.name}
                        </a>
                      </td>
                      <td className="py-3">
                        {lines.map((line, i) => (
                          <span
                            key={line}
                            className={`block ${i === 0 && r.request?.status === "waiting" ? "font-semibold text-text" : "text-muted"}`}
                          >
                            {line}
                          </span>
                        ))}
                        {here ? <span className="block text-[14px] text-muted">{COPY.here}</span> : null}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </section>

          {open ? (
            <section aria-labelledby="card">
              <h2 id="card" className={H2}>
                {COPY.cardOf(open.name)}
              </h2>
              {filled ? (
                <>
                  {open.request?.status === "waiting" && open.request.note ? (
                    <p className="mt-3 rounded-md bg-primary-tint px-4 py-3 text-[16px] leading-[1.5] text-text whitespace-pre-line">
                      {COPY.sentNote(open.request.sentByName, open.request.note)}
                    </p>
                  ) : null}
                  {open.request?.status === "sent_back" && open.request.reply ? (
                    <p className="mt-3 rounded-md bg-surface px-4 py-3 text-[16px] leading-[1.5] text-text whitespace-pre-line">
                      {COPY.repliedNote(open.request.repliedByName ?? COPY.someone, open.request.reply)}
                    </p>
                  ) : null}
                  <div className="mt-3">
                    <CardActions
                      key={`${termId}:${open.studentId}`}
                      school={school}
                      sectionId={chosen.id}
                      termId={termId}
                      studentId={open.studentId}
                      requestId={open.request?.id ?? null}
                      waiting={open.request?.status === "waiting"}
                      sent={open.request !== null}
                      standing={open.standing?.number ?? null}
                    />
                  </div>
                  <p className="mt-1 mb-3 text-muted text-[15px]">{COPY.emptyHint}</p>
                  <RahatEditor
                    // The editor takes its body once, when it opens: what is typed is in the key, so a change redraws the card.
                    key={`${termId}:${open.studentId}:${JSON.stringify(states.get(open.studentId)?.typed ?? {})}`}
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
