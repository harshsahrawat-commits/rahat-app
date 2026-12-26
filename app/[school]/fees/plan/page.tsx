import { ConfirmDeleteSave } from "@/components/app/ConfirmDeleteSave";
import { SaveForm } from "@/components/app/SaveForm";
import ScrollToHash from "@/components/app/ScrollToHash";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PAGE_GUTTER, PROSE } from "@/lib/page-frame";
import { formatRupees } from "@/lib/pay/payslip";
import { firstMonthOf, monthShort, monthsWords, yearMonths } from "@/lib/fees/plan-form";
import { feesForPage, readClassLevels, readCurrentSession, readFeePlan, readTaxHeads, type FeeHead, type FeePlan, type ClassLevel, type TaxHeads } from "@/lib/fees/reads";
import { FEE_PLAN_WORDS as words, feePlanError } from "@/lib/fees/words";
import {
  addFeeChoice,
  addFeeConcession,
  addFeeHead,
  markFeesForTax,
  removeFeeChoice,
  removeFeeConcession,
  removeFeeHead,
  saveClassAmounts,
  setFeeCombine,
  startFeePlan,
} from "@/app/actions/fees-plan";

// The Fee plan page (docs/fees.md, part 2; the office and Accounts plan's B1,
// approved 30 November 2026): Mr Arun, who keeps fees, types the school's
// own plan for the current session once, head by head (tuition by Class,
// transport by bus band, not in June), with the concessions the school gives
// and how two of them count for one child. Rahat never invents a fee (the
// owner, 30 November and 2 December 2026).
//
// Below the plan, "Income tax" (part 9): which heads count on the yearly fee
// certificate. It lists every session's heads, not only the current one's,
// because the certificate asked for in April counts the session that ended.
//
// Only for whoever keeps fees at this school today with the fees module on,
// and the admin (feesForPage(), the database's schools_i_keep_fees()); the
// rest find it not there. Every form posts to a server action and comes back
// with ?saved or ?error (Income tax's with ?tax_saved or ?tax_error, said
// under its own heading). Its Save, and the link from a child's fees, open the
// page at #tax, which ScrollToHash brings into view: the page streams in
// behind the school's loading line, so the browser alone stays at the top.
export const metadata: Metadata = { title: `${words.title} — Rahat` };

const BOX =
  "min-h-[44px] rounded-md border border-edge bg-bg px-4 py-2 text-[18px] text-text focus:outline-none focus-visible:outline-2 focus-visible:outline-primary focus-visible:outline-offset-2";
const REMOVE = "min-h-[44px] text-[15px] text-muted underline underline-offset-4 hover:text-error";
const BUTTON =
  "inline-flex min-h-[44px] items-center justify-center rounded-md border border-edge bg-bg px-5 py-3 text-[15px] font-medium text-text hover:border-muted";
const PRIMARY = "inline-flex min-h-[44px] items-center justify-center rounded-md bg-primary px-5 py-3 text-[15px] font-medium text-on-primary hover:bg-primary-hover";
const LABEL = "text-[15px] font-medium text-text";
const HINT = "text-[14px] text-muted";

