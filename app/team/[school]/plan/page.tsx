import Link from "next/link";
import { caseRows, caseWhoFor } from "@/lib/adapting/case-db";
import { todayInIndia } from "@/lib/attendance/register";
import { PROSE } from "@/lib/page-frame";
import { hasTypedTeamCode, isRahatTeam } from "@/lib/supabase/access";
import { readData } from "@/lib/supabase/read-guard";
import { createClient } from "@/lib/supabase/server";
import { CASE_COPY, caseSchool } from "../case-view";
import PlanDocument from "./PlanDocument";
import { GapAnswers, HeadsChoices, MakePlan, ProceduresWithSteps, RulesFor, VersionMarks } from "./PlanForms";
import { choicesView, gapsView, PLAN_COPY, placeChoices, planBody, planNow, planPdfHref, proceduresView, ruleForChoices, rulesView, samePlan, versionsView, type PlanCase, type VersionView } from "./plan-view";

/**
 * The week-two plan of a school's case file, for the Rahat team
 * (docs/adapting-plan.md, section 5.5; pull request A11). The owner makes a
 * version of the plan from the case, reads what still keeps it from the
 * heads and the lines that hold a chosen person's name, checks it (decision
 * 4), shows it to the heads and records their go-ahead. Beside it are the
 * two answers the plan waits on from him: whether Rahat is building each
 * thing it does not do yet for this school, for every school or not at all, and which account the heads
 * chose where the school said two things.
 *
 * FOR THE TEAM ONLY, as the case's own page: the check is repeated here
 * because Next builds this page whether or not the layout renders it, and
 * for anyone else team_schools() answers nothing and the case's functions
 * refuse. Nobody at the school learns a case exists (decisions 8 and 18).
 *
 * Laid out across a wide screen: the newest version and the document the
 * heads read take the wider column, the owner's forms sit beside it.
 */
