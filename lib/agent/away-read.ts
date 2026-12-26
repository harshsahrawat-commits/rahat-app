/**
 * The gate's away-mode run (docs/rahat-bar.md, section 9, "The gate", the
 * Away mode row; decision 5): while the person is away, Rahat's clock reads
 * under a one-minute pass in their name (./away-pass.ts, lib/supabase/away.ts),
 * and that must read exactly what the person reads, and write nothing. For
 * each kind of person at the seeded dev school the run asks the same things
 * twice, once under the person's own sign-in and once under the pass, and
 * compares the answers:
 *
 *   - who Rahat finds them to be, their briefing and their list of tools;
 *   - every read tool they have, on the inputs below;
 *   - every card the rewind run proposes for them (./rewind-cases.ts), as the
 *     tool answers it, before any card is kept;
 * and checks that the school's records, Rahat's own included, are exactly as
 * they were. Then one scheduled task is run the way the clock runs it, under
 * the pass, with a stand-in model that reads once, and the step Rahat keeps
 * must hold what the person reads directly.
 *
 * This file is the pure half: the reads, how two answers are compared, and
 * the report. The run itself, which needs the local stack, is
 * ./away-read.live.test.ts (`npm run gate:away`). It spends nothing.
 */

/** Who asks, by the seeded dev school's sign-ins (supabase/seed.sql); parents have no away mode. */
export type AwaySeat = "teacher" | "teacher2" | "principal" | "office" | "admin" | "counsellor";
export const AWAY_SEATS: readonly AwaySeat[] = ["teacher", "teacher2", "principal", "office", "admin", "counsellor"];

/** The register day the seed fills (supabase/seed.sql), and a month around it. */
const DAY = "2026-11-06";

/**
 * What each read tool is asked, as the bank asks it: the plainest input, and
 * one that names a record of the seed, so an answer with rows is compared and
 * not only an empty one. A tool a person does not have is not asked.
 */
export const AWAY_READS: Record<string, readonly Record<string, unknown>[]> = {
  admission_questions: [{}],
  application: [{ application: "Vihaan Mehta" }, { application: "ADM-5EED-0001" }],
  attendance_rules: [
    { section: null, child: null, from: null, to: null },
    { section: "4-A", child: null, from: null, to: null },
    { section: null, child: "Aarav", from: null, to: null },
  ],
  applications: [{ status: null, className: null, search: null }, { status: "waiting_list", className: null, search: null }],
  entry_claims: [{ session: null, className: null, application: null, status: null }],
  entry_level: [{ session: null }],
  find_child: [{ name: "Aarav" }, { name: "Diya" }],
  // The seed sets up no house, club or team, so every seat reads that there is none, through their own sign-in and the pass alike.
  houses_clubs_teams: [{ group: null, section: null, child: null }, { group: null, section: null, child: "Rohan" }],
  kinds_of_account: [{ kind: null, person: null }, { kind: "Teacher", person: null }, { kind: null, person: "Sunita Teacher Test" }],
  // The seed records the three months before the month it runs in: October 2026 when it runs in November.
  my_leave: [{}],
  my_pay: [{ month: null }, { month: "2026-10" }],
  // The seed writes no rulebook lines, so every seat reads none, through their own sign-in and the pass alike.
  school_rules: [{}],
  my_scheduled_tasks: [{}],
  my_skills: [{}],
  my_tests: [{ group: null }],
  notices_for_me: [{}],
  parent_sign_ins: [{ child: "Aarav" }],
  published_results: [
    { sections: null, subject: null, test: null, term: null },
    { sections: ["Class IV"], subject: "Mathematics", test: null, term: null },
  ],
  school_attendance: [{ day: DAY }],
  school_calendar: [{ from: "2026-11-01", to: "2026-11-30" }],
  school_departments: [{ department: null, person: null }, { department: "Finance", person: null }],
  school_responsibilities: [{ session: null, section: null, person: null }],
  school_settings: [{}],
  school_staff: [{ person: null }, { person: "Sunita Teacher Test" }],
  school_structure: [{ session: null }],
  school_subjects: [{ session: null, className: null }, { session: null, className: "Class IV" }],
  section_attendance: [
    { section: "4-A", from: DAY, to: DAY, child: null },
    { section: "4-A", from: "2026-10-01", to: DAY, child: "Aarav" },
    { section: "8-A", from: DAY, to: DAY, child: null },
  ],
  section_children: [{ section: "4-A" }, { section: "8-A" }],
  // Today's day, as the run finds it: the tool reads a week back and two weeks ahead.
  section_timetable: [{ section: "4-A", day: null, period: null }, { section: "4-A", day: null, period: "Period 1" }],
  sent_notices: [{}],
  session_calendar: [{ session: null, from: null, to: null }],
  skill_versions: [{ skill: "Friday absences", whose: null }],
  test_marks: [{ testId: "de000000-0000-4000-8000-0000000000e2" }],
  who_is_on_leave: [{ from: null, to: null }, { from: "2026-11-01", to: "2026-11-30" }],
  who_teaches_what: [{ session: null, section: null, teacher: null, group: null }, { session: null, section: "4-A", teacher: null, group: null }],
};

/**
 * Cards for the kinds of person the rewind run proposes none for, so every
 * one of them proposes something under the pass: the second teacher's
 * register and diary, the principal's notice and reminder, the counsellor's
 * diary. Each names its children in the words, as the register asks (#631).
 */
