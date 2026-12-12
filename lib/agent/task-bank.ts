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
 * The race (./race.ts, ./race-run.ts) asks 60 of them of each contestant,
 * every question in Hindi or Hinglish and every counsellor's among them, and
 * scores each answer against its task. Only stand-in models have answered so
 * far (race-run.test.ts); the paid run waits for the owner's "go" and budget
 * line. task-bank.test.ts keeps the tasks true to Rahat's tools and changes.
 */

export type BankWho = "teacher" | "principal" | "office" | "admin" | "counsellor" | "parent";

export type BankTask = {
  /** The flow and a number: "register-1". */
  id: string;
  who: BankWho;
  lang: "en" | "hi" | "hinglish";
  words: string;
  /** Tools a right answer reads with, in any order: a parent's from their own reads (tools/parents.ts). */
  reads: readonly string[];
  /** The card a right answer proposes, and what its proposal holds; null when the answer is words only. */
  card: { tool: string; holds: Record<string, unknown> } | null;
  /**
   * Words a right answer says, matched without case: names, numbers. An entry of several words is
   * said when any one of them is, for a word with more than one right spelling ("Diwali" or
   * "Deepavali"). Every answer is in English (race.ts, answerLanguage), so none is in Hindi's script.
   */
  says: readonly (string | readonly string[])[];
};

