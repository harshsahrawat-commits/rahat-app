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
