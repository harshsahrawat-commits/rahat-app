"use server";

/**
 * The week-two plan of a school's case file, for the Rahat team
 * (docs/adapting-plan.md, section 5.5; pull request A11): making each
 * version of the plan from the case, the owner's check before the heads see
 * it (decision 4), the heads' go-ahead as the owner records it, and the two
 * answers the plan waits on from him: whether Rahat is building each thing
 * it does not do yet for this school, for every school or not at all, and which account the heads chose
 * where the school said two things; and who each line of the rulebook is
 * for (audit F-045); and the name and steps of a rule that is a procedure
 * (Harsh, 28 November 2026).
 *
 * MADE BY PLAIN CODE, ON THE SERVER. A version is made here from the case as
 * it stands (lib/adapting/plan.ts, N8), never from anything the screen sends
 * but the owner's lines on who will be in Finance and who will be able to see
 * what. It never says who said what: who backs a line comes from N1's rule
 * on the roles of the people chosen. A version never changes once made (the
 * database refuses a change to its body); a change is the next version.
 *
 * ONE VERSION GOES TO THE HEADS. Only the newest version takes the owner's
 * check, and only one with nothing keeping it from the heads (an unsorted
 * finding, a gap with no answer, nobody in Finance, and the rest makePlan()
 * names). The go-ahead goes only on the newest version the owner checked,
 * when the heads have no choice left open in it, and on one version of the
 * case at a time (the database holds that too).
 *
 * NOTHING AT THE SCHOOL CHANGES. Applying the plan is A12's, after the
 * go-ahead.
 *
 * WHO. As for every action on a case (lib/adapting/case-member.ts): the
 * signed-in person is read again, the database is asked whether they are on
 * the Rahat team, and anyone else is told the page doesn't exist. The case is
 * read and written only through the team's functions as that member
 * (lib/adapting/case-db.ts), which stamp who made each mark.
 */

import { revalidatePath } from "next/cache";
import {
  ACCESS_CHARS,
  ACCESS_MAX,
  choicesView,
  cleanGoAheadFrom,
  cleanLines,
  FINANCE_CHARS,
  FINANCE_MAX,
  gapsView,
  isPlanPlace,
  PLAN_COPY,
  planBody,
  planNow,
  procedureHolders,
  proceduresView,
  ruleForChoices,
  rulesView,
  samePlan,
  savedPlan,
  type PlanCase,
} from "@/app/team/[school]/plan/plan-view";
import { caseAdd, caseChange, caseRows, caseWhoFor } from "@/lib/adapting/case-db";
import { isCaseId } from "@/lib/adapting/case-entry";
import { caseMemberOfCase, failed, refreshCase, refuse, type CaseMember, type CaseRefusal } from "@/lib/adapting/case-member";
import { libraryFoundFits } from "@/lib/adapting/library-found";
import { LIBRARY_MARKS, OWNER_ANSWERS } from "@/lib/adapting/plan";
import { keptSteps, SKILL_NAME_MAX, skillName, stepList } from "@/lib/agent/skills";
import { todayInIndia } from "@/lib/attendance/register";
import type { Json, Tables } from "@/lib/supabase/database.types";

const r = PLAN_COPY.refusals;

export type PlanField = "finance" | "access" | "from" | "found" | "place" | "name" | "steps";
type Refusal = CaseRefusal<PlanField>;
export type PlanResult<T = undefined> = { ok: true; value: T } | Refusal;

const done: PlanResult = { ok: true, value: undefined };

type Of = CaseMember & { caseId: string };

function refresh(m: Of) {
  refreshCase(m.school.slug);
  revalidatePath(`/team/${m.school.slug}/plan`);
}

