import type { Metadata } from "next";
import { notFound } from "next/navigation";
import RefusalView from "@/components/app/RefusalView";
import ScrollToHash from "@/components/app/ScrollToHash";
import { CHILD_ID_WORDS } from "@/lib/admissions/child-ids";
import { todayInIndia } from "@/lib/attendance/register";
import { PAGE_GUTTER, PROSE } from "@/lib/page-frame";
import { confirmationLine, toConfirmation } from "@/lib/parent/confirmation";
import { FIELD_LABELS, valueShown } from "@/lib/parent/details";
import { dayWords, indianDay } from "@/lib/pay/payslip";
import { can } from "@/lib/permissions/check";
import { refusalWords } from "@/lib/school/refusal";
import { signedInAs } from "@/lib/school/signed-in-as";
import { staffForPage } from "@/lib/school/staff-actor";
import { readSchoolSettings } from "@/lib/settings/read";
import { termsFor } from "@/lib/terms";
import { CONFIRM_ANCHOR } from "../confirmation";
import { BOARD_REGISTRATION, boardCopy, type BoardCopy } from "./copy";
import { AddApaarId, AskFamily, OneBoxAtATime } from "./Fixes";
import { readBoardRegistration } from "./read";
import { linesFor, waitingNote, type BoardChildRow, type BoardSection } from "./rows";

export const metadata: Metadata = { title: `${BOARD_REGISTRATION} — Rahat` };

/**
 * Board registration (Harsh, 22 December 2026; the plan's checks 2, 7 and 8):
 * before the office registers Classes 9 to 12 with CBSE, each child's details
 * as the board takes them, whether the family confirmed them, and what is
 * missing or differs from the admission form. Everything but the
 * APAAR ID is the family's to change (audit F-004), so the office asks the family;
 * an APAAR ID it types (audit F-006 a). Rahat asks the families by itself on
 * 1 September (lib/parent/forms-clock.ts). Nothing here blocks anything.
 *
 * For whoever admits children (pupils.admit; the office by default) and the
 * admin, and only for the children they admit: the database decides that, and
 * which of the details each person may read (board_registration(),
 * 20261225040000). Every other member of staff is told who the page is for.
 *
 * One Section's children are open at a time, in the address (?section=), so a
 * school of 3,500 children never sends them all. Every link loads the page
 * afresh (#252), and lands on the Section it opened; a save comes back at the
 * height the page was (Fixes.tsx).
 */

const TEXT_LINK =
  "inline-flex items-center min-h-[44px] text-text text-[16px] font-medium underline underline-offset-4 decoration-muted hover:decoration-text focus:outline-none focus-visible:outline-2 focus-visible:outline-primary focus-visible:outline-offset-2 rounded-sm";
const TH = "px-3 py-3 font-medium";
const TD = "px-3 py-3 break-words";

const anchorOf = (id: string) => `section-${id}`;

/** A detail as it stands: its value, "Empty", or that this person may not read it. */
function Detail({ shown, value, copy }: { shown: boolean; value: string | null; copy: BoardCopy }) {
  if (!shown) return <span className="text-muted">{copy.notShown}</span>;
  return value && value.trim() !== "" ? <>{value}</> : <span className="text-muted">{copy.empty}</span>;
}

/** One parent's name in the Parents column, after which parent it is. */
function Parent({ who, name, copy }: { who: string; name: string | null; copy: BoardCopy }) {
  return (
    <span className="block">
      <span className="text-muted">{who}</span>{" "}
      <span>
        <Detail shown value={name} copy={copy} />
      </span>
    </span>
  );
}