export default async function FeePlanPage({
  params,
  searchParams,
}: {
  params: Promise<{ school: string }>;
  searchParams: Promise<{ saved?: string; error?: string; tax_saved?: string; tax_error?: string; tax_moved?: string }>;
}) {
  const { school } = await params;
  const actor = await feesForPage(school);
  if (!actor) notFound();
  const asked = await searchParams;
  const error = feePlanError(asked.error);

  const session = await readCurrentSession(actor);
  const [plan, classes] = session ? await Promise.all([readFeePlan(actor, session.id), readClassLevels(actor)]) : [null, []];
  const taxHeads = await readTaxHeads(actor);

  return (
    <div className={`${PAGE_GUTTER} py-8 sm:py-12`}>
      <ScrollToHash />
      <p>
        <a href={`/${school}/fees`} className="text-[15px] text-muted underline underline-offset-4 decoration-muted/40 hover:text-text">
          ← {words.back}
        </a>
      </p>
      <h1 className="mt-3 font-heading font-semibold text-text text-[32px] leading-[1.15]">{words.title}</h1>
      {session ? <p className={`mt-3 text-muted text-[18px] leading-[1.55] ${PROSE}`}>{words.intro(session.name)}</p> : null}
      {error ? (
        <p role="alert" className="mt-4 text-[16px] text-error">
          {error}
        </p>
      ) : asked.saved ? (
        <p role="status" className="mt-4 text-[16px] text-text">
          {words.saved}
        </p>
      ) : null}

      {!session ? (
        <p className={`mt-6 text-[18px] text-text ${PROSE}`}>{words.noSession}</p>
      ) : !plan ? (
        <StartPlan school={school} />
      ) : (
        <>
          <Combine school={school} plan={plan} />
          <Heads school={school} plan={plan} classes={classes} firstMonth={firstMonthOf(session.startsOn)} />
          <Concessions school={school} plan={plan} />
        </>
      )}
      <IncomeTax school={school} sessions={taxHeads} saved={asked.tax_saved === "moved" ? words.taxMoved : asked.tax_saved === "1" ? words.saved : null} error={feePlanError(asked.tax_error)} moved={asked.tax_moved === "1"} />
    </div>
  );
}

function CombineChoices({ checked }: { checked?: "larger" | "add" }) {
  return (
    <fieldset className="flex flex-col gap-3">
      <legend className={LABEL}>{words.combine}</legend>
      {(["larger", "add"] as const).map((value) => (
        <label key={value} className="flex items-start gap-3">
          <input type="radio" name="combine" value={value} required defaultChecked={checked === value} className="mt-1 h-5 w-5" />
          <span>
            <span className="text-[16px] text-text">{value === "larger" ? words.combineLarger : words.combineAdd}</span>
            <span className={`block ${HINT}`}>{value === "larger" ? words.combineLargerHint : words.combineAddHint}</span>
          </span>
        </label>
      ))}
    </fieldset>
  );
}

function StartPlan({ school }: { school: string }) {
  return (
    <section className="mt-8 rounded-xl border border-border bg-surface p-5">
      <h2 className="text-[22px] font-semibold text-text">{words.startTitle}</h2>
      <p className={`mt-1 ${HINT}`}>{words.startHint}</p>
      <SaveForm action={startFeePlan.bind(null, school)} className="mt-4 flex flex-col gap-4">
        <CombineChoices />
        <div>
          <button type="submit" className={PRIMARY}>
            {words.start}
          </button>
        </div>
      </SaveForm>
    </section>
  );
}

function Combine({ school, plan }: { school: string; plan: FeePlan }) {
  return (
    <section className="mt-8">
      <p className="text-[18px] text-text">{words.combineNow(plan.combine === "larger")}</p>
      <details className="mt-2">
        <summary className="cursor-pointer text-[15px] font-medium text-primary">{words.change}</summary>
        <SaveForm action={setFeeCombine.bind(null, school)} className="mt-3 flex flex-col gap-4">
          <input type="hidden" name="plan" value={plan.id} />
          <CombineChoices checked={plan.combine} />
          <div>
            <button type="submit" className={BUTTON}>
              {words.change}
            </button>
          </div>
        </SaveForm>
      </details>
    </section>
  );
}

function Heads({ school, plan, classes, firstMonth }: { school: string; plan: FeePlan; classes: ClassLevel[]; firstMonth: number }) {
  return (
    <section id="heads" className="mt-10">
      <h2 className="font-heading text-[26px] font-semibold text-text">{words.headsTitle}</h2>
      {plan.heads.length === 0 ? <p className={`mt-2 text-[16px] text-muted ${PROSE}`}>{words.noHeads}</p> : null}
      <ul className="mt-4 grid gap-4 xl:grid-cols-2">
        {plan.heads.map((head) => (
          <li key={head.id} className="flex min-w-0 flex-col rounded-xl border border-border bg-surface p-5">
            <div className="flex flex-wrap items-baseline justify-between gap-3">
              <h3 className="text-[22px] font-semibold text-text">{head.name}</h3>
              <div className="flex flex-col items-end">
                <ConfirmDeleteSave
                  label={words.deleteForever}
                  confirmLabel={words.deleteForever}
                  className={REMOVE}
                  describedBy={`remove-${head.id}`}
                  what={words.headWhat(head.name)}
                  note={words.removeHint}
                  action={removeFeeHead.bind(null, school)}
                  fields={{ head: head.id }}
                />
                <span id={`remove-${head.id}`} className="block max-w-[28ch] text-right text-[13px] text-muted">
                  {words.removeHint}
                </span>
              </div>
            </div>
            <p className="mt-1 text-[16px] text-muted">
              {head.chargedBy === "class" ? words.byClass : words.byChoice} · {monthsWords(head.months, firstMonth)} · {words.dueOn(head.dueDay)}
            </p>
            {head.chargedBy === "class" ? (
              <ClassAmounts school={school} head={head} plan={plan} classes={classes} />
            ) : (
              <ChoiceAmounts school={school} head={head} plan={plan} />
            )}
          </li>
        ))}
      </ul>
      <AddHead school={school} plan={plan} firstMonth={firstMonth} />
    </section>
  );
}

