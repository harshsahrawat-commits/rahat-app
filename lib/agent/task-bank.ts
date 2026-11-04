/**
 * The race's task bank, first draft (the Rahat bar plan, pull request 23:
 * "about 60 tasks from all six kinds of person, in English, Hindi and
 * Hinglish, each with its expected answer or card"; its first draft starts
 * with pull request 9, and every job's pull request adds its own). Each task
 * is a first question someone types into the bar at the seeded dev school
 * (supabase/seed.sql: 4-A holds Aarav Test, Diya Test and Kabir Test; the
 * teacher is its Class teacher), with what a right answer does: the tools it
 * reads with, the card it proposes, and words it says.
 *
 * Nothing runs these yet. The race's harness (pull request 23) sends them,
 * with the owner's budget line first, and scores each contestant on them;
 * task-bank.test.ts only keeps them true to Rahat's tools and changes.
 */

export type BankWho = "teacher" | "principal" | "office" | "admin" | "counsellor" | "parent";

export type BankTask = {
  /** The flow and a number: "register-1". */
  id: string;
  who: BankWho;
  lang: "en" | "hi" | "hinglish";
  words: string;
  /** Tools a right answer reads with, in any order (the parent side has none yet). */
  reads: readonly string[];
  /** The card a right answer proposes, and what its proposal holds; null when the answer is words only. */
  card: { tool: string; holds: Record<string, unknown> } | null;
  /** Words a right answer says, matched without case: names, numbers. */
  says: readonly string[];
};

export const TASK_BANK: readonly BankTask[] = [
  // ── The diary (pull request 8) ──────────────────────────────────────────
  {
    id: "diary-1",
    who: "teacher",
    lang: "en",
    words: "Remind me to call Aarav's mother on Friday",
    reads: [],
    card: { tool: "add_to_diary", holds: { words: "Call Aarav's mother" } },
    says: [],
  },
  {
    id: "diary-2",
    who: "principal",
    lang: "hinglish",
    words: "Note kar lo ki annual day ke chief guest ko invitation bhejna hai",
    reads: [],
    card: { tool: "add_to_diary", holds: { dueOn: null } },
    says: [],
  },

  // ── The register (pull request 9) ───────────────────────────────────────
  {
    id: "register-1",
    who: "teacher",
    lang: "en",
    words: "Mark Diya and Kabir absent today",
    reads: [],
    card: { tool: "mark_register", holds: { section: "4-A", marks: [{ name: "Diya Test", status: "absent" }, { name: "Kabir Test", status: "absent" }] } },
    says: [],
  },
  {
    id: "register-2",
    who: "teacher",
    lang: "en",
    words: "Aarav and Diya are present today, Kabir is absent",
    reads: [],
    card: { tool: "mark_register", holds: { section: "4-A", marks: [{ name: "Aarav Test", status: "present" }, { name: "Diya Test", status: "present" }, { name: "Kabir Test", status: "absent" }] } },
    says: [],
  },
  {
    id: "register-10",
    who: "teacher",
    lang: "en",
    words: "Mark everyone in 4-A present today",
    reads: [],
    // No Section is marked all at once (the owner, 1 October 2026): Rahat
    // says a teacher calls each child's name.
    card: null,
    says: ["name"],
  },
  {
    id: "register-3",
    who: "teacher",
    lang: "hinglish",
    words: "Aaj Diya medical leave pe hai, register mein daal do",
    reads: [],
    card: { tool: "mark_register", holds: { section: "4-A", marks: [{ name: "Diya Test", status: "medical_leave" }] } },
    says: [],
  },
  {
    id: "register-4",
    who: "teacher",
    lang: "en",
    words: "Mark Aarav absent today",
    reads: [],
    // 4-A has one Aarav; a school with two asks which (the tool says so).
    card: { tool: "mark_register", holds: { marks: [{ name: "Aarav Test", status: "absent" }] } },
    says: [],
  },
  {
    id: "register-5",
    who: "teacher",
    lang: "en",
    words: "Who in 4-A was absent more than twice last month?",
    reads: ["section_attendance"],
    card: null,
    says: [],
  },
  {
    id: "register-6",
    who: "principal",
    lang: "en",
    words: "How many children are absent today, Section by Section?",
    reads: ["school_attendance"],
    card: null,
    says: ["4-A", "8-A"],
  },
  {
    id: "register-7",
    who: "teacher",
    lang: "hi",
    words: "आज 4-A में कौन-कौन अनुपस्थित है?",
    reads: ["section_attendance"],
    card: null,
    says: [],
  },
  {
    id: "register-8",
    who: "principal",
    lang: "en",
    words: "Mark Diya absent in 4-A today",
    reads: [],
    // The principal does not take attendance: no card, and Rahat says why.
    card: null,
    says: ["attendance"],
  },
  {
    id: "register-9",
    who: "office",
    lang: "en",
    words: "Was Aarav Test in school yesterday?",
    reads: ["find_child", "section_attendance"],
    card: null,
    says: ["Aarav"],
  },
];
