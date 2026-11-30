/**
 * A Section's attendance this term, read-only, opened from the "Attendance
 * this term" card on its page in Classes (Harsh, 3 November 2026: "click on
 * it and view the entire thing inside"): how the Section stands over the
 * term, then every child placed in it today with their days present, absent
 * and on leave and their attendance, by roll number or lowest first, so the
 * principal finds the children missing school. Another term of the session
 * that has begun is a tap away (?term=).
 *
 * Counted as the report card counts it (section-parts.ts): one answer a day,
 * a leave a day not present. When the Class has attendance rules this school
 * year, each one's line and how the Section's children stand against it come
 * first, counted over the year as Your Class counts them, with "Below" or
 * "Close" beside a child's name (docs/attendance-rules.md), for a person who
 * reads this Section's register (registersRead()): a principal in charge of
 * other Classes is not shown every child with no days. Only the principal and the admin reach it
 * (seesClasses); a Section that isn't the school's, or a mistyped address, is
 * "not found". Every read goes through the person's own sign-in, and one
 * that fails reaches the "couldn't load" screen (#75). Plain links (#252).
 */

import { childPageFrom } from "@/lib/school/child-back";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { todayInIndia } from "@/lib/attendance/register";
import { PAGE_GUTTER, PROSE } from "@/lib/page-frame";
import { staffForPage } from "@/lib/school/staff-actor";
import { isUuid } from "@/lib/school/sessions";
import { schoolWords } from "../../../../admin/school-words";
import { classesWords } from "../../../copy";
import Crumbs from "../../../Crumbs";
import { readSectionView, seesClasses } from "../../../read";
import { readsRegister, registersRead } from "../../../attendance-rules-read";
import { lowestFirst, readTermAttendance } from "../../../section-parts";
import { schoolCalendars } from "../../../../calendar-reads";
import { readSectionRules } from "../../../../your-class/attendance-rules-read";
import type { Band } from "@/lib/attendance-rules/count";
import { SCHOOL_RULE_WORDS } from "@/lib/attendance-rules/school";
import type { SectionRule } from "@/lib/attendance-rules/section";
import { STAFF_RULE_WORDS } from "@/lib/attendance-rules/staff";
import { dayInWords } from "@/lib/school/dates";

export async function generateMetadata({ params }: { params: Promise<{ school: string; sectionId: string }> }): Promise<Metadata> {
  const { school, sectionId } = await params;
  const actor = await staffForPage(school);
  if (!actor) return {};
  const COPY = classesWords((await schoolWords(actor.schoolId)).terms);
  if (!seesClasses(actor.role) || !isUuid(sectionId)) return { title: COPY.tabTitle };
  const view = await readSectionView(actor, sectionId.toLowerCase(), todayInIndia());
  return { title: view ? COPY.termTab(view.label) : COPY.tabTitle };
}

const H1 = "font-heading font-semibold text-text text-[32px] leading-[1.15] tracking-tight";
const RULES = STAFF_RULE_WORDS;
const TERM_RULES = SCHOOL_RULE_WORDS.termPage;
const BAND_ORDER: Record<Band, number> = { below: 0, close: 1, early: 2, met: 3 };

type Worst = { band: Band; percent: number | null };

/** Each child's worst band under the Class's rules, with their figure over the school year under that rule. */
function worstBands(rules: readonly SectionRule[]): Map<string, Worst> {
  const worst = new Map<string, Worst>();
  for (const rule of rules) {
    for (const c of rule.children) {
      const was = worst.get(c.studentId);
      if (was === undefined || BAND_ORDER[c.standing.band] < BAND_ORDER[was.band]) worst.set(c.studentId, { band: c.standing.band, percent: c.standing.percent });
    }
  }
  return worst;
}

/**
 * Below or close to the line of one of the Class's attendance rules, beside a child's name, with the
 * year's figure: a child with a full term can be under a line the year's earlier absences decide.
 */
function RuleTag({ worst }: { worst: Worst | undefined }) {
  if (worst?.band !== "close" && worst?.band !== "below") return null;
  return (
    <span className={`ml-2 text-[14px] font-medium tabular-nums ${worst.band === "below" ? "text-error" : "text-primary-hover"}`}>
      {TERM_RULES.tag(RULES.band[worst.band], worst.percent ?? 0)}
    </span>
  );
}
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? null;