function ClassAmounts({ school, head, plan, classes }: { school: string; head: FeeHead; plan: FeePlan; classes: ClassLevel[] }) {
  if (classes.length === 0) return <p className={`mt-3 ${HINT}`}>{words.noClasses}</p>;
  const amounts = new Map(plan.rates.filter((r) => r.headId === head.id).map((r) => [r.classLevelId, r.amount]));
  return (
    <SaveForm action={saveClassAmounts.bind(null, school)} className="mt-4">
      <input type="hidden" name="head" value={head.id} />
      <p className={HINT}>{words.classHeadHint}</p>
      <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3 2xl:grid-cols-4">
        {classes.map((level) => (
          <label key={level.id} className="flex min-w-0 flex-col gap-1">
            <span className="text-[15px] text-text">{level.name}</span>
            <input
              name={`amount.${level.id}`}
              inputMode="decimal"
              defaultValue={amounts.has(level.id) ? String(amounts.get(level.id)) : ""}
              aria-label={words.amountFor(level.name)}
              placeholder="₹"
              className={BOX}
            />
          </label>
        ))}
      </div>
      <button type="submit" className={`mt-4 ${BUTTON}`}>
        {words.saveAmounts}
      </button>
    </SaveForm>
  );
}

function ChoiceAmounts({ school, head, plan }: { school: string; head: FeeHead; plan: FeePlan }) {
  const choices = plan.rates.filter((r) => r.headId === head.id && r.choice !== null);
  return (
    <div className="mt-4">
      <p className={HINT}>{words.choiceHeadHint}</p>
      {choices.length === 0 ? (
        <p className="mt-2 text-[16px] text-muted">{words.noChoices}</p>
      ) : (
        <ul className="mt-2 divide-y divide-border">
          {choices.map((rate) => (
            <li key={rate.id} className="flex items-center justify-between gap-3 py-2">
              <span className="text-[16px] text-text">
                {rate.choice} · <span className="tabular-nums">{formatRupees(rate.amount)}</span>
              </span>
              <ConfirmDeleteSave
                label={words.remove}
                className={REMOVE}
                what={words.choiceWhat(rate.choice!, head.name)}
                action={removeFeeChoice.bind(null, school)}
                fields={{ rate: rate.id }}
              />
            </li>
          ))}
        </ul>
      )}
      <SaveForm action={addFeeChoice.bind(null, school)} className="mt-3 flex flex-wrap items-end gap-3">
        <input type="hidden" name="head" value={head.id} />
        <label className="flex flex-col gap-1">
          <span className={LABEL}>{words.choice}</span>
          <input name="choice" required maxLength={60} className={BOX} />
        </label>
        <label className="flex flex-col gap-1">
          <span className={LABEL}>{words.amount}</span>
          <input name="amount" required inputMode="decimal" placeholder="₹" className={BOX} />
        </label>
        <button type="submit" className={BUTTON}>
          {words.addChoice}
        </button>
      </SaveForm>
    </div>
  );
}

