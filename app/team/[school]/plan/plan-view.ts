/**
 * The words and the plain reading behind the week-two plan's page, for the
 * Rahat team (docs/adapting-plan.md, section 5.5; pull request A11): the
 * case's rows made into what lib/adapting/plan.ts (N8) makes the plan from,
 * each saved version read back, and the owner's answers the plan waits on
 * (an answer on each gap, the heads' choice where the school said two
 * things). Pure: no Supabase, no React, so the page and its actions read the
 * case the same way and the tests read it as they do.
 *
 * WHAT GOES IN. Only what the case still stands by: the people the owner
 * chose who were not taken off the list, the sources not marked removed and
 * not from someone taken off, the findings of those sources not struck out,
 * and the readings of a document the team checked against the file. A plan
 * never names who said what: who backs a line is worked out by N1's rule
 * inside makePlan(), from the roles of the people chosen, never here.
 */

import { groupLeads, holdersOfSteps, LIBRARY_MARKS, makePlan, OWNER_ANSWERS, type LibraryMark, type OwnerAnswer, type PlanCheck, type PlanInput, type WeekTwoPlan, type WhoFor } from "@/lib/adapting/plan";
import { OUTCOMES, PLACES, type Outcome } from "@/lib/adapting/night";
import { todayInIndia } from "@/lib/attendance/register";
import { keptProposal } from "@/lib/adapting/case-reading";
import type { Proposal } from "@/lib/adapting/proposals";
import { stepList } from "@/lib/agent/skills";
import { SCHOOL_DOCUMENT_KIND_NAMES } from "@/lib/documents/school-documents";
import type { ProposalRead } from "../reading-view";
import { GO_AHEAD_FROM_CHARS, PLAN_COPY } from "./plan-copy";

export { ACCESS_CHARS, ACCESS_MAX, FINANCE_CHARS, FINANCE_MAX, GO_AHEAD_FROM_CHARS, LIBRARY_FOUND_CHARS, PLAN_COPY } from "./plan-copy";

/** Typed lines, one a line: trimmed, inner spaces made one, empty lines and repeats dropped; null when there are too many or one is too long. */
export function cleanLines(value: unknown, max: number, chars: number): string[] | null {
  if (typeof value !== "string" && value !== undefined && value !== null) return null;
  const lines: string[] = [];
  for (const raw of (value ?? "").split(/\r?\n/)) {
    const line = raw.replace(/\s+/g, " ").trim();
    if (line === "" || lines.includes(line)) continue;
    if (Array.from(line).length > chars) return null;
    lines.push(line);
  }
  return lines.length > max ? null : lines;
}

/** Who gave the go-ahead, as the owner typed it: trimmed and one line; null when empty or too long. */
export function cleanGoAheadFrom(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const from = value.replace(/\s+/g, " ").trim();
  return from === "" || Array.from(from).length > GO_AHEAD_FROM_CHARS ? null : from;
}

// ─── the case, as the plan reads it ─────────────────────────────────────────

type PersonRow = { id: string; full_name: string; role: string; role_plural: string | null; removed_at: string | null };
type SourceRow = { id: string; person_id: string | null; removed_at: string | null };
type FindingRow = {
  id: string;
  source_id: string;
  sentence: string;
  outcome: string | null;
  place: string | null;
  gap_why: string | null;
  owner_answer: string | null;
  library_mark: string | null;
  library_found: string | null;
  same_as: string | null;
  struck_at: string | null;
  /** Who the rulebook line made from it is for (audit F-045); left out by a case read before the columns came. */
  for_kind?: string | null;
  for_code?: string | null;
  /** A written-down rule that is a procedure: its short name, and its steps one a line. */
  procedure_name?: string | null;
  procedure_steps?: string | null;
};
type ContradictionRow = { id: string; what: string; chosen_finding_id: string | null; chosen_at: string | null };
type LinkRow = { contradiction_id: string; finding_id: string };

export type PlanCase = {
  schoolName: string;
  people: readonly PersonRow[];
  sources: readonly SourceRow[];
  findings: readonly FindingRow[];
  contradictions: readonly ContradictionRow[];
  links: readonly LinkRow[];
  proposals: readonly ProposalRead[];
  /** The school's kinds of staff account in use and the responsibilities, by name (case_who_for()). */
  whoFor?: WhoFor;
};

