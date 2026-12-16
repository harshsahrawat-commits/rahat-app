/**
 * A leaver's handover package (L16b of docs/leaving-plan.md, Part 10; the
 * ten checks Harsh approved on 3 December 2026). Mrs Gupta's last day is
 * Thursday 31 December 2026. Until then she writes a note for each part of
 * her work here. From Friday 1 January each colleague who took a part opens
 * it here, from their home page's line or this address; the admin opens it
 * from her page in School set-up and sees every part. Which parts a person
 * sees is the database's answer (handover_package()); anyone it shows
 * nothing to is told there is nothing here for them. Below the parts, the
 * admin reads whom her passed working files are with now (F-068, L17c); she
 * reads where each will go on her home page, in "Before your last day".
 *
 * Under each part's note, what the part holds (L16c), read as the person
 * looking; "Download PDF" prints the same parts (L16d, check 9).
 */

import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { todayInIndia } from "@/lib/attendance/register";
import { HANDOVER_WORDS as W, dayAfterLastDay, handoverFilesLine, noteLine, stillWorking, writesNotes } from "@/lib/leaving/handover-package";
import { PAGE_GUTTER, PROSE } from "@/lib/page-frame";
import { isUuid } from "@/lib/school/sessions";
import { staffForPage } from "@/lib/school/staff-actor";
import { isAdminRole } from "@/lib/roles";
import HandoverNote from "./HandoverNote";
import PartContents from "./PartContents";
import DownloadHandover from "./DownloadHandover";
import { introOf, readHandover } from "./read";

export const metadata: Metadata = { title: W.tabTitle };

export default async function HandoverPage({ params }: { params: Promise<{ school: string; staffId: string }> }) {
  const { school, staffId } = await params;
  if (!isUuid(staffId)) notFound();
  const actor = await staffForPage(school);
  if (!actor) notFound();
  const view = await readHandover(actor, school, staffId.toLowerCase());
  const today = todayInIndia();

  if (!view) {
    return (
      <section className={`${PAGE_GUTTER} py-12 md:py-16`}>
        <h1 className="font-heading font-semibold text-text text-[32px] leading-[1.15] tracking-tight">{W.tabTitle}</h1>
        <p className={`mt-4 text-[18px] leading-[1.55] text-text ${PROSE}`}>{W.none}</p>
      </section>
    );
  }

  const writes = writesNotes(view.isLeaver, view.leftOn, today);
  const admin = isAdminRole(actor.role);
  const intro = introOf(view, admin);
  const stillHere = stillWorking(view.leftOn, today);
  const filesLine = handoverFilesLine({ admin, listed: view.files.length, filesWith: view.filesWith, stillHere, passing: view.filesPassing, dayAfter: dayAfterLastDay(view.leftOn, today) });

  return (
    <section className={`${PAGE_GUTTER} py-12 md:py-16`}>
      <h1 className="font-heading font-semibold text-text text-[32px] leading-[1.15] tracking-tight">{W.heading(view.leaverName)}</h1>
      <p className={`mt-3 text-[17px] leading-[1.55] text-muted ${PROSE}`}>{intro}</p>
      <div className="mt-5">
        <DownloadHandover schoolId={actor.schoolId} staffId={staffId.toLowerCase()} />
      </div>

      <ul className="mt-8 grid grid-cols-1 gap-6 xl:grid-cols-2">
        {view.parts.map((p) => (
          <li key={p.key} className="rounded-md border border-border bg-surface px-6 py-5">
            <h2 className="font-heading font-semibold text-text text-[22px]">{p.title}</h2>
            {p.takers.map((t) => (
              <p key={t} className="mt-1 text-[15px] text-muted">
                {t}
              </p>
            ))}
            {writes ? (
              <HandoverNote school={school} part={p.part} refId={p.ref} note={p.note} />
            ) : (
              <p className="mt-4 whitespace-pre-line text-[17px] leading-[1.55] text-text">{noteLine(p.note, stillHere)}</p>
            )}
            <PartContents items={p.contents} />
          </li>
        ))}
      </ul>

      {!view.isLeaver ? (
        <section aria-labelledby="handover-files" className="mt-10">
          <h2 id="handover-files" className="font-heading font-semibold text-text text-[22px]">
            {W.files}
          </h2>
          {view.files.length > 0 ? (
            <ul className="mt-3 space-y-2">
              {view.files.map((f) => (
                <li key={f.id}>
                  <Link
                    href={`/${school}/workspace/${f.id}`}
                    className="text-[17px] font-medium text-primary underline decoration-primary/40 underline-offset-4 hover:decoration-primary"
                  >
                    {f.title}
                  </Link>
                </li>
              ))}
            </ul>
          ) : null}
          {filesLine ? <p className={`mt-2 text-[17px] ${view.filesWith.length > 0 ? "text-text" : "text-muted"}`}>{filesLine}</p> : null}
        </section>
      ) : null}
    </section>
  );
}