function AddHead({ school, plan, firstMonth }: { school: string; plan: FeePlan; firstMonth: number }) {
  return (
    <SaveForm action={addFeeHead.bind(null, school)} className="mt-6 flex flex-col gap-4 rounded-xl border border-dashed border-edge p-5">
      <input type="hidden" name="plan" value={plan.id} />
      <label className="flex flex-col gap-1">
        <span className={LABEL}>{words.headName}</span>
        <input name="name" required maxLength={60} className={`${BOX} max-w-md`} aria-describedby="head-name-hint" />
        <span id="head-name-hint" className={HINT}>
          {words.headNameHint}
        </span>
      </label>
      <fieldset className="flex flex-col gap-2">
        <legend className={LABEL}>{words.chargedBy}</legend>
        {(["class", "choice"] as const).map((value) => (
          <label key={value} className="flex items-start gap-3">
            <input type="radio" name="charged_by" value={value} required defaultChecked={value === "class"} className="mt-1 h-5 w-5" />
            <span>
              <span className="text-[16px] text-text">{value === "class" ? words.byClass : words.byChoice}</span>
              <span className={`block ${HINT}`}>{value === "class" ? words.byClassHint : words.byChoiceHint}</span>
            </span>
          </label>
        ))}
      </fieldset>
      <fieldset>
        <legend className={LABEL}>{words.months}</legend>
        <p className={HINT}>{words.monthsHint}</p>
        <div className="mt-2 flex flex-wrap gap-x-5 gap-y-2">
          {yearMonths(firstMonth).map((month) => (
            <label key={month} className="flex min-h-[44px] items-center gap-2">
              <input type="checkbox" name="months" value={month} defaultChecked className="h-5 w-5" />
              <span className="text-[16px] text-text">{monthShort(month)}</span>
            </label>
          ))}
        </div>
      </fieldset>
      <label className="flex flex-col gap-1">
        <span className={LABEL}>{words.dueDay}</span>
        <input name="due_day" required type="number" min={1} max={28} defaultValue={10} className={`${BOX} w-32`} aria-describedby="due-day-hint" />
        <span id="due-day-hint" className={HINT}>
          {words.dueDayHint}
        </span>
      </label>
      <div>
        <button type="submit" className={PRIMARY}>
          {words.addHead}
        </button>
      </div>
    </SaveForm>
  );
}

function Concessions({ school, plan }: { school: string; plan: FeePlan }) {
  const headName = new Map(plan.heads.map((h) => [h.id, h.name]));
  return (
    <section id="concessions" className="mt-12">
      <h2 className="font-heading text-[26px] font-semibold text-text">{words.concessionsTitle}</h2>
      {plan.concessions.length === 0 ? (
        <p className="mt-2 text-[16px] text-muted">{words.noConcessions}</p>
      ) : (
        <ul className="mt-4 grid gap-3 md:grid-cols-2 2xl:grid-cols-3">
          {plan.concessions.map((c) => {
            const heads = c.headIds.map((id) => headName.get(id)).filter(Boolean);
            return (
              <li key={c.id} className="flex items-start justify-between gap-3 rounded-xl border border-border bg-surface p-4">
                <span>
                  <span className="block text-[18px] font-semibold text-text">{c.name}</span>
                  <span className="block text-[15px] text-muted">
                    {heads.length ? words.percentOff(String(c.percent), heads.join(", ")) : words.reducesNothing}
                  </span>
                </span>
                <div className="flex flex-col items-end">
                  <ConfirmDeleteSave
                    label={words.deleteForever}
                    confirmLabel={words.deleteForever}
                    className={REMOVE}
                    describedBy={`remove-concession-${c.id}`}
                    what={words.concessionWhat(c.name)}
                    note={words.removeConcessionHint}
                    action={removeFeeConcession.bind(null, school)}
                    fields={{ concession: c.id }}
                  />
                  <span id={`remove-concession-${c.id}`} className="block max-w-[28ch] text-right text-[13px] text-muted">
                    {words.removeConcessionHint}
                  </span>
                </div>
              </li>
            );
          })}
        </ul>
      )}
      {plan.heads.length > 0 ? (
        <SaveForm action={addFeeConcession.bind(null, school)} className="mt-6 flex flex-col gap-4 rounded-xl border border-dashed border-edge p-5">
          <input type="hidden" name="plan" value={plan.id} />
          <div className="flex flex-wrap gap-4">
            <label className="flex flex-col gap-1">
              <span className={LABEL}>{words.concessionName}</span>
              <input name="name" required maxLength={60} className={BOX} aria-describedby="concession-name-hint" />
              <span id="concession-name-hint" className={HINT}>
                {words.concessionNameHint}
              </span>
            </label>
            <label className="flex flex-col gap-1">
              <span className={LABEL}>{words.percent}</span>
              <input name="percent" required inputMode="decimal" className={`${BOX} w-32`} aria-describedby="percent-hint" />
              <span id="percent-hint" className={HINT}>
                {words.percentHint}
              </span>
            </label>
          </div>
          <fieldset>
            <legend className={LABEL}>{words.reduces}</legend>
            <p className={HINT}>{words.reducesHint}</p>
            <div className="mt-2 flex flex-wrap gap-x-5 gap-y-2">
              {plan.heads.map((h) => (
                <label key={h.id} className="flex min-h-[44px] items-center gap-2">
                  <input type="checkbox" name="heads" value={h.id} className="h-5 w-5" />
                  <span className="text-[16px] text-text">{h.name}</span>
                </label>
              ))}
            </div>
          </fieldset>
          <div>
            <button type="submit" className={PRIMARY}>
              {words.addConcession}
            </button>
          </div>
        </SaveForm>
      ) : null}
    </section>
  );
}

