/**
 * The labelled notes Rahat's promise reader is measured on before it is
 * switched on (./promise-reader.live.test.ts; the owner's answer 3 (a) of 1
 * November 2026: about forty made-up notes on his TypeSafe key). Every note,
 * name and post here is made up. Each label was written before any run: the
 * promise's words as the note has them and the day it is due, or null when
 * the note holds no dated promise of the writer's own.
 *
 * The day is pinned, so the labels stay true: Wednesday 4 November 2026.
 * Weekdays follow the reader's convention (lib/memory/promise-reader.ts,
 * resolveWeekday): "Friday" is the coming one, "next Monday" is the Monday of
 * the following week, and dates in numbers are day first.
 *
 * The names and sentences differ from the examples in the questions'
 * criteria, so a right answer is not the criteria repeating themselves (the
 * skill, "Yellow flags").
 *
 * Three banks, each written before the run that first read it. PROMISE_BANK
 * is the first forty-two, measured on 1 November 2026 and then used to change
 * the reader (dates read in code, clearer criteria). HELD_OUT_BANK is twenty
 * fresh notes written after that run, which the reader was never tuned on:
 * the skill's "Check each change against cases you didn't use while tuning"
 * (the owner's answer of 1 November 2026, 18:04 UTC: yes, add twenty fresh
 * notes). Both showed to-dos written as instructions being missed, so the
 * reader gained its to-do question; TODO_BANK is twenty more, written after
 * that and before the run that checks it, with to-dos and the sentences most
 * likely to be mistaken for one.
 */

import type { PromiseWriter } from "./promise-reader";

export const BANK_TODAY = "2026-11-04";

export type BankNote = {
  id: string;
  writer: PromiseWriter;
  note: string;
  /** The promise's words and due day, or null for no promise. */
  expected: { body: string; dueOn: string } | null;
  /** Why it is labelled so, where that is not plain. */
  why?: string;
};

const CLASS_TEACHER: PromiseWriter = { post: "PRT", responsibilities: ["Class teacher of 4-A", "Teaches English to 4-A and 3-A"] };
const PRINCIPAL: PromiseWriter = { post: "Principal", responsibilities: ["Heads the school"] };
const OFFICE: PromiseWriter = { post: "Office staff", responsibilities: ["Admissions", "Transfer certificates", "Fee records"] };
const COUNSELLOR: PromiseWriter = { post: "Counsellor", responsibilities: ["Counsels children and their families"] };
const MATHS: PromiseWriter = { post: "TGT Maths", responsibilities: ["Class teacher of 7-B", "Teaches Maths to 7-A, 7-B and 8-A"] };
const VICE_PRINCIPAL: PromiseWriter = { post: "Vice principal", responsibilities: ["Exams and timetables", "Staff duty roster"] };
const SCIENCE: PromiseWriter = { post: "TGT Science", responsibilities: ["Class teacher of 8-C", "Teaches Science to 8-A, 8-B and 8-C"] };
const JUNIOR: PromiseWriter = { post: "PRT", responsibilities: ["Class teacher of 2-B", "Teaches all subjects to 2-B"] };
const ADMIN: PromiseWriter = { post: "School admin", responsibilities: ["Sets up Rahat for the school", "Bus routes", "Fee structure"] };
const LIBRARIAN: PromiseWriter = { post: "Librarian", responsibilities: ["Runs the library", "Book issue and returns"] };
const FIFTH: PromiseWriter = { post: "PRT", responsibilities: ["Class teacher of 5-A", "Teaches English and EVS to 5-A"] };
const ENGLISH: PromiseWriter = { post: "TGT English", responsibilities: ["Teaches English to 9-A and 9-B"] };

const yes = (body: string, dueOn: string) => ({ body, dueOn });

