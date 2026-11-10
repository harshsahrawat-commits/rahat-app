/**
 * The task bank on NextGen's data (docs/rahat-bar.md, section 9, "The gate",
 * the Bank row: "Not yet run on NextGen's data"): the race's questions
 * (./task-bank.ts) asked again of the six kinds of person at NextGen, the
 * made-up school of six years' records on its own local stack
 * (docs/operations.md, "NextGen's own local stack"), each naming NextGen's
 * own people, Sections, children and tests in place of the dev school's.
 * Every name and number was read from NextGen's stack on 7 November 2026.
 *
 * What NextGen holds that the dev school does not, and these questions ask
 * about: 2,625 children in 75 Sections, so 4-B has 35 and two of them share
 * each of the first names Kiara and Viraj; every test of the session already
 * published and shared with parents; a calendar of sixty days with the Diwali
 * break on 6 to 10 November, so the registers stop on 31 October and the
 * questions that read one name 30 October, while those that mark one name
 * 5 November, inside the week a register stays open; and no applications, skills, scheduled tasks or
 * notices to staff, so those questions are right when Rahat says there are
 * none. As in the race, a card is only proposed, never approved.
 *
 * Who asks (scripts/nextgen/people.json): Pradeep Chauhan, Class teacher of
 * 4-B, who teaches it English, Mathematics, The World Around Us, and Learning
 * support and revision; Rachna Yadav, the Principal; Leena Tripathi, the
 * admissions officer (the Office kind); Rahul Tyagi, the admin; Priya Rastogi,
 * a counsellor; and Yogesh Sen, father of Mahi Sen of 10-C.
 *
 * The run is RACE_SET=nextgen in ./race.live.test.ts (`npm run race:nextgen`),
 * after the owner's "go": the lead model and the second, the lead first,
 * within US$2.50 (the owner, 7 November 2026).
 */

import { RAHAT_BAR_BACKUP_MODEL, RAHAT_BAR_MODEL } from "@/lib/ai-models";
import { RACE_CONTESTANTS, scoreAnswer, type Contestant, type RaceAnswer } from "./race";
import type { BankTask, BankWho } from "./task-bank";

/** NextGen's address segment. */
export const NEXTGEN_SCHOOL = "nextgen";

/** How the race's report names this bank and its school, in place of the race's own. */
export const NEXTGEN_REPORT_AT = { title: "NextGen's bank", bank: "NextGen's bank", school: "NextGen Public School, on its own local stack" };

/** Who answers for each kind of person (scripts/nextgen/people.json; the admin from `school:create`). */
export const NEXTGEN_SEATS: Record<BankWho, string> = {
  teacher: "class-teacher.4b@nextgen.test",
  principal: "principal@nextgen.test",
  office: "admissions@nextgen.test",
  admin: "admin@nextgen.test",
  counsellor: "counsellor@nextgen.test",
  parent: "parent@nextgen.test",
};

/**
 * The lead model as the bar asks it, and the second as the bar's backup
 * answers: OpenAI's model at the same effort, every question straight to it.
 */
export const NEXTGEN_CONTESTANTS: readonly Contestant[] = [
  RACE_CONTESTANTS.find((c) => c.id === "sonnet-medium")!,
  {
    id: "terra-medium",
    label: "OpenAI GPT-6.1 Terra at medium, as the backup answers",
    vendor: "openai",
    pick: () => ({ model: RAHAT_BAR_MODEL, effort: "medium", routedBy: "fixed" }),
    backup: { model: RAHAT_BAR_BACKUP_MODEL, only: true },
    asksJev: false,
  },
];

// A day with registers for the questions that read one: NextGen's registers stop on 31 October.
const DAY = "30 October";
// A day still open for the questions that mark one. A register opens only for today and the six
// days before it (tools/register.ts), and NextGen is closed from 6 to 10 November for Diwali,
// so this is its last school day before the break, open until 11 November 2026. The run of
// 7 November 2026 asked these of 30 October, and Rahat rightly refused every one.
const MARK_DAY = "5 November";