function Child({ c, school, copy }: { c: BoardChildRow; school: string; copy: BoardCopy }) {
  const lines = linesFor(c);
  const confirmation = toConfirmation({ ...c, reason: null });
  const { askLabel, ...words } = copy.fix;
  const waits = waitingNote(c);
  const asks = lines.some((l) => l.kind === "ask");
  return (
    <tr className="border-t border-border align-top">
      <th scope="row" className={`${TD} font-normal`}>
        <a href={`/${school}/students/${c.id}`} aria-label={copy.openRecord(c.name)} className="text-primary underline-offset-4 hover:text-primary-hover hover:underline">
          {c.name}
        </a>
        {c.admission_no ? <span className="block text-[14px] text-muted">{copy.adm(c.admission_no)}</span> : null}
      </th>
      <td className={`${TD} tabular-nums`}>
        <Detail shown={c.sees_details} value={c.date_of_birth && dayWords(c.date_of_birth)} copy={copy} />
      </td>
      <td className={TD}>
        {(["gender", "social_category"] as const).map((field) => (
          <span key={field} className="block">
            {c[field] ? valueShown(field, c[field]) : <span className="text-muted">{copy.noDetail(FIELD_LABELS[field])}</span>}
          </span>
        ))}
      </td>
      <td className={TD}>
        {c.sees_family ? (
          <>
            <Parent who={copy.father} name={c.father_name} copy={copy} />
            <Parent who={copy.mother} name={c.mother_name} copy={copy} />
          </>
        ) : (
          <Detail shown={false} value={null} copy={copy} />
        )}
      </td>
      <td className={`${TD} tabular-nums`}>
        <Detail shown value={c.apaar_id} copy={copy} />
      </td>
      <td className={TD}>
        {c.leaves_on ? (
          <span className="text-muted">{copy.leaves(c.leaves_on)}</span>
        ) : (
          <>
            {confirmation ? confirmationLine(confirmation) : null}
            {waits ? <span className="block text-[14px] text-muted">{waits.kind === "asked" ? copy.asked(waits.on) : copy.noParent}</span> : null}
          </>
        )}
      </td>
      <td className={TD}>
        {lines.length === 0 ? (
          <span className="text-muted">{c.leaves_on ? "" : copy.nothing}</span>
        ) : (
          <ul className="flex flex-col gap-4">
            {lines.map((l) => (
              <li key={l.label}>
                <span className="block font-medium text-text">{l.label}</span>
                <span className="block text-text">{l.text}</span>
                {l.kind === "ask" && l.askedAt ? <span className="block text-[14px] text-muted">{copy.asked(indianDay(l.askedAt))}</span> : null}
                {l.kind === "ask" && !l.askedAt && c.on_rahat ? (
                  <AskFamily school={school} studentId={c.id} field={l.field} note={l.note} label={askLabel(c.name, l.label)} words={words} />
                ) : null}
                {l.kind === "apaar" ? <AddApaarId school={school} studentId={c.id} offered={l.offered} label={copy.addLabel(c.name)} finishFirst={copy.addFinishFirst} /> : null}
              </li>
            ))}
          </ul>
        )}
        {asks && !c.on_rahat && waits?.kind !== "noParent" ? <p className="mt-2 text-[14px] text-muted">{copy.noParent}</p> : null}
      </td>
    </tr>
  );
}