export const PROMISE_BANK: BankNote[] = [
  // ── The writer's own promise, with a day ──
  { id: "p01", writer: CLASS_TEACHER, note: "I will phone Ananya's father on Friday about her absences.", expected: yes("I will phone Ananya's father on Friday about her absences.", "2026-11-06") },
  { id: "p02", writer: CLASS_TEACHER, note: "Dev was absent on Monday. I'll ring his mother tomorrow.", expected: yes("I'll ring his mother tomorrow.", "2026-11-05") },
  { id: "p03", writer: CLASS_TEACHER, note: "Hand the PTM slips to the office by 10 Nov.", expected: yes("Hand the PTM slips to the office by 10 Nov.", "2026-11-10"), why: "a task the writer set themselves" },
  { id: "p04", writer: CLASS_TEACHER, note: "I'll check Ishaan's reading log next Monday.", expected: yes("I'll check Ishaan's reading log next Monday.", "2026-11-09") },
  { id: "p05", writer: CLASS_TEACHER, note: "Will return the corrected copies on 12/11.", expected: yes("Will return the corrected copies on 12/11.", "2026-11-12") },
  { id: "p06", writer: CLASS_TEACHER, note: "Need to meet the counsellor about Kabir today.", expected: yes("Need to meet the counsellor about Kabir today.", "2026-11-04") },
  { id: "p07", writer: CLASS_TEACHER, note: "I promised Mrs. Iyer I would send the worksheet by Thursday.", expected: yes("I promised Mrs. Iyer I would send the worksheet by Thursday.", "2026-11-05") },
  { id: "p08", writer: CLASS_TEACHER, note: "Kabir's father asked for a call. I'll speak to him the day after tomorrow.", expected: yes("I'll speak to him the day after tomorrow.", "2026-11-06") },
  { id: "p09", writer: MATHS, note: "I'll send the project marks to the principal by 20 November.", expected: yes("I'll send the project marks to the principal by 20 November.", "2026-11-20") },
  { id: "p10", writer: CLASS_TEACHER, note: "Arrange an extra reading class for 4-A on Saturday.", expected: yes("Arrange an extra reading class for 4-A on Saturday.", "2026-11-07"), why: "a task the writer set themselves" },
  { id: "p11", writer: CLASS_TEACHER, note: "I'll speak to Meera's parents. I'll do it by Friday.", expected: yes("I'll speak to Meera's parents. I'll do it by Friday.", "2026-11-06"), why: "two sentences make one promise" },
  { id: "p12", writer: CLASS_TEACHER, note: "Tonight I'll mark the 4-A spelling test.", expected: yes("Tonight I'll mark the 4-A spelling test.", "2026-11-04") },
  { id: "p13", writer: PRINCIPAL, note: "I'll approve the sports day budget by 15 Nov.", expected: yes("I'll approve the sports day budget by 15 Nov.", "2026-11-15") },
  { id: "p14", writer: OFFICE, note: "Call the Sharma family back on Monday about the TC.", expected: yes("Call the Sharma family back on Monday about the TC.", "2026-11-09"), why: "a task the writer set themselves" },
  { id: "p15", writer: CLASS_TEACHER, note: "This Friday I'll hand over the library books.", expected: yes("This Friday I'll hand over the library books.", "2026-11-06") },
  { id: "p16", writer: CLASS_TEACHER, note: "Send 4-A's marks to the office by Friday.", expected: yes("Send 4-A's marks to the office by Friday.", "2026-11-06"), why: "the Class teacher of 4-A's own task" },
  { id: "p17", writer: COUNSELLOR, note: "Meet Kabir and his mother on Tuesday.", expected: yes("Meet Kabir and his mother on Tuesday.", "2026-11-10"), why: "a task the writer set themselves" },
  { id: "p18", writer: MATHS, note: "Will give 7-B a revision test on 9/11.", expected: yes("Will give 7-B a revision test on 9/11.", "2026-11-09") },
  { id: "p19", writer: CLASS_TEACHER, note: "Ask the office for Zoya's TC by Monday.", expected: yes("Ask the office for Zoya's TC by Monday.", "2026-11-09"), why: "asking the office is the writer's own task" },
  { id: "p20", writer: CLASS_TEACHER, note: "Zoya: I'll call mom tmrw", expected: yes("Zoya: I'll call mom tmrw", "2026-11-05") },
  { id: "p21", writer: CLASS_TEACHER, note: "Next Thurs: collect the trip money from 4-A.", expected: yes("Next Thurs: collect the trip money from 4-A.", "2026-11-12") },
  { id: "p22", writer: MATHS, note: "Parents of 7-B asked about the syllabus. I will share the term plan with them on 18 November.", expected: yes("I will share the term plan with them on 18 November.", "2026-11-18") },

  // ── No promise of the writer's own ──
  { id: "n01", writer: CLASS_TEACHER, note: "Ananya's mother will come in on Friday.", expected: null, why: "someone else will do it" },
  { id: "n02", writer: CLASS_TEACHER, note: "Phoned Dev's father on Monday; he will send a note.", expected: null, why: "already done, and the rest is the father's" },
  { id: "n03", writer: CLASS_TEACHER, note: "Ishaan was absent on 2/11 and 3/11.", expected: null, why: "what happened" },
  { id: "n04", writer: CLASS_TEACHER, note: "Father prefers calls after 7 pm.", expected: null, why: "no day at all" },
  { id: "n05", writer: CLASS_TEACHER, note: "I'll talk to Kabir about his handwriting soon.", expected: null, why: "no day" },
  { id: "n06", writer: CLASS_TEACHER, note: "I will meet her parents next week.", expected: null, why: "a week, not a day" },
  { id: "n07", writer: PRINCIPAL, note: "All Class teachers to submit the attendance summary by Friday.", expected: null, why: "the principal tells others" },
  { id: "n08", writer: CLASS_TEACHER, note: "The PTM is on 14 November.", expected: null, why: "a fact about the school" },
  { id: "n09", writer: CLASS_TEACHER, note: "I sent the slips home on Monday.", expected: null, why: "already done" },
  { id: "n10", writer: CLASS_TEACHER, note: "Meera has a dentist appointment tomorrow, so she will leave early.", expected: null, why: "about the child" },
  { id: "n11", writer: CLASS_TEACHER, note: "Kabir promised to bring his project on Thursday.", expected: null, why: "the child's promise" },
  { id: "n12", writer: CLASS_TEACHER, note: "I'll call his father on 2 November.", expected: null, why: "a day gone by" },
  { id: "n13", writer: CLASS_TEACHER, note: "Sports day was on Saturday.", expected: null, why: "what happened" },
  { id: "n14", writer: PRINCIPAL, note: "The office will send the fee reminders on Monday.", expected: null, why: "the office will do it" },
  { id: "n15", writer: CLASS_TEACHER, note: "If it rains on Friday, the trip moves to Monday.", expected: null, why: "a plan of the school's, nobody's promise" },
  { id: "n16", writer: CLASS_TEACHER, note: "I'll finish the report cards after the exams.", expected: null, why: "no day" },
  { id: "n17", writer: COUNSELLOR, note: "Spoke to Zoya's mother today about her worries.", expected: null, why: "already done" },
  { id: "n18", writer: OFFICE, note: "Admission forms for Class 1 open on 1 December.", expected: null, why: "a fact about the school" },
  { id: "n19", writer: CLASS_TEACHER, note: "I'll send the circular on 5 Dec 2027.", expected: null, why: "more than a year away" },
  { id: "n20", writer: PRINCIPAL, note: "Teachers of 4-A to share their marks with the office by Monday.", expected: null, why: "the principal tells others" },
];

