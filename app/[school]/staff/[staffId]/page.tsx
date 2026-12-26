// A staff member's page (the memory page plan, task P2; Harsh's decision 4 of
// 14 December 2026): every employee of the school opens it. Part A, "In the
// school's records", is her work today, read by lib/staff-page/read.ts from
// the rows every member of the school's staff may read: her post title, the
// Section she is Class teacher of, what she teaches, her other
// responsibilities, her departments, her substitutions this session and how
// many days of leave she took this session. Part B, "What Rahat has learned",
// stands beside it: the lines the nightly checks found in her work records
// (task P5), each with its proof as counts and dates, never a line that counts
// lateness. On her own page each line has "Delete", and a deleted line never
// comes back (DeleteLine.tsx). Never on this page: her pay, why she was on
// leave or which kind, her phone or a home address.
//
// "Request change" under Part A, on her own page only and not for the admin
// (task P6), opens a message to the admin, who changes these records
// (lib/staff-page/ask-change.ts).
//
// "Hand on this account", below both parts on an admin account's page only,
// is where the principal or another admin hands the school's admin account to
// the next person who looks after it (audit F-039; HandOn.tsx).
//
// From her name on People, the staff list in every employee's side menu (../page.tsx),
// "Open page" under "Your page" on My details, and "Staff page" on her page in
// School set-up. Someone who is not on this school's staff, or an address that is not
// a person's, is "not found". The [school] layout above has already turned
// away anyone not of the school.

import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { todayInIndia } from "@/lib/attendance/register";
import { PAGE_GUTTER, PROSE } from "@/lib/page-frame";
import { isUuid } from "@/lib/school/sessions";
import { staffForPage } from "@/lib/school/staff-actor";
import { ASK_CHANGE_BUTTON, askChangeHref, offersAskChange } from "@/lib/staff-page/ask-change";
import { HAND_ON_OPEN } from "@/lib/staff-page/hand-on";
import { readStaffPage } from "@/lib/staff-page/read";
import { LEARNED_WORDS } from "@/lib/staff-page/learned-words";
import { STAFF_PAGE_WORDS as W } from "@/lib/staff-page/words";
import { readData } from "@/lib/supabase/read-guard";
import DeleteLine from "./DeleteLine";
import HandOn from "./HandOn";

export async function generateMetadata({ params }: { params: Promise<{ school: string; staffId: string }> }): Promise<Metadata> {
  const { school, staffId } = await params;
  if (!isUuid(staffId)) return { title: W.notFound };
  const actor = await staffForPage(school);
  if (!actor) return {};
  const page = await readStaffPage(actor.supabase, actor.schoolId, staffId.toLowerCase(), todayInIndia());
  return { title: page ? W.title(page.name) : W.notFound };
}

export default async function StaffPage({ params }: { params: Promise<{ school: string; staffId: string }> }) {
  const { school, staffId } = await params;
  if (!isUuid(staffId)) notFound();
  const actor = await staffForPage(school);
  if (!actor) notFound();
  const page = await readStaffPage(actor.supabase, actor.schoolId, staffId.toLowerCase(), todayInIndia());
  if (!page) notFound();
  const own = page.staffId === actor.staffId;
  // After her last day the nightly checks stop, so the page shows no Part B lines (read.ts leaves them out).
  const left = page.leftOn !== null && page.leftOn < todayInIndia();
  const { held, substitutions, leave } = page.partA;
  // "Hand on this account" (audit F-039): only on an admin account's page, and
  // only for a reader the database lets hand it on (the principal in force or
  // another admin, never its holder). Not shown to schools yet (HAND_ON_OPEN).
  const offersHandOn =
    HAND_ON_OPEN &&
    readData(await actor.supabase.rpc("admin_hand_on_offered", { p_school: actor.schoolId, p_staff: page.staffId })) === true;

  return (
    <section className={`${PAGE_GUTTER} py-12 md:py-16`}>
      <h1 className="font-heading font-semibold text-text text-[32px] leading-[1.15] tracking-tight">{page.name}</h1>
      <p className={`mt-3 text-[17px] leading-[1.55] text-muted ${PROSE}`}>{own ? W.leadOwn : W.lead(page.name)}</p>

      <div className="mt-8 grid grid-cols-1 gap-6 xl:grid-cols-2">
        <section aria-labelledby="part-a" className="rounded-md border border-border bg-surface px-6 py-5">
          <h2 id="part-a" className="font-heading font-semibold text-text text-[22px]">
            {W.partA.heading}
          </h2>
          {held.length > 0 ? (
            <ul className="mt-3 space-y-2">
              {held.map((l) => (
                <li key={l.key} className="text-[17px] leading-[1.55] text-text">
                  {l.what}
                  {l.where ? <span className="text-muted">: {l.where}</span> : null}
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-3 text-[17px] text-muted">{W.partA.none}</p>
          )}
          <h3 className="mt-6 font-heading font-semibold text-text text-[18px]">{W.partA.substitutions}</h3>
          <p className="mt-1 text-[17px] leading-[1.55] text-text">{W.partA.substitutionsLine(substitutions.count, substitutions.latestOn)}</p>
          <h3 className="mt-6 font-heading font-semibold text-text text-[18px]">{W.partA.leave}</h3>
          <p className="mt-1 text-[17px] leading-[1.55] text-text">{W.partA.leaveLine(leave.days, leave.latestFrom, leave.latestTo)}</p>
          {offersAskChange(actor.role, own) ? (
            // Part A is the school's records, which the admin changes in School set-up (P6).
            <div className="mt-6">
              <Link
                href={askChangeHref(school, page.staffId)}
                className="inline-flex min-h-[44px] items-center rounded-md border border-edge bg-bg px-4 py-2 text-[15px] font-medium text-text hover:border-muted focus:outline-none focus-visible:outline-2 focus-visible:outline-primary focus-visible:outline-offset-2"
              >
                {ASK_CHANGE_BUTTON}
              </Link>
              <p className="mt-2 text-[15px] text-muted">{W.partA.askHint}</p>
            </div>
          ) : null}
        </section>

        <section aria-labelledby="part-b" className="rounded-md border border-border bg-surface px-6 py-5">
          <h2 id="part-b" className="font-heading font-semibold text-text text-[22px]">
            {W.partB.heading}
          </h2>
          <p className="mt-1 text-[15px] text-muted">{own ? W.partB.leadOwn : W.partB.lead(page.name)}</p>
          {own && page.partB.lines.length > 0 ? <p className="mt-1 text-[15px] text-muted">{LEARNED_WORDS.deleteHint}</p> : null}
          {page.partB.lines.length > 0 ? (
            <ul className="mt-3 space-y-3">
              {page.partB.lines.map((l) => (
                <li key={l.id}>
                  <p className="text-[17px] leading-[1.55] text-text">{l.text}</p>
                  <p className="text-[15px] text-muted">{l.proof}</p>
                  {own ? <DeleteLine slug={school} lineId={l.id} line={l.text} /> : null}
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-3 text-[17px] text-muted">{left ? LEARNED_WORDS.noneLeft : own ? W.partB.noneOwn : W.partB.none}</p>
          )}
        </section>
      </div>
      {offersHandOn ? <HandOn slug={school} staffId={page.staffId} holder={page.name} /> : null}
    </section>
  );
}
