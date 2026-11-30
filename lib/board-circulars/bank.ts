/**
 * The bank of past CBSE circulars (docs/board-circulars.md, "The reader"): thirty
 * circulars from CBSE's "Latest @ CBSE" list, 22 July to 17 November 2026, each
 * marked by hand with what a principal should take from it. The reader's lines
 * (./judgments.ts, ASKS_LINE and YES_LINE) are set from it, and the paid check
 * `npm run circulars:read` (./reader.live.test.ts) reads every one of them and
 * compares.
 *
 * Marked on 28 November 2026 by a Claude reader working from the PDFs, not by a
 * person; the owner may glance at it and change any mark. `actByWords` is the
 * circular's own phrase for its last date, and `actBy` is what Rahat's code
 * reads from it (./dates.ts): no. 3 gives "within 15 days from the date of the
 * letter", which the code never works out, so it is marked "act, no date
 * given", as Rahat would show it.
 *
 * `close` marks a call the marker found close: the check reports those apart.
 */

import type { Action, Stage } from "./judgments";

export type BankCircular = {
  n: number;
  url: string;
  title: string;
  publishedOn: string;
  action: Action;
  actBy: string | null;
  actByWords: string | null;
  stages: Stage[];
  everyClass: boolean;
  aboutAssessment: boolean;
  close: boolean;
  note: string;
};

const D = "https://www.cbse.gov.in/cbsenew/documents/";
const SS: Stage[] = ["secondary", "senior_secondary"];

