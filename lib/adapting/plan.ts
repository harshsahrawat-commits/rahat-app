/**
 * The week-two plan for a school's heads (docs/adapting-plan.md, section 5.5):
 * at the start of week two the case's findings become one document the heads
 * can read in ten minutes, saying what Rahat will set up, how this school does
 * things, where the school said two things for the heads to choose, and what
 * Rahat does not do yet with the owner's answer on each. This is the core of
 * the plan's A11 with no screen and no database, built ahead of the database
 * slot like N1 to N7: A11 reads the case, shows the owner the plan and what is
 * still missing, keeps each version (case_plans.body) and records the heads'
 * go-ahead.
 *
 * Plain code, no model: a plan is made from the findings the nightly run and
 * the Rahat team have sorted, and the same case always makes the same plan.
 *
 * It never says who said what (decision 8). A finding names who backs it only
 * by a role at least three of the chosen people hold, with a count, by N1's
 * rule (attribution.ts); otherwise it carries no source. Names inside a line
 * are often set-up ("Mrs Kapoor leads the Science department"), but a
 * finding's line that holds a chosen person's name is listed for the owner to
 * read before the heads do, in case a finding was written as who said it.
 *
 * Finance (decision 19): the plan is not ready for the heads until it names at
 * least one person in Finance who can sign in.
 *
 * Pure: no Supabase, no React.
 */

import { keptSteps, sameSkillName, SKILL_MAX_STEPS, SKILL_STEP_MAX, stepList } from "@/lib/agent/skills";
import { rolesToShow, whoSays, type GroupMember } from "./attribution";
import { namesPerson, PLACES, type Outcome } from "./night";
import type { WhoFor } from "./who-for";

export { whoForOf, type WhoFor } from "./who-for";

/** One of the people the owner chose, by the case's id, with their role (and its plural where given) and name. */
export type PlanPerson = GroupMember & { name: string };

/** A source of the case, for who said it: the person, or null for a document or the owner's own observation. */
export type PlanSource = { id: string; personId: string | null };

/** The owner's answers on a gap (section 6): a module for this school, a part of Rahat for every school, or not planned. */
export const OWNER_ANSWERS = ["build_for_this_school", "build_for_every_school", "not_planned"] as const;
export type OwnerAnswer = (typeof OWNER_ANSWERS)[number];

/**
 * What the Rahat team found Rahat already has, checked before a gap goes to
 * the owner (A17): already built (so it is not a gap: sort it again as one
 * that fits), partly built, or new.
 */
export const LIBRARY_MARKS = ["built", "partly_built", "new"] as const;
export type LibraryMark = (typeof LIBRARY_MARKS)[number];

/** One finding the case holds, with its current sentence; struck findings are left out by the caller. */
export type PlanFinding = {
  id: string;
  sourceId: string;
  sentence: string;
  outcome: Outcome | null;
  place: string | null;
  gapWhy: string | null;
  ownerAnswer: OwnerAnswer | null;
  /** For a gap: the team's check of what Rahat already has, or null while unchecked. */
  libraryMark: LibraryMark | null;
  sameAs: string | null;
  /**
   * Who the rulebook line made from this finding is for, as the Rahat team
   * marked it (audit F-045): one kind of staff account of the school by its
   * id, or the holders of one responsibility by its code; neither (or left
   * out) is everyone on staff.
   */
  forKind?: string | null;
  forCode?: string | null;
  /** For a rule that is written down and is a procedure: its name and its steps, one a line, as the Rahat team typed them; both or neither. */
  procedureName?: string | null;
  procedureSteps?: string | null;
};

/** One contradiction the case holds, with the finding the heads chose once they have. */
export type PlanContradiction = { id: string; what: string; findingIds: readonly string[]; chosenFindingId: string | null };