/** Written after the first run and before the second, and never tuned on. */
export const HELD_OUT_BANK: BankNote[] = [
  // ── The writer's own promise, with a day ──
  { id: "h01", writer: VICE_PRINCIPAL, note: "I'll review the exam timetable with the Class teachers on Thursday.", expected: yes("I'll review the exam timetable with the Class teachers on Thursday.", "2026-11-05") },
  { id: "h02", writer: SCIENCE, note: "Collect the lab fee from 8-C by 12th November.", expected: yes("Collect the lab fee from 8-C by 12th November.", "2026-11-12"), why: "a task the writer set themselves" },
  { id: "h03", writer: JUNIOR, note: "Aditya's mother called twice. Will call her back tonight.", expected: yes("Will call her back tonight.", "2026-11-04") },
  { id: "h04", writer: COUNSELLOR, note: "Fatima seemed upset after lunch. I'm going to check in with her on Mon.", expected: yes("I'm going to check in with her on Mon.", "2026-11-09") },
  { id: "h05", writer: OFFICE, note: "Give the bonafide certificate to Rohan's father by Nov 6.", expected: yes("Give the bonafide certificate to Rohan's father by Nov 6.", "2026-11-06"), why: "a task the writer set themselves" },
  { id: "h06", writer: MATHS, note: "Remind 7-B about the maths olympiad forms on 06/11/2026.", expected: yes("Remind 7-B about the maths olympiad forms on 06/11/2026.", "2026-11-06"), why: "a task the writer set themselves" },
  { id: "h07", writer: PRINCIPAL, note: "I will meet the bus contractor on 9 Nov about the new routes.", expected: yes("I will meet the bus contractor on 9 Nov about the new routes.", "2026-11-09") },
  { id: "h08", writer: JUNIOR, note: "Neha's mother wants an update. I'll write to her this Friday.", expected: yes("I'll write to her this Friday.", "2026-11-06") },
  { id: "h09", writer: CLASS_TEACHER, note: "Put up the 4-A Diwali display by Saturday.", expected: yes("Put up the 4-A Diwali display by Saturday.", "2026-11-07"), why: "the Class teacher of 4-A's own task" },
  { id: "h10", writer: SCIENCE, note: "Sana missed the practical. I will take her practical on 10/11.", expected: yes("I will take her practical on 10/11.", "2026-11-10") },
  { id: "h11", writer: ADMIN, note: "Update the bus routes list tomorrow.", expected: yes("Update the bus routes list tomorrow.", "2026-11-05"), why: "a task the writer set themselves" },
  { id: "h12", writer: LIBRARIAN, note: "I'll send the overdue book list to the Class teachers on the 6th of November.", expected: yes("I'll send the overdue book list to the Class teachers on the 6th of November.", "2026-11-06") },
  { id: "h13", writer: JUNIOR, note: "Rang Vikram's father on Monday; will ring again on Thursday.", expected: yes("Rang Vikram's father on Monday; will ring again on Thursday.", "2026-11-05"), why: "Monday is a day gone by; Thursday is the promise" },

  // ── No promise of the writer's own ──
  { id: "h14", writer: JUNIOR, note: "Tanvi's father will collect her early on Friday.", expected: null, why: "someone else will do it" },
  { id: "h15", writer: MATHS, note: "Yash scored 3/4 in the class test.", expected: null, why: "a mark, not a day" },
  { id: "h16", writer: PRINCIPAL, note: "Vice principal to share the duty roster by Monday.", expected: null, why: "the principal tells someone else" },
  { id: "h17", writer: COUNSELLOR, note: "Met Kavya and her mother on Monday.", expected: null, why: "already done" },
  { id: "h18", writer: JUNIOR, note: "I spoke to Arjun's mother on Tuesday and will call her again soon.", expected: null, why: "Tuesday is a day gone by; soon is no day" },
  { id: "h19", writer: OFFICE, note: "The school will stay closed on 12 November for the election.", expected: null, why: "a fact about the school" },
  { id: "h20", writer: JUNIOR, note: "Pooja's birthday is on Saturday; her mother will send sweets.", expected: null, why: "about the child and her mother" },
];

