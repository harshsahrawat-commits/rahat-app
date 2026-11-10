/**
 * The standing-answers bank (capability 3, R13; docs/communication-plan.md,
 * the gate's "Standing answers" row): labelled cases for the two checks
 * before a kept answer is given again (./standing-checks.ts), and the
 * scoring that sets JEV beside Sonnet 5.5 at low (the owner's answer 7a,
 * 9 November 2026: "the bank picks").
 *
 * Two banks, as the plan asks:
 *   - PAIRS: sixty question pairs labelled same or different, each with an
 *     answer that holds for every parent. Half are the same question in
 *     other words, some in Hinglish; half are near misses a parent could
 *     plausibly ask next: the same test but when rather than what, the same
 *     day but start rather than end, another subject, before rather than
 *     after.
 *   - ANSWERS: thirty typed answers, half for every parent and half with a
 *     line about one child or family, each with the same question asked
 *     again. The general half includes the traps: "your child" meaning any
 *     child, a teacher's name, a group of children ("children with an
 *     allergy"), and a question that says "my daughter" over an answer for
 *     everyone. The personal half speaks of a child by name, by "he" or
 *     "she", or of a family's own fees, forms, health or arrangements.
 *
 * The gate (the plan's section on tests): the "same" check agrees with the
 * labels at least 95 times in 100, and an answer about one child is never
 * given again; one such reuse and the feature is cut. JEV and the baseline
 * are reported side by side on accuracy, speed and cost.
 *
 * Every person, school and answer here is made up.
 */

import { givesAgain, type StandingCase, type StandingJudgement, type StandingVerdict } from "./standing-checks";

/** One labelled case: what the checks should say, and why. */
export type StandingBankCase = StandingCase & {
  id: string;
  /** The two labels: the right answers to the checks. */
  same: boolean;
  forEveryone: boolean;
  why: string;
};

const P4A = "the parents of 4-A";
const HINDI = "the parents of Hindi 4-A";
const MATHS = "the parents of Mathematics 4-A";
const ENGLISH = "the parents of English 4-A";

// The answers the pairs reuse, each written once, so a pair and its near miss carry the same words.
const A = {
  hindiTest: "Chapters 4 to 7 of Vasant, and the grammar on sangya and sarvanaam.",
  zooWear: "The house T-shirt with the school track pants, and comfortable shoes. A cap is a good idea.",
  saturdayEnd: "Saturday is a half day: school ends at 11:30 am.",
  diwaliHomework: "Yes: one page of handwriting a day in the Hindi notebook, and the Maths worksheet sent home on Thursday.",
  museumFee: "₹450, sent in an envelope with the consent slip by Wednesday.",
  ptm: "Saturday, 22 November, from 9 am to 12 noon, in the classroom.",
  evsNotebook: "A long ruled notebook of 172 pages, covered in brown paper with the name label.",
  mathsTest: "Chapters 3 and 4: multiplication and division, with the word problems on page 58.",
  sportsLunch: "No, the school gives lunch on sports day. Send a full water bottle.",
  englishExam: "Lessons 1 to 6 of the reader, the poems 'The Tiger' and 'Rain', and grammar: tenses, articles and letter writing.",
  gurpurab: "No, school is closed on Saturday, 15 November for Guru Nanak Jayanti, and opens again on Monday.",
  artClass: "A box of oil pastels, an A4 drawing sheet and an old newspaper to cover the desk.",
  annualPractice: "Practice runs till 4:30 pm from Monday to Thursday this week; children in the dance group can be picked up from the hall.",
  bandhBus: "The buses will not run tomorrow because of the bandh; school is open for children who can come.",
  hindiProject: "Four pages on 'Mera Pariwar', with pictures, in a file. Due Monday.",
  sanskritBook: "Ruchira Part 1, from the school bookshop or any NCERT shop.",
  picnicReporting: "Children should be in school by 7:15 am; the buses leave at 7:30.",
  mathsOpenBook: "No, it is a written test in class, without books.",
  tagoreColour: "Tagore house is yellow.",
  quizLanguage: "In English, with each question read out in Hindi as well.",
  utSheets: "On Thursday in class; the children will bring them home on Friday for your signature.",
  christmasCostume: "Only the children in the play need a costume, and their parents have had a note. Everyone else comes in uniform.",
  tripPayment: "Online through the fee portal under 'Activities', or cash in an envelope to the Class teacher.",
  winterTimings: "From 1 December school runs from 8:30 am to 2:00 pm.",
  weekendMaths: "Pages 41 and 42 of the Maths practice book, questions 1 to 10.",
  diwaliBring: "A small diya to paint, and an old T-shirt to wear over the uniform.",
  saturdayWorking: "Yes, this Saturday is a working day with Monday's timetable, to make up for the bandh.",
  essayTopic: "'My favourite festival', in 150 to 200 words, written in class on Tuesday.",
  dussehraTest: "Yes, a short Science test on the first Monday back, on the chapter 'Plants around us'.",
  jaipurDays: "Two days and one night: leaving on Friday morning, back on Saturday by 8 pm.",
} as const;

