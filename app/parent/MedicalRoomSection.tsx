"use client";

import { useEffect, useState } from "react";
import { TextButton } from "@/app/[school]/admin/ui/buttons";
import { reasonLine } from "@/lib/medical-room/visits";
import { familyEnding, type FamilyVisit } from "@/lib/parent/medical-visits";
import { todayInIndia } from "@/lib/attendance/register";
import { markTime } from "@/lib/waiting/child-attendance";
import { PROSE } from "@/lib/page-frame";
import { fetchMedicalVisits } from "./parent-api";
import type { Loaded } from "./parent-view";
import { dayInIndia } from "./results-view";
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
 */
export default function MedicalRoomSection({ studentId }: { studentId: string }) {
  const [result, setResult] = useState<Loaded<FamilyVisit[]> | null>(null);
  const [all, setAll] = useState(false);

  useEffect(() => {
    let live = true;
    setResult(null);
    setAll(false);
    void fetchMedicalVisits(studentId).then((next) => {
      if (live) setResult(next);
    });
    return () => {
      live = false;
    };
  }, [studentId]);

  const visits = result?.ok ? result.value : [];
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
            {(all ? visits : visits.slice(0, SHOWN)).map((v) => (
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
          {!all && visits.length > SHOWN ? (
            <TextButton type="button" onClick={() => setAll(true)} className="mt-3">
              {COPY.all}
            </TextButton>
          ) : null}
        </>
      )}
    </section>
  );
}
