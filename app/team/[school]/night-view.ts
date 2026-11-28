/**
 * Last night's reading of a school's case file, as the Rahat team sees it in
 * the morning (docs/adapting-plan.md, section 5.3; capability 6, A6 part 2):
 * where the latest night stands, and from the latest night saved into the
 * case, the owner's brief, what Rahat's sorting was unsure of, the questions
 * it would ask this morning and the contradictions it found, with a line on
 * how the case's findings are sorted. Pure, so it is tested without
 * rendering the page (vitest here cannot load a .tsx file).
 *
 * The owner sees each morning's questions before any goes; approving and
 * sending them is the morning's questions' own (MorningQuestions.tsx,
 * emails-view.ts, A9). The case
 * file is the Rahat team's alone (the owner's decisions 8 and 18): these words
 * are never shown to anyone at a school, and the brief may name people.
 */

import { dayInIndia } from "../team-view";

/** One night of the case as case_night_status() returns it. */
export type NightStatus = { id: string; night_on: string; state: string; reason: string | null; night_id: string | null };
type NightRow = { id: string; night_on: string; brief: unknown };
type PersonRow = { id: string; full_name: string; role: string; stopped_at: string | null };
type SourceRow = { id: string; person_id: string | null; removed_at: string | null };
type QuestionRow = { id: string; person_id: string; body: string; why: string | null; unsure: string | null; via: string; night_id: string | null; approved_at: string | null; sent_at: string | null; withdrawn_at: string | null; answered_by_source_id: string | null };
type FindingRow = { id: string; source_id: string; sentence: string; outcome: string | null; struck_at: string | null };
type ContradictionRow = { id: string; what: string; night_id: string | null; chosen_at: string | null };
type LinkRow = { contradiction_id: string; finding_id: string };

export const NIGHT_COPY = {
  title: "Last night",
  lead: "Each night from 8 PM, Rahat reads what came into the case that day beside everything it already holds: it sorts what it learned, lists where the school says two things, and writes the questions it would ask next. Nothing is sent to anyone.",
  none: "Rahat has not read this case at night yet. It does so on the first evening after something comes in.",
  reading: (day: string) => `Rahat is reading what came in for the night of ${day}.`,
  failed: (day: string, why: string) => `The reading for the night of ${day} did not finish: ${why}`,
  why: {
    no_key: "Rahat's reader is not switched on here.",
    too_big: "the case is too long to read in one night.",
    refused: "the reading was refused.",
    too_long: "the answer ran too long.",
    failed: "the reading failed.",
    not_saved: "what came back could not be kept in the case.",
    no_answer: "no answer came back after two tries.",
    out_of_time: "it was still not read by the morning.",
  } as Record<string, string>,
  otherWhy: "something went wrong.",
  heading: (day: string) => `What Rahat learned on the night of ${day}`,
  brief: {
    learned: "What Rahat learned",
    contradicted: "Where the school says two things",
    stillOpen: "Still open",
    cannotDo: "What Rahat cannot do yet",
  },
  nothing: "Nothing.",
  toLookAt: "To look at",
  questions: "Questions for this morning",
  questionsLead: "What Rahat would ask next. Nothing goes until you approve it and send it.",
  noQuestions: "No questions this morning.",
  to: (name: string, role: string, inPerson: boolean) => `To ${name}, ${role}, ${inPerson ? "in person" : "by email"}`,
  whyAsk: (why: string) => `Why: ${why}`,
  lookClosely: (unsure: string) => `Look closely: ${unsure}`,
  contradictions: "Contradictions still open",
  noContradictions: "None open.",
  sorted: (total: number, fits: number, written: number, gaps: number, unsorted: number) =>
    total === 0
      ? "The case holds no findings yet."
      : `Of the case's ${total} ${total === 1 ? "finding" : "findings"}: ${fits} ${fits === 1 ? "fits" : "fit"} Rahat, ${written} ${written === 1 ? "is" : "are"} written down, ${gaps} ${gaps === 1 ? "is a gap" : "are gaps"}, and ${unsorted} not sorted yet.`,
};

export type NightQuestionView = {
  id: string;
  personId: string;
  to: string;
  text: string;
  why: string | null;
  unsure: string | null;
  /** Asked by email, so approved here and sent from here (A9); in person, the owner asks it on a visit. */
  byEmail: boolean;
  approved: boolean;
};