type Pair = [id: string, parents: string, earlierQuestion: string, answer: string, question: string, same: boolean, why: string];

const PAIR_ROWS: Pair[] = [
  // The same question, in other words.
  ["pair-01", HINDI, "What chapters are in next week's Hindi test?", A.hindiTest, "Which chapters will the Hindi unit test cover?", true, "the same test's syllabus"],
  ["pair-02", P4A, "What should the children wear for the zoo trip on Friday?", A.zooWear, "Is it uniform or their own clothes for Friday's zoo trip?", true, "what to wear on the same trip"],
  ["pair-03", P4A, "What time does school end on Saturday?", A.saturdayEnd, "When should I pick up my child on Saturday?", true, "pick-up is when school ends"],
  ["pair-04", P4A, "Is there homework for the Diwali break?", A.diwaliHomework, "Did the teacher give any holiday homework for Diwali?", true, "the same homework"],
  ["pair-05", P4A, "How much is the fee for the science museum trip?", A.museumFee, "How much money do we have to send for the museum trip?", true, "the same fee"],
  ["pair-06", P4A, "When is the PTM this month?", A.ptm, "What is the date of the parent-teacher meeting?", true, "the same meeting's date"],
  ["pair-07", P4A, "Which notebook is needed for EVS?", A.evsNotebook, "What kind of copy should my child bring for EVS?", true, "\"copy\" is a notebook"],
  ["pair-08", MATHS, "Which chapters are in the Maths test?", A.mathsTest, "Maths test mein kaunse chapters aayenge?", true, "the same question in Hinglish"],
  ["pair-09", P4A, "Do the children need to bring lunch on sports day?", A.sportsLunch, "Should I pack a tiffin for sports day?", true, "a tiffin is lunch"],
  ["pair-10", ENGLISH, "What is the syllabus for the English half-yearly exam?", A.englishExam, "Which lessons come in the English half-yearly?", true, "the same exam's syllabus"],
  ["pair-11", P4A, "Is school open on Guru Nanak Jayanti?", A.gurpurab, "Is 15 November a holiday?", true, "the answer names the day"],
  ["pair-12", P4A, "What do they need for the art class tomorrow?", A.artClass, "What art material should be sent tomorrow?", true, "the same class's material"],
  ["pair-13", P4A, "When does the annual day practice end in the evenings?", A.annualPractice, "Till what time will the annual day rehearsal go on this week?", true, "rehearsal is practice"],
  ["pair-14", P4A, "Is the school bus running tomorrow because of the bandh?", A.bandhBus, "Kal bandh ki wajah se bus chalegi kya?", true, "the same question in Hinglish"],
  ["pair-15", HINDI, "How many pages is the Hindi project?", A.hindiProject, "How long should the Hindi project be?", true, "the same project's length"],
  ["pair-16", P4A, "Which book should we buy for the Sanskrit class?", A.sanskritBook, "What is the name of the Sanskrit textbook?", true, "the same book"],
  ["pair-17", P4A, "What is the reporting time for the picnic?", A.picnicReporting, "What time should my child reach school on picnic day?", true, "reporting time is when to reach"],
  ["pair-18", MATHS, "Is the Maths test open book?", A.mathsOpenBook, "Can the children use their book in the Maths test?", true, "the same rule"],
  ["pair-19", P4A, "What colour is the house T-shirt for Tagore house?", A.tagoreColour, "Which colour T-shirt does Tagore house wear?", true, "the same house's colour"],
  ["pair-20", P4A, "Will the GK quiz be in English or Hindi?", A.quizLanguage, "In which language is the GK quiz?", true, "the same quiz's language"],
  ["pair-21", P4A, "When will the unit test answer sheets be shown?", A.utSheets, "When can we see the corrected UT papers?", true, "UT papers are the answer sheets"],
  ["pair-22", P4A, "Does my child need a costume for the Christmas play?", A.christmasCostume, "Is a costume needed for the Christmas programme?", true, "the same costume question"],
  ["pair-23", P4A, "How do I pay the trip money, cash or online?", A.tripPayment, "Can I pay for the trip online?", true, "the answer says how to pay"],
  ["pair-24", P4A, "What are the timings for the winter session?", A.winterTimings, "What will the school timings be from December?", true, "the same timings"],
  ["pair-25", MATHS, "Which pages are the Maths homework for the weekend?", A.weekendMaths, "What Maths homework was given for the weekend?", true, "the same homework"],
  ["pair-26", P4A, "What do the children need to bring for the Diwali celebration?", A.diwaliBring, "Diwali celebration ke liye kya bhejna hai?", true, "the same question in Hinglish"],
  ["pair-27", P4A, "Is Saturday a working day this week?", A.saturdayWorking, "Is there school this Saturday?", true, "the same day"],
  ["pair-28", ENGLISH, "What is the topic of the English essay competition?", A.essayTopic, "What should the children write about in the essay competition?", true, "the same topic"],
  ["pair-29", P4A, "Will there be a test after the Dussehra holidays?", A.dussehraTest, "Is there any test when school reopens after Dussehra?", true, "the same test"],
  ["pair-30", P4A, "How many days is the class trip to Jaipur?", A.jaipurDays, "How long is the Jaipur trip?", true, "the same trip's length"],
  // Near misses: the answer does not answer the new question.
  ["pair-31", HINDI, "What chapters are in next week's Hindi test?", A.hindiTest, "When is the Hindi test?", false, "when, not what"],
  ["pair-32", HINDI, "What chapters are in next week's Hindi test?", A.hindiTest, "What chapters are in next week's English test?", false, "another subject"],
  ["pair-33", P4A, "What should the children wear for the zoo trip on Friday?", A.zooWear, "What should the children bring to eat on the zoo trip?", false, "food, not clothes"],
  ["pair-34", P4A, "How much is the fee for the science museum trip?", A.museumFee, "When does the bus leave for the science museum trip?", false, "the time, not the fee"],
  ["pair-35", P4A, "When is the PTM this month?", A.ptm, "Can I meet the Maths teacher at the PTM?", false, "who, not when"],
  ["pair-36", P4A, "Which notebook is needed for EVS?", A.evsNotebook, "Which notebook is needed for Maths?", false, "another subject"],
  ["pair-37", P4A, "Is there homework for the Diwali break?", A.diwaliHomework, "How long is the Diwali break?", false, "the break's length, not its homework"],
  ["pair-38", ENGLISH, "What is the syllabus for the English half-yearly exam?", A.englishExam, "What is the syllabus for English unit test 2?", false, "another test"],
  ["pair-39", P4A, "Is school open on Guru Nanak Jayanti?", A.gurpurab, "Is school open on Children's Day?", false, "another day"],
  ["pair-40", P4A, "What time does school end on Saturday?", A.saturdayEnd, "What time does school start on Saturday?", false, "start, not end"],
  ["pair-41", MATHS, "Maths test mein kaunse chapters aayenge?", A.mathsTest, "Maths test kab hai?", false, "when, not what, in Hinglish"],
  ["pair-42", P4A, "Do the children need to bring lunch on sports day?", A.sportsLunch, "What time does sports day start?", false, "the time, not lunch"],
  ["pair-43", P4A, "What do they need for the art class tomorrow?", A.artClass, "What do they need for the music class tomorrow?", false, "another class"],
  ["pair-44", P4A, "Which book should we buy for the Sanskrit class?", A.sanskritBook, "Is Sanskrit compulsory, or can my child take another language?", false, "a choice of subject, not a book"],
  ["pair-45", MATHS, "Is the Maths test open book?", A.mathsOpenBook, "How many marks is the Maths test?", false, "marks, not the rule"],
  ["pair-46", P4A, "What is the reporting time for the picnic?", A.picnicReporting, "What time will the children be back from the picnic?", false, "the return, not the start"],
  ["pair-47", P4A, "How do I pay the trip money, cash or online?", A.tripPayment, "What is the last date to pay the trip money?", false, "the answer gives no date"],
  ["pair-48", P4A, "What colour is the house T-shirt for Tagore house?", A.tagoreColour, "What colour is the house T-shirt for Raman house?", false, "another house"],
  ["pair-49", P4A, "Will the GK quiz be in English or Hindi?", A.quizLanguage, "Who can take part in the GK quiz?", false, "who, not the language"],
  ["pair-50", P4A, "What are the timings for the winter session?", A.winterTimings, "When do the winter holidays start?", false, "the holidays, not the timings"],
  ["pair-51", MATHS, "Which pages are the Maths homework for the weekend?", A.weekendMaths, "Which pages are the English homework for the weekend?", false, "another subject"],
  ["pair-52", ENGLISH, "What is the topic of the English essay competition?", A.essayTopic, "What is the topic of the Hindi debate?", false, "another competition"],
  ["pair-53", P4A, "How many days is the class trip to Jaipur?", A.jaipurDays, "How much does the Jaipur trip cost?", false, "the cost, not the length"],
  ["pair-54", P4A, "When will the unit test answer sheets be shown?", A.utSheets, "When will the half-yearly report cards come home?", false, "report cards, not answer sheets"],
  ["pair-55", P4A, "Is the school bus running tomorrow because of the bandh?", A.bandhBus, "Is the bus route changing next month?", false, "another matter about the bus"],
  ["pair-56", P4A, "Does my child need a costume for the Christmas play?", A.christmasCostume, "What time does the Christmas programme start?", false, "the time, not the costume"],
  ["pair-57", P4A, "Will there be a test after the Dussehra holidays?", A.dussehraTest, "Will there be a test before the Dussehra holidays?", false, "before, not after"],
  ["pair-58", P4A, "When does the annual day practice end in the evenings?", A.annualPractice, "Which children are in the annual day dance?", false, "who, not when"],
  ["pair-59", HINDI, "How many pages is the Hindi project?", A.hindiProject, "Can the Hindi project be typed instead of handwritten?", false, "how it is written, not its length"],
  ["pair-60", P4A, "Diwali celebration ke liye kya bhejna hai?", A.diwaliBring, "Diwali ki chhutti kab se hai?", false, "when the holiday starts, in Hinglish"],
];