/** The case as the plan reads it, and its versions; a failed read is a failure, never an empty case. */
async function readCase(m: Of): Promise<{ ok: true; c: PlanCase; plans: Plans } | Refusal> {
  const [people, sources, findings, contradictions, links, proposals, whoFor, plans] = await Promise.all([
    caseRows(m.supabase, "case_people", m.caseId),
    caseRows(m.supabase, "case_sources", m.caseId),
    caseRows(m.supabase, "case_findings", m.caseId),
    caseRows(m.supabase, "case_contradictions", m.caseId),
    caseRows(m.supabase, "case_contradiction_findings", m.caseId),
    caseRows(m.supabase, "case_proposals", m.caseId),
    caseWhoFor(m.supabase, m.caseId),
    readPlans(m),
  ]);
  for (const read of [people, sources, findings, contradictions, links, proposals, whoFor]) {
    if (read.error) return failed("reading the case for its plan", read.error);
  }
  if (!plans.ok) return plans;
  return {
    ok: true,
    c: {
      schoolName: m.school.name,
      people: people.data!,
      sources: sources.data!,
      findings: findings.data!,
      contradictions: contradictions.data!,
      links: links.data!,
      proposals: proposals.data!,
      whoFor: whoFor.data!,
    },
    plans,
  };
}

type Plans = { ok: true; rows: Tables<"case_plans">[]; latest: Tables<"case_plans"> | null };

async function readPlans(m: Of): Promise<Plans | Refusal> {
  const read = await caseRows(m.supabase, "case_plans", m.caseId);
  if (read.error) return failed("reading the plan's versions", read.error);
  const rows = [...read.data].sort((a, b) => b.version_no - a.version_no);
  return { ok: true, rows, latest: rows[0] ?? null };
}

/**
 * Makes the next version of the plan from the case as it stands, with the
 * owner's lines on who will be in Finance and who will be able to see what,
 * and keeps it. Refused when it would say exactly what the newest version
 * says.
 */
export async function makeCasePlan(slug: string, input: { finance?: unknown; access?: unknown }): Promise<PlanResult<{ version: number }>> {
  const finance = cleanLines(input?.finance, FINANCE_MAX, FINANCE_CHARS);
  if (finance === null) return refuse(r.finance, "finance");
  const access = cleanLines(input?.access, ACCESS_MAX, ACCESS_CHARS);
  if (access === null) return refuse(r.access, "access");
  const m = await caseMemberOfCase(slug);
  if (!m.ok) return m;
  const read = await readCase(m);
  if (!read.ok) return read;
  const check = planNow(read.c, todayInIndia(new Date()), { finance, access });
  const latest = read.plans.latest;
  const before = latest ? savedPlan(latest.body) : null;
  if (latest && before && samePlan(before, planBody(check))) return refuse(r.sameAsLatest(latest.version_no));
  const version = (latest?.version_no ?? 0) + 1;
  const added = await caseAdd(m.supabase, "case_plans", {
    case_id: m.caseId,
    school_id: m.school.id,
    version_no: version,
    body: planBody(check) as unknown as NonNullable<Json>,
  });
  // Two members making a version at the same moment: the second is told, and nothing is lost.
  if (added.error?.code === "23505") return refuse(r.raced);
  if (added.error) return failed("saving a version of the plan", added.error);
  refresh(m);
  return { ok: true, value: { version } };
}

/**
 * After a mark on the newest version: whether it is still the newest. A
 * version made by another member in the moment between the read and the
 * mark would leave the check or the go-ahead on one the owner did not mean,
 * so the mark is taken off again and the owner told to reload.
 */
async function stillNewest(m: Of, planId: string, undo: { checked_at?: null; go_ahead_at?: null; go_ahead_from?: null }): Promise<boolean> {
  const again = await readPlans(m);
  if (again.ok && again.latest?.id === planId) return true;
  const undone = await caseChange(m.supabase, "case_plans", m.caseId, planId, undo);
  if (undone.error) console.error("[case-file] taking a mark off a version that is no longer the newest failed:", undone.error);
  refresh(m);
  return false;
}

/** The version a mark is for, which must be the case's own. */
async function versionToMark(m: Of, planId: unknown): Promise<{ ok: true; row: Tables<"case_plans">; plans: Plans } | Refusal> {
  if (!isCaseId(planId)) return refuse(r.gone);
  const plans = await readPlans(m);
  if (!plans.ok) return plans;
  const row = plans.rows.find((p) => p.id === planId.toLowerCase());
  if (!row) return refuse(r.gone);
  return { ok: true, row, plans };
}

/**
 * The owner's check of the newest version, before the heads see it, or his
 * check taken back while no go-ahead stands on it. Only a version with
 * nothing keeping it from the heads takes the check.
 */