function Section({ s, open, school, copy }: { s: BoardSection; open: boolean; school: string; copy: BoardCopy }) {
  const { counts } = s;
  const page = `/${school}/students/board-registration`;
  return (
    <li id={anchorOf(s.id)} className="scroll-mt-4 border-b border-border py-2">
      <div className="grid min-h-[44px] grid-cols-[8rem_9rem_10rem_9rem_1fr_auto] items-center gap-x-6 text-[18px] tabular-nums">
        <h2 className="font-medium text-text">{s.label}</h2>
        <span className="text-muted">{copy.children(counts.children)}</span>
        <span className="text-muted">{copy.confirmed(counts.confirmed, counts.children)}</span>
        <span className={counts.toCheck > 0 ? "font-medium text-text" : "text-muted"}>{copy.toCheck(counts.toCheck)}</span>
        <span className="text-muted">{counts.leaving > 0 ? copy.leaving(counts.leaving) : ""}</span>
        <a
          href={open ? `${page}#${anchorOf(s.id)}` : `${page}?section=${s.id}#${anchorOf(s.id)}`}
          aria-label={open ? copy.foldLabel(s.label) : copy.openLabel(s.label)}
          className={TEXT_LINK}
        >
          {open ? copy.fold : copy.open}
        </a>
      </div>
      {open ? (
        <div className="mb-4 mt-2 overflow-x-auto rounded-xl border border-border">
          {/* Gender and category in one column and both parents in another, so all seven fit beside the side menu on a 1440 px screen, To check with room for its forms. */}
          <table aria-label={s.label} className="w-full min-w-[1040px] table-fixed border-collapse text-left text-[16px] text-text">
            <thead className="bg-surface text-[15px] text-muted">
              <tr>
                <th scope="col" className={`${TH} w-[14%]`}>{copy.head.child}</th>
                <th scope="col" className={`${TH} w-[11%]`}>{FIELD_LABELS.date_of_birth}</th>
                <th scope="col" className={`${TH} w-[12%]`}>{copy.head.genderCategory}</th>
                <th scope="col" className={`${TH} w-[16.5%]`}>{copy.head.parents}</th>
                <th scope="col" className={`${TH} w-[12.5%]`}>{CHILD_ID_WORDS.label.apaar}</th>
                <th scope="col" className={`${TH} w-[13%]`}>{copy.head.confirmation}</th>
                <th scope="col" className={TH}>{copy.head.toCheck}</th>
              </tr>
            </thead>
            <tbody>
              <OneBoxAtATime>
                {s.children.map((c) => (
                  <Child key={c.id} c={c} school={school} copy={copy} />
                ))}
              </OneBoxAtATime>
            </tbody>
          </table>
        </div>
      ) : null}
    </li>
  );
}

export default async function BoardRegistrationPage({
  params,
  searchParams,
}: {
  params: Promise<{ school: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { school } = await params;
  const actor = await staffForPage(school);
  if (!actor) notFound();

  if (!can(actor, "pupils.admit")) {
    const {
      data: { user },
    } = await actor.supabase.auth.getUser();
    const who = user ? await signedInAs(actor.supabase, user.id, actor.schoolId) : ({ as: "unknown" } as const);
    return <RefusalView words={refusalWords({ why: "admitters_only" }, who)} />;
  }

  const [settings, { cbse, days, sections }, { section }] = await Promise.all([
    readSchoolSettings(actor.supabase, actor.schoolId),
    readBoardRegistration(actor),
    searchParams,
  ]);
  const copy = boardCopy(termsFor(settings));

  return (
    <section className={`${PAGE_GUTTER} py-12 md:py-16`}>
      <ScrollToHash />
      <a href={`/${school}/students`} className="text-[15px] text-muted underline decoration-muted/40 underline-offset-4 hover:text-text">
        {copy.back}
      </a>
      <h1 className="mt-4 font-heading text-[32px] font-semibold leading-[1.15] tracking-tight text-text">{copy.title}</h1>
      {!cbse ? (
        <p className={`mt-3 text-[18px] leading-[1.55] text-text ${PROSE}`}>{copy.otherBoard}</p>
      ) : (
        <>
          <p className={`mt-3 text-[18px] leading-[1.55] text-muted ${PROSE}`}>{copy.intro}</p>
          {!days ? (
            <p className="mt-8 text-[18px] text-text">{copy.none}</p>
          ) : (
            <>
              <p className={`mt-3 text-[18px] leading-[1.55] text-muted ${PROSE}`}>
                {copy.asks(days, todayInIndia())}
              </p>
              <a href={`/${school}/students#${CONFIRM_ANCHOR}`} className={`${TEXT_LINK} mt-2`}>
                {copy.askAll}
              </a>
              <ul className="mt-6 border-t border-border">
                {sections.map((s) => (
                  <Section key={s.id} s={s} open={s.id === section} school={school} copy={copy} />
                ))}
              </ul>
            </>
          )}
        </>
      )}
    </section>
  );
}