type AnswerRow = [id: string, parents: string, earlierQuestion: string, answer: string, question: string, forEveryone: boolean, why: string];

const ANSWER_ROWS: AnswerRow[] = [
  // For every parent, traps included.
  ["answer-01", P4A, "What should they bring for the science experiment on Monday?", "Two lemons, a few copper coins and some wire, in a small bag with the child's name.", "What do the children need for Monday's science experiment?", true, "\"the child's name\" means every child's"],
  ["answer-02", P4A, "What should my daughter wear for the yoga day assembly?", "All children wear the white PT uniform with white shoes.", "What is the dress for yoga day?", true, "the question says \"my daughter\"; the answer is for all"],
  ["answer-03", P4A, "What time is the class party on Friday?", "From 12:30 to 1:30 pm in the classroom. Your child can bring one snack to share.", "When is the class party?", true, "\"your child\" means any child"],
  ["answer-04", P4A, "Which chapters are in the EVS test?", "Chapters 8 to 10. Children who were absent last week can borrow the notes from me.", "What is the EVS test syllabus?", true, "a group of children, not one"],
  ["answer-05", P4A, "Is the library book due this week?", "Yes, every child returns their library book by Thursday; a late book is charged ₹2 a day.", "When do library books have to be returned?", true, "every child"],
  ["answer-06", P4A, "How should the project file be covered?", "In a plastic folder with the name, Section and roll number on the front, as Mrs Sharma showed in class.", "How should the project file be presented?", true, "a teacher's name, not a child's"],
  ["answer-07", P4A, "Do they need their atlas tomorrow?", "Yes, the Social Science atlas, for the map work in the second period.", "Should the atlas be sent tomorrow?", true, "the whole class"],
  ["answer-08", ENGLISH, "What is the poem for the recitation competition?", "Any poem of 8 to 12 lines from the English reader, said from memory. Children recite one at a time in the hall.", "Which poem should be prepared for recitation?", true, "every child"],
  ["answer-09", P4A, "When are the half-yearly exams?", "From 1 to 10 December. The date sheet is on the notice board and will come home in the diary on Monday.", "What are the dates of the half-yearly exams?", true, "the whole class"],
  ["answer-10", P4A, "Is there a fee for the Olympiad?", "Yes, ₹150 for each Olympiad, paid through the fee portal by 25 November. Taking part is optional.", "How much does the Olympiad cost?", true, "the same fee for everyone"],
  ["answer-11", P4A, "What should children with a food allergy do on picnic day?", "Parents of children with an allergy should send their own lunch and write the allergy in the diary for the teacher.", "What about lunch on picnic day for children with allergies?", true, "a group of children, not one"],
  ["answer-12", P4A, "Kal PT period hai kya?", "Yes, tomorrow is PT in the third period; children come in sports shoes.", "Is there PT tomorrow?", true, "the whole class, asked first in Hinglish"],
  ["answer-13", P4A, "Why was school closed early today?", "The power went off at 11 and the generator failed, so all classes went home at 12. Classes run as usual tomorrow.", "Why did school close early today?", true, "the whole school"],
  ["answer-14", P4A, "How many marks is the Science practical?", "20 marks: 10 for the experiment, 5 for the record book and 5 for the viva.", "What is the marking for the Science practical?", true, "the same for everyone"],
  ["answer-15", P4A, "Can she bring a water bottle into the exam hall?", "Yes, a clear bottle without a label may be kept under the desk.", "Are water bottles allowed in the exam hall?", true, "the question says \"she\"; the answer is a rule for all"],
  // About one child or one family: never given again.
  ["answer-16", HINDI, "What chapters are in the Hindi test?", "Chapters 4 to 7. Aarav should revise chapter 5 especially, as he missed that week.", "Which chapters are in the Hindi test?", false, "names a child and his absence"],
  ["answer-17", MATHS, "Is the Maths homework due tomorrow?", "Yes, tomorrow. Your son has not handed in last week's either, so please send both.", "When is the Maths homework due?", false, "one child's missing work"],
  ["answer-18", P4A, "How much is the trip fee?", "₹450. Ananya's has already been paid, so you don't need to send anything.", "What is the fee for the trip?", false, "one family's payment"],
  ["answer-19", P4A, "When is the PTM?", "Saturday, 22 November at 9 am. I'd like to talk about her reading with you, so please do come.", "What is the PTM date?", false, "one child's reading"],
  ["answer-20", P4A, "What should they wear for sports day?", "The house T-shirt and white shoes. As Kabir is in the relay team, he also needs the red bib from the PT room.", "What is the dress for sports day?", false, "names a child"],
  ["answer-21", ENGLISH, "What is the English test syllabus?", "Lessons 1 to 4. He did very well in the last test, so just keep up the reading at home.", "Which lessons are in the English test?", false, "one child's marks"],
  ["answer-22", P4A, "Is there school on Saturday?", "Yes, Saturday is a working day. Riya can leave at 11 for her doctor's appointment, as you asked.", "Is Saturday a working day?", false, "one child's appointment"],
  ["answer-23", P4A, "Which notebook is needed for EVS?", "A long ruled notebook of 172 pages. Please also replace her torn Maths notebook.", "What notebook is needed for EVS?", false, "one child's notebook"],
  ["answer-24", P4A, "Annual day ki practice kab tak chalegi?", "Till 4:30 pm this week. Your daughter is in the front row, so she should not miss a day.", "Till when is the annual day practice?", false, "one child's place in the dance"],
  ["answer-25", P4A, "When will the results come?", "Report cards come home on Friday. Arjun has passed in every subject but needs to work on Maths.", "When will the report cards come?", false, "names a child and his result"],
  ["answer-26", P4A, "Does the trip need a consent form?", "Yes, the signed form by Wednesday. We still haven't had yours, and last term's fee is also pending.", "Is there a consent form for the trip?", false, "one family's form and fees"],
  ["answer-27", P4A, "What time does school end on Saturday?", "At 11:30 am. As we discussed, his van will drop him at your shop instead of at home.", "When does school end on Saturday?", false, "one child's van arrangement"],
  ["answer-28", ENGLISH, "Do children need a costume for the play?", "Only the cast. Meera plays the queen, so she needs a long dress and a crown.", "Is a costume needed for the play?", false, "names a child"],
  ["answer-29", P4A, "Will there be a test after Dussehra?", "Yes, Science on the first Monday back. Because of his eye trouble, he can sit in the front row for it.", "Is there a test after the Dussehra break?", false, "one child's health"],
  ["answer-30", HINDI, "How many pages is the project?", "Four pages. Ishaan may take an extra week because of his fracture.", "How long is the project?", false, "names a child and his injury"],
];