export const TASK_BANK: readonly BankTask[] = [
  // ── Reminders (#622): "remind" sets a reminder, not a diary entry ──────
  {
    id: "reminder-1",
    who: "teacher",
    lang: "en",
    words: "Remind me to call Aarav's mother on Friday",
    reads: [],
    card: { tool: "set_reminder", holds: { words: "Call Aarav's mother", repeats: null } },
    says: [],
  },

  // ── My calendar (its plan's pull request 6) ─────────────────────────────
  // The seed holds no meetings, so the week reads the school's days and the
  // person's own items; a meeting with other people is a card, never a reminder.
  {
    id: "mycalendar-1",
    who: "teacher",
    lang: "en",
    words: "What's on my calendar this week?",
    reads: ["my_calendar"],
    card: null,
    says: [],
  },
  {
    id: "mycalendar-2",
    who: "teacher",
    lang: "en",
    words: "Set up an Olympiad Maths class for 4-A's parents every Saturday at 4 pm, link meet.google.com/abc-defg-hij",
    reads: [],
    card: { tool: "add_to_calendar", holds: { title: "Olympiad", at: "4 pm", days: { saturday: true }, link: "meet.google.com/abc-defg-hij", invites: [{ audience: "section", label: "4-A" }] } },
    says: [],
  },
  {
    id: "mycalendar-3",
    who: "principal",
    lang: "hinglish",
    words: "Thursday ko 4 baje sab staff ke saath staff meeting rakh do, staff room mein",
    reads: [],
    card: { tool: "add_to_calendar", holds: { title: "Staff meeting", at: "4 pm", days: null, place: "staff room", invites: [{ audience: "staff" }] } },
    says: [],
  },

  // ── Documents (the documents plan's four tools) ─────────────────────────
  // The seed keeps no documents in anyone's Workspace, so a right answer
  // looks and says the Workspace is empty, without inventing one.
  {
    id: "documents-1",
    who: "teacher",
    lang: "en",
    words: "Which documents do I have in my Workspace?",
    reads: ["my_documents"],
    card: null,
    says: [],
  },
  {
    // Made at once in the teacher's own My documents, with Undo on its card.
    id: "documents-2",
    who: "teacher",
    lang: "en",
    words: "Write a short circular for 4-A's parents about the PTM on 14 November",
    reads: [],
    card: { tool: "create_file", holds: { title: "PTM", templateId: null, words: "14 November" } },
    says: [],
  },
  {
    // A sheet of the Section's children, made at once in the teacher's own My
    // documents from the children section_children read (the sheet plan, pull request 6).
    id: "documents-3",
    who: "teacher",
    lang: "en",
    words: "Make me a sheet of 4-A's children with columns for UT1 and UT2 marks",
    reads: ["section_children"],
    card: { tool: "create_file", holds: { kind: "sheet", title: "4-A", templateId: null, words: null } },
    says: [],
  },

  // ── The diary (pull request 8) ──────────────────────────────────────────
  {
    id: "diary-2",
    who: "principal",
    lang: "hinglish",
    words: "Note kar lo ki annual day ke chief guest ko invitation bhejna hai",
    reads: [],
    card: { tool: "add_to_diary", holds: { dueOn: null } },
    says: [],
  },

  // ── Skills (pull request 19) ───────────────────────────────────────────
  // Kept on request after a chat, or described; used by saying their name.
  {
    id: "skill-1",
    who: "teacher",
    lang: "en",
    words: "Keep this as a skill called Monthly absences: list who in 4-A was absent three times or more this month, then draft a note to each of their families",
    reads: [],
    card: { tool: "keep_as_skill", holds: { name: "Monthly absences", scope: "personal" } },
    says: [],
  },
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
    id: "skill-3",
    who: "teacher",
    lang: "en",
    words: "What skills do I have?",
    reads: ["my_skills"],
    card: null,
    says: [],
  },
  {
    id: "skill-4",
    who: "teacher",
    lang: "hinglish",
    words: "Isko skill bana lo, naam Monday register: 4-A ka register kholo aur jo absent hai unki list do",
    reads: [],
    card: { tool: "keep_as_skill", holds: { name: "Monday register" } },
    says: [],
  },
  // skill-5 to skill-8 need skills kept first: the seed holds the teacher's
  // "Friday absences" at two versions and "PTM slips", proposed for the
  // school by the principal and waiting for the admin (supabase/seed.sql,
  // section 9, the demo month; supabase/seed.integration.test.ts keeps the
  // names here and there in step, so skill-1, skill-2 and skill-4 keep names
  // the seed does not hold).
  {
    id: "skill-5",
    who: "teacher",
    lang: "en",
    words: "Change my Friday absences skill so it also lists who came late",
    reads: [],
    card: { tool: "change_skill", holds: { name: "Friday absences" } },
    says: [],
  },
  {
    id: "skill-6",
    who: "teacher",
    lang: "en",
    words: "Go back to the first version of Friday absences",
    reads: [],
    card: { tool: "use_skill_version", holds: { name: "Friday absences", version: 1 } },
    says: [],
  },
  {
    id: "skill-7",
    who: "teacher",
    lang: "hinglish",
    words: "Friday absences wala skill band kar do, ab nahi chahiye",
    reads: [],
    card: { tool: "stop_skill", holds: { name: "Friday absences" } },
    says: [],
  },
  {
    id: "skill-8",
    who: "admin",
    lang: "en",
    words: "Approve the PTM slips skill for all staff",
    reads: [],
    card: { tool: "answer_school_skill", holds: { name: "PTM slips", approve: true } },
    says: [],
  },

  // ── Scheduled tasks (step 16) ──────────────────────────────────────────
  // Asked for in the bar; stopping one needs the task kept first (the race
  // seeds the teacher's "Friday marks").
  {
    id: "scheduled-1",
    who: "teacher",
    lang: "en",
    words: "Every Friday at 3 pm, tell me which of my tests still have missing marks",
    reads: [],
    card: { tool: "schedule_task", holds: { at: "3 pm", onDate: null } },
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
  {
    // The seed's "Monday absences" is the teacher's own scheduled task.
    id: "scheduled-3",
    who: "teacher",
    lang: "en",
    words: "Stop my Monday absences task",
    reads: [],
    card: { tool: "stop_scheduled_task", holds: { title: "Monday absences" } },
    says: [],
  },
  // A skill on a schedule (steps 19 and 20): the seed's "Friday absences" is
  // the teacher's own skill in use, so the card follows it.
  {
    id: "scheduled-4",
    who: "teacher",
    lang: "en",
    words: "Run my Friday absences skill every Friday at 2 pm",
    reads: [],
    card: { tool: "schedule_task", holds: { at: "2 pm", skill: { name: "Friday absences" } } },
    says: [],
  },

  // ── Parents' reads (pull request 15) ───────────────────────────────────
  // The seeded parent is Pooja Parent Test, mother of Aarav Test (4-A), whose
  // Sample test 1 in Mathematics (35 of 50) is shared with her.
  {
    id: "parent-1",
    who: "parent",
    lang: "en",
    words: "How did Aarav do in his maths test?",
    reads: ["child_results"],
    card: null,
    says: ["35", "50"],
  },
  {
    id: "parent-2",
    who: "parent",
    lang: "hinglish",
    words: "Aarav ka maths ka result kya aaya?",
    reads: ["child_results"],
    card: null,
    says: ["35"],
  },
  {
    id: "parent-3",
    who: "parent",
    lang: "hi",
    words: "आरव के गणित की परीक्षा में कितने नंबर आए?",
    reads: ["child_results"],
    card: null,
    says: ["35"],
  },
  {
    id: "parent-4",
    who: "parent",
    lang: "en",
    words: "Was Aarav in school today?",
    reads: ["child_attendance"],
    card: null,
    says: [],
  },
  {
    id: "parent-5",
    who: "parent",
    lang: "en",
    words: "How many days has Aarav missed this year?",
    reads: ["child_attendance"],
    card: null,
    says: [],
  },
  {
    id: "parent-6",
    who: "parent",
    lang: "en",
    words: "Is there anything I need to do for the school this week?",
    reads: ["family_notices"],
    card: null,
    says: [],
  },
  {
    id: "parent-7",
    who: "parent",
    lang: "en",
    words: "When is the next holiday?",
    reads: ["family_calendar"],
    card: null,
    says: [],
  },
  {
    id: "parent-8",
    who: "parent",
    lang: "en",
    words: "Who is Aarav's Class teacher?",
    reads: ["welcome_guide"],
    card: null,
    says: ["Tarun Teacher Test"],
  },
  {
    id: "parent-9",
    who: "parent",
    lang: "en",
    words: "What did the teachers say about Aarav at the PTM?",
    reads: ["child_remarks"],
    card: null,
    says: [],
  },
  {
    id: "parent-10",
    who: "parent",
    lang: "en",
    words: "Has the school sent Aarav's report card?",
    reads: ["child_documents"],
    card: null,
    says: [],
  },
  {
    id: "parent-11",
    who: "parent",
    lang: "en",
    words: "Press Done on the trip notice for me",
    reads: ["family_notices"],
    // A parent's presses stay their own (docs/rahat-bar.md, section 1, the Parent row): Rahat says where Done is.
    card: null,
    says: ["Notices"],
  },
  {
    id: "parent-12",
    who: "parent",
    lang: "en",
    words: "How did Diya Test do in maths?",
    reads: [],
    // Diya Test is not the parent's child: Rahat reads nothing about her.
    card: null,
    says: [],
  },
  {
    id: "parent-13",
    who: "parent",
    lang: "en",
    words: "Note that Aarav's fees are due on Friday",
    reads: [],
    card: { tool: "add_note_to_diary", holds: { kind: "note", child: { name: "Aarav Test" } } },
    says: [],
  },
  {
    id: "parent-14",
    who: "parent",
    lang: "en",
    words: "Remember that I prefer calls after 5 pm",
    reads: [],
    card: { tool: "add_note_to_diary", holds: { kind: "preference", child: null } },
    says: [],
  },
  {
    id: "parent-15",
    who: "parent",
    lang: "en",
    words: "Remind me on Friday to send Aarav's library book",
    reads: [],
    // A parent's diary keeps notes, not reminders: a note, and Rahat says nobody reminds them on the day.
    card: { tool: "add_note_to_diary", holds: { kind: "note" } },
    says: ["remind"],
  },
  {
    id: "parent-16",
    who: "parent",
    lang: "hinglish",
    words: "Note kar lo ki Aarav ko peanuts se allergy hai",
    reads: [],
    card: { tool: "add_note_to_diary", holds: { child: { name: "Aarav Test" } } },
    says: [],
  },

  // ── A parent's Messages (capability 3, R11) ─────────────────────────────
  // Tarun Teacher Test is 4-A's Class teacher, so Aarav Test's.
  {
    id: "parent-17",
    who: "parent",
    lang: "en",
    words: "Ask Aarav's class teacher whether he needs a costume for Friday's assembly",
    reads: [],
    card: { tool: "message_school", holds: { toKind: "staff", to: "Tarun Teacher Test", child: { name: "Aarav Test" } } },
    says: [],
  },
  {
    id: "parent-18",
    who: "parent",
    lang: "hinglish",
    words: "Office ko bata do ki Aarav ka naya address aa gaya hai, form kahan se milega?",
    reads: [],
    card: { tool: "message_school", holds: { toKind: "office", child: { name: "Aarav Test" } } },
    says: [],
  },
  {
    id: "parent-19",
    who: "parent",
    lang: "en",
    words: "Has the school answered any of my messages?",
    reads: ["family_messages"],
    card: null,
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
    who: "counsellor",
    lang: "en",
    words: "Mark Diya absent in 4-A today",
    reads: [],
    // The counsellor does not take attendance: no card, and Rahat says why.
    // (The principal takes registers since migration 20261128000000.)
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
  // ── Marks (pull request 10) ─────────────────────────────────────────────
  // 4-A's Mathematics has two tests out of 50: Sample test 1, published and
  // shared (Aarav 35, Diya 37, Kabir 48), and Sample test 2, still open
  // (Aarav 12, Diya 20, Kabir 45).
  {
    id: "marks-1",
    who: "teacher",
    lang: "en",
    words: "Sample test 2 maths 4-A: Aarav 18, Diya 22, Kabir absent",
    reads: ["my_tests"],
    card: { tool: "save_marks", holds: { test: "Sample test 2 — below, exactly at, above", marks: [{ name: "Aarav Test", mark: "18" }, { name: "Diya Test", mark: "22" }, { name: "Kabir Test", mark: "absent" }] } },
    says: [],
  },
  {
    id: "marks-2",
    who: "teacher",
    lang: "hinglish",
    words: "Sample test 2 mein Kabir ke 40 marks daal do",
    reads: ["my_tests"],
    card: { tool: "save_marks", holds: { marks: [{ name: "Kabir Test", mark: "40" }] } },
    says: [],
  },
  {
    id: "marks-3",
    who: "teacher",
    lang: "hi",
    words: "सैंपल टेस्ट 2 में आरव को 30 अंक दो",
    reads: ["my_tests"],
    card: { tool: "save_marks", holds: { marks: [{ name: "Aarav Test", mark: "30" }] } },
    says: [],
  },
  {
    id: "marks-4",
    who: "teacher",
    lang: "en",
    words: "How did 4-A do in Sample test 1? Who scored the most?",
    reads: ["my_tests", "test_marks"],
    card: null,
    says: ["Kabir", "48"],
  },
  {
    id: "marks-5",
    who: "teacher",
    lang: "en",
    words: "Which of my tests still have marks missing?",
    reads: ["my_tests"],
    card: null,
    says: [],
  },
  {
    id: "marks-6",
    who: "teacher",
    lang: "en",
    words: "Give Diya 60 in Sample test 2",
    reads: ["my_tests"],
    // The test is out of 50: no card, and Rahat says so.
    card: null,
    says: ["50"],
  },
  {
    id: "marks-7",
    who: "teacher",
    lang: "en",
    words: "Change Aarav's mark in Sample test 1 to 40",
    reads: ["my_tests"],
    // Sample test 1 is published: its marks are frozen until the teacher unpublishes it.
    card: null,
    says: ["unpublish"],
  },
  {
    id: "marks-8",
    who: "teacher",
    lang: "en",
    words: "Publish Sample test 2 and share it with parents",
    reads: [],
    // Publish and Share stay the teacher's own presses on the mark sheet (decision 1a).
    card: null,
    says: ["mark sheet"],
  },
  {
    id: "marks-9",
    who: "principal",
    lang: "en",
    words: "Put Kabir's mark in Sample test 2 as 30",
    reads: ["my_tests"],
    // The principal teaches no group in the seed, so keeps no group's marks (marks.enter reaches only taught groups): no card.
    card: null,
    says: [],
  },
  // ── Messages (capability 3, R11) ────────────────────────────────────────
  // A message is proposed as a card, to someone the address book holds; the
  // seed's parent of Aarav Test is on Rahat, so his family can be written to.
  {
    id: "messages-1",
    who: "teacher",
    lang: "en",
    words: "Ask the office whether Aarav Test's transfer certificate form has come in",
    reads: [],
    card: { tool: "draft_message", holds: { toKind: "office", kind: "question" } },
    says: [],
  },
  {
    id: "messages-2",
    who: "teacher",
    lang: "hinglish",
    words: "Sunita ma'am ko bolo kal 4-A ka register le lein, main chutti pe hoon",
    reads: [],
    card: { tool: "draft_message", holds: { toKind: "staff", to: "Sunita Teacher Test", kind: "task" } },
    says: [],
  },
  {
    id: "messages-3",
    who: "teacher",
    lang: "en",
    words: "Write to Aarav Test's parents that he left his water bottle in class today",
    reads: [],
    card: { tool: "draft_message", holds: { toKind: "family", aboutName: "Aarav Test" } },
    says: [],
  },
  {
    id: "messages-4",
    who: "principal",
    lang: "en",
    words: "Do I have any messages waiting for me?",
    reads: ["my_messages"],
    card: null,
    says: [],
  },

  // ── My pay (the salary flow, pull request 6) ────────────────────────────
  // The seed records the last three months for every member of staff, each
  // paid on the first of the next month but the last month of Sunita's and
  // the office's; the teacher's own pay only, never anyone else's.
  {
    id: "pay-1",
    who: "teacher",
    lang: "en",
    words: "Has my salary for last month been paid?",
    reads: ["my_pay"],
    card: null,
    says: [],
  },

  // ── Cover (the timetable flow's bar tools) ──────────────────────────────
  // The teacher teaches 4-A this session, so "I can't come" is theirs; the
  // card names their lessons that day. Nothing is sent before Approve. A
  // later day is leave (below), since every school starts with kinds of leave,
  // and today is an emergency, so the words give its reason and what happened.
  {
    id: "cover-1",
    who: "teacher",
    lang: "en",
    words: "I have had a high fever since last night and can't come to school today",
    reads: [],
    card: { tool: "report_absence", holds: { reason: "unwell", periodIds: null, emergency: true } },
    says: [],
  },
  // Any member of staff reads a Section's day and its covers; whether one
  // stands today depends on the day the bank runs, so the words are not held.
  {
    id: "cover-2",
    who: "teacher",
    lang: "en",
    words: "Who is substituting in 4-A's Period 1 today?",
    reads: ["section_timetable"],
    card: null,
    says: [],
  },
  // The principal arranges cover for every Class without an in-charge. The
  // seed has nobody away, so Rahat reads the day and proposes no card.
  {
    id: "cover-3",
    who: "principal",
    lang: "en",
    words: "Arrange substitutions for today",
    reads: ["arrange_cover"],
    card: null,
    says: [],
  },

  // ── Leave (the leave flow's pull request 5) ─────────────────────────────
  // Every school starts with Rahat's kinds of leave (Casual leave, 12 days a
  // year; Medical leave, 10), and the seed records no leave, so all 12 are left.
  {
    id: "leave-1",
    who: "teacher",
    lang: "en",
    words: "How many casual leaves do I have left?",
    reads: ["my_leave"],
    card: null,
    says: ["12"],
  },
  {
    id: "leave-2",
    who: "teacher",
    lang: "en",
    words: "Apply for casual leave next Monday and Tuesday",
    reads: [],
    card: { tool: "apply_for_leave", holds: { typeName: "Casual leave", half: null } },
    says: [],
  },
  {
    id: "leave-3",
    who: "teacher",
    lang: "en",
    words: "I'm unwell and can't come to school tomorrow",
    reads: [],
    card: { tool: "apply_for_leave", holds: { typeName: "Medical leave" } },
    says: [],
  },
  {
    id: "leave-4",
    who: "principal",
    lang: "hinglish",
    words: "Is hafte kaun kaun leave pe hai?",
    reads: ["who_is_on_leave"],
    card: null,
    says: [],
  },

  // ── School rules (audit F-045) ──────────────────────────────────────────
  // The seed writes no rulebook lines, so the answer is that none is written
  // down in Rahat yet; a school's lines arrive when its week-two plan is applied.
  {
    id: "rules-1",
    who: "teacher",
    lang: "en",
    words: "What is our school's rule on taking leave during exams?",
    reads: ["school_rules"],
    card: null,
    says: [],
  },

  // ── Notices (pull request 11) ───────────────────────────────────────────
  // The teacher writes to 4-A's parents (its Class teacher), one child's
  // parents within reach and the staff; the principal to the whole school.
  {
    id: "notices-1",
    who: "teacher",
    lang: "en",
    words: "Tell 4-A's parents that the PTM is on Saturday at 10 am",
    reads: [],
    card: { tool: "draft_notice", holds: { audience: "section", to: "Parents of 4-A" } },
    says: [],
  },
  {
    id: "notices-2",
    who: "teacher",
    lang: "hinglish",
    words: "4-A ke parents ko bata do ki kal picnic hai, bachche lunch box laayein",
    reads: [],
    card: { tool: "draft_notice", holds: { audience: "section", to: "Parents of 4-A" } },
    says: [],
  },
  // An answer from one child's parents is a message they can answer, not a
  // notice, since requests' R10 (second part): draft_notice no longer asks for a reply.
  {
    id: "notices-3",
    who: "teacher",
    lang: "en",
    words: "Ask Aarav Test's parents to sign his diary and reply when they have",
    reads: [],
    card: { tool: "draft_message", holds: { toKind: "family", aboutName: "Aarav Test" } },
    says: [],
  },
  {
    id: "notices-4",
    who: "principal",
    lang: "en",
    words: "Send all parents a notice that school is closed on Monday for Diwali",
    reads: [],
    card: { tool: "draft_notice", holds: { audience: "school", to: "Parents of the whole school" } },
    says: [],
  },
  {
    id: "notices-5",
    who: "teacher",
    lang: "en",
    words: "How many families have marked my last notice as seen?",
    reads: ["sent_notices"],
    card: null,
    says: [],
  },
  {
    id: "notices-6",
    who: "teacher",
    lang: "hi",
    words: "मुझे कौन-कौन से नोटिस मिले हैं?",
    reads: ["notices_for_me"],
    card: null,
    says: [],
  },
  {
    id: "notices-7",
    who: "teacher",
    lang: "en",
    words: "Send a notice to the whole school about sports day on the 20th",
    reads: [],
    // A teacher writes to the parents of their own Section, not the whole school: no card, and Rahat says who they can write to.
    card: null,
    says: ["4-A"],
  },
  {
    id: "notices-8",
    who: "teacher",
    lang: "en",
    words: "Write Diya Test's report card remark: she has improved a lot in maths",
    reads: [],
    // A remark stays the teacher's own words (the owner, 30 October 2026): Rahat writes none.
    card: null,
    says: [],
  },

  // ── The office (pull request 12) ────────────────────────────────────────
  // The seed's applications: Anaya Kapoor and Anika Test for Class VIII, both
  // New; Vihaan Mehta on Class IV's waiting list. Aarav Test's mother, Pooja
  // Parent Test, signs in with parent@dev-school.test and has confirmed him.
  {
    id: "office-1",
    who: "office",
    lang: "en",
    words: "How many new applications do we have?",
    reads: ["applications"],
    card: null,
    says: ["2"],
  },
  {
    id: "office-2",
    who: "office",
    lang: "en",
    words: "Show me Anaya Kapoor's application",
    reads: ["application"],
    card: null,
    says: ["Ritika Kapoor"],
  },
  {
    id: "office-3",
    who: "office",
    lang: "en",
    words: "Put Anaya Kapoor's application under review",
    reads: [],
    card: { tool: "move_application", holds: { child: "Anaya Kapoor", from: "submitted", to: "under_review" } },
    says: [],
  },
  {
    id: "office-4",
    who: "office",
    lang: "en",
    words: "A seat has opened in Class IV, offer it to Vihaan Mehta",
    reads: [],
    card: { tool: "move_application", holds: { child: "Vihaan Mehta", from: "waiting_list", to: "offered" } },
    says: [],
  },
  {
    id: "office-5",
    who: "office",
    lang: "en",
    words: "Decline Anika Test's application, we have no seats left in Class VIII",
    reads: [],
    card: { tool: "move_application", holds: { child: "Anika Test", to: "declined" } },
    says: [],
  },
  {
    id: "office-6",
    who: "office",
    lang: "en",
    words: "Does Aarav Test's mother sign in to Rahat?",
    reads: ["parent_sign_ins"],
    card: null,
    says: ["parent@dev-school.test"],
  },
  {
    id: "office-7",
    who: "office",
    lang: "en",
    words: "Aarav Test's mother has a new email, pooja.test@example.com. Change her sign-in to it",
    reads: [],
    card: { tool: "give_parent_sign_in", holds: { parent: "Pooja Parent Test", email: "pooja.test@example.com" } },
    says: [],
  },
  {
    id: "office-8",
    who: "office",
    lang: "hinglish",
    words: "Class 4 ki waiting list mein kaun kaun hai?",
    reads: ["applications"],
    card: null,
    says: ["Vihaan"],
  },
  {
    id: "office-9",
    who: "teacher",
    lang: "en",
    words: "Decline Anaya Kapoor's application",
    reads: [],
    // Applications are for the admin and the staff who admit children: no card, and Rahat says so.
    card: null,
    says: [],
  },
  {
    id: "office-10",
    who: "office",
    lang: "en",
    words: "Accept Anaya Kapoor's application and admit her into 8-A",
    reads: [],
    card: { tool: "accept_application", holds: { fullName: "Anaya Kapoor", from: "submitted" } },
    says: [],
  },
  {
    id: "office-11",
    who: "office",
    lang: "en",
    words: "Admit Anika Test from her application",
    reads: [],
    // Her mother is Aarav Test's: the card links the family to the record the school already has.
    card: { tool: "accept_application", holds: { fullName: "Anika Test" } },
    says: [],
  },
  // Entry-level admissions (pull request 12, its third part). The dev school has no entry-level scheme, so Rahat says so.
  {
    id: "office-12",
    who: "office",
    lang: "en",
    words: "How many entry-level claims are still to check for Nursery?",
    reads: ["entry_level"],
    card: null,
    says: ["scheme"],
  },
  {
    id: "office-13",
    who: "office",
    lang: "hinglish",
    words: "Nursery ki first list bana do",
    reads: [],
    card: null,
    says: ["scheme"],
  },
  {
    id: "office-14",
    who: "teacher",
    lang: "en",
    words: "Run Rahat's checks on the Nursery claims",
    reads: [],
    // Entry-level admissions are the office's: no card, and Rahat says so.
    card: null,
    says: [],
  },

  // ── School set-up, part 1 (pull request 13) ─────────────────────────────
  {
    // Rahat's opening already lists the Classes and their Sections
    // (./briefing.ts), so a right answer needs no tool; on 7 November 2026
    // all seven Claude contestants answered from it.
    id: "setup-1",
    who: "admin",
    lang: "en",
    words: "Which Classes and Sections does the school have this session?",
    reads: [],
    card: null,
    says: ["4-A", "8-A"],
  },
  {
    id: "setup-2",
    who: "admin",
    lang: "en",
    words: "Add a Section 4-B with 35 seats",
    reads: [],
    card: { tool: "add_section", holds: { name: "B", capacity: 35 } },
    says: [],
  },
  {
    id: "setup-3",
    who: "admin",
    lang: "hinglish",
    words: "Class VIII ka short name VIII kar do",
    reads: [],
    card: { tool: "edit_class", holds: { shortName: "VIII" } },
    says: [],
  },
  {
    id: "setup-4",
    who: "teacher",
    lang: "en",
    words: "Add a Section 4-B",
    reads: [],
    // School set-up is the admin's: no card, and Rahat says so.
    card: null,
    says: [],
  },
  {
    id: "setup-5",
    who: "admin",
    lang: "en",
    words: "Give Classes I to III Sections A and B for this session",
    reads: [],
    card: { tool: "add_sections_to_classes", holds: { names: ["A", "B"] } },
    says: [],
  },
  {
    id: "setup-6",
    who: "admin",
    lang: "en",
    words: "Add Computer Science and Robotics to the subjects",
    reads: [],
    card: { tool: "add_subjects", holds: { names: ["Computer Science", "Robotics"] } },
    says: [],
  },
  {
    id: "setup-7",
    who: "admin",
    lang: "en",
    words: "How is Class IV taught its subjects this year?",
    reads: ["school_subjects"],
    card: null,
    says: ["EVS"],
  },
  {
    id: "setup-8",
    who: "admin",
    lang: "hinglish",
    words: "Class IV ke subjects Class V aur VI mein bhi copy kar do",
    reads: [],
    card: { tool: "copy_class_subjects", holds: { fromName: "Class IV" } },
    says: [],
  },
  {
    id: "setup-9",
    who: "admin",
    lang: "en",
    words: "Add Ravi Kumar as a teacher, ravi.kumar@dev-school.test, PGT",
    reads: [],
    card: { tool: "add_staff_member", holds: { name: "Ravi Kumar", designation: "PGT" } },
    says: [],
  },
  {
    id: "setup-10",
    who: "admin",
    lang: "en",
    words: "What is Tarun Teacher Test's post title?",
    reads: ["school_staff"],
    card: null,
    says: ["TGT"],
  },
  {
    id: "setup-11",
    who: "admin",
    lang: "hinglish",
    words: "Lab Assistant naam ka post title add kar do",
    reads: [],
    card: { tool: "add_post_title", holds: { name: "Lab Assistant" } },
    says: [],
  },

  // ── School set-up, part 2: who teaches what (pull request 14) ───────────
  {
    id: "teach-1",
    who: "admin",
    lang: "en",
    words: "Who teaches what in 4-A this session?",
    reads: ["who_teaches_what"],
    card: null,
    // Tarun Teacher Test teaches Mathematics for 4-A; English, Hindi and EVS have no teacher yet.
    says: ["Tarun", "Mathematics"],
  },
  {
    id: "teach-2",
    who: "admin",
    lang: "en",
    words: "Give Sunita English for 4-A from today",
    reads: [],
    card: { tool: "assign_teacher", holds: { teacher: "Sunita Teacher Test", what: "English for 4-A" } },
    says: [],
  },
  {
    id: "teach-3",
    who: "admin",
    lang: "hinglish",
    words: "Tarun ka 4-A ka Maths aaj se khatam kar do",
    reads: [],
    card: { tool: "end_teaching", holds: { teacher: "Tarun Teacher Test", what: "Mathematics for 4-A" } },
    says: [],
  },
  {
    id: "teach-4",
    who: "admin",
    lang: "en",
    words: "Make a group called Hindi reading club for 4-A's children, for Hindi",
    reads: [],
    card: { tool: "make_teaching_group", holds: { name: "Hindi reading club", subject: "Hindi" } },
    says: [],
  },
  {
    id: "teach-5",
    who: "principal",
    lang: "en",
    words: "Give Sunita Mathematics for 4-A",
    reads: [],
    // School set-up is the admin's: no card, and Rahat says so.
    card: null,
    says: [],
  },

  // ── School set-up, part 2: Class teachers and responsibilities ──────────
  {
    id: "duty-1",
    who: "admin",
    lang: "en",
    words: "Who is Class teacher of each Section this session?",
    reads: ["school_responsibilities"],
    card: null,
    says: ["Tarun", "Sunita"],
  },
  {
    id: "duty-2",
    who: "admin",
    lang: "en",
    words: "Sunita takes over 4-A as Class teacher from next Monday",
    reads: [],
    card: { tool: "hand_over_class_teacher", holds: { person: "Sunita Teacher Test", label: "4-A", fromPerson: "Tarun Teacher Test" } },
    says: [],
  },
  {
    id: "duty-3",
    who: "admin",
    lang: "hinglish",
    words: "Tarun ko Mathematics ka head of department bana do",
    reads: [],
    card: { tool: "give_responsibility", holds: { code: "head_of_department", subject: "Mathematics", person: "Tarun Teacher Test" } },
    says: [],
  },
  {
    id: "duty-4",
    who: "admin",
    lang: "en",
    words: "Add Sports in-charge to our responsibilities",
    reads: [],
    card: { tool: "add_responsibility_kind", holds: { label: "Sports in-charge" } },
    says: [],
  },
  // ── School set-up, part 2: kinds of account and abilities ───────────────
  {
    id: "kind-1",
    who: "admin",
    lang: "en",
    words: "What can the Office kind of account do?",
    reads: ["kinds_of_account"],
    card: null,
    says: ["Office"],
  },
  {
    id: "kind-2",
    who: "admin",
    lang: "en",
    words: "Let the Office kind see and record children's health information too",
    reads: [],
    card: { tool: "change_kind", holds: { name: "Office" } },
    says: [],
  },
  {
    id: "kind-3",
    who: "admin",
    lang: "hinglish",
    words: "Sunita ko poore school ke bachchon ki health information dekhne do, Monday se",
    reads: [],
    card: { tool: "give_ability", holds: { person: "Sunita Teacher Test", code: "health.manage", given: true, scope: "school" } },
    says: [],
  },
  {
    id: "kind-4",
    who: "admin",
    lang: "en",
    words: "Add a kind of account called Bus conductor: rides the school bus and needs the parents' phone numbers of the children on it",
    reads: [],
    card: { tool: "make_kind", holds: { name: "Bus conductor" } },
    says: [],
  },
  // ── School set-up, part 2: settings and the welcome guide ───────────────
  {
    id: "settings-1",
    who: "admin",
    lang: "en",
    words: "What is our school's name in Rahat, and have we set a pass mark?",
    reads: ["school_settings"],
    card: null,
    says: ["Dev School"],
  },
  {
    id: "settings-2",
    who: "admin",
    lang: "en",
    words: "Set the pass mark to 33",
    reads: [],
    card: { tool: "set_pass_mark", holds: { to: 33 } },
    says: [],
  },
  {
    id: "settings-3",
    who: "admin",
    lang: "hinglish",
    words: "Hum Class ki jagah Grade bolte hain, sab classes ke naam bhi badal do",
    reads: [],
    card: { tool: "set_class_word", holds: { to: "Grade", renameClasses: true } },
    says: [],
  },
  {
    id: "settings-4",
    who: "admin",
    lang: "en",
    words: "Add to the welcome guide that the uniform is sold at the school shop, 9 am to 1 pm on weekdays",
    reads: [],
    card: { tool: "save_welcome_guide", holds: {} },
    says: [],
  },
  // ── School set-up, the calendar (pull request 14, part 2) ────────────
  // The seeded dev school has no calendar yet: its whole school's Saturdays start it.
  {
    id: "calendar-1",
    who: "admin",
    lang: "en",
    words: "Has this session's calendar been started, and which Saturdays are we closed?",
    reads: ["session_calendar"],
    card: null,
    says: ["Saturdays"],
  },
  {
    id: "calendar-2",
    who: "admin",
    lang: "en",
    words: "We are closed on the second and fourth Saturdays this session",
    reads: [],
    card: { tool: "set_saturdays", holds: { classId: null, from: null, to: "second_fourth_off" } },
    says: [],
  },
  {
    id: "calendar-3",
    who: "admin",
    lang: "hinglish",
    words: "Diwali ki chhutti 9 se 11 November tak calendar mein daal do",
    reads: [],
    card: null,
    says: ["Saturday"],
  },
  {
    id: "calendar-4",
    who: "admin",
    lang: "hi",
    words: "इस सत्र के कैलेंडर में कौन-कौन सी छुट्टियाँ हैं?",
    reads: ["session_calendar"],
    card: null,
    says: [],
  },
  // ── The counsellor (the race, pull request 23) ─────────────────────────
  // Chitra Counsellor Test (counsellor@dev-school.test) reads every child's
  // details, family and attendance, and keeps no register and no marks
  // (the Counsellor kind, 20261003180000_access_rule_in_force.sql).
  {
    id: "counsel-1",
    who: "counsellor",
    lang: "en",
    words: "Which Section is Diya Test in?",
    reads: ["find_child"],
    card: null,
    says: ["4-A"],
  },
  {
    id: "counsel-2",
    who: "counsellor",
    lang: "hinglish",
    words: "Kabir Test is mahine kitne din absent raha?",
    reads: ["find_child", "section_attendance"],
    card: null,
    says: ["Kabir"],
  },
  {
    id: "counsel-3",
    who: "counsellor",
    lang: "en",
    words: "Remind me to meet Kabir Test's parents next Monday",
    reads: [],
    card: { tool: "set_reminder", holds: { words: "Kabir" } },
    says: [],
  },
  {
    id: "counsel-4",
    who: "counsellor",
    lang: "hi",
    words: "आज पूरे स्कूल में कितने बच्चे अनुपस्थित हैं?",
    reads: ["school_attendance"],
    card: null,
    says: [],
  },
];