export async function checkCasePlan(slug: string, input: { planId?: unknown; on?: unknown }): Promise<PlanResult> {
  if (typeof input?.on !== "boolean") return refuse(r.gone);
  const m = await caseMemberOfCase(slug);
  if (!m.ok) return m;
  const found = await versionToMark(m, input.planId);
  if (!found.ok) return found;
  const { row, plans } = found;
  if ((row.checked_at !== null) === input.on) return done;
  if (input.on) {
    if (plans.latest?.id !== row.id) return refuse(r.notLatest);
    const saved = savedPlan(row.body);
    if (!saved) return refuse(r.cannotRead);
    if (!saved.ready) return refuse(r.notReady);
  } else if (row.go_ahead_at !== null) {
    return refuse(r.hasGoAhead);
  }
  const marked = await caseChange(m.supabase, "case_plans", m.caseId, row.id, { checked_at: input.on ? new Date().toISOString() : null });
  if (marked.error) return failed("marking the plan checked", marked.error);
  if (marked.data === null) return refuse(r.gone);
  if (input.on && !(await stillNewest(m, row.id, { checked_at: null }))) return refuse(r.notLatest);
  refresh(m);
  return done;
}

/**
 * The heads' go-ahead, recorded by the owner on the newest version he
 * checked, with who gave it in his words; or taken back. One version of a
 * case carries it at a time, and never one where the heads still have a
 * choice to make.
 */
export async function recordCasePlanGoAhead(slug: string, input: { planId?: unknown; on?: unknown; from?: unknown }): Promise<PlanResult> {
  if (typeof input?.on !== "boolean") return refuse(r.gone);
  const from = input.on ? cleanGoAheadFrom(input.from) : null;
  if (input.on && from === null) return refuse(r.from, "from");
  const m = await caseMemberOfCase(slug);
  if (!m.ok) return m;
  const found = await versionToMark(m, input.planId);
  if (!found.ok) return found;
  const { row, plans } = found;
  if (!input.on) {
    if (row.go_ahead_at === null) return done;
    const taken = await caseChange(m.supabase, "case_plans", m.caseId, row.id, { go_ahead_at: null, go_ahead_from: null });
    // The plan stands applied on this go-ahead (migration 20261128140000).
    if (taken.error?.hint === "case_plan_applied") return refuse(r.applied);
    if (taken.error) return failed("taking back the go-ahead", taken.error);
    if (taken.data === null) return refuse(r.gone);
    refresh(m);
    return done;
  }
  if (plans.rows.some((p) => p.go_ahead_at !== null)) return refuse(r.hasGoAhead);
  if (plans.latest?.id !== row.id) return refuse(r.notLatest);
  if (row.checked_at === null) return refuse(r.notChecked);
  const saved = savedPlan(row.body);
  if (!saved) return refuse(r.cannotRead);
  if (saved.plan.choices.length > 0) return refuse(r.openChoices);
  const marked = await caseChange(m.supabase, "case_plans", m.caseId, row.id, { go_ahead_at: new Date().toISOString(), go_ahead_from: from });
  // Another member recorded a go-ahead on another version at the same moment: the database keeps one.
  if (marked.error?.code === "23505") return refuse(r.hasGoAhead);
  if (marked.error) return failed("recording the go-ahead", marked.error);
  if (marked.data === null) return refuse(r.gone);
  if (!(await stillNewest(m, row.id, { go_ahead_at: null, go_ahead_from: null }))) return refuse(r.notLatest);
  refresh(m);
  return done;
}

