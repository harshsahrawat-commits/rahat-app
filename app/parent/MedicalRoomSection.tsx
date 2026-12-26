"use client";

import { useCallback, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { TextButton } from "@/app/[school]/admin/ui/buttons";
import { reasonLine } from "@/lib/medical-room/visits";
import { familyEnding, type FamilyVisit } from "@/lib/parent/medical-visits";
import { todayInIndia } from "@/lib/attendance/register";
import { markTime } from "@/lib/waiting/child-attendance";
import { ASKED_VISIT, FAMILY_VISIT_KEY } from "@/lib/waiting/family-visit-items";
import { PROSE } from "@/lib/page-frame";
import { fetchMedicalVisits } from "./parent-api";
import { useParentLists } from "./ParentLists";
import { dayInIndia } from "./results-view";
import { useReadAgain } from "./use-read-again";
import { PARENT_COPY } from "./copy";

const COPY = PARENT_COPY.medicalRoom;
/** How many visits show before "Show all". */
const SHOWN = 5;

/**
 * A child's visits to the medical room on the family's page, the newest first
 * (Harsh, 22 December 2026): when he came, why, what was given and how it
 * ended, with who wrote it. A visit the nurse kept from the family is here
 * only when the child was sent home, and says to ask the school; a wrong entry
 * says it was one. Both are decided by the database (family_medical_visits(),
 * 20261223200000); this component fetches and draws.
 *
 * "Open visit" on a line of "For your information" names its visit in the
 * address, and that one shows also when five newer ones would fold it away: a
 * child who takes a medicine at school each day has five in a week. When a
 * line brings news, the visits are read again, so the two never disagree.
 */
export default function MedicalRoomSection({ studentId }: { studentId: string }) {
  const read = useCallback(() => fetchMedicalVisits(studentId), [studentId]);
  const [result, readAgain] = useReadAgain<FamilyVisit[]>(read);
  const [all, setAll] = useState(false);
  useEffect(() => setAll(false), [studentId]);

  const { lists } = useParentLists();
  const news = (lists?.ok ? lists.value.information : [])
    .filter((i) => i.studentId === studentId && i.key.startsWith(FAMILY_VISIT_KEY))
    .map((i) => i.key)
    .join(" ");
  useEffect(() => {
    if (news) void readAgain();
  }, [news, readAgain]);

  const asked = useSearchParams().get(ASKED_VISIT);
  const visits = result?.ok ? result.value : [];
  const shown = all ? visits : visits.filter((v, i) => i < SHOWN || v.id === asked);
  return (
    // "medical-room" is where an item about a visit opens.
    <section id="medical-room" aria-labelledby="medical-room-heading" className="scroll-mt-6">
      <h2 id="medical-room-heading" className="font-heading font-semibold text-text text-[26px] leading-[1.2] tracking-tight">
        {COPY.heading}
      </h2>
      {result === null ? (
        <p role="status" aria-live="polite" className="mt-5 text-muted text-[18px]">
          {PARENT_COPY.loading}
        </p>
      ) : !result.ok ? (
        // The endpoint's own words, unrewritten.
        <p className="mt-5 text-muted text-[18px] leading-[1.6]">{result.error}</p>
      ) : visits.length === 0 ? (
        <p className={`mt-5 text-text text-[18px] leading-[1.6] ${PROSE}`}>{COPY.none}</p>
      ) : (
        <>
          <ul className="mt-5 divide-y divide-border border-y border-border">
            {shown.map((v) => (
              <li key={v.id} className="py-4 text-[18px] leading-[1.6]">
                <p className="text-muted text-[15px]">{COPY.when(dayInIndia(v.cameAt), markTime(v.cameAt) ?? "")}</p>
                {v.inErrorAt ? (
                  <p className="mt-1 text-text">{COPY.wrong}</p>
                ) : (
                  <>
                    <p className="mt-1 whitespace-pre-line break-words text-text">{v.reasonKeptBack ? COPY.keptBack : reasonLine(v.reason, v.details)}</p>
                    {v.given ? <p className="whitespace-pre-line break-words text-text">{COPY.given(v.given)}</p> : null}
                    <p className="text-text">{familyEnding(v, todayInIndia())}</p>
                  </>
                )}
                <p className="mt-1 text-muted text-[15px]">{COPY.by(v.writtenBy)}</p>
              </li>
            ))}
          </ul>
          {shown.length < visits.length ? (
            <TextButton type="button" onClick={() => setAll(true)} className="mt-3">
              {COPY.all}
            </TextButton>
          ) : null}
        </>
      )}
    </section>
  );
}
