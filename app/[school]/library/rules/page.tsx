import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { saveLoanRules } from "@/app/actions/library-rules";
import { SaveForm } from "@/components/app/SaveForm";
import Button from "@/components/ui/Button";
import { libraryForPage, readRules } from "@/lib/library/reads";
import { RULE_BOXES, type RuleKey } from "@/lib/library/rules";
import { LIBRARY_WORDS, libraryError, ruleError, RULES_WORDS as W } from "@/lib/library/words";
import { PAGE_GUTTER, PROSE } from "@/lib/page-frame";
import { LateFeeBoxes } from "./LateFeeBoxes";
import { RuleRow } from "./RuleRow";

// The Loan rules page (docs/library.md, parts 3 and 4): how many days a book may be
// kept, how many at once and how many renewals, for staff, for children of
// every Class, and for a Class with a rule of its own, all saved together.
// Below them the school's own late fee for a child's late book (LateFeeBoxes).
// Rahat fills in none. Only for whoever keeps the library, and the admin.

export const metadata: Metadata = { title: W.title };

type Search = { saved?: string; error?: string; row?: string };

export default async function LoanRulesPage({ params, searchParams }: { params: Promise<{ school: string }>; searchParams: Promise<Search> }) {
  const [{ school }, asked] = await Promise.all([params, searchParams]);
  const actor = await libraryForPage(school);
  if (!actor) notFound();
  const { classes, rules, lateFee } = await readRules(actor);
  const rows: { key: RuleKey; name: string; note: string | null }[] = [
    { key: "staff", name: W.staff, note: null },
    { key: "every", name: W.children, note: W.everyClass },
    ...classes.map((c) => ({ key: c.id, name: c.name, note: null })),
  ];
  const wrong = ruleError(asked.error, rows.find((r) => r.key === asked.row)?.name) ?? libraryError(asked.error);

  return (
    <div className={`${PAGE_GUTTER} py-8 sm:py-12`}>
      <p>
        <a href={`/${school}/library`} className="text-[15px] text-muted underline underline-offset-4 decoration-muted/40 hover:text-text">
          ← {LIBRARY_WORDS.title}
        </a>
      </p>
      <h1 className="mt-3 font-heading font-semibold text-text text-[32px] leading-[1.15]">{W.title}</h1>
      <p className={`mt-3 text-[17px] leading-[1.55] text-muted ${PROSE}`}>{W.intro}</p>
      {wrong ? (
        <p role="alert" className="mt-4 text-[16px] text-error">
          {wrong}
        </p>
      ) : asked.saved ? (
        <p role="status" className="mt-4 text-[16px] text-text">
          {W.saved}
        </p>
      ) : null}

      <SaveForm action={saveLoanRules.bind(null, school)} className="mt-8">
        <div className="overflow-x-auto rounded-xl border border-border">
          <table className="w-full min-w-[640px] border-collapse text-left text-[17px]">
            <thead className="bg-surface text-[15px] text-muted">
              <tr>
                <th scope="col" className="px-5 py-3 font-medium">
                  {W.who}
                </th>
                {RULE_BOXES.map((box) => (
                  <th key={box} scope="col" className="px-5 py-3 font-medium">
                    {W.boxes[box]}
                    <span className="block font-normal">{W.boxNotes[box]}</span>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <RuleRow key={r.key} id={r.key} name={r.name} note={r.note} rule={rules.get(r.key) ?? null} />
              ))}
            </tbody>
          </table>
        </div>
        <h2 className="mt-10 font-heading text-[22px] font-semibold leading-tight text-text">{W.lateFee}</h2>
        <p className={`mt-2 text-[17px] leading-[1.55] text-muted ${PROSE}`}>{W.lateFeeIntro}</p>
        <LateFeeBoxes fee={lateFee} />
        <Button type="submit" className="mt-8">
          {W.save}
        </Button>
      </SaveForm>
    </div>
  );
}