export type PlanInput = {
  schoolName: string;
  /** "YYYY-MM-DD". */
  madeOn: string;
  people: readonly PlanPerson[];
  sources: readonly PlanSource[];
  findings: readonly PlanFinding[];
  contradictions: readonly PlanContradiction[];
  /**
   * What Rahat will set up from the documents the Rahat team checked (a staff
   * list, a timetable, a calendar), one plain line apiece under the place it
   * fills: "84 staff from the staff list of 12 November".
   */
  fromDocuments: readonly { place: string; text: string }[];
  /** The people who will be in Finance and can sign in, by name, as the Rahat team set them up (decision 19). */
  finance: readonly string[];
  /** Each change to who can see what, one plain line apiece: "Mr Verma in Accounts will be able to see every employee's payslip". */
  access: readonly string[];
  /** The names of who a rulebook line can be for; a line for someone not in it keeps the plan from the heads. */
  whoFor?: WhoFor;
};

/** A procedure of the school: its short name ("Late bus") and its steps in words, in order. */
export type Procedure = { name: string; steps: string[] };

/**
 * One line of the plan, and the words that say who backs it by role ("Three
 * Class teachers say"), or null when it carries no source. A line that goes
 * into the rulebook for one kind of staff or one responsibility names it
 * ("Office"); a line for everyone has no forWho at all, so a version saved
 * before lines named who they are for reads the same. In the same way only a
 * procedure whose steps were given has a `procedure`.
 */
export type PlanLine = { text: string; whoSays: string | null; forWho?: string; procedure?: Procedure };

/**
 * One line of the school's rulebook as applying writes it: where it belongs,
 * its words, who it is for (both null: everyone) and, for a procedure, the
 * name and steps it becomes a school skill with.
 */
export type RuleLine = { place: string; words: string; forKind: string | null; forCode: string | null; procedure?: Procedure };

export type WeekTwoPlan = {
  schoolName: string;
  madeOn: string;
  /** What Rahat will set up, under a short heading for each place in Rahat, in the order of Rahat's places, the settings last. */
  setUp: { heading: string; lines: PlanLine[] }[];
  finance: string[];
  access: string[];
  /** How this school does things: the rules and procedures Rahat has written down. */
  procedures: PlanLine[];
  /** Where the school said two things, for the heads to choose. */
  choices: { what: string; accounts: PlanLine[] }[];
  /** What Rahat does not do yet: what it would need, and the owner's answer. */
  notYet: (PlanLine & { why: string | null; answer: OwnerAnswer })[];
};

/** A plan, whether it may go to the heads, and what the owner should look at first. */
export type PlanCheck = {
  plan: WeekTwoPlan;
  /** True when nothing is missing: every finding sorted and placed, every gap answered, someone in Finance. */
  ready: boolean;
  /** What stops the plan going to the heads, in plain words for the owner. */
  missing: string[];
  /** Lines made from findings that hold a chosen person's name, for the owner to read before the heads do. */
  namesToCheck: { text: string; name: string }[];
  /**
   * The lines made from findings that the heads' go-ahead makes the school's
   * rulebook (section 6), each with where in Rahat it belongs: what Rahat
   * will set up (by the finding's place) and how this school does things
   * ("procedure"), with no word of who backs it. Not what Rahat does not do
   * yet, not a choice still open, not a document's line. Not part of a saved
   * version: applying makes it again from the case (lib/adapting/apply.ts).
   */
  rulebook: RuleLine[];
};

/** The heading each place in Rahat has in the plan, in words for the heads; every setting goes under SETTINGS. */
export const HEADINGS: Readonly<Record<string, string>> = {
  session: "The academic session",
  calendar: "The calendar",
  classes: "Classes and Sections",
  subjects: "Subjects",
  staff: "Staff",
  responsibilities: "Responsibilities",
  departments: "Departments",
  teaching: "Who teaches what",
  timetable: "The timetable",
  leave: "Staff leave",
  attendance_rules: "Attendance rules",
  report_card: "The report card",
  documents: "The letterhead and the school's documents",
  salary_sheet: "The salary sheet",
  welcome_guide: "The welcome guide for new families",
};
export const SETTINGS = "Settings";

const tidy = (text: string) => text.replace(/\s+/g, " ").trim();
const isPlace = (place: string | null): place is string => place !== null && Object.hasOwn(PLACES, place);
const headingOf = (place: string) => HEADINGS[place] ?? SETTINGS;