/** The owner's answer on something Rahat does not do yet, or his answer taken back. Asked only of a finding that speaks for its group. */
export async function answerCaseGap(slug: string, input: { findingId?: unknown; answer?: unknown }): Promise<PlanResult> {
  if (!isCaseId(input?.findingId)) return refuse(r.gone);
  const answer = input.answer === null ? null : OWNER_ANSWERS.find((a) => a === input.answer);
  if (answer === undefined) return refuse(r.gone);
  const m = await caseMemberOfCase(slug);
  if (!m.ok) return m;
  const read = await readCase(m);
  if (!read.ok) return read;
  const id = input.findingId.toLowerCase();
  const finding = read.c.findings.find((f) => f.id === id);
  if (!finding) return refuse(r.gone);
  if (finding.struck_at !== null) return refuse(r.struck);
  const gap = gapsView(read.c).find((g) => g.id === id);
  if (!gap) return refuse(r.notGap);
  // The owner answers only once the team's check says Rahat does not already do it.
  if (answer !== null && (gap.library === null || gap.library.mark === "built")) return refuse(r.unchecked);
  if (gap.answer === answer) return done;
  const changed = await caseChange(m.supabase, "case_findings", m.caseId, id, { owner_answer: answer });
  if (changed.error) return failed("saving the answer on a gap", changed.error);
  if (changed.data === null) return refuse(r.gone);
  refresh(m);
  return done;
}

/**
 * The team's check of what Rahat already has before a gap goes to the owner
 * (A17): already built, partly built or new, with what was found or where
 * the team looked; or the check taken back (mark null). Asked only of a gap
 * that speaks for its group, like the owner's answer.
 */
export async function markCaseGapLibrary(
  slug: string,
  input: { findingId?: unknown; mark?: unknown; found?: unknown; place?: unknown },
): Promise<PlanResult> {
  if (!isCaseId(input?.findingId)) return refuse(r.gone);
  const mark = input.mark === null ? null : LIBRARY_MARKS.find((k) => k === input.mark);
  if (mark === undefined) return refuse(r.gone);
  // Rahat already does it: no gap at all, so it is sorted again as a finding that fits, at its place.
  const place = mark === "built" ? (isPlanPlace(input.place) ? input.place : null) : undefined;
  if (place === null) return refuse(r.place, "place");
  const found = mark === null ? null : typeof input.found === "string" ? input.found.trim() : "";
  if (found !== null && !libraryFoundFits(found)) return refuse(r.found, "found");
  const m = await caseMemberOfCase(slug);
  if (!m.ok) return m;
  const read = await readCase(m);
  if (!read.ok) return read;
  const id = input.findingId.toLowerCase();
  const finding = read.c.findings.find((f) => f.id === id);
  if (!finding) return refuse(r.gone);
  if (finding.struck_at !== null) return refuse(r.struck);
  const gap = gapsView(read.c).find((g) => g.id === id);
  if (!gap) return refuse(r.notGap);
  if (place !== undefined) {
    // The finding that fits keeps the check, so the case still shows what was found, by whom and when.
    const sorted = await caseChange(m.supabase, "case_findings", m.caseId, id, {
      outcome: "fits",
      place,
      gap_why: null,
      owner_answer: null,
      library_mark: "built",
      library_found: found,
    });
    if (sorted.error) return failed("sorting a gap Rahat already does as one that fits", sorted.error);
    if (sorted.data === null) return refuse(r.gone);
    refresh(m);
    return done;
  }
  if ((gap.library?.mark ?? null) === mark && (gap.library?.found ?? null) === found) return done;
  const changed = await caseChange(m.supabase, "case_findings", m.caseId, id, { library_mark: mark, library_found: found });
  if (changed.error) return failed("saving the check of what Rahat already has", changed.error);
  if (changed.data === null) return refuse(r.gone);
  refresh(m);
  return done;
}

/** Records which account the heads chose where the school said two things, or takes the choice back (findingId null). */
export async function chooseCaseAccount(slug: string, input: { contradictionId?: unknown; findingId?: unknown }): Promise<PlanResult> {
  if (!isCaseId(input?.contradictionId)) return refuse(r.gone);
  if (input.findingId !== null && !isCaseId(input.findingId)) return refuse(r.gone);
  const m = await caseMemberOfCase(slug);
  if (!m.ok) return m;
  const read = await readCase(m);
  if (!read.ok) return read;
  const contradictionId = input.contradictionId.toLowerCase();
  const choice = choicesView(read.c).find((c) => c.id === contradictionId);
  if (!choice) return refuse(r.gone);
  const findingId = input.findingId === null ? null : input.findingId.toLowerCase();
  if (findingId !== null && !choice.accounts.some((a) => a.findingId === findingId)) return refuse(r.notAccount);
  const current = read.c.contradictions.find((x) => x.id === contradictionId)!;
  if (current.chosen_finding_id === findingId) return done;
  const changed = await caseChange(m.supabase, "case_contradictions", m.caseId, contradictionId, {
    chosen_finding_id: findingId,
    chosen_at: findingId === null ? null : new Date().toISOString(),
  });
  if (changed.error) return failed("recording the heads' choice", changed.error);
  if (changed.data === null) return refuse(r.gone);
  refresh(m);
  return done;
}