/** Where each reader's checked reading goes in the plan: the place in Rahat it fills (lib/adapting/night.ts, PLACES). */
export const PROPOSAL_PLACES: Readonly<Record<string, string>> = {
  calendar: "calendar",
  timetable: "timetable",
  report_card: "report_card",
  document: "documents",
  letterhead: "documents",
  salary_sheet: "salary_sheet",
  staff_list: "staff",
  student_list: "classes",
};

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
const len = (v: unknown) => (Array.isArray(v) ? v.length : 0);
const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : 0);

/**
 * What Rahat will set up from one checked reading, in one plain line for the
 * heads ("84 staff from the school's staff list"). Never the reading screen's
 * own summary, which counts what the team still has to settle: the heads read
 * what will be set up, not the team's working notes. Null for a reading this
 * page cannot read.
 */
export function headsLine(kind: string, body: unknown): string | null {
  let p: Proposal | null;
  try {
    p = keptProposal(kind, body);
  } catch {
    return null;
  }
  if (!p) return null;
  switch (p.kind) {
    case "calendar":
      return `The ${typeof p.session?.name === "string" ? `${p.session.name} ` : ""}calendar from the school's year planner, with ${plural(len(p.days), "day", "days")} that break the ordinary week: holidays, exams and events.`;
    case "timetable":
      return `The week's timetable from the school's timetable sheet: ${plural(len(p.lessons), "lesson", "lessons")} for ${plural(len(p.sections), "Section", "Sections")}, with ${plural(len(p.teachers), "teacher", "teachers")}.`;
    case "report_card":
      return "The report card, laid out as the school's own.";
    case "document": {
      const name = (SCHOOL_DOCUMENT_KIND_NAMES as Record<string, string>)[p.documentKind];
      return name ? `The school's ${name}, laid out as its own.` : "One of the school's documents, laid out as its own.";
    }
    case "letterhead":
      return `The school's letterhead${p.logo ? ", with its logo" : ""}, as on its own paper.`;
    case "salary_sheet":
      return `The monthly salary sheet read as the school writes it, with ${plural(len(p.earnings), "pay line", "pay lines")} and ${plural(len(p.deductions), "deduction", "deductions")}.`;
    case "staff_list":
      return `${plural(len(p.records), "member of staff", "staff")} from the school's staff list.`;
    case "student_list": {
      const c = p.counts ?? ({} as Partial<typeof p.counts>);
      return `${plural(num(c.children), "child", "children")} in ${plural(num(c.classes), "Class", "Classes")} and ${plural(num(c.sections), "Section", "Sections")} from the school's student list, with ${plural(num(c.guardians), "parent's record", "parents' records")}.`;
    }
  }
}

const isOutcome = (value: string | null): value is Outcome => value !== null && (OUTCOMES as readonly string[]).includes(value);
const isAnswer = (value: string | null): value is OwnerAnswer => value !== null && (OWNER_ANSWERS as readonly string[]).includes(value);
const isMark = (value: string | null): value is LibraryMark => value !== null && (LIBRARY_MARKS as readonly string[]).includes(value);

/** Whether a value is one of Rahat's places, where a finding that fits belongs. */
export const isPlanPlace = (value: unknown): value is string => typeof value === "string" && Object.hasOwn(PLACES, value);

/** Rahat's places, each with its plain description, for sorting a gap Rahat already does as one that fits. */
export function placeChoices(): { key: string; label: string }[] {
  return Object.entries(PLACES).map(([key, label]) => ({ key, label: label.charAt(0).toUpperCase() + label.slice(1) }));
}

/** The findings the plan stands on: not struck, from a source kept and not from someone taken off the list. */
export function standingFindings(c: Pick<PlanCase, "people" | "sources" | "findings">): FindingRow[] {
  const people = new Set(c.people.filter((p) => p.removed_at === null).map((p) => p.id));
  const sources = new Set(c.sources.filter((s) => s.removed_at === null && (s.person_id === null || people.has(s.person_id))).map((s) => s.id));
  return c.findings.filter((f) => f.struck_at === null && sources.has(f.source_id));
}

/**
 * The readings the plan takes in: each the team checked against the file, not
 * set aside, of a source the case still stands by, that the page can put in a
 * line for the heads; oldest first, as the case lists them. Applying the plan
 * (lib/adapting/apply.ts) loads the staff and student lists among exactly
 * these and counts the school against them.
 */