/** Which heads count on the yearly fee certificate for income tax, a form for each session, the newest first; open while a head is still to be marked. */
function IncomeTax({ school, sessions, saved, error, moved }: { school: string; sessions: TaxHeads[]; saved: string | null; error: string | null; moved: boolean }) {
  return (
    <section id="tax" aria-labelledby="tax-title" className="mt-12 scroll-mt-6">
      <h2 id="tax-title" className="font-heading text-[26px] font-semibold text-text">{words.taxTitle}</h2>
      <p className={`mt-1 text-[16px] text-muted ${PROSE}`}>{words.taxHint}</p>
      {error ? (
        <p role="alert" className="mt-3 text-[16px] text-error">
          {error}
          {moved ? ` ${words.taxMovedToo}` : null}
        </p>
      ) : saved ? (
        <p role="status" className="mt-3 text-[16px] text-text">
          {saved}
        </p>
      ) : null}
      {sessions.length === 0 ? <p className="mt-4 text-[16px] text-text">{words.taxNoHeads}</p> : null}
      {sessions.map((s, at) => {
        const left = s.heads.filter((h) => h.counts === null).length;
        return (
          <details key={s.sessionId} open={at === 0 || left > 0} className="mt-4 rounded-xl border border-border bg-surface p-5">
            <summary className="cursor-pointer text-[18px] font-semibold text-text">
              {s.session} <span className="ml-2 text-[15px] font-normal text-muted">{words.taxLeft(left)}</span>
            </summary>
            <SaveForm action={markFeesForTax.bind(null, school)} className="mt-3 flex flex-col gap-4">
              <div className="grid gap-x-10 xl:grid-cols-2">
                {s.heads.map((h) => (
                  <fieldset key={h.id} className="flex flex-wrap items-center gap-x-6 gap-y-1 border-b border-border/60 py-2">
                    <legend className="float-left min-w-[12rem] flex-1 text-[16px] text-text">
                      {h.name}
                      {h.counts === null ? <span className="ml-2 text-[14px] text-muted">{words.taxUnmarked}</span> : null}
                    </legend>
                    {/* What this page showed, so Save sends only what the person changed (markFeesForTax()). */}
                    <input type="hidden" name={`was-${h.id}`} value={h.counts === null ? "" : h.counts ? "yes" : "no"} />
                    {(["yes", "no"] as const).map((value) => (
                      <label key={value} className="flex min-h-[44px] items-center gap-2">
                        <input type="radio" name={`head-${h.id}`} value={value} defaultChecked={h.counts === (value === "yes")} className="h-5 w-5" />
                        <span className="text-[16px] text-text">{value === "yes" ? words.taxCounts : words.taxNotCounted}</span>
                      </label>
                    ))}
                  </fieldset>
                ))}
              </div>
              <div>
                <button type="submit" className={BUTTON}>
                  {words.taxSave}
                </button>
              </div>
            </SaveForm>
          </details>
        );
      })}
    </section>
  );
}