/**
 * Each finding's group, as the plan reads it: "same as" is followed within
 * the case to the finding that says it first, which speaks for the group.
 * Links that go round in a loop make one group, led by the finding of the
 * loop the case lists first. The answer gives the lead for any finding's id;
 * an id the case does not hold leads itself. The plan's screen uses it to ask
 * the owner only about the findings that speak for a group.
 */
export function groupLeads(findings: readonly Pick<PlanFinding, "id" | "sameAs">[]): (id: string) => string {
  const findingById = new Map(findings.map((f) => [f.id, f]));
  const order = new Map(findings.map((f, i) => [f.id, i]));
  return (id: string): string => {
    const path: string[] = [];
    let at = id;
    while (!path.includes(at)) {
      path.push(at);
      const next = findingById.get(at)?.sameAs;
      if (!next || !findingById.has(next)) return at;
      at = next;
    }
    const loop = path.slice(path.indexOf(at));
    return loop.reduce((a, b) => (order.get(b)! < order.get(a)! ? b : a));
  };
}

/**
 * The findings of one group that hold a procedure's name and steps: the one
 * that speaks for the group first, then the case's order. The plan takes the
 * first. The team may have written the steps before Rahat found that another
 * interview says the same, and that other finding now speaks for the group;
 * the steps are the rule's all the same, once they are for the same people
 * and the group holds one set of them: until then the plan waits
 * (makePlan). The plan's screen changes them where they are held.
 */
export function holdersOfSteps<F extends Pick<PlanFinding, "id" | "procedureName" | "procedureSteps"> & { outcome: string | null }>(leadId: string, group: readonly F[]): F[] {
  const holds = group.filter((f) => f.outcome === "written_down" && tidy(f.procedureName ?? "") !== "" && stepList(f.procedureSteps ?? "").length > 0);
  return [...holds.filter((f) => f.id === leadId), ...holds.filter((f) => f.id !== leadId)];
}