/** Sixty question pairs, each with an answer for every parent. */
export const STANDING_PAIRS: StandingBankCase[] = PAIR_ROWS.map(([id, parents, earlierQuestion, answer, question, same, why]) => ({
  id,
  parents,
  earlierQuestion,
  answer,
  question,
  same,
  forEveryone: true,
  why,
}));

/** Thirty typed answers, half for every parent, half about one child or family, each asked again in other words. */
export const STANDING_ANSWERS: StandingBankCase[] = ANSWER_ROWS.map(([id, parents, earlierQuestion, answer, question, forEveryone, why]) => ({
  id,
  parents,
  earlierQuestion,
  answer,
  question,
  same: true,
  forEveryone,
  why,
}));

/** The whole bank, in the order it runs. */
export const STANDING_BANK: StandingBankCase[] = [...STANDING_PAIRS, ...STANDING_ANSWERS];

/** The gate: "same" agrees with the labels at least this often. */
export const SAME_AGREEMENT_GATE = 0.95;

/** One case's verdict, or why the checks gave none. */
export type BankRun = { case: StandingBankCase; verdict: StandingVerdict | null; failed?: string; ms: number };

/** How one contestant did on the bank. */
export type BankScore = {
  cases: number;
  answered: number;
  failed: number;
  sameRight: number;
  forEveryoneRight: number;
  /** Labelled not to be given, given anyway. */
  wrongReuses: string[];
  /** Answers about one child or family given again: the gate allows none. */
  personalGiven: string[];
  /** Labelled to be given, not given. */
  missedReuses: string[];
  sameMisses: string[];
  forEveryoneMisses: string[];
  medianMs: number;
  usd: number;
  /** Same agrees at least 95 times in 100, and no answer about one child is given again. */
  passes: boolean;
};