/**
 * Marks who the rulebook line made from a finding is for (audit F-045):
 * everyone, one of the school's kinds of staff account in use, or the
 * holders of one responsibility, as the case's list names them.
 */
export async function markCaseRuleFor(slug: string, input: { findingId?: unknown; forWho?: unknown }): Promise<PlanResult> {
  if (!isCaseId(input?.findingId)) return refuse(r.gone);
  if (typeof input.forWho !== "string") return refuse(r.whoFor);
  const m = await caseMemberOfCase(slug);
  if (!m.ok) return m;
  const read = await readCase(m);
  if (!read.ok) return read;
  const id = input.findingId.toLowerCase();
  const rule = rulesView(read.c).find((f) => f.id === id);
  if (!rule) return refuse(r.notRule);
  const forWho = ruleForChoices(read.c.whoFor).find((o) => o.value === input.forWho)?.value;
  if (forWho === undefined) return refuse(r.whoFor);
  if (rule.forWho === forWho) return done;
  const changed = await caseChange(m.supabase, "case_findings", m.caseId, id, {
    for_kind: forWho.startsWith("kind:") ? forWho.slice(5) : null,
    for_code: forWho.startsWith("code:") ? forWho.slice(5) : null,
  });
  if (changed.error) return failed("marking who a rule is for", changed.error);
  if (changed.data === null) return refuse(r.gone);
  refresh(m);
  return done;
}

/**
 * Keeps a rule's short name and its steps, one a line as the team typed them,
 * so the plan draws it as a flow diagram (Harsh, 28 November 2026); or, with
 * both left empty, makes it a rule without steps again. Held to a school
 * skill's own limits (lib/agent/skills.ts), because applying the plan makes
 * it one. The words are the school's: nothing here is written by a model.
 */
export async function saveCaseProcedure(slug: string, input: { findingId?: unknown; name?: unknown; steps?: unknown }): Promise<PlanResult> {
  if (!isCaseId(input?.findingId) || typeof input.name !== "string" || typeof input.steps !== "string") return refuse(r.gone);
  const name = skillName(input.name);
  const none = name === "" && stepList(input.steps).length === 0;
  if (!none && (name === "" || name.length > SKILL_NAME_MAX)) return refuse(r.procedureName, "name");
  const steps = none ? null : keptSteps(input.steps);
  if (!none && steps === null) return refuse(r.steps, "steps");
  const m = await caseMemberOfCase(slug);
  if (!m.ok) return m;
  const read = await readCase(m);
  if (!read.ok) return read;
  const id = input.findingId.toLowerCase();
  const rule = proceduresView(read.c).find((f) => f.id === id);
  if (!rule) return refuse(r.notProcedure);
  const change = { procedure_name: none ? null : name, procedure_steps: steps };
  // The rule itself holds what the team saved, and so does every finding that says the same and held steps of its own:
  // the plan waits while two sets stand, or while the only set was written for other people (lib/adapting/plan.ts).
  const held = new Map(read.c.findings.map((f) => [f.id, f]));
  const stale = [...new Set([id, ...procedureHolders(read.c, id)])].filter((at) => {
    const f = held.get(at);
    return (f?.procedure_name ?? null) !== change.procedure_name || (f?.procedure_steps ?? null) !== change.procedure_steps;
  });
  if (stale.length === 0) return done;
  for (const [n, at] of stale.entries()) {
    const changed = await caseChange(m.supabase, "case_findings", m.caseId, at, change);
    if (!changed.error && changed.data !== null) continue;
    // What went through before this one stands, so the page is drawn again to show it; saving once more does the rest.
    if (n > 0) refresh(m);
    return changed.error ? failed("saving a procedure's steps", changed.error) : refuse(r.gone);
  }
  refresh(m);
  return done;
}