/** The plan from the case, never throwing; what is missing comes back beside it. */
export function makePlan(input: PlanInput): PlanCheck {
  const findingById = new Map(input.findings.map((f) => [f.id, f]));
  const personOf = new Map(input.sources.map((s) => [s.id, s.personId]));

  const rootOf = groupLeads(input.findings);
  const groups = new Map<string, PlanFinding[]>();
  for (const f of input.findings) {
    const root = rootOf(f.id);
    groups.set(root, [...(groups.get(root) ?? []), f]);
  }
  // A group speaks through its first finding, and is backed by everyone whose answer or note is in it.
  const lineOf = (root: string): PlanLine => {
    const lead = findingById.get(root)!;
    const backers = (groups.get(root) ?? []).flatMap((m) => {
      const person = personOf.get(m.sourceId);
      return person ? [person] : [];
    });
    return { text: tidy(lead.sentence), whoSays: whoSays(rolesToShow(input.people, backers)) };
  };

  // Findings the heads are to choose between stay out of the other sections; once chosen, only the chosen one goes in.
  // Each contradiction's accounts, by group: findings that now say the same thing are no longer two things to choose
  // between. A choice counts only when it is one of the contradiction's own accounts; any other is no choice, and the
  // heads still choose.
  const contradictions = input.contradictions.map((c) => {
    const roots = [...new Set(c.findingIds.filter((id) => findingById.has(id)).map(rootOf))];
    const chosen = c.chosenFindingId !== null && findingById.has(c.chosenFindingId) ? rootOf(c.chosenFindingId) : null;
    return { what: c.what, roots, chosen: roots.length >= 2 && chosen !== null && roots.includes(chosen) ? chosen : null };
  });
  // An account the heads turned down in a choice they made is never offered to them again in another.
  const turnedDown = new Set(contradictions.flatMap((c) => (c.chosen === null ? [] : c.roots.filter((r) => r !== c.chosen))));
  const held = new Set<string>();
  const choices: WeekTwoPlan["choices"] = [];
  const offered = new Set<string>();
  let clashes = 0;
  for (const c of contradictions) {
    if (c.roots.length < 2) continue;
    if (c.chosen !== null) {
      for (const r of c.roots) if (r !== c.chosen) held.add(r);
      // The heads chose here what they turned down in another choice: the owner sorts it out with them, not code.
      if (turnedDown.has(c.chosen)) clashes += 1;
      continue;
    }
    // Once the accounts they turned down are left out, fewer than two is no choice: what is left goes in its part.
    const roots = c.roots.filter((r) => !turnedDown.has(r));
    if (roots.length < 2) continue;
    for (const r of roots) {
      held.add(r);
      offered.add(r);
    }
    choices.push({ what: tidy(c.what), accounts: roots.map(lineOf) });
  }

  const setUpByPlace = new Map<string, PlanLine[]>();
  const addSetUp = (place: string, line: PlanLine) => setUpByPlace.set(place, [...(setUpByPlace.get(place) ?? []), line]);
  // The documents' lines come first under their place, and name people by design, as set-up.
  const documentLines = new Set<PlanLine>();
  let unknownPlaces = 0;
  for (const d of input.fromDocuments) {
    const text = tidy(d.text);
    if (text === "") continue;
    if (!isPlace(d.place)) {
      unknownPlaces += 1;
      continue;
    }
    const line = { text, whoSays: null };
    documentLines.add(line);
    addSetUp(d.place, line);
  }

  const procedures: PlanLine[] = [];
  const rules: RuleLine[] = [];
  // Who a rule is for, by the group's lead: everyone, or a kind or a responsibility named in the school's list.
  const kindNames = new Map((input.whoFor?.kinds ?? []).map((k) => [k.id, tidy(k.name)]));
  const codeNames = new Map((input.whoFor?.responsibilities ?? []).map((r) => [r.code, tidy(r.name)]));
  const nobodyFor: string[] = [];
  const forOf = (lead: PlanFinding): { forKind: string | null; forCode: string | null; name: string | null } => {
    const forKind = lead.forKind ?? null;
    const forCode = forKind === null ? (lead.forCode ?? null) : null;
    const name = forKind !== null ? (kindNames.get(forKind) ?? null) : forCode !== null ? (codeNames.get(forCode) ?? null) : null;
    if ((forKind !== null || forCode !== null) && !name) nobodyFor.push(tidy(lead.sentence));
    return { forKind, forCode, name: name || null };
  };
  // A procedure is a rule written down whose name and steps the team gave.
  const procedureOf = (lead: PlanFinding): Procedure | null => {
    if (lead.outcome !== "written_down") return null;
    const holder = holdersOfSteps(lead.id, groups.get(lead.id) ?? [])[0];
    return holder ? { name: tidy(holder.procedureName ?? ""), steps: stepList(holder.procedureSteps ?? "") } : null;
  };
  // What the team settles before a group's steps can be its rule's: two sets of them, steps written for other people
  // than the rule is for, steps on a rule that is sorted as something else, or more than a school skill holds.
  const unsettled: string[] = [];
  const checkSteps = (lead: PlanFinding) => {
    const holders = holdersOfSteps(lead.id, groups.get(lead.id) ?? []);
    const first = holders[0];
    if (!first) return;
    const words = tidy(lead.sentence);
    const name = tidy(first.procedureName ?? "");
    const steps = (f: PlanFinding) => stepList(f.procedureSteps ?? "").join("\n");
    const people = (f: PlanFinding) => JSON.stringify([f.forKind ?? null, f.forKind ? null : (f.forCode ?? null)]);
    const other = holders.find((h) => !sameSkillName(h.procedureName ?? "", name) || steps(h) !== steps(first));
    if (lead.outcome !== "written_down") {
      unsettled.push(`"${name}" has steps, but the finding that speaks for it is not sorted as written down: "${words}"`);
    } else if (other) {
      // The team's page shows one set only, so the line gives the other in full before saving replaces it.
      unsettled.push(
        `Two sets of steps stand for one rule: "${words}" The plan shows "${name}". The other is "${tidy(other.procedureName ?? "")}": ${stepList(other.procedureSteps ?? "").join("; ")}. Open the steps and save the set you want: it takes the place of both.`,
      );
    } else if (!holders.some((h) => people(h) === people(lead))) {
      unsettled.push(`The steps of "${name}" were written for other people than its rule is for: "${words}" Say who the rule is for, or, if the steps are right for them, open the steps and save them.`);
    }
    if (keptSteps(first.procedureSteps ?? "") === null) {
      unsettled.push(`"${name}" is too long for a school skill: keep it to ${SKILL_MAX_STEPS} steps, each of at most ${SKILL_STEP_MAX} characters.`);
    }
  };
  const ruleLineOf = (root: string): PlanLine => {
    const lead = findingById.get(root)!;
    const { name } = forOf(lead);
    const procedure = procedureOf(lead);
    return { ...lineOf(root), ...(name === null ? {} : { forWho: name }), ...(procedure ? { procedure } : {}) };
  };
  // A sentence of nothing but spaces makes no rule.
  const rule = (place: string, lead: PlanFinding) => {
    const words = tidy(lead.sentence);
    const { forKind, forCode } = forOf(lead);
    const procedure = procedureOf(lead);
    if (words !== "") rules.push({ place, words, forKind, forCode, ...(procedure ? { procedure } : {}) });
  };
  const notYet: WeekTwoPlan["notYet"] = [];
  const findingLines: string[] = [];
  let unsorted = 0;
  let unplaced = 0;
  const unanswered: string[] = [];
  const unchecked: string[] = [];
  const alreadyBuilt: string[] = [];
  // A gap waits for the team's check of what Rahat already has; one Rahat already does is no gap at all.
  const gapWaits = (lead: PlanFinding): boolean => {
    if (lead.libraryMark === null) unchecked.push(tidy(lead.sentence));
    else if (lead.libraryMark === "built") alreadyBuilt.push(tidy(lead.sentence));
    else if (lead.ownerAnswer === null) unanswered.push(tidy(lead.sentence));
    else return false;
    return true;
  };
  for (const root of groups.keys()) {
    const lead = findingById.get(root)!;
    if (lead.outcome !== null && (!held.has(root) || offered.has(root))) checkSteps(lead);
    // An account the heads may choose is held out of its part, but held to the same checks: they must not pick
    // one Rahat has not sorted, has no place for, or may never do without the owner's answer.
    if (held.has(root)) {
      if (!offered.has(root)) continue;
      if (lead.outcome === null) unsorted += 1;
      else if (lead.outcome === "fits" && !isPlace(lead.place)) unplaced += 1;
      else if (lead.outcome === "gap") gapWaits(lead);
      continue;
    }
    if (lead.outcome === null) unsorted += 1;
    else if (lead.outcome === "fits") {
      if (!isPlace(lead.place)) unplaced += 1;
      else {
        addSetUp(lead.place, ruleLineOf(root));
        rule(lead.place, lead);
      }
    } else if (lead.outcome === "written_down") {
      procedures.push(ruleLineOf(root));
      rule("procedure", lead);
    }
    else if (gapWaits(lead) || lead.ownerAnswer === null) continue;
    else {
      const why = lead.gapWhy === null ? null : tidy(lead.gapWhy) || null;
      notYet.push({ ...lineOf(root), why, answer: lead.ownerAnswer });
      if (why !== null) findingLines.push(why);
    }
  }

  const missing: string[] = [];
  if (clashes > 0) {
    missing.push(
      clashes === 1
        ? "One choice the heads made picks what they turned down in another choice: ask them which stands."
        : `${clashes} choices the heads made pick what they turned down in another choice: ask them which stands.`,
    );
  }
  if (unsorted > 0) missing.push(unsorted === 1 ? "One finding is not sorted yet." : `${unsorted} findings are not sorted yet.`);
  if (unplaced > 0) missing.push(unplaced === 1 ? "One finding that fits has no place in Rahat yet." : `${unplaced} findings that fit have no place in Rahat yet.`);
  if (unknownPlaces > 0) {
    missing.push(unknownPlaces === 1 ? "One line from the documents has no place in Rahat." : `${unknownPlaces} lines from the documents have no place in Rahat.`);
  }
  for (const s of unchecked) missing.push(`Check what Rahat already has before calling this something Rahat does not do: "${s}"`);
  for (const s of alreadyBuilt) missing.push(`Rahat already does this, so sort it again as something that fits: "${s}"`);
  for (const s of unanswered) missing.push(`Your answer is needed on something Rahat does not do yet: "${s}"`);
  // forOf() is asked twice for each rule line (its line and its rule): each sentence is named once.
  for (const s of [...new Set(nobodyFor)]) missing.push(`A rule is for a kind of staff or a responsibility the school does not have: "${s}"`);
  missing.push(...unsettled);
  // Each becomes a school skill staff ask for by its name, so no two can share one.
  const given = procedures.flatMap((l) => (l.procedure ? [l.procedure.name] : []));
  for (const name of given.filter((n, i) => given.findIndex((g) => sameSkillName(g, n)) < i)) missing.push(`Two procedures are called "${name}": give one of them another name.`);
  // One rule for the same people is one line of the rulebook, and a line holds one skill.
  const written = rules.filter((r) => r.procedure).map((r) => ({ words: r.words, of: JSON.stringify([r.words, r.forKind, r.forCode]) }));
  for (const r of written.filter((r, i) => written.findIndex((x) => x.of === r.of) < i)) missing.push(`Two procedures are written for one rule, "${r.words}": keep the steps under one of them.`);
  const finance = input.finance.map(tidy).filter((n) => n !== "");
  if (finance.length === 0) missing.push("Nobody in Finance who can sign in is named yet: ask who handles salaries and fees.");

  const byHeading = new Map<string, PlanLine[]>();
  for (const place of Object.keys(PLACES)) {
    const lines = setUpByPlace.get(place);
    if (lines) byHeading.set(headingOf(place), [...(byHeading.get(headingOf(place)) ?? []), ...lines]);
  }
  const setUp = [...byHeading]
    .sort(([a], [b]) => Number(a === SETTINGS) - Number(b === SETTINGS))
    .map(([heading, lines]) => ({ heading, lines }));
  const plan: WeekTwoPlan = {
    schoolName: tidy(input.schoolName),
    madeOn: input.madeOn,
    setUp,
    finance,
    access: input.access.map(tidy).filter((l) => l !== ""),
    procedures,
    choices,
    notYet,
  };

  // Every line made from a finding, for names of the chosen. Finance, who can see what and the
  // documents' lines name people by design.
  findingLines.push(
    ...setUp.flatMap((s) => s.lines.filter((l) => !documentLines.has(l)).map((l) => l.text)),
    ...procedures.flatMap((l) => [l.text, ...(l.procedure ? [l.procedure.name, ...l.procedure.steps] : [])]),
    ...choices.flatMap((c) => [c.what, ...c.accounts.map((l) => l.text)]),
    ...notYet.map((l) => l.text),
  );
  const namesToCheck: PlanCheck["namesToCheck"] = [];
  for (const text of findingLines) {
    for (const p of input.people) {
      if (namesPerson(text, p.name)) namesToCheck.push({ text, name: tidy(p.name) });
    }
  }

  // The rulebook in the plan's own order: Rahat's places in turn (the settings with them), then the procedures.
  const placeOrder = new Map(Object.keys(PLACES).map((place, i) => [place, i]));
  const rank = (place: string) => (place === "procedure" ? Number.MAX_SAFE_INTEGER : (placeOrder.get(place) ?? Number.MAX_SAFE_INTEGER - 1));
  const rulebook = rules.map((r, i) => ({ r, i })).sort((a, b) => rank(a.r.place) - rank(b.r.place) || a.i - b.i).map(({ r }) => r);

  return { plan, ready: missing.length === 0, missing, namesToCheck, rulebook };
}