export const CIRCULAR_BANK: readonly BankCircular[] = [
  { n: 1, url: `${D}CBSE_PRASHAST_Portal_17112026.pdf`, title: "Screening of Sensitization Module on Inclusive Education for School Staff through PRASHAST Portal", publishedOn: "2026-11-17", action: "by_date", actBy: "2026-12-03", actByWords: "at the earliest latest by 3rd December 2026", stages: [], everyClass: true, aboutAssessment: false, close: false, note: "Staff must screen the 30-minute inclusive education module by 3 December 2026." },
  { n: 2, url: `${D}TRG_MITRA_23_17112026.pdf`, title: "Enrolment of Experienced Teachers as Mentors under MITRA", publishedOn: "2026-11-17", action: "no_date", actBy: null, actByWords: null, stages: [], everyClass: true, aboutAssessment: false, close: false, note: "Enrol 3-5 experienced teachers as mentors on the NMM portal; no last date." },
  { n: 3, url: `${D}IPS_Spot_Evalu_2526_13112026.pdf`, title: "Providing OSM Evaluation Data on IPS Spot Evaluation Portal 2026", publishedOn: "2026-11-13", action: "no_date", actBy: null, actByWords: "within 15 days from the date of the letter", stages: SS, everyClass: false, aboutAssessment: true, close: true, note: "For spot evaluation centres' supervisors; the date is a count of days the code does not work out." },
  { n: 4, url: `${D}Datesheet_ClassX%20_XII_2027_Main_06112026.pdf`, title: "Date sheet Class X and XII 2027", publishedOn: "2026-11-06", action: "info", actBy: null, actByWords: null, stages: SS, everyClass: false, aboutAssessment: true, close: false, note: "The Board exam date sheets; nothing asked." },
  { n: 5, url: `${D}Notification_Result_XII_Special%20Examination_West%20Asia_06112026.pdf`, title: "Result notification XII special examination West Asia", publishedOn: "2026-11-06", action: "info", actBy: null, actByWords: null, stages: ["senior_secondary"], everyClass: false, aboutAssessment: true, close: false, note: "A result is on DigiLocker; for candidates." },
  { n: 6, url: `${D}Circular_Marks_Bifurcation_06112026%20-.pdf`, title: "Marks bifurcation", publishedOn: "2026-11-06", action: "info", actBy: null, actByWords: null, stages: SS, everyClass: false, aboutAssessment: true, close: true, note: "Subject-wise split of theory, practical and internal marks; 'for information and action' but no task or date." },
  { n: 7, url: `${D}Circular_Practical_Examination_Winter_Bound_05112026.pdf`, title: "Practical examination winter-bound schools", publishedOn: "2026-11-05", action: "by_date", actBy: "2026-12-19", actByWords: "from 9th November 2026 (Monday) to 19th December 2026 (Saturday)", stages: SS, everyClass: false, aboutAssessment: true, close: false, note: "Winter-bound schools conduct practicals and upload marks by 19 December 2026." },
  { n: 8, url: `${D}LOC_Correction_2026_27_02112026.pdf`, title: "LOC correction 2026-27", publishedOn: "2026-11-02", action: "by_date", actBy: "2026-11-07", actByWords: "02.11.2026 (Monday) to 07.11.2026 (Saturday)", stages: SS, everyClass: false, aboutAssessment: true, close: false, note: "Corrections to the Board exam candidate list by 7 November 2026." },
  { n: 9, url: `${D}Experience_Centre_Opening_Circular_30102026.pdf`, title: "Visit of students to the CBSE Experience Centre", publishedOn: "2026-10-30", action: "info", actBy: null, actByWords: null, stages: [], everyClass: true, aboutAssessment: false, close: false, note: "An optional invitation to book visits." },
  { n: 10, url: "https://cbseacademic.nic.in/web_material/Circulars/2026/70_Circular_2026.pdf", title: "Scheme of Studies for Class IX 2026-27", publishedOn: "2026-10-29", action: "info", actBy: null, actByWords: null, stages: ["secondary"], everyClass: false, aboutAssessment: true, close: false, note: "The scheme of studies and assessment for Class IX; only to be passed on." },
  { n: 11, url: `${D}Reminder_6_Submission_LOC_21102026.pdf`, title: "Reminder 6: Today is the last date for submission of LOC", publishedOn: "2026-10-21", action: "by_date", actBy: "2026-10-21", actByWords: "the last date for submission of LOC is 21.10.2026 i.e. today with the normal fee", stages: SS, everyClass: false, aboutAssessment: true, close: false, note: "The day of issue is the last date." },
  { n: 12, url: `${D}Reminder_3_Submission_LOC_16102026.pdf`, title: "Reminder 3: submission of LOC", publishedOn: "2026-10-16", action: "by_date", actBy: "2026-10-21", actByWords: "the last date for submission of LOC is 21.10.2026 with the normal fee", stages: SS, everyClass: false, aboutAssessment: true, close: false, note: "Five days left to submit the LOC." },
  { n: 13, url: `${D}Date_Sheet_Special_Examinations_09102026.pdf`, title: "Date sheet special examinations West Asia", publishedOn: "2026-10-09", action: "info", actBy: null, actByWords: null, stages: ["senior_secondary"], everyClass: false, aboutAssessment: true, close: false, note: "For West Asia candidates; nothing for schools." },
  { n: 14, url: `${D}Reminder_1_Following_accuracy_timeliness_LOC_2627_09102026.pdf`, title: "Accuracy and timeliness of LOC", publishedOn: "2026-10-09", action: "by_date", actBy: "2026-10-21", actByWords: "adhere to the last date i.e 21.10.2026 (Wednesday)", stages: SS, everyClass: false, aboutAssessment: true, close: false, note: "Accurate LOC data by 21 October 2026." },
  { n: 15, url: `${D}SUBMISSION_FORMS_PRIVATE_X_2627_07102026.pdf`, title: "Submission of forms, private candidates Class X", publishedOn: "2026-10-07", action: "info", actBy: null, actByWords: null, stages: ["secondary"], everyClass: false, aboutAssessment: true, close: false, note: "Private candidates apply themselves; schools asked nothing." },
  { n: 16, url: `${D}21_Circular_2026_07102026.pdf`, title: "Circular 21 of 2026 (Rerun of Second Cycle of NISHTHA Courses during 2026-27)", publishedOn: "2026-10-07", action: "by_date", actBy: "2027-03-10", actByWords: "10 March, 2027", stages: [], everyClass: true, aboutAssessment: false, close: true, note: "Encourage teachers to enrol by 10 March 2027; a request." },
  { n: 17, url: `${D}20_Circular_2026_05102026.pdf`, title: "Circular 20 of 2026 (Screening of Sensitization Module on Inclusive Education, 7 Oct 2026)", publishedOn: "2026-10-05", action: "by_date", actBy: "2026-10-07", actByWords: "Date: 7 October, 2026", stages: [], everyClass: true, aboutAssessment: false, close: false, note: "All staff view the module on 7 October 2026." },
  { n: 18, url: `${D}Promoting_Digital_Payment_01102026.pdf`, title: "Promoting digital payment", publishedOn: "2026-10-01", action: "no_date", actBy: null, actByWords: null, stages: [], everyClass: true, aboutAssessment: false, close: true, note: "Advised to promote digital payments; no date." },
  { n: 19, url: `${D}Press_Release_LOC_Webinar_29092026.pdf`, title: "Press release LOC webinar", publishedOn: "2026-09-29", action: "info", actBy: null, actByWords: null, stages: SS, everyClass: false, aboutAssessment: true, close: false, note: "Reports a webinar; no task." },
  { n: 20, url: `${D}Streamling_Process_Corrections_23092026.pdf`, title: "Streamlining process of corrections", publishedOn: "2026-09-23", action: "no_date", actBy: null, actByWords: null, stages: SS, everyClass: false, aboutAssessment: false, close: false, note: "Keep students' details correct and send certified records with corrections." },
  { n: 21, url: `${D}PUBLIC_NOTICE_Rev_NSP_22092026.pdf`, title: "Public notice NSP", publishedOn: "2026-09-22", action: "no_date", actBy: null, actByWords: null, stages: [], everyClass: true, aboutAssessment: false, close: false, note: "Pass the scholarship portal notice on to students and parents." },
  { n: 22, url: `${D}LOC_2627_21092026.pdf`, title: "LOC 2026-27", publishedOn: "2026-09-21", action: "by_date", actBy: "2026-10-30", actByWords: "22.10.2026 (THURSDAY) to 30.10.2026 (FRIDAY)", stages: SS, everyClass: false, aboutAssessment: true, close: false, note: "The LOC, with late fee, by 30 October 2026 (normal fee by 21 October)." },
  { n: 23, url: `${D}CBSE_Talkthone_Nasha_Mukt_Yuva_16092026.pdf`, title: "Talkathon Nasha Mukt Yuva", publishedOn: "2026-09-16", action: "by_date", actBy: "2026-09-20", actByWords: "from 16th to 20th September 2026", stages: [], everyClass: true, aboutAssessment: false, close: true, note: "Awareness activities 16 to 20 September 2026; a request." },
  { n: 24, url: `${D}131_Notification_2026_Webinar_Career_Guidance_16092026.pdf`, title: "Webinar career guidance", publishedOn: "2026-09-16", action: "by_date", actBy: "2026-09-16", actByWords: "16th September 2026, Wednesday", stages: ["secondary"], everyClass: false, aboutAssessment: false, close: false, note: "Pass on the webinar of 16 September 2026." },
  { n: 25, url: `${D}LOC_Prior_Information_10092026.pdf`, title: "LOC prior information", publishedOn: "2026-09-10", action: "no_date", actBy: null, actByWords: null, stages: SS, everyClass: false, aboutAssessment: true, close: false, note: "Have students' details ready before registration and the LOC open." },
  { n: 26, url: `${D}18_Circular_2026_01092026.pdf`, title: "Circular 18 of 2026 (Extension of date for registration, CBSE National Teachers' Conference 2026)", publishedOn: "2026-09-01", action: "by_date", actBy: "2026-09-10", actByWords: "The last date of registration for the NTC 2026 stands extended till 10.09.2026.", stages: [], everyClass: true, aboutAssessment: false, close: false, note: "Register for the conference by 10 September 2026." },
  { n: 27, url: `${D}16_Circular_2026_13082026.pdf`, title: "Circular 16 of 2026 (845+ Virtual Labs and digital resources on DIKSHA)", publishedOn: "2026-08-13", action: "no_date", actBy: null, actByWords: null, stages: [], everyClass: true, aboutAssessment: false, close: true, note: "Encourage use of virtual labs; no date." },
  { n: 28, url: `${D}15_Circular_2026_13082026.pdf`, title: "Circular 15 of 2026 (Enrollment in NISHTHA Courses during 2026-27 Cycle 1)", publishedOn: "2026-08-13", action: "by_date", actBy: "2026-08-31", actByWords: "31 August, 2026", stages: [], everyClass: true, aboutAssessment: false, close: true, note: "Encourage teachers to enrol by 31 August 2026; a request." },
  { n: 29, url: `${D}14_Circular_2026_05082026.pdf`, title: "Circular 14 of 2026 (3030 Eklavya CT and AI online series)", publishedOn: "2026-08-05", action: "info", actBy: null, actByWords: null, stages: ["middle", "secondary", "senior_secondary"], everyClass: false, aboutAssessment: false, close: false, note: "A voluntary online series for Class 6 and above." },
  { n: 30, url: `${D}Guidelines_Conducting_Practical_Examinations_Supplementary_22072026.pdf`, title: "Guidelines conducting practical examinations supplementary", publishedOn: "2026-07-22", action: "by_date", actBy: "2026-08-04", actByWords: "from 29th July to 04th August 2026", stages: ["senior_secondary"], everyClass: false, aboutAssessment: true, close: false, note: "Supplementary Class XII practicals 29 July to 4 August 2026, marks uploaded the same day." },
];