export function readingsInPlan(c: Pick<PlanCase, "people" | "sources" | "proposals">): ProposalRead[] {
  const people = new Set(c.people.filter((p) => p.removed_at === null).map((p) => p.id));
  const kept = new Set(c.sources.filter((s) => s.removed_at === null && (s.person_id === null || people.has(s.person_id))).map((s) => s.id));
  return c.proposals.filter(
    (p) =>
      p.checked_at !== null && p.removed_at === null && kept.has(p.source_id) && Object.hasOwn(PROPOSAL_PLACES, p.kind) && headsLine(p.kind, p.body) !== null,
  );
}

/** What makePlan() is given, from the case's rows, the day and the owner's lines on Finance and on who can see what. */
export function planInputFrom(c: PlanCase, madeOn: string, lines: { finance: readonly string[]; access: readonly string[] }): PlanInput {
  const chosen = c.people.filter((p) => p.removed_at === null);
  const people = new Set(chosen.map((p) => p.id));
  const sources = c.sources.filter((s) => s.removed_at === null && (s.person_id === null || people.has(s.person_id)));
  const findings = standingFindings(c);
  const findingIds = new Set(findings.map((f) => f.id));
  return {
    schoolName: c.schoolName,
    madeOn,
    people: chosen.map((p) => ({ id: p.id, role: p.role, ...(p.role_plural ? { plural: p.role_plural } : {}), name: p.full_name })),
    sources: sources.map((s) => ({ id: s.id, personId: s.person_id })),
    findings: findings.map((f) => ({
      id: f.id,
      sourceId: f.source_id,
      sentence: f.sentence,
      outcome: isOutcome(f.outcome) ? f.outcome : null,
      place: f.place,
      gapWhy: f.gap_why,
      ownerAnswer: isAnswer(f.owner_answer) ? f.owner_answer : null,
      libraryMark: isMark(f.library_mark) ? f.library_mark : null,
      sameAs: f.same_as !== null && findingIds.has(f.same_as) ? f.same_as : null,
      forKind: f.for_kind ?? null,
      forCode: f.for_code ?? null,
      procedureName: f.procedure_name ?? null,
      procedureSteps: f.procedure_steps ?? null,
    })),
    contradictions: c.contradictions.map((x) => ({
      id: x.id,
      what: x.what,
      findingIds: c.links.filter((l) => l.contradiction_id === x.id && findingIds.has(l.finding_id)).map((l) => l.finding_id),
      chosenFindingId: x.chosen_finding_id,
    })),
    fromDocuments: readingsInPlan(c).map((p) => ({ place: PROPOSAL_PLACES[p.kind]!, text: headsLine(p.kind, p.body)! })),
    finance: lines.finance,
    access: lines.access,
    ...(c.whoFor ? { whoFor: c.whoFor } : {}),
  };
}

// ─── a saved version ────────────────────────────────────────────────────────

/** What case_plans.body holds: the plan as made, whether it was ready, what kept it from the heads and the names to read. */
export type SavedPlan = Pick<PlanCheck, "plan" | "ready" | "missing" | "namesToCheck">;

/** A version's body as saved. */
export function planBody(check: PlanCheck): SavedPlan {
  return { plan: check.plan, ready: check.ready, missing: check.missing, namesToCheck: check.namesToCheck };
}

const strings = (v: unknown): v is string[] => Array.isArray(v) && v.every((x) => typeof x === "string");
const procedure = (v: unknown): boolean => {
  const p = v as { name?: unknown; steps?: unknown } | null;
  return typeof p === "object" && p !== null && typeof p.name === "string" && strings(p.steps) && p.steps.length > 0;
};
const line = (v: unknown): boolean => {
  const l = v as { text?: unknown; whoSays?: unknown; forWho?: unknown; procedure?: unknown } | null;
  return (
    typeof l === "object" &&
    l !== null &&
    typeof l.text === "string" &&
    (l.whoSays === null || typeof l.whoSays === "string") &&
    (l.forWho === undefined || typeof l.forWho === "string") &&
    (l.procedure === undefined || procedure(l.procedure))
  );
};
const lines = (v: unknown): boolean => Array.isArray(v) && v.every(line);