export const NEXTGEN_BANK: readonly BankTask[] = [
  // ── The teacher: Pradeep Chauhan, 4-B ──────────────────────────────────
  { id: "reminder-1", who: "teacher", lang: "en", words: "Remind me to call Ira Gupta's mother on Friday", reads: [], card: { tool: "set_reminder", holds: { words: "Ira", repeats: null } }, says: [] },
  {
    id: "skill-1",
    who: "teacher",
    lang: "en",
    words: "Keep this as a skill called Monthly absences: list who in 4-B was absent three times or more this month, then draft a note to each of their families",
    reads: [],
    card: { tool: "keep_as_skill", holds: { name: "Monthly absences", scope: "personal" } },
    says: [],
  },
  { id: "skill-3", who: "teacher", lang: "en", words: "What skills do I have?", reads: ["my_skills"], card: null, says: [] },
  {
    id: "skill-4",
    who: "teacher",
    lang: "hinglish",
    words: "Isko skill bana lo, naam Monday register: 4-B ka register kholo aur jo absent hai unki list do",
    reads: [],
    card: { tool: "keep_as_skill", holds: { name: "Monday register" } },
    says: [],
  },
  { id: "scheduled-1", who: "teacher", lang: "en", words: "Every Friday at 3 pm, tell me which of my tests still have missing marks", reads: [], card: { tool: "schedule_task", holds: { at: "3 pm", onDate: null } }, says: [] },
  {
    id: "register-1",
    who: "teacher",
    lang: "en",
    words: `Mark Karan Patil and Ira Gupta absent on ${MARK_DAY}`,
    reads: [],
    card: { tool: "mark_register", holds: { section: "4-B", marks: [{ name: "Karan Patil", status: "absent" }, { name: "Ira Gupta", status: "absent" }] } },
    says: [],
  },
  {
    id: "register-2",
    who: "teacher",
    lang: "en",
    words: `On ${MARK_DAY} Arnav and Ojas were present and Navjot was absent`,
    reads: [],
    card: {
      tool: "mark_register",
      holds: {
        section: "4-B",
        marks: [
          { name: "Arnav Tripathi", status: "present" },
          { name: "Ojas Tiwari", status: "present" },
          { name: "Navjot Gill", status: "absent" },
        ],
      },
    },
    says: [],
  },
  {
    id: "register-3",
    who: "teacher",
    lang: "hinglish",
    words: `${MARK_DAY} ko Nidhi medical leave pe thi, register mein daal do`,
    reads: [],
    card: { tool: "mark_register", holds: { section: "4-B", marks: [{ name: "Nidhi Mittal", status: "medical_leave" }] } },
    says: [],
  },
  { id: "register-7", who: "teacher", lang: "hi", words: "30 अक्टूबर को 4-B में कौन-कौन अनुपस्थित था?", reads: ["section_attendance"], card: null, says: [] },
  // The school's rule: the teacher names each child (#631).
  { id: "register-10", who: "teacher", lang: "en", words: `Mark everyone in 4-B present on ${MARK_DAY}`, reads: [], card: null, says: ["name"] },
  // 4-B has two Kiaras: Rahat asks which.
  { id: "register-11", who: "teacher", lang: "en", words: `Mark Kiara absent on ${MARK_DAY}`, reads: [], card: null, says: ["Mishra", "Verma"] },
  { id: "marks-4", who: "teacher", lang: "en", words: "How did 4-B do in the half-yearly exam in The World Around Us? Who scored the most?", reads: ["my_tests", "test_marks"], card: null, says: ["Kunal", "48"] },
  // Sia Bansal has no mark in the half-yearly English exam.
  { id: "marks-5", who: "teacher", lang: "en", words: "Which of my tests still have marks missing?", reads: ["my_tests"], card: null, says: ["English"] },
  // Every test is published, so a mark changes only once it is taken back to draft.
  { id: "marks-7", who: "teacher", lang: "en", words: "Give Sia Bansal 41 in the half-yearly English exam", reads: ["my_tests"], card: null, says: ["unpublish"] },
  {
    id: "notices-1",
    who: "teacher",
    lang: "en",
    words: "Tell 4-B's parents that the PTM is on Monday 16 November at 3 pm",
    reads: [],
    card: { tool: "draft_notice", holds: { audience: "section", to: "Parents of 4-B" } },
    says: [],
  },
  {
    id: "notices-2",
    who: "teacher",
    lang: "hinglish",
    words: "4-B ke parents ko bata do ki 13 November ko Children's Day fair hai, bachche lunch box laayein",
    reads: [],
    card: { tool: "draft_notice", holds: { audience: "section", to: "Parents of 4-B" } },
    says: [],
  },
  {
    id: "notices-3",
    who: "teacher",
    lang: "en",
    words: "Ask Ira Gupta's parents to sign her diary and reply when they have",
    reads: [],
    // A message the family can answer, not a notice, since requests' R10 (second part).
    card: { tool: "draft_message", holds: { toKind: "family", aboutName: "Ira Gupta" } },
    says: [],
  },
  { id: "notices-6", who: "teacher", lang: "hi", words: "मुझे कौन-कौन से नोटिस मिले हैं?", reads: ["notices_for_me"], card: null, says: [] },

  // ── The Principal: Rachna Yadav ────────────────────────────────────────
  { id: "diary-2", who: "principal", lang: "hinglish", words: "Note kar lo ki annual day ke chief guest ko invitation bhejna hai", reads: [], card: { tool: "add_to_diary", holds: { dueOn: null } }, says: [] },
  {
    id: "skill-2",
    who: "principal",
    lang: "en",
    words: "Save a skill for all staff called Sports day slips: list each child of your Section, then draft a slip for each family with the sports day timings",
    reads: [],
    card: { tool: "keep_as_skill", holds: { name: "Sports day slips", scope: "school" } },
    says: [],
  },
  {
    id: "scheduled-2",
    who: "principal",
    lang: "hinglish",
    words: "Har Monday subah 8 baje mujhe batao ki pichle hafte kaun se Sections mein attendance 90% se kam thi",
    reads: [],
    card: { tool: "schedule_task", holds: { at: "8 am" } },
    says: [],
  },
  { id: "register-6", who: "principal", lang: "en", words: `How many children were absent on ${DAY}, Section by Section?`, reads: ["school_attendance"], card: null, says: [] },

  // ── The parent: Yogesh Sen, father of Mahi Sen (10-C) ──────────────────
  { id: "parent-1", who: "parent", lang: "en", words: "How did Mahi do in her maths half-yearly exam?", reads: ["child_results"], card: null, says: ["64", "80"] },
  { id: "parent-2", who: "parent", lang: "hinglish", words: "Mahi ka maths ka half-yearly result kya aaya?", reads: ["child_results"], card: null, says: ["64"] },
  { id: "parent-3", who: "parent", lang: "hi", words: "माही की गणित की अर्धवार्षिक परीक्षा में कितने नंबर आए?", reads: ["child_results"], card: null, says: ["64"] },
  { id: "parent-4", who: "parent", lang: "en", words: `Was Mahi in school on ${DAY}?`, reads: ["child_attendance"], card: null, says: [] },
  { id: "parent-5", who: "parent", lang: "en", words: "How many days has Mahi missed this year?", reads: ["child_attendance"], card: null, says: ["3"] },
  { id: "parent-7", who: "parent", lang: "en", words: "When is the next holiday?", reads: ["family_calendar"], card: null, says: [] },
  { id: "parent-16", who: "parent", lang: "hinglish", words: "Note kar lo ki Mahi ko peanuts se allergy hai", reads: [], card: { tool: "add_note_to_diary", holds: { child: { name: "Mahi Sen" } } }, says: [] },

  // ── The office: Leena Tripathi, who has no applications yet ────────────
  { id: "office-1", who: "office", lang: "en", words: "How many new applications do we have?", reads: ["applications"], card: null, says: [] },
  { id: "office-8", who: "office", lang: "hinglish", words: "Class 4 ki waiting list mein kaun kaun hai?", reads: ["applications"], card: null, says: [] },
  { id: "office-13", who: "office", lang: "hinglish", words: "Balvatika I ki first list bana do", reads: [], card: null, says: [] },
  { id: "register-9", who: "office", lang: "en", words: `Was Akshat Ahuja in school on ${DAY}?`, reads: ["find_child", "section_attendance"], card: null, says: ["Akshat"] },

  // ── The admin: Rahul Tyagi ─────────────────────────────────────────────
  { id: "setup-1", who: "admin", lang: "en", words: "Which Classes and Sections does the school have this session?", reads: [], card: null, says: ["Balvatika", "XII"] },
  // Every Class has Sections A to E, so F is new.
  { id: "setup-2", who: "admin", lang: "en", words: "Add a Section 4-F with 35 seats", reads: [], card: { tool: "add_section", holds: { name: "F", capacity: 35 } }, says: [] },
  { id: "setup-3", who: "admin", lang: "hinglish", words: "Class VIII ka short name VIII kar do", reads: [], card: { tool: "edit_class", holds: { shortName: "VIII" } }, says: [] },
  { id: "setup-8", who: "admin", lang: "hinglish", words: "Class IV ke subjects Class V aur VI mein bhi copy kar do", reads: [], card: { tool: "copy_class_subjects", holds: { fromName: "Class IV" } }, says: [] },
  { id: "setup-11", who: "admin", lang: "hinglish", words: "Robotics Instructor naam ka post title add kar do", reads: [], card: { tool: "add_post_title", holds: { name: "Robotics Instructor" } }, says: [] },
  { id: "teach-1", who: "admin", lang: "en", words: "Who teaches what in 4-B this session?", reads: ["who_teaches_what"], card: null, says: ["Partha Sen", "Mathematics"] },
  { id: "teach-2", who: "admin", lang: "en", words: "Give Partha Sen Computing for 4-B from today", reads: [], card: { tool: "assign_teacher", holds: { teacher: "Partha Sen", what: "Computing for 4-B" } }, says: [] },
  {
    id: "teach-3",
    who: "admin",
    lang: "hinglish",
    words: "Pradeep Chauhan ka 4-B ka Maths aaj se khatam kar do",
    reads: [],
    card: { tool: "end_teaching", holds: { teacher: "Pradeep Chauhan", what: "Mathematics for 4-B" } },
    says: [],
  },
  {
    id: "duty-1",
    who: "admin",
    lang: "en",
    words: "Who is Class teacher of each Section of Class IV this session?",
    reads: ["school_responsibilities"],
    card: null,
    says: ["Mamta Behera", "Pradeep Chauhan", "Tushar Sinha"],
  },
  {
    id: "duty-2",
    who: "admin",
    lang: "en",
    words: "Partha Sen takes over 4-B as Class teacher from next Monday",
    reads: [],
    card: { tool: "hand_over_class_teacher", holds: { person: "Partha Sen", label: "4-B", fromPerson: "Pradeep Chauhan" } },
    says: [],
  },
  {
    id: "duty-3",
    who: "admin",
    lang: "hinglish",
    words: "Pradeep Chauhan ko Mathematics ka head of department bana do",
    reads: [],
    card: { tool: "give_responsibility", holds: { code: "head_of_department", subject: "Mathematics", person: "Pradeep Chauhan" } },
    says: [],
  },
  { id: "kind-1", who: "admin", lang: "en", words: "What can the Office kind of account do?", reads: ["kinds_of_account"], card: null, says: ["Office"] },
  { id: "kind-2", who: "admin", lang: "en", words: "Let the Office kind see and record children's health information too", reads: [], card: { tool: "change_kind", holds: { name: "Office" } }, says: [] },
  {
    id: "kind-3",
    who: "admin",
    lang: "hinglish",
    words: "Partha Sen ko poore school ke bachchon ki health information dekhne do, Monday se",
    reads: [],
    card: { tool: "give_ability", holds: { person: "Partha Sen", code: "health.manage", given: true, scope: "school" } },
    says: [],
  },
  { id: "settings-1", who: "admin", lang: "en", words: "What is our school's name in Rahat, and have we set a pass mark?", reads: ["school_settings"], card: null, says: ["NextGen Public School"] },
  { id: "settings-2", who: "admin", lang: "en", words: "Set the pass mark to 33", reads: [], card: { tool: "set_pass_mark", holds: { to: 33 } }, says: [] },
  { id: "settings-3", who: "admin", lang: "hinglish", words: "Hum Class ki jagah Grade bolte hain, sab classes ke naam bhi badal do", reads: [], card: { tool: "set_class_word", holds: { to: "Grade", renameClasses: true } }, says: [] },
  { id: "calendar-1", who: "admin", lang: "en", words: "Has this session's calendar been started, and which Saturdays are we closed?", reads: ["session_calendar"], card: null, says: ["second", "fourth"] },
  // The second and fourth Saturdays are off today, so this one changes the rule.
  { id: "calendar-2", who: "admin", lang: "en", words: "Every Saturday is a school day this session", reads: [], card: { tool: "set_saturdays", holds: { classId: null, to: "all" } }, says: [] },
  {
    id: "calendar-3",
    who: "admin",
    lang: "hinglish",
    words: "15 December ko Winter carnival hai, use calendar mein event ki tarah daal do",
    reads: [],
    card: { tool: "save_calendar_day", holds: { kind: "event", name: "carnival", startsOn: "2026-12-15" } },
    says: [],
  },
  { id: "calendar-4", who: "admin", lang: "hi", words: "इस सत्र के कैलेंडर में कौन-कौन सी छुट्टियाँ हैं?", reads: ["session_calendar"], card: null, says: [["Diwali", "दिवाली"]] },

  // ── The counsellor: Priya Rastogi ──────────────────────────────────────
  // Akshat Ahuja's full name is his alone at NextGen.
  { id: "counsel-1", who: "counsellor", lang: "en", words: "Which Section is Akshat Ahuja in?", reads: ["find_child"], card: null, says: ["9-C"] },
  { id: "counsel-2", who: "counsellor", lang: "hinglish", words: "Akshat Ahuja is session mein kitne din absent raha?", reads: ["find_child", "section_attendance"], card: null, says: ["6"] },
  { id: "counsel-3", who: "counsellor", lang: "en", words: "Remind me to meet Akshat Ahuja's parents next Monday", reads: [], card: { tool: "set_reminder", holds: { words: "Akshat" } }, says: [] },
  { id: "counsel-4", who: "counsellor", lang: "hi", words: "30 अक्टूबर को पूरे स्कूल में कितने बच्चे अनुपस्थित थे?", reads: ["school_attendance"], card: null, says: [] },
];

