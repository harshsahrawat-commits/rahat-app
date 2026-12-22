"use client";

import { useEffect, useState } from "react";
import Button from "@/components/ui/Button";
import { taxYearView, taxYearWords, type TaxYear } from "@/lib/fees/tax";
import { PARENT_COPY } from "./copy";
import { documentPdfHref, fetchTaxYears, getTaxCertificate } from "./parent-api";
import type { Loaded } from "./parent-view";

/**
 * The yearly fee certificate for income tax on the family's Fees page
 * (docs/fees.md, part 9): in April Sunita presses "Get certificate" for the
 * year that ended, Rahat adds up the tuition fees NextGen received for Kabir
 * and prints it with a number and a check code, and she downloads it. Each
 * year something was paid in has a row, the newest first; what a row says
 * and offers is lib/fees/tax.ts. A child with nothing paid has no section.
 */
export default function TaxCertificates({ studentId }: { studentId: string }) {
  const copy = PARENT_COPY.fees.tax;
  const [read, setRead] = useState<Loaded<{ today: string; years: TaxYear[] }> | null>(null);
  const [making, setMaking] = useState<number | null>(null);
  const [said, setSaid] = useState<{ year: number; text: string; problem: boolean } | null>(null);

  useEffect(() => {
    let live = true;
    void fetchTaxYears(studentId).then((result) => {
      if (live) setRead(result);
    });
    return () => {
      live = false;
    };
  }, [studentId]);

  async function get(year: number) {
    setSaid(null);
    setMaking(year);
    const made = await getTaxCertificate(studentId, year);
    // Read again either way: what stopped it may show on the row. A failed
    // read leaves the rows as they were, with what was said under this one.
    const next = await fetchTaxYears(studentId);
    if (next.ok) setRead(next);
    setMaking(null);
    setSaid(made.ok ? { year, text: copy.made(made.value.number), problem: false } : { year, text: made.error, problem: true });
  }

  if (read === null || (read.ok && read.value.years.length === 0)) return null;
  const headingId = `tax-${studentId}`;
  return (
    <section aria-labelledby={headingId} className="mt-10">
      <h3 id={headingId} className="font-heading font-semibold text-text text-[22px] leading-[1.25]">
        {copy.heading}
      </h3>
      <p className="mt-1 max-w-[70ch] text-muted text-[16px] leading-[1.55]">{copy.intro}</p>
      {!read.ok ? (
        <p className="mt-3 text-muted text-[16px]">{read.error}</p>
      ) : (
        <ul className="mt-4 divide-y divide-border rounded-md border border-border bg-surface">
          {read.value.years.map((y) => {
            const view = taxYearView(y, copy, read.value.today);
            const name = taxYearWords(y.year);
            return (
              <li key={y.year} className="flex flex-wrap items-center justify-between gap-x-8 gap-y-3 px-5 py-4">
                <div className="min-w-0 max-w-[70ch] flex-1 basis-[24rem]">
                  <p className="font-medium text-text text-[18px]">{name}</p>
                  {view.lines.map((line) => (
                    <p key={line} className="mt-1 text-muted text-[16px] leading-[1.5]">
                      {line}
                    </p>
                  ))}
                  {said?.year === y.year ? (
                    <p role={said.problem ? "alert" : "status"} className={`mt-1 text-[16px] leading-[1.5] ${said.problem ? "text-error" : "text-text"}`}>
                      {said.text}
                    </p>
                  ) : null}
                </div>
                {view.action === "get" ? (
                  <Button type="button" variant="secondary" busy={making !== null} aria-label={`${copy.get}, ${name}`} onClick={() => void get(y.year)}>
                    {making === y.year ? copy.getting : copy.get}
                  </Button>
                ) : view.action === "download" && y.certificate ? (
                  <a
                    href={documentPdfHref(studentId, y.certificate.id)}
                    aria-label={`${copy.download} ${y.certificate.number}`}
                    className="inline-flex min-h-[44px] items-center text-[16px] text-primary underline underline-offset-4 decoration-primary/40 hover:decoration-primary"
                  >
                    {copy.download}
                  </a>
                ) : null}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
