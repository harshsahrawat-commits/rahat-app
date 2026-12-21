import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PAGE_GUTTER, PROSE } from "@/lib/page-frame";
import { readRulebookRows, readWhoFor } from "@/lib/rulebook/read";
import { ruleForChoices, rulebookView } from "@/lib/rulebook/view";
import { RULEBOOK_WORDS as WORDS } from "@/lib/rulebook/words";
import { isAdminRole } from "@/lib/roles";
import { staffForPage } from "@/lib/school/staff-actor";
import AdminRule from "./AdminRule";

// School rules (audit F-045, Harsh's answer a of 8 December 2026;
// docs/adapting-plan.md, "The school's rulebook"), from its row in the side
// menu: the rules the school's heads agreed in the week-two plan, under the
// plan's own headings. Each member of staff reads the lines for them; the
// admin reads every line, the ones taken out too, says who each is for and
// corrects it (./AdminRule.tsx).
//
// Which lines a person reads is the database's answer, read through their own
// session (school_rulebook_read, rulebook_line_is_mine(), migration
// 20261209180000): the page shows what the read returns. The [school] layout
// above has already turned away anyone not of the school.
export const metadata: Metadata = { title: `${WORDS.heading} — Rahat` };

export default async function SchoolRulesPage({ params }: { params: Promise<{ school: string }> }) {
  const { school } = await params;
  const actor = await staffForPage(school);
  if (!actor) notFound();

  const admin = isAdminRole(actor.role);
  const [rows, who] = await Promise.all([readRulebookRows(actor.supabase, actor.schoolId), admin ? readWhoFor(actor.supabase, actor.schoolId) : null]);
  const view = rulebookView(rows, who);
  const choices = who ? ruleForChoices(who.whoFor) : [];

  return (
    <div className={`${PAGE_GUTTER} py-8 sm:py-12`}>
      <h1 className="font-heading font-semibold text-text text-[32px] leading-[1.15]">{WORDS.heading}</h1>
      <p className={`mt-3 text-muted text-[18px] leading-[1.55] ${PROSE}`}>{admin ? WORDS.adminIntro : WORDS.intro}</p>
      {view.length === 0 ? (
        <p className={`mt-10 text-[18px] leading-[1.55] text-muted ${PROSE}`}>{admin ? WORDS.none : WORDS.noneForYou}</p>
      ) : (
        <div className="mt-10 grid gap-x-16 gap-y-12 xl:grid-cols-2">
          {view.map((part, i) => (
            <section key={part.heading} aria-labelledby={`rules-${i}`} className="min-w-0">
              <h2 id={`rules-${i}`} className="font-heading text-[24px] font-semibold leading-[1.25] tracking-tight text-text">
                {part.heading}
              </h2>
              <ul className="mt-4 flex flex-col gap-4">
                {part.lines.map((line) =>
                  admin ? (
                    <AdminRule key={line.id} school={school} line={line} choices={choices} />
                  ) : (
                    <li key={line.id} className="rounded-xl border border-border bg-surface p-5">
                      <p className="whitespace-pre-line text-[18px] leading-[1.55] text-text">{line.words}</p>
                    </li>
                  ),
                )}
              </ul>
            </section>
          ))}
        </div>
      )}
    </div>
  );
}