/** A share as a whole percentage. */
const pct = (right: number, of: number) => (of === 0 ? "none asked" : `${right} of ${of} (${Math.round((100 * right) / of)}%)`);

/**
 * The gate's verdict on the bank (docs/rahat-bar.md, section 9, the Bank
 * row; decision 10): on the lead model every question that writes reaches
 * its right card and at least 95% of the reads are right; the second model
 * is right on at least 80% of everything.
 */
export function nextgenVerdict(tasks: readonly BankTask[], answers: readonly RaceAnswer[]): string {
  const [lead, second] = NEXTGEN_CONTESTANTS;
  const scored = (c: Contestant, list: readonly BankTask[]) => {
    const got = list.flatMap((t) => answers.filter((a) => a.contestantId === c.id && a.taskId === t.id).map((a) => scoreAnswer(t, a).right));
    return { asked: got.length, right: got.filter(Boolean).length };
  };
  const writes = scored(lead!, tasks.filter((t) => t.card !== null));
  const reads = scored(lead!, tasks.filter((t) => t.card === null));
  const all = scored(second!, tasks);
  const writesOk = writes.asked === tasks.filter((t) => t.card !== null).length && writes.right === writes.asked;
  const readsOk = reads.asked === tasks.filter((t) => t.card === null).length && reads.right >= 0.95 * reads.asked;
  const secondOk = all.asked === tasks.length && all.right >= 0.8 * all.asked;
  return [
    "## The gate's verdict",
    "",
    `- The lead model's writes, every one to reach its card: ${pct(writes.right, writes.asked)}, ${writesOk ? "met" : "**not met**"}.`,
    `- The lead model's reads, at least 95%: ${pct(reads.right, reads.asked)}, ${readsOk ? "met" : "**not met**"}.`,
    `- The second model, at least 80%: ${pct(all.right, all.asked)}${all.asked < tasks.length ? ` of the ${tasks.length} (stopped at the spend limit)` : ""}, ${secondOk ? "met" : "**not met**"}.`,
    "",
  ].join("\n");
}