export type NightView = {
  /** Where the latest night stands, when it is not the night shown below; null when it is. */
  status: string | null;
  /** The latest night saved into the case, or null before the first. */
  saved: {
    heading: string;
    brief: { title: string; lines: string[] }[];
    toLookAt: string[];
    questions: NightQuestionView[];
    contradictions: { about: string; findings: string[] }[];
  } | null;
  /** How the case's standing findings are sorted: those the night reads, so none it can never sort. */
  sorted: string;
};

const day = (nightOn: string) => dayInIndia(`${nightOn}T12:00:00Z`);

const strings = (value: unknown): string[] => (Array.isArray(value) ? value.filter((v): v is string => typeof v === "string" && v.trim() !== "") : []);

export function nightView(input: {
  status: NightStatus[];
  nights: NightRow[];
  /** The case's people not removed. */
  people: PersonRow[];
  sources: SourceRow[];
  questions: QuestionRow[];
  findings: FindingRow[];
  contradictions: ContradictionRow[];
  links: LinkRow[];
}): NightView {
  const latest = [...input.status].sort((a, b) => b.night_on.localeCompare(a.night_on))[0];
  const night = [...input.nights].sort((a, b) => b.night_on.localeCompare(a.night_on))[0];
  // As the night reads the case: a finding not struck, from a source not removed, and not what a removed person said.
  const people = new Map(input.people.map((p) => [p.id, p]));
  const readable = new Set(input.sources.filter((s) => s.removed_at === null && (s.person_id === null || people.has(s.person_id))).map((s) => s.id));
  const standing = input.findings.filter((f) => f.struck_at === null && readable.has(f.source_id));
  const sentence = new Map(standing.map((f) => [f.id, f.sentence]));

  let status: string | null = null;
  if (latest === undefined) status = night === undefined ? NIGHT_COPY.none : null;
  else if (latest.state === "sent" || latest.state === "to_ask") status = NIGHT_COPY.reading(day(latest.night_on));
  else if (latest.state === "failed") status = NIGHT_COPY.failed(day(latest.night_on), NIGHT_COPY.why[latest.reason ?? ""] ?? NIGHT_COPY.otherWhy);

  let saved: NightView["saved"] = null;
  if (night !== undefined) {
    const brief = (night.brief ?? {}) as Record<string, unknown>;
    const toLookAt = (Array.isArray(brief.toLookAt) ? brief.toLookAt : [])
      .map((item) => item as { findingId?: unknown; unsure?: unknown })
      .filter((item) => typeof item.findingId === "string" && typeof item.unsure === "string" && sentence.has(item.findingId))
      .map((item) => `${sentence.get(item.findingId as string)} ${item.unsure as string}`);
    // Every question still to ask, whichever night wrote it: the night counts the waiting ones towards
    // each person's limit and the morning's, and writes none of them again (lib/adapting/night.ts).
    const questions = input.questions
      // Never to someone removed or who has said stop since.
      .filter((q) => q.sent_at === null && q.withdrawn_at === null && q.answered_by_source_id === null && people.get(q.person_id)?.stopped_at === null)
      .map((q) => {
        const person = people.get(q.person_id)!;
        return { id: q.id, personId: q.person_id, to: NIGHT_COPY.to(person.full_name, person.role, q.via === "in_person"), text: q.body, why: q.why, unsure: q.unsure, byEmail: q.via === "email", approved: q.approved_at !== null };
      });
    // Every contradiction nobody has chosen between yet, whichever night listed it: no later night lists
    // it again. One left with fewer than two findings standing (the rest struck since) sets nothing against anything.
    const contradictions = input.contradictions
      .filter((c) => c.chosen_at === null)
      .map((c) => ({
        about: c.what,
        findings: input.links.filter((l) => l.contradiction_id === c.id && sentence.has(l.finding_id)).map((l) => sentence.get(l.finding_id)!),
      }))
      .filter((c) => c.findings.length >= 2);
    saved = {
      heading: NIGHT_COPY.heading(day(night.night_on)),
      brief: (["learned", "contradicted", "stillOpen", "cannotDo"] as const).map((key) => ({ title: NIGHT_COPY.brief[key], lines: strings(brief[key]) })),
      toLookAt,
      questions,
      contradictions,
    };
  }

  const count = (outcome: string | null) => standing.filter((f) => f.outcome === outcome).length;
  return { status, saved, sorted: NIGHT_COPY.sorted(standing.length, count("fits"), count("written_down"), count("gap"), count(null)) };
}