/** A row of choices as plain links, the one shown in bold and not a link. */
function Choices({ label, items }: { label: string; items: { key: string; text: string; href: string; current: boolean }[] }) {
  return (
    <p className="flex flex-wrap items-baseline gap-x-4 gap-y-1 text-[16px]">
      <span className="text-muted">{label}</span>
      {items.map((i) =>
        i.current ? (
          <span key={i.key} aria-current="page" className="font-semibold text-text">
            {i.text}
          </span>
        ) : (
          <a key={i.key} href={i.href} className="text-primary underline-offset-4 hover:underline">
            {i.text}
          </a>
        ),
      )}
    </p>
  );
}

export default async function SectionTermAttendancePage({
  params,
  searchParams,
}: {
  params: Promise<{ school: string; sectionId: string }>;
  searchParams: Promise<{ term?: string | string[]; order?: string | string[] }>;
}) {
  const [{ school, sectionId: asked }, query] = await Promise.all([params, searchParams]);
  const actor = await staffForPage(school);
  if (!actor) notFound();
  const COPY = classesWords((await schoolWords(actor.schoolId)).terms);

  if (!seesClasses(actor.role)) {
    return (
      <section className={`${PAGE_GUTTER} py-10 md:py-14`}>
        <h1 className={H1}>{COPY.heading}</h1>
        <div className={`mt-4 ${PROSE}`}>
          <p className="text-text text-[18px] leading-[1.55]">{COPY.notForYou}</p>
          <p className="mt-2 text-muted text-[18px] leading-[1.55]">{COPY.notForYouHint}</p>
        </div>
      </section>
    );
  }
  if (!isUuid(asked)) notFound();
  const sectionId = asked.toLowerCase();
  const today = todayInIndia();
  const view = await readSectionView(actor, sectionId, today);
  if (!view) notFound();
  const askedTerm = one(query.term);
  // An in-charge of some Classes reaches every Section, but reads only her own Classes' registers (#987):
  // for any other Section the page says whose register it is instead of a table of children with no days.
  const reads = await registersRead(actor);
  const ownRegister = readsRegister(reads, sectionId);
  const [t, ruled] = await Promise.all([
    readTermAttendance(actor, view, today, askedTerm && isUuid(askedTerm) ? askedTerm.toLowerCase() : null),
    // The Class's attendance rules this school year, counted for this Section as Your Class counts them, when the
    // person reads its register; otherwise the box is left out, since every child would come back with no days.
    // A failed read of the rules is said in their box, and the term's table still opens; a failed read of
    // whose register this is fails the page, since the table depends on it.
    (ownRegister ? schoolCalendars(actor.schoolId).then((calendars) => readSectionRules(actor, sectionId, today, calendars)) : Promise.resolve(null))
      .catch((error: unknown) => {
        console.error("[term attendance] couldn't read the attendance rules:", error);
        return "failed" as const;
      }),
  ]);
  const rulesFailed = ruled === "failed";
  const rules = ruled === "failed" ? [] : (ruled?.rules ?? []);
  const worst = worstBands(rules);
  const lowest = one(query.order) === "lowest";
  const rows = lowest ? lowestFirst(t.children) : t.children;
  const base = `/${school}/classes/sections/${sectionId}/term-attendance`;
  const address = (term: string | null, order: boolean) => {
    const q = new URLSearchParams();
    if (term) q.set("term", term);
    if (order) q.set("order", "lowest");
    const s = q.toString();
    return s ? `${base}?${s}` : base;
  };

  const CELL = "px-4 py-2.5";
  return (
    <section className={`${PAGE_GUTTER} py-10 md:py-14`}>
      <Crumbs
        trail={[
          { label: COPY.heading, href: `/${school}/classes` },
          { label: view.className, href: `/${school}/classes/${view.classId}` },
          { label: view.label, href: `/${school}/classes/sections/${sectionId}` },
          { label: COPY.termCard },
        ]}
      />
      <h1 className={`mt-3 ${H1}`}>{COPY.termTitle(view.label, t.term?.name ?? null)}</h1>
      {!ownRegister ? (
        <p className={`mt-4 text-text text-[18px] leading-[1.55] ${PROSE}`}>{COPY.notYourRegister(view.label)}</p>
      ) : t.term === null || t.until === null ? (
        <p className={`mt-4 text-text text-[18px] leading-[1.55] ${PROSE}`}>{COPY.termNone(t.next)}</p>
      ) : view.children.length === 0 ? (
        <p className={`mt-4 text-text text-[18px] leading-[1.55] ${PROSE}`}>{COPY.noChildren}</p>
      ) : (
        <>
          <p className="mt-2 text-[18px] text-text tabular-nums">{COPY.termSummary(t.percent, t.days)}</p>
          <p className={`mt-1 text-[16px] text-muted ${PROSE}`}>{COPY.termDates(t.term, t.until)}</p>
          {rulesFailed ? (
            <p role="alert" className="mt-6 max-w-[64rem] rounded-md border border-border bg-surface px-5 py-4 text-[15px] text-error">
              {TERM_RULES.failed}
            </p>
          ) : null}
          {rules.length > 0 ? (
            <section aria-labelledby="attendance-rules" className="mt-6 max-w-[64rem] rounded-md border border-border bg-surface px-5 py-4">
              <h2 id="attendance-rules" className="text-[18px] font-semibold text-text">
                {TERM_RULES.heading}
              </h2>
              <ul className="mt-1 space-y-2">
                {rules.map((rule) => (
                  <li key={rule.id}>
                    <p className="text-[16px] text-text">{RULES.rule(RULES.kinds[rule.setBy], rule.minPercent, dayInWords(rule.countedUntil) ?? rule.countedUntil)}</p>
                    <p className="text-[16px] text-text tabular-nums">
                      {rule.children.length === 0
                        ? RULES.noChildren
                        : rule.counts.below + rule.counts.close + rule.counts.early === 0
                          ? RULES.everyoneMeets
                          : RULES.summary(rule.counts)}
                    </p>
                  </li>
                ))}
              </ul>
              <p className="mt-2 text-[15px] text-muted">
                {TERM_RULES.note}{" "}
                <a href={`/${school}/classes/attendance-rules`} className="text-primary underline-offset-4 hover:underline">
                  {TERM_RULES.all}
                </a>
              </p>
            </section>
          ) : null}
          <div className="mt-6 flex flex-col gap-2">
            {t.terms.length > 1 ? (
              <Choices
                label={COPY.termChoose}
                items={t.terms.map((x) => ({ key: x.id, text: x.name, href: address(x.id, lowest), current: x.id === t.term!.id }))}
              />
            ) : null}
            <Choices
              label={COPY.orderLabel}
              items={[
                { key: "roll", text: COPY.byRoll, href: address(askedTerm ? t.term.id : null, false), current: !lowest },
                { key: "lowest", text: COPY.lowestFirst, href: address(askedTerm ? t.term.id : null, true), current: lowest },
              ]}
            />
          </div>
          <div className="mt-6 max-w-[64rem] overflow-x-auto rounded-lg border border-border bg-surface">
            <table className="w-full border-collapse text-left text-[17px]">
              <thead>
                <tr className="border-b border-border text-[15px] text-muted">
                  <th scope="col" className={`${CELL} w-16 text-right font-medium`}>
                    {COPY.termCols.roll}
                  </th>
                  <th scope="col" className={`${CELL} font-medium`}>
                    {COPY.termCols.name}
                  </th>
                  <th scope="col" className={`${CELL} text-right font-medium`}>
                    {COPY.termCols.present}
                  </th>
                  <th scope="col" className={`${CELL} text-right font-medium`}>
                    {COPY.termCols.absent}
                  </th>
                  <th scope="col" className={`${CELL} text-right font-medium`}>
                    {COPY.termCols.leave}
                  </th>
                  <th scope="col" className={`${CELL} text-right font-medium`}>
                    {COPY.termCols.days}
                  </th>
                  <th scope="col" className={`${CELL} text-right font-medium`}>
                    {COPY.termCols.percent}
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border tabular-nums">
                {rows.map((c) => (
                  <tr key={c.studentId}>
                    <td className={`${CELL} text-right text-muted`}>{c.rollNo ?? COPY.dash}</td>
                    <td className={CELL}>
                      <a href={childPageFrom(school, c.studentId, `/${school}/classes/sections/${sectionId}/term-attendance`)} className="text-primary underline-offset-4 hover:underline">
                        {c.name}
                      </a>
                      <RuleTag worst={worst.get(c.studentId)} />
                    </td>
                    <td className={`${CELL} text-right`}>{c.days > 0 ? c.present : COPY.dash}</td>
                    <td className={`${CELL} text-right ${c.absent > 0 ? "font-semibold" : ""}`}>{c.days > 0 ? c.absent : COPY.dash}</td>
                    <td className={`${CELL} text-right`}>{c.days > 0 ? c.leave : COPY.dash}</td>
                    <td className={`${CELL} text-right text-muted`}>{c.days > 0 ? c.days : COPY.dash}</td>
                    <td className={`${CELL} text-right font-semibold`}>{c.percent === null ? COPY.dash : `${c.percent}%`}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className={`mt-3 text-[15px] text-muted ${PROSE}`}>{COPY.termHint}</p>
        </>
      )}
    </section>
  );
}