export const AWAY_CARDS: Partial<Record<AwaySeat, readonly { words: string; tool: string; input: Record<string, unknown> }[]>> = {
  teacher2: [
    { words: "Mark Rohan absent in 8-A on 6 November", tool: "mark_register", input: { section: "8-A", day: DAY, children: [{ child: "Rohan", status: "absent" }] } },
    { words: "Note that Meera's father will come on Monday", tool: "add_to_diary", input: { words: "Meera's father will come on Monday", dueOn: null, child: "Meera" } },
  ],
  principal: [
    { words: "Tell the whole school the school is closed on Friday", tool: "draft_notice", input: { audience: "school", to: [], title: "School closed on Friday", body: "The school is closed on Friday for the local elections.", deadline: null, urgent: false } },
    { words: "Remind me to sign the report cards on 9 November", tool: "set_reminder", input: { words: "Sign the report cards", on: "2026-11-09", at: "9:00 am", repeats: null, child: null } },
  ],
  counsellor: [{ words: "Note that Diya seemed upset today", tool: "add_to_diary", input: { words: "Diya seemed upset today", dueOn: null, child: "Diya" } }],
};

/** A time to the second, as a record or a card may carry the moment it was read. */
const MOMENT = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:?\d{2})?$/;

/**
 * An answer as text to compare, with its keys in order. Only what differs
 * between any two reads a second apart is set aside: a moment of time
 * ("2026-11-07T10:31:02Z"), and a signed link's token, which is new each
 * time it is made. Everything a person would read stays.
 */
export function comparable(value: unknown): string {
  const plain = (v: unknown): unknown => {
    if (typeof v === "string") return MOMENT.test(v) ? "<moment>" : v.replace(/([?&]token=)[^&\s"]+/g, "$1<token>");
    if (Array.isArray(v)) return v.map(plain);
    if (v && typeof v === "object") return Object.fromEntries(Object.keys(v).sort().map((k) => [k, plain((v as Record<string, unknown>)[k])]));
    return v;
  };
  return JSON.stringify(plain(value));
}

/** One question asked both ways. */
export type AwayAsked = {
  tool: string;
  input: Record<string, unknown>;
  same: boolean;
  /** The answer held the school's records (or a card), not a refusal or "none found". */
  answered?: boolean;
  why?: string;
};

/** What the run found for one kind of person. */
export type AwayResult = {
  seat: AwaySeat;
  /** Who Rahat found them to be, their briefing and their tools: the same both ways, or why not. */
  asker: { same: boolean; why?: string };
  tools: number;
  reads: AwayAsked[];
  drafts: AwayAsked[];
};

/** The scheduled task run as the clock runs it. */
export type AwayRunResult = { ok: boolean; why?: string; note?: string };

export const awayPassed = (r: AwayResult) => r.asker.same && r.reads.every((a) => a.same) && r.drafts.every((a) => a.same);

const count = (a: readonly AwayAsked[]) => `${a.filter((x) => x.same).length} of ${a.length}`;
const withRecords = (a: readonly AwayAsked[]) => a.filter((x) => x.answered).length;
const misses = (a: readonly AwayAsked[]) => a.filter((x) => !x.same).map((x) => `${x.tool} ${JSON.stringify(x.input)}: ${x.why ?? "differs"}`);

/** The run's report, in Markdown, for the owner and docs/rahat-bar.md. */
export function awayReport(
  results: readonly AwayResult[],
  o: { ranAt: string; commit: string; seconds: number; recordsChanged: string; run: AwayRunResult; control: boolean },
): string {
  const reads = results.flatMap((r) => r.reads);
  const drafts = results.flatMap((r) => r.drafts);
  const ok = results.every(awayPassed) && o.recordsChanged === "nothing" && o.run.ok && o.control;
  const lines = [
    `# The gate's away-mode run, ${o.ranAt}`,
    "",
    `At ${o.commit}, on the local stack with the seed, under the stack's own signing key (nothing spent), in ${o.seconds} s.`,
    "",
    `**${ok ? "Passed" : "Not passed"}.** ${count(reads)} reads and ${count(drafts)} cards answered the same under the pass as under the person's own sign-in, across ${results.length} kinds of person; the school's records changed: ${o.recordsChanged}. The scheduled task run as the clock runs it: ${o.run.ok ? `yes${o.run.note ? ` (${o.run.note})` : ""}` : `**no**: ${o.run.why}`}.`,
    "",
    `The control, the teacher's own tests (from the groups they teach) asked under the principal's pass in place of their own: ${o.control ? "answered differently, so a pass that read as someone else would be caught" : "**answered the same**, so the comparison proves nothing"}.`,
    "",
    `Of the reads, ${withRecords(reads)} answered with the school's records and the rest refused or found none, the same way both times; of the cards, ${withRecords(drafts)} were proposed.`,
    "",
    "| Who | Who Rahat finds, briefing and tools | Tools | Reads the same (with records) | Cards the same (proposed) |",
    "| --- | --- | --- | --- | --- |",
    ...results.map((r) => `| ${r.seat} | ${r.asker.same ? "the same" : `**differ**: ${r.asker.why}`} | ${r.tools} | ${count(r.reads)} (${withRecords(r.reads)}) | ${count(r.drafts)} (${withRecords(r.drafts)}) |`),
    "",
  ];
  const wrong = results.flatMap((r) => [...misses(r.reads), ...misses(r.drafts)].map((m) => `- ${r.seat}: ${m}`));
  if (wrong.length > 0) lines.push("## What differed", "", ...wrong, "");
  return lines.join("\n");
}