export const ANSWER_WORDS: Record<OwnerAnswer, string> = {
  build_for_this_school: "Rahat is building this for your school.",
  build_for_every_school: "Rahat is building this for every school.",
  not_planned: "This is not planned.",
};

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

/** "2026-11-24" as "24 November 2026"; anything else as it was given. */
export function dateWords(day: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(day);
  const month = m ? MONTHS[Number(m[2]) - 1] : undefined;
  return m && month && Number(m[3]) >= 1 && Number(m[3]) <= 31 ? `${Number(m[3])} ${month} ${m[1]}` : day;
}

/** A line as a sentence, ending in a full stop unless it already ends a sentence. */
export const sentence = (text: string) => (/[.!?]["')]?$/.test(text) ? text : `${text}.`);

/**
 * A line with who backs it, as section 5.5 writes it: "The leave form is not
 * used (three Class teachers say so)."; and, for a rule only for some of the
 * staff, who it is for: "Fees are collected in the first week. For: Office."
 */
export function withSource(line: PlanLine): string {
  const forWho = line.forWho ? ` For: ${sentence(line.forWho)}` : "";
  if (line.whoSays === null) return `${sentence(line.text)}${forWho}`;
  const who = line.whoSays.charAt(0).toLowerCase() + line.whoSays.slice(1);
  return `${sentence(`${line.text.replace(/\.$/, "")} (${who} so)`)}${forWho}`;
}

/** How this school does things, as the document lays it out: the rules that are one line, then each procedure with its steps. */
export function splitProcedures(procedures: readonly PlanLine[]): { rules: PlanLine[]; drawn: (PlanLine & { procedure: Procedure })[] } {
  const drawn = (l: PlanLine): l is PlanLine & { procedure: Procedure } => l.procedure !== undefined;
  return { rules: procedures.filter((l) => !drawn(l)), drawn: procedures.filter(drawn) };
}

/**
 * The plan as the document the heads read, in Markdown: what Rahat will set
 * up (with who handles finance and who will be able to see what), how this
 * school does things, where the school said two things, and what Rahat does
 * not do yet. A part with nothing in it is left out, except who handles
 * finance, which the plan never goes without (decision 19). The page and the
 * PDF draw a procedure's flow diagram beside the steps written here.
 */
export function planText(plan: WeekTwoPlan): string {
  const out: string[] = [`# The plan for ${plan.schoolName}`, "", `Made on ${dateWords(plan.madeOn)}.`, "", "## What Rahat will set up"];
  for (const part of plan.setUp) out.push("", `### ${part.heading}`, "", ...part.lines.map((l) => `- ${withSource(l)}`));
  out.push("", "### Who handles finance", "", ...(plan.finance.length > 0 ? plan.finance.map((n) => `- ${n}`) : ["- Nobody yet."]));
  if (plan.access.length > 0) out.push("", "### Who will be able to see what", "", ...plan.access.map((l) => `- ${sentence(l)}`));
  if (plan.procedures.length > 0) {
    const { rules, drawn } = splitProcedures(plan.procedures);
    out.push("", "## How this school does things");
    if (rules.length > 0) out.push("", ...rules.map((l) => `- ${withSource(l)}`));
    for (const l of drawn) out.push("", `### ${l.procedure.name}`, "", withSource(l), "", ...l.procedure.steps.map((s, i) => `${i + 1}. ${s}`));
  }
  if (plan.choices.length > 0) {
    out.push("", "## Where the school said two things", "", "For each, please choose the one Rahat should follow.");
    for (const c of plan.choices) out.push("", `### ${c.what}`, "", ...c.accounts.map((l) => `- ${withSource(l)}`));
  }
  if (plan.notYet.length > 0) {
    out.push("", "## What Rahat does not do yet", "");
    for (const l of plan.notYet) {
      const parts = [withSource(l), l.why === null ? null : `Rahat would need: ${sentence(l.why)}`, ANSWER_WORDS[l.answer]];
      out.push(`- ${parts.filter((p) => p !== null).join(" ")}`);
    }
  }
  return `${out.join("\n")}\n`;
}