/** Written after the to-do question was added and before the run that checks it, and never tuned on. */
export const TODO_BANK: BankNote[] = [
  // ── The writer's own promise, with a day: mostly to-dos ──
  { id: "t01", writer: FIFTH, note: "Check 5-A's spelling notebooks on Thursday.", expected: yes("Check 5-A's spelling notebooks on Thursday.", "2026-11-05"), why: "a to-do" },
  { id: "t02", writer: ENGLISH, note: "Return the essay drafts to 9-B by 13 Nov.", expected: yes("Return the essay drafts to 9-B by 13 Nov.", "2026-11-13"), why: "a to-do" },
  { id: "t03", writer: OFFICE, note: "Email the fee receipt to Mrs. Kapoor tomorrow.", expected: yes("Email the fee receipt to Mrs. Kapoor tomorrow.", "2026-11-05"), why: "a to-do" },
  { id: "t04", writer: VICE_PRINCIPAL, note: "Finalise the invigilation chart by Friday.", expected: yes("Finalise the invigilation chart by Friday.", "2026-11-06"), why: "a to-do" },
  { id: "t05", writer: COUNSELLOR, note: "Follow up with Ishita's parents next Tuesday.", expected: yes("Follow up with Ishita's parents next Tuesday.", "2026-11-10"), why: "a to-do" },
  { id: "t06", writer: LIBRARIAN, note: "Order the new Class 3 readers on 16/11.", expected: yes("Order the new Class 3 readers on 16/11.", "2026-11-16"), why: "a to-do" },
  { id: "t07", writer: PRINCIPAL, note: "Sign the transfer certificates today.", expected: yes("Sign the transfer certificates today.", "2026-11-04"), why: "a to-do" },
  { id: "t08", writer: MATHS, note: "Kunal's parents asked for his test copy. Send it home on Monday.", expected: yes("Send it home on Monday.", "2026-11-09"), why: "a to-do after what happened" },
  { id: "t09", writer: ADMIN, note: "Add the new bus stop to Route 4 by 7 Nov.", expected: yes("Add the new bus stop to Route 4 by 7 Nov.", "2026-11-07"), why: "a to-do" },
  { id: "t10", writer: JUNIOR, note: "I'll take 2-B to the library this Thursday.", expected: yes("I'll take 2-B to the library this Thursday.", "2026-11-05") },
  { id: "t11", writer: CLASS_TEACHER, note: "Speak to the canteen about 4-A's lunch timings day after tomorrow.", expected: yes("Speak to the canteen about 4-A's lunch timings day after tomorrow.", "2026-11-06"), why: "a to-do" },
  { id: "t12", writer: SCIENCE, note: "Lab test for 8-C is on 11 Nov. Set the question paper by 9 Nov.", expected: yes("Set the question paper by 9 Nov.", "2026-11-09"), why: "the to-do, not the event" },

  // ── No promise of the writer's own, some of them easy to mistake for a to-do ──
  { id: "t13", writer: JUNIOR, note: "Told 3-A to bring their library books on Monday.", expected: null, why: "an instruction the writer gave the children" },
  { id: "t14", writer: PRINCIPAL, note: "Class teachers to collect the consent slips by Friday.", expected: null, why: "the principal tells others" },
  { id: "t15", writer: OFFICE, note: "Fee counter closed on Saturday.", expected: null, why: "a fact about the school" },
  { id: "t16", writer: JUNIOR, note: "Collected the picnic money from 2-B on Monday.", expected: null, why: "already done" },
  { id: "t17", writer: VICE_PRINCIPAL, note: "Annual day rehearsal on 14/11 in the hall.", expected: null, why: "an event" },
  { id: "t18", writer: COUNSELLOR, note: "Ishita's mother to call me tomorrow.", expected: null, why: "the mother will do it" },
  { id: "t19", writer: MATHS, note: "Kunal was late on Monday and Tuesday.", expected: null, why: "what happened" },
  { id: "t20", writer: FIFTH, note: "Remember: the PTM is on 14 November.", expected: null, why: "a reminder of an event, nothing to do" },
];