export default async function PlanPage({ params }: { params: Promise<{ school: string }> }) {
  if (!(await isRahatTeam())) return null;
  // The password alone shows nothing: the authenticator app's code comes
  // first (#1003); the layout sends the member to type it.
  if (!(await hasTypedTeamCode())) return null;

  const { school: slug } = await params;
  const supabase = await createClient();
  const school = caseSchool(readData(await supabase.rpc("team_schools")) ?? [], slug);
  const w = PLAN_COPY;

  const back = (
    <p className="text-[15px]">
      <Link href={`/team/${school?.slug ?? slug}`} className="text-muted underline decoration-muted/40 decoration-1 underline-offset-4 hover:text-text">
        <span aria-hidden="true">← </span>
        {w.back}
      </Link>
    </p>
  );
  if (!school) {
    return (
      <>
        <p className="text-[15px]">
          <Link href="/team" className="text-muted underline decoration-muted/40 decoration-1 underline-offset-4 hover:text-text">
            <span aria-hidden="true">← </span>
            {CASE_COPY.back}
          </Link>
        </p>
        <p className="mt-8 text-[18px] leading-[1.55] text-text">{CASE_COPY.noSchool}</p>
      </>
    );
  }
  const heading = (
    <>
      {back}
      <h1 className="mt-4 font-heading text-[32px] font-semibold leading-[1.2] tracking-tight text-text">{w.title}</h1>
      <p className="mt-2 text-[18px] leading-[1.45] text-muted">{school.name}</p>
    </>
  );
  if (!school.caseId) {
    return (
      <>
        {heading}
        <p className="mt-10 text-[18px] leading-[1.55] text-text">{CASE_COPY.notOpen.lead}</p>
      </>
    );
  }

  // Through the team's own functions: nobody holds a right on a case table.
  const [people, sources, findings, contradictions, links, proposals, plans, whoFor] = await Promise.all([
    caseRows(supabase, "case_people", school.caseId),
    caseRows(supabase, "case_sources", school.caseId),
    caseRows(supabase, "case_findings", school.caseId),
    caseRows(supabase, "case_contradictions", school.caseId),
    caseRows(supabase, "case_contradiction_findings", school.caseId),
    caseRows(supabase, "case_proposals", school.caseId),
    caseRows(supabase, "case_plans", school.caseId),
    caseWhoFor(supabase, school.caseId),
  ]);
  const c: PlanCase = {
    schoolName: school.name,
    people: readData(people) ?? [],
    sources: readData(sources) ?? [],
    findings: readData(findings) ?? [],
    contradictions: readData(contradictions) ?? [],
    links: readData(links) ?? [],
    proposals: readData(proposals) ?? [],
    whoFor: readData(whoFor) ?? undefined,
  };
  const versions = versionsView(readData(plans) ?? []);
  const latest = versions[0] ?? null;
  // The newest version's own lines on Finance and who can see what start the next one.
  const lines = { finance: latest?.saved?.plan.finance ?? [], access: latest?.saved?.plan.access ?? [] };
  const now = planNow(c, todayInIndia(new Date()), lines);
  const changed = latest?.saved ? !samePlan(latest.saved, planBody(now)) : null;
  const gaps = gapsView(c);
  const choices = choicesView(c);

  const h2 = "font-heading text-[24px] font-semibold leading-[1.25] tracking-tight text-text";
  const h3 = "text-[18px] font-semibold text-text";
  const muted = "text-[15px] leading-[1.5] text-muted";
  const box = "rounded-md border border-border p-5 sm:p-6";
  return (
    <>
      {heading}
      <p className={`${PROSE} mt-3 text-[18px] leading-[1.55] text-muted`}>{w.lead}</p>

      <div className="mt-12 grid gap-x-16 gap-y-14 xl:grid-cols-[minmax(0,7fr)_minmax(0,5fr)]">
        <section aria-labelledby="plan-latest">
          {latest ? (
            <>
              <h2 id="plan-latest" className={h2}>
                {latest.heading}
              </h2>
              <VersionStatus version={latest} />
              <VersionMarks slug={school.slug} version={latest} />
              {latest.saved && latest.checked ? (
                <p className="mt-6 max-w-[80ch] text-[15px] leading-[1.5] text-muted">
                  {/* A new tab, not the download attribute: a refusal comes back as plain words, which the member reads there. */}
                  <a
                    href={planPdfHref(school.caseId, latest.id)}
                    target="_blank"
                    rel="noreferrer"
                    className="font-medium text-text underline decoration-muted/40 decoration-1 underline-offset-4 hover:decoration-muted"
                  >
                    {w.pdf.download}
                  </a>
                  <span className="ml-2">{w.pdf.downloadHint}</span>
                </p>
              ) : null}
              {latest.saved ? (
                <div className={`mt-8 ${box}`}>
                  <p className={`mb-6 ${muted}`}>{w.version.document}</p>
                  <PlanDocument plan={latest.saved.plan} />
                </div>
              ) : null}
              {versions.length > 1 ? (
                <div className="mt-12">
                  <h3 className={h3}>{w.version.older}</h3>
                  <ul className="mt-3 space-y-3">
                    {versions.slice(1).map((v) => (
                      <li key={v.id} className={box}>
                        <details>
                          <summary className="cursor-pointer text-[16px] text-text">{v.heading}</summary>
                          <VersionStatus version={v} />
                          <VersionMarks slug={school.slug} version={v} />
                          {v.saved ? (
                            <div className="mt-6">
                              <PlanDocument plan={v.saved.plan} />
                            </div>
                          ) : null}
                        </details>
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null}
            </>
          ) : (
            <>
              <h2 id="plan-latest" className={h2}>
                {w.title}
              </h2>
              <p className="mt-3 text-[18px] leading-[1.55] text-text">{w.noVersion}</p>
              <Missing missing={now.missing} />
            </>
          )}
        </section>

        <div className="space-y-14">
          <section aria-labelledby="plan-make">
            <h2 id="plan-make" className={h2}>
              {w.make.title}
            </h2>
            <p className={`${PROSE} mt-2 ${muted}`}>{w.make.lead}</p>
            {latest && changed !== null ? (
              <p className="mt-3 text-[16px] leading-[1.5] text-text">{changed ? w.make.changed(latest.number) : w.make.unchanged(latest.number)}</p>
            ) : null}
            <div className="mt-5">
              <MakePlan slug={school.slug} next={(latest?.number ?? 0) + 1} finance={lines.finance} access={lines.access} />
            </div>
          </section>
          <section aria-labelledby="plan-gaps">
            <h2 id="plan-gaps" className={h2}>
              {w.gaps.title}
            </h2>
            <p className={`${PROSE} mt-2 ${muted}`}>{w.gaps.lead}</p>
            <GapAnswers slug={school.slug} gaps={gaps} places={placeChoices()} />
          </section>
          <section aria-labelledby="plan-choices">
            <h2 id="plan-choices" className={h2}>
              {w.choices.title}
            </h2>
            <p className={`${PROSE} mt-2 ${muted}`}>{w.choices.lead}</p>
            <HeadsChoices slug={school.slug} choices={choices} />
          </section>
          <section aria-labelledby="plan-rules">
            <h2 id="plan-rules" className={h2}>
              {w.rules.title}
            </h2>
            <p className={`${PROSE} mt-2 ${muted}`}>{w.rules.lead}</p>
            <RulesFor slug={school.slug} rules={rulesView(c)} choices={ruleForChoices(c.whoFor)} />
          </section>
          <section aria-labelledby="plan-procedures">
            <h2 id="plan-procedures" className={h2}>
              {w.procedures.title}
            </h2>
            <p className={`${PROSE} mt-2 ${muted}`}>{w.procedures.lead}</p>
            <ProceduresWithSteps slug={school.slug} rules={proceduresView(c)} />
          </section>
        </div>
      </div>
    </>
  );
}

/** What keeps a version from the heads, as the owner reads it. */
function Missing({ missing }: { missing: readonly string[] }) {
  if (missing.length === 0) return null;
  return (
    <div className="mt-5">
      <h3 className="text-[18px] font-semibold text-text">{PLAN_COPY.version.missingTitle}</h3>
      <ul className="mt-2 list-disc space-y-1.5 pl-5 text-[16px] leading-[1.5] text-text">
        {missing.map((m, i) => (
          <li key={i}>{m}</li>
        ))}
      </ul>
    </div>
  );
}

/** Where one version stands: checked, the go-ahead, what keeps it from the heads, and the names to read. */
function VersionStatus({ version }: { version: VersionView }) {
  const v = PLAN_COPY.version;
  if (!version.saved) return <p className="mt-3 text-[16px] leading-[1.5] text-text">{v.cannotShow}</p>;
  const { ready, missing, namesToCheck } = version.saved;
  return (
    <div className="mt-3 space-y-1">
      {version.goAhead ? <p className="text-[16px] leading-[1.5] text-text">{version.goAhead}</p> : null}
      {version.checked ? <p className="text-[16px] leading-[1.5] text-text">{version.checked}</p> : ready ? <p className="text-[16px] leading-[1.5] text-text">{v.ready}</p> : null}
      <Missing missing={missing} />
      {namesToCheck.length > 0 ? (
        <div className="mt-5">
          <h3 className="text-[18px] font-semibold text-text">{v.namesTitle}</h3>
          <p className="mt-1 text-[15px] leading-[1.5] text-muted">{v.namesLead}</p>
          <ul className="mt-2 list-disc space-y-1.5 pl-5 text-[16px] leading-[1.5] text-text">
            {namesToCheck.map((n, i) => (
              <li key={i}>{v.nameLine(n.name, n.text)}</li>
            ))}
          </ul>
        </div>
      ) : null}
    </div>
  );
}