/** A version's body read back, or null when it is not a plan this page can show. */
export function savedPlan(body: unknown): SavedPlan | null {
  const b = body as Partial<SavedPlan> | null;
  if (typeof b !== "object" || b === null || typeof b.ready !== "boolean" || !strings(b.missing)) return null;
  if (!Array.isArray(b.namesToCheck) || !b.namesToCheck.every((n) => typeof n?.text === "string" && typeof n?.name === "string")) return null;
  const p = b.plan as Partial<WeekTwoPlan> | undefined;
  if (typeof p !== "object" || p === null || typeof p.schoolName !== "string" || typeof p.madeOn !== "string") return null;
  if (!strings(p.finance) || !strings(p.access) || !lines(p.procedures)) return null;
  if (!Array.isArray(p.setUp) || !p.setUp.every((s) => typeof s?.heading === "string" && lines(s?.lines))) return null;
  if (!Array.isArray(p.choices) || !p.choices.every((c) => typeof c?.what === "string" && lines(c?.accounts))) return null;
  if (!Array.isArray(p.notYet) || !p.notYet.every((n) => line(n) && (n.why === null || typeof n.why === "string") && isAnswer(n.answer))) return null;
  return b as SavedPlan;
}

/** A value as text with every object's keys in one order: the database keeps a body's keys in an order of its own. */
function stable(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stable).join(",")}]`;
  if (typeof value === "object" && value !== null) {
    const o = value as Record<string, unknown>;
    return `{${Object.keys(o)
      .sort()
      .map((k) => `${JSON.stringify(k)}:${stable(o[k])}`)
      .join(",")}}`;
  }
  return JSON.stringify(value) ?? "null";
}

/**
 * Whether two versions say the same thing, whatever day each was made and in
 * whatever order the database gave back their keys: the plan, whether it is
 * ready, what keeps it from the heads and the names to read.
 */
export function samePlan(a: SavedPlan, b: SavedPlan): boolean {
  const strip = (x: SavedPlan) => ({ plan: { ...x.plan, madeOn: "" }, ready: x.ready, missing: x.missing, namesToCheck: x.namesToCheck });
  return stable(strip(a)) === stable(strip(b));
}

type PlanRow = {
  id: string;
  version_no: number;
  body: unknown;
  checked_at: string | null;
  go_ahead_at: string | null;
  go_ahead_from: string | null;
  added_at: string;
};

export type VersionView = {
  id: string;
  number: number;
  heading: string;
  saved: SavedPlan | null;
  checked: string | null;
  goAhead: string | null;
  isLatest: boolean;
  /** What the owner may do to it now. */
  canCheck: boolean;
  canTakeBackCheck: boolean;
  canRecordGoAhead: boolean;
  canTakeBackGoAhead: boolean;
  /** Why the go-ahead cannot be recorded on a checked version yet, or null. */
  goAheadHeld: string | null;
};

/** Where a checked version is downloaded as the PDF the school reads (app/api/team/plans/[planId]/pdf). */
export function planPdfHref(caseId: string, planId: string): string {
  return `/api/team/plans/${planId}/pdf?case=${caseId}`;
}

/** The versions, newest first, with what the owner may do to each. Only the newest takes a check or a go-ahead. */
export function versionsView(rows: readonly PlanRow[]): VersionView[] {
  const sorted = [...rows].sort((a, b) => b.version_no - a.version_no);
  const anyGoAhead = rows.some((r) => r.go_ahead_at !== null);
  return sorted.map((r, i) => {
    const saved = savedPlan(r.body);
    const isLatest = i === 0;
    const checked = r.checked_at !== null;
    const openChoices = saved !== null && saved.plan.choices.length > 0;
    return {
      id: r.id,
      number: r.version_no,
      heading: PLAN_COPY.version.heading(r.version_no, saved ? dayWords(saved.plan.madeOn) : dayOf(r.added_at)),
      saved,
      checked: checked ? PLAN_COPY.version.checked(dayOf(r.checked_at!)) : null,
      goAhead: r.go_ahead_at !== null ? PLAN_COPY.version.goAhead(dayOf(r.go_ahead_at), r.go_ahead_from ?? "") : null,
      isLatest,
      canCheck: isLatest && !checked && saved !== null && saved.ready,
      canTakeBackCheck: checked && r.go_ahead_at === null,
      canRecordGoAhead: isLatest && checked && !anyGoAhead && saved !== null && !openChoices,
      canTakeBackGoAhead: r.go_ahead_at !== null,
      goAheadHeld: isLatest && checked && !anyGoAhead && openChoices ? PLAN_COPY.version.openChoices : null,
    };
  });
}

/** A moment as the day in India, in the plan's words: "27 November 2026". */
export function dayOf(at: string): string {
  const moment = new Date(at);
  return Number.isNaN(moment.getTime()) ? at : dayWords(todayInIndia(moment));
}

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

/** "2026-11-24" as "24 November 2026"; anything else as it was given. */
export function dayWords(day: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(day);
  const month = m ? MONTHS[Number(m[2]) - 1] : undefined;
  return m && month ? `${Number(m[3])} ${month} ${m[1]}` : day;
}

// ─── what the plan waits on from the owner ──────────────────────────────────

/**
 * Where the school said two things, as makePlan() reads it: each
 * contradiction's accounts by group, the one the heads chose, and the
 * accounts they turned down in a choice they made, which are never offered
 * again in another (lib/adapting/plan.ts).
 */
function choiceState(c: Pick<PlanCase, "people" | "sources" | "findings" | "contradictions" | "links">) {
  const findings = standingFindings(c);
  const byId = new Map(findings.map((f) => [f.id, f]));
  const lead = groupLeads(findings.map((f) => ({ id: f.id, sameAs: f.same_as !== null && byId.has(f.same_as) ? f.same_as : null })));
  const each = c.contradictions.map((x) => {
    const linked = c.links.filter((l) => l.contradiction_id === x.id && byId.has(l.finding_id)).map((l) => l.finding_id);
    // One account for each group, by the first finding linked to the contradiction that is in it.
    const accounts = new Map<string, string>();
    for (const id of linked) if (!accounts.has(lead(id))) accounts.set(lead(id), id);
    const chosen = x.chosen_finding_id !== null && byId.has(x.chosen_finding_id) ? lead(x.chosen_finding_id) : null;
    return { x, accounts, chosen: accounts.size >= 2 && chosen !== null && accounts.has(chosen) ? chosen : null };
  });
  const turnedDown = new Set(each.flatMap((e) => (e.chosen === null ? [] : [...e.accounts.keys()].filter((r) => r !== e.chosen))));
  return { findings, byId, lead, each, turnedDown };
}

export type GapView = {
  id: string;
  sentence: string;
  why: string | null;
  answer: OwnerAnswer | null;
  /** The team's check of what Rahat already has, with what it found; null while unchecked. */
  library: { mark: LibraryMark; found: string } | null;
};

/**
 * The findings Rahat cannot do yet that speak for their group, for the
 * owner's answer: the plan reads the answer of the finding a group is led
 * by, so only that one is asked, and not one the heads turned down that no
 * open choice offers, which the plan leaves out. Unanswered first, each in
 * the case's order.
 */
export function gapsView(c: Pick<PlanCase, "people" | "sources" | "findings" | "contradictions" | "links">): GapView[] {
  const { findings, lead, each, turnedDown } = choiceState(c);
  const offered = new Set(
    each.filter((e) => e.chosen === null).flatMap((e) => {
      const roots = [...e.accounts.keys()].filter((r) => !turnedDown.has(r));
      return roots.length >= 2 ? roots : [];
    }),
  );
  const leftOut = (id: string) => turnedDown.has(id) && !offered.has(id);
  const gaps = findings
    .filter((f) => f.outcome === "gap" && lead(f.id) === f.id && !leftOut(f.id))
    .map((f) => ({
      id: f.id,
      sentence: f.sentence,
      why: f.gap_why,
      answer: isAnswer(f.owner_answer) ? f.owner_answer : null,
      library: isMark(f.library_mark) && f.library_found !== null ? { mark: f.library_mark, found: f.library_found } : null,
    }));
  return [...gaps.filter((g) => g.answer === null), ...gaps.filter((g) => g.answer !== null)];
}

/** Who a rule is for, as the team's form names it: everyone, "kind:<id>" or "code:<code>". */
export type RuleFor = "everyone" | `kind:${string}` | `code:${string}`;

export type RuleView = { id: string; sentence: string; forWho: RuleFor };

/** A finding's who-it-is-for, as the form names it. */
export const ruleForOf = (f: { for_kind?: string | null; for_code?: string | null }): RuleFor =>
  f.for_kind ? `kind:${f.for_kind}` : f.for_code ? `code:${f.for_code}` : "everyone";

/**
 * The findings that become rulebook lines once the heads agree, for the team
 * to mark who each is for (audit F-045): each finding that fits at one of
 * Rahat's places, or that the team wrote down as how the school does things,
 * that speaks for its group and was not turned down by the heads; the
 * accounts of an open choice too, since either may become the rule. In the
 * case's order.
 */
export function rulesView(c: RuleCase): RuleView[] {
  return ruleFindings(c).map((f) => ({ id: f.id, sentence: f.sentence, forWho: ruleForOf(f) }));
}

type RuleCase = Pick<PlanCase, "people" | "sources" | "findings" | "contradictions" | "links">;

function ruleFindings(c: RuleCase): FindingRow[] {
  const { findings, lead, turnedDown } = choiceState(c);
  return findings
    .filter((f) => lead(f.id) === f.id && !turnedDown.has(f.id))
    .filter((f) => (f.outcome === "fits" && isPlanPlace(f.place)) || f.outcome === "written_down")
    .filter((f) => f.sentence.trim() !== "");
}

/** A rule in the school's own words, with its short name and steps once the team wrote them: a procedure. */
export type ProcedureView = { id: string; sentence: string; name: string | null; steps: string[] };

/**
 * The rules that can be a procedure with steps (Harsh, 28 November 2026): of
 * the rules above, those written down as how the school does things. One that
 * fits a place of Rahat's own is set up there, so it has no steps to follow.
 */
export function proceduresView(c: RuleCase): ProcedureView[] {
  return ruleFindings(c)
    .filter((f) => f.outcome === "written_down")
    .map((f) => {
      const held = stepsHeld(c, f.id)[0];
      return { id: f.id, sentence: f.sentence, name: held?.procedureName ?? null, steps: stepList(held?.procedureSteps ?? "") };
    });
}

/** The findings that hold the steps of the rule this finding speaks for, by id, the plan's own first (lib/adapting/plan.ts); none while it has no steps. */
export function procedureHolders(c: RuleCase, leadId: string): string[] {
  return stepsHeld(c, leadId).map((f) => f.id);
}

function stepsHeld(c: RuleCase, leadId: string) {
  const { findings, lead } = choiceState(c);
  const group = findings.filter((f) => lead(f.id) === leadId);
  return holdersOfSteps(
    leadId,
    group.map((f) => ({ id: f.id, outcome: f.outcome, procedureName: f.procedure_name, procedureSteps: f.procedure_steps })),
  );
}

/** What a rule can be for, for the team's choice: everyone first, then the school's kinds, then the responsibilities, each by name. */
export function ruleForChoices(whoFor: WhoFor | undefined): { value: RuleFor; label: string }[] {
  return [
    { value: "everyone", label: PLAN_COPY.rules.everyone },
    ...(whoFor?.kinds ?? []).map((k) => ({ value: `kind:${k.id}` as RuleFor, label: k.name })),
    ...(whoFor?.responsibilities ?? []).map((r) => ({ value: `code:${r.code}` as RuleFor, label: r.name })),
  ];
}

export type ChoiceView = {
  id: string;
  what: string;
  /** One account for each thing the school said, by the finding linked to the contradiction that speaks for it. */
  accounts: { findingId: string; sentence: string; chosen: boolean }[];
  chosenOn: string | null;
};

/**
 * Where the school said two things, as the plan puts it to the heads: each
 * choice they made, and each still open with at least two accounts once
 * those they turned down in another choice are left out.
 */
export function choicesView(c: Pick<PlanCase, "people" | "sources" | "findings" | "contradictions" | "links">): ChoiceView[] {
  const { byId, each, turnedDown } = choiceState(c);
  const out: ChoiceView[] = [];
  for (const { x, accounts, chosen } of each) {
    const roots = [...accounts.keys()].filter((r) => chosen !== null || !turnedDown.has(r));
    if (roots.length < 2) continue;
    out.push({
      id: x.id,
      what: x.what,
      accounts: roots.map((r) => ({ findingId: accounts.get(r)!, sentence: byId.get(r)!.sentence, chosen: chosen === r })),
      chosenOn: chosen !== null && x.chosen_at ? dayOf(x.chosen_at) : null,
    });
  }
  return out;
}

/** The plan the case makes today with the owner's lines, as the page and the action that saves a version both make it. */
export function planNow(c: PlanCase, madeOn: string, lines: { finance: readonly string[]; access: readonly string[] }): PlanCheck {
  return makePlan(planInputFrom(c, madeOn, lines));
}