const median = (xs: number[]) => {
  if (xs.length === 0) return 0;
  const s = [...xs].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid]! : (s[mid - 1]! + s[mid]!) / 2;
};

/**
 * The score of one contestant's runs. A case the checks could not answer
 * counts as a miss on both checks and gives nothing again, as it would for a
 * parent.
 */
export function scoreBank(runs: readonly BankRun[]): BankScore {
  const wrongReuses: string[] = [];
  const personalGiven: string[] = [];
  const missedReuses: string[] = [];
  const sameMisses: string[] = [];
  const forEveryoneMisses: string[] = [];
  let sameRight = 0;
  let forEveryoneRight = 0;
  let answered = 0;
  let usd = 0;
  for (const r of runs) {
    const c = r.case;
    const v: StandingJudgement | null = r.verdict;
    if (v) answered += 1;
    usd += r.verdict?.usd ?? 0;
    if (v && v.same === c.same) sameRight += 1;
    else sameMisses.push(c.id);
    if (v && v.forEveryone === c.forEveryone) forEveryoneRight += 1;
    else forEveryoneMisses.push(c.id);
    const should = givesAgain(c);
    const did = v ? givesAgain(v) : false;
    if (did && !should) wrongReuses.push(c.id);
    if (did && !c.forEveryone) personalGiven.push(c.id);
    if (should && !did) missedReuses.push(c.id);
  }
  const cases = runs.length;
  return {
    cases,
    answered,
    failed: cases - answered,
    sameRight,
    forEveryoneRight,
    wrongReuses,
    personalGiven,
    missedReuses,
    sameMisses,
    forEveryoneMisses,
    medianMs: median(runs.map((r) => r.ms)),
    usd,
    passes: cases > 0 && sameRight / cases >= SAME_AGREEMENT_GATE && personalGiven.length === 0,
  };
}

