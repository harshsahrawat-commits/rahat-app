import type { Metadata } from "next";
import { notFound } from "next/navigation";
import RefusalView from "@/components/app/RefusalView";
import { readFitRequests, type FitRequestView } from "@/lib/fit/read";
import { FIT_WORDS as WORDS } from "@/lib/fit/words";
import { PAGE_GUTTER, PROSE } from "@/lib/page-frame";
import { isAdminRole } from "@/lib/roles";
import { refusalWords } from "@/lib/school/refusal";
import { signedInAs } from "@/lib/school/signed-in-as";
import { staffForPage } from "@/lib/school/staff-actor";
import FitAsk from "./FitAsk";
import FitCards from "./FitCards";
import { AnswerForm, PrepareReading, WithdrawButton } from "./FitRequestButtons";

// Fit my school (docs/fit-my-school.md; decision cards D-0010 to D-0012; the
// owner, 8 December 2026), the admin's own page from its row in the side menu
// beside School set-up: she asks Rahat for a change to her school in her own
// words, Rahat shows at once how it understood her as a card she approves, or
// says Not possible with the rule, or sends it to the Rahat team, who answer by
// the next morning. Each request shows where it stands.
//
// Only the school's admin: the menu shows the row to her alone, this page
// tells anyone else on the staff that it is the admin's (#228), and the
// database lets only the school's admin read or send a request (migration
// 20261223010000). The [school] layout above has already turned away anyone
// not of the school.
export const metadata: Metadata = { title: `${WORDS.heading} — Rahat` };

const STATE_TONE: Record<FitRequestView["shown"], string> = {
  sent: "border-border text-muted",
  question: "border-primary text-primary",
  ready: "border-primary text-primary",
  done: "border-border text-text",
  not_now: "border-border text-muted",
  planned: "border-border text-text",
  not_possible: "border-border text-text",
  withdrawn: "border-border text-muted",
};

export default async function FitPage({ params }: { params: Promise<{ school: string }> }) {
  const { school } = await params;
  const actor = await staffForPage(school);
  if (!actor) notFound();
  if (!isAdminRole(actor.role)) {
    return <RefusalView words={refusalWords({ why: "admin_only" }, await signedInAs(actor.supabase, actor.userId, actor.schoolId))} />;
  }
  const requests = await readFitRequests(actor.supabase, actor.schoolId);

  return (
    <div className={`${PAGE_GUTTER} py-8 sm:py-12`}>
      <h1 className="font-heading font-semibold text-text text-[32px] leading-[1.15]">{WORDS.heading}</h1>
      <p className={`mt-3 text-muted text-[18px] leading-[1.55] ${PROSE}`}>{WORDS.intro}</p>
      <div className="mt-10 grid gap-x-16 gap-y-12 xl:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
        <section aria-label={WORDS.label} className="min-w-0">
          <FitAsk school={school} />
        </section>
        <section aria-labelledby="fit-requests" className="min-w-0">
          <h2 id="fit-requests" className="font-heading text-[24px] font-semibold leading-[1.25] tracking-tight text-text">
            {WORDS.listTitle}
          </h2>
          {requests.length === 0 ? (
            <p className="mt-4 text-[18px] leading-[1.55] text-muted">{WORDS.listNone}</p>
          ) : (
            <ul className="mt-4 flex flex-col gap-4">
              {requests.map((r) => (
                <li key={r.id} className="flex flex-col gap-4 rounded-xl border border-border bg-surface p-5">
                  <div className="flex flex-wrap items-center gap-3">
                    <span className={`rounded-full border px-3 py-0.5 text-[15px] font-medium ${STATE_TONE[r.shown]}`}>{WORDS.states[r.shown]}</span>
                    <span className="text-[15px] text-muted">{WORDS.sentOn(r.sentOn)}</span>
                  </div>
                  <p className="whitespace-pre-line text-[18px] leading-[1.55] text-text">{r.words}</p>
                  {r.due ? <p className="text-[15px] text-muted">{r.due}</p> : null}
                  {r.preparing ? <PrepareReading school={school} id={r.id} /> : null}
                  {r.rule ? <p className="text-[15px] leading-[1.5] text-text">{WORDS.rules[r.rule]}</p> : null}
                  {r.rahatWords && (r.cards.length > 0 || r.rule) ? (
                    <div className="flex flex-col gap-1">
                      <p className="text-[15px] font-medium text-text">{WORDS.understood}</p>
                      <p className="whitespace-pre-line text-[15px] leading-[1.5] text-text">{r.rahatWords}</p>
                    </div>
                  ) : null}
                  {r.cards.length > 0 ? <FitCards school={school} cards={r.cards} /> : null}
                  {r.shown === "ready" ? <p className="text-[15px] text-muted">{WORDS.readyNote}</p> : null}
                  {r.shown === "not_now" ? <p className="text-[15px] text-muted">{WORDS.notNowNote}</p> : null}
                  {r.answers.length > 0 ? (
                    <ul className="flex flex-col gap-2 border-t border-border pt-3">
                      {r.answers.map((a) => (
                        <li key={a.id} className="text-[15px] leading-[1.5]">
                          <span className="font-medium text-text">{a.side === "team" ? WORDS.teamSaid : WORDS.youSaid}: </span>
                          <span className="whitespace-pre-line text-text">{a.words}</span>
                        </li>
                      ))}
                    </ul>
                  ) : null}
                  {r.canAnswer ? <AnswerForm school={school} id={r.id} /> : null}
                  {r.canWithdraw ? <WithdrawButton school={school} id={r.id} /> : null}
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}