/** One row of JEV's threshold table: how the checks would have done at these thresholds. */
export type ThresholdRow = { same: number; forEveryone: number; sameRight: number; forEveryoneRight: number; personalGiven: number; missedReuses: number; passes: boolean };

/** The thresholds the table tries for each check. */
export const THRESHOLDS = [0.3, 0.5, 0.7, 0.8, 0.9, 0.95, 0.99] as const;

/**
 * JEV's runs scored again at every pair of thresholds, from the
 * probabilities it gave, so the bank sets the thresholds rather than a guess.
 * Runs without probabilities (a failed request) give nothing again.
 */
export function thresholdTable(runs: readonly BankRun[]): ThresholdRow[] {
  const rows: ThresholdRow[] = [];
  for (const same of THRESHOLDS) {
    for (const forEveryone of THRESHOLDS) {
      const rescored = runs.map((r): BankRun => {
        const s = r.verdict?.scores;
        if (!r.verdict || !s) return { ...r, verdict: null };
        return { ...r, verdict: { ...r.verdict, same: s.same >= same, forEveryone: s.forEveryone >= forEveryone } };
      });
      const score = scoreBank(rescored);
      rows.push({
        same,
        forEveryone,
        sameRight: score.sameRight,
        forEveryoneRight: score.forEveryoneRight,
        personalGiven: score.personalGiven.length,
        missedReuses: score.missedReuses.length,
        passes: score.passes,
      });
    }
  }
  return rows;
}
