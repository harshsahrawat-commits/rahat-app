/**
 * The labelled notices JEV is measured on before it decides any notice's
 * level (docs/build-plan.md, decision 6a), with how often it falls back
 * reported, before notices ship. English only: Rahat's language is English
 * throughout, notices included (the owner, 29 October 2026).
 *
 * Made up, as all data is until the first pilot school, and written the way
 * Indian schools write to families: thirty notices, ten at each level, to the
 * whole school, a Class, a Section, a teaching group and one child's parents,
 * and a few where the sender's own Urgent tick is wrong either way, because
 * JEV is meant to weigh the words, not copy the tick. Each label is Rahat's
 * proposal with its reason; the owner can change any of them before the bank
 * is run.
 *
 * Every notice is sent on Tuesday 3 November 2026, so "tomorrow" is Wednesday
 * 4 November and "Friday" is 6 November.
 *
 * The thirty were written before the questions JEV is asked now
 * (lib/notices/level.ts, 9 November 2026), and those questions were written
 * with them in view; the twelve of HELD_OUT_LEVEL_BANK, below, were written
 * after the questions and before any run, so they measure them fresh.
 */

import type { NoticeForLevel, NoticeLevel } from "./level";

export type BankNotice = {
  id: string;
  expected: NoticeLevel;
  /** Why the label is what it is, for the owner to check. */
  why: string;
  notice: NoticeForLevel;
};

const SENT_ON = "2026-11-03";

const PRINCIPAL = "Meera Iyer, Principal";
const OFFICE = "The school office";
const CT_8B = "Ritu Sharma, Class teacher of 8-B";
const CT_4A = "Anil Verma, Class teacher of 4-A";
const MATHS = "Sunita Rao, Mathematics teacher";
const SCIENCE = "Kavita Joshi, Science teacher";

const SCHOOL = "Parents of the whole school";
const PARENTS_8B = "Parents of 8-B";
const PARENTS_4A = "Parents of 4-A";
const CLASS_3 = "Parents of Class 3";
const MATHS_8 = "Parents of Mathematics, 8-B and 8-C";
const SCIENCE_7 = "Parents of Science, 7-A";

function n(
  id: string,
  expected: NoticeLevel,
  why: string,
  notice: Partial<NoticeForLevel> & Pick<NoticeForLevel, "title" | "text" | "sender" | "audience">,
): BankNotice {
  return {
    id,
    expected,
    why,
    notice: { sentOn: SENT_ON, dueOn: null, senderUrgent: false, asksReply: false, ...notice },
  };
}

export const LEVEL_BANK: readonly BankNotice[] = [
  // ─── Urgent ───────────────────────────────────────────────────────────────
  n("notice-01", "urgent", "A closure tomorrow.", {
    title: "School closed tomorrow",
    text: "Because of the heavy rain warning, the school will stay closed tomorrow, Wednesday 4 November. Classes resume on Thursday.",
    sender: PRINCIPAL,
    audience: SCHOOL,
    senderUrgent: true,
  }),
  n("notice-02", "urgent", "Parents must arrange tomorrow's journey; the sender forgot the tick.", {
    title: "No school buses tomorrow morning",
    text: "The road to the depot is closed for repairs, so no school bus will run tomorrow morning. Please drop your child at the gate by 7:50 am. The buses run as usual in the afternoon.",
    sender: OFFICE,
    audience: SCHOOL,
  }),
  n("notice-03", "urgent", "About one child, and it cannot wait.", {
    title: "Aarav hurt his knee in the games period",
    text: "Aarav fell during the games period and has a swollen knee. He is resting in the medical room. Please call the school or come to collect him.",
    sender: CT_8B,
    audience: "Aarav Test's parents",
    senderUrgent: true,
  }),
  n("notice-04", "urgent", "A change to today's timings.", {
    title: "School closes at 11:30 am today",
    text: "Following the district heatwave advisory, children will be sent home at 11:30 am today. Please arrange to collect them or make sure someone is home.",
    sender: PRINCIPAL,
    audience: SCHOOL,
  }),
  n("notice-05", "urgent", "A health matter that changes tomorrow.", {
    title: "Eye infection cases in Class 3",
    text: "Several children in Class 3 have conjunctivitis. If your child has red or watery eyes, please keep them at home from tomorrow until a doctor says they are well.",
    sender: PRINCIPAL,
    audience: CLASS_3,
  }),
  n("notice-06", "urgent", "A test moved to tomorrow.", {
    title: "Mathematics test moved to tomorrow",
    text: "The Mathematics unit test planned for Friday will now be held tomorrow, Wednesday, in the first period. The syllabus is unchanged: chapters 4 to 6.",
    sender: MATHS,
    audience: MATHS_8,
    dueOn: "2026-11-04",
  }),
  n("notice-07", "urgent", "Families must use another gate from tomorrow.", {
    title: "Gate 2 closed from tomorrow",
    text: "Gate 2 will be closed from tomorrow for construction work. Please use Gate 1 on the main road for drop-off and pick-up until further notice.",
    sender: OFFICE,
    audience: SCHOOL,
  }),
  n("notice-08", "urgent", "A child waiting to be collected now.", {
    title: "Riya is still waiting to be collected",
    text: "It is 3:15 pm and nobody has come to collect Riya. She is with the duty teacher at the front office. Please call the school.",
    sender: CT_4A,
    audience: "Riya Sharma's parents",
  }),
  n("notice-09", "urgent", "Something needed tomorrow.", {
    title: "Send a full water bottle tomorrow",
    text: "There is a problem with the water supply to the school building. Please send your child with a full water bottle tomorrow. Drinking water from the tanker will also be available.",
    sender: PRINCIPAL,
    audience: SCHOOL,
  }),
  n("notice-10", "urgent", "A health matter after an outing.", {
    title: "Stomach upset after yesterday's picnic",
    text: "Some children from 4-A felt unwell after yesterday's picnic. If your child has a stomach ache, fever or is vomiting, please see a doctor today and let the Class teacher know.",
    sender: CT_4A,
    audience: PARENTS_4A,
  }),
  // ─── Waiting ──────────────────────────────────────────────────────────────
  n("notice-11", "waiting", "A consent slip by a date.", {
    title: "Science museum trip: consent slip by 14 Nov",
    text: "8-B will visit the National Science Museum on 20 November. Please sign the consent slip in the diary and send it with ₹350 by Saturday 14 November.",
    sender: CT_8B,
    audience: PARENTS_8B,
    dueOn: "2026-11-14",
  }),
  n("notice-12", "waiting", "Parents must come on a date.", {
    title: "Parent-teacher meeting on Saturday 14 Nov",
    text: "The parent-teacher meeting for 8-B is on Saturday 14 November, 9 am to 12 noon. Please come at your child's time on the list sent home today.",
    sender: CT_8B,
    audience: PARENTS_8B,
    dueOn: "2026-11-14",
  }),
  n("notice-13", "waiting", "A fee by a date.", {
    title: "Second-term fee due by 10 Nov",
    text: "The second-term fee is due by 10 November. A late fee applies after that date. Please pay at the office or by bank transfer and keep the receipt.",
    sender: OFFICE,
    audience: SCHOOL,
    dueOn: "2026-11-10",
  }),
  n("notice-14", "waiting", "Something to prepare by a date, not urgent.", {
    title: "Costume for the annual day by 20 Nov",
    text: "4-A will perform a folk dance at the annual day. Each child needs a plain white kurta and a coloured dupatta. Please send them in a labelled bag by 20 November.",
    sender: CT_4A,
    audience: PARENTS_4A,
    dueOn: "2026-11-20",
  }),
  n("notice-15", "waiting", "A small task by Friday.", {
    title: "Return library books by Friday",
    text: "Library books issued in October must be returned by Friday so that new books can be issued next week.",
    sender: CT_8B,
    audience: PARENTS_8B,
    dueOn: "2026-11-06",
  }),
  n("notice-16", "waiting", "Asks parents to do something, with no date.", {
    title: "Check your phone number in Rahat",
    text: "Please open My details in Rahat and check that your phone number is correct, so the school can reach you quickly when it needs to.",
    sender: OFFICE,
    audience: SCHOOL,
  }),
  n("notice-17", "waiting", "A project to submit by a date.", {
    title: "Science model due on 12 Nov",
    text: "Each child should make a working model on the theme of renewable energy and bring it to school by 12 November. Parents may help, but the child should do most of the work.",
    sender: SCIENCE,
    audience: SCIENCE_7,
    dueOn: "2026-11-12",
  }),
  n("notice-18", "waiting", "A question to one family.", {
    title: "Can Aarav stay for the extra Maths class?",
    text: "I am holding an extra Mathematics class on Saturday from 9 to 10:30 am. Can Aarav attend? Please reply by Thursday.",
    sender: MATHS,
    audience: "Aarav Test's parents",
    dueOn: "2026-11-05",
    asksReply: true,
  }),
  n("notice-19", "waiting", "A document asked of one family; the sender ticked Urgent but it can wait.", {
    title: "Medical certificate for Riya's leave",
    text: "Please send the doctor's certificate for Riya's leave from 26 to 29 October, so her attendance can be recorded as medical leave.",
    sender: CT_4A,
    audience: "Riya Sharma's parents",
    asksReply: true,
    senderUrgent: true,
  }),
  n("notice-20", "waiting", "Photographs by a date.", {
    title: "Two photographs for the new ID card",
    text: "The school is issuing new ID cards. Please send two recent passport-size photographs with your child's name and Section written on the back by 7 November.",
    sender: OFFICE,
    audience: SCHOOL,
    dueOn: "2026-11-07",
  }),
  // ─── Information ──────────────────────────────────────────────────────────
  n("notice-21", "information", "News; the Urgent tick is wrong.", {
    title: "Our school turns 50 on 2 December",
    text: "On 2 December our school completes fifty years. We will celebrate with a special assembly, and details of the celebrations will follow.",
    sender: PRINCIPAL,
    audience: SCHOOL,
    senderUrgent: true,
  }),
  n("notice-22", "information", "A result to know about.", {
    title: "Inter-house debate results",
    text: "Congratulations to Tagore House, who won the inter-house debate on Friday. Shivaji House came second. Thank you to every child who took part.",
    sender: PRINCIPAL,
    audience: SCHOOL,
  }),
  n("notice-23", "information", "Something that already happened.", {
    title: "Fire drill held today",
    text: "We held a fire drill this morning. Every child left the building safely within three minutes. Such drills are held every term.",
    sender: PRINCIPAL,
    audience: SCHOOL,
  }),
  n("notice-24", "information", "A permission, not a request.", {
    title: "Winter uniform may be worn from 1 December",
    text: "Children may wear the winter uniform from 1 December. The summer uniform can still be worn on warmer days.",
    sender: OFFICE,
    audience: SCHOOL,
  }),
  n("notice-25", "information", "A holiday far ahead.", {
    title: "Holiday on 25 December",
    text: "The school will be closed on 25 December for Christmas.",
    sender: OFFICE,
    audience: SCHOOL,
  }),
  n("notice-26", "information", "News about a teacher.", {
    title: "New Mathematics teacher for 8-B",
    text: "We welcome Mr Deepak Malhotra, who will teach Mathematics to 8-B from Monday. He has taught for twelve years.",
    sender: PRINCIPAL,
    audience: PARENTS_8B,
  }),
  n("notice-27", "information", "Results ready to see.", {
    title: "Unit Test 1 results are in Rahat",
    text: "The results of Unit Test 1 are now on your child's page in Rahat. You can see each subject's marks and the class average.",
    sender: CT_8B,
    audience: PARENTS_8B,
  }),
  n("notice-28", "information", "Lost and found.", {
    title: "Lost and found: a blue water bottle",
    text: "A blue steel water bottle with no name was found in the 4-A classroom. It is at the front office.",
    sender: CT_4A,
    audience: PARENTS_4A,
  }),
  n("notice-29", "information", "Thanks, nothing to do.", {
    title: "Thank you for coming to the meeting",
    text: "Thank you to every parent who came to Saturday's meeting. The notes from the meeting are with the Class teacher if you would like to read them.",
    sender: CT_8B,
    audience: PARENTS_8B,
  }),
  n("notice-30", "information", "A change next month; the Urgent tick is wrong.", {
    title: "New canteen menu from December",
    text: "The canteen will serve a new menu from December, with more seasonal fruit. Prices stay the same.",
    sender: OFFICE,
    audience: SCHOOL,
    senderUrgent: true,
  }),
];

const CT_6C = "Farah Khan, Class teacher of 6-C";
const SPORTS = "Deepak Singh, Sports teacher";
const PARENTS_6C = "Parents of 6-C";
const CLASS_5 = "Parents of Class 5";

/**
 * Twelve more, four at each level, written on 9 November 2026 after the four
 * questions of lib/notices/level.ts and before any run of them, so the
 * questions were not shaped on these (as the promise reader's held-out notes
 * were, lib/memory/promise-bank.ts). They lean on the cases the questions
 * could blur: an illness that is already over, a future closure, a deadline
 * set on news, an urgent notice with neither a deadline nor a tick, and a
 * ticked one that asks for something next week. Sent on the same Tuesday.
 */
export const HELD_OUT_LEVEL_BANK: readonly BankNotice[] = [
  // ─── Urgent ───────────────────────────────────────────────────────────────
  n("held-01", "urgent", "A safety warning that changes today's pick-up.", {
    title: "Stray dogs near the back lane",
    text: "Stray dogs have been seen near the back lane this morning. The lane will not be used at home time today; please collect your child from the front gate only.",
    sender: PRINCIPAL,
    audience: SCHOOL,
  }),
  n("held-02", "urgent", "A child unwell, and a parent is needed now.", {
    title: "Kabir has a high temperature",
    text: "Kabir has a temperature of 101°F and is lying down in the medical room. Please come and take him home as soon as you can.",
    sender: CT_6C,
    audience: "Kabir Mehta's parents",
  }),
  n("held-03", "urgent", "Sports kit needed tomorrow; the deadline is set to tomorrow.", {
    title: "Sports kit for tomorrow's practice",
    text: "The inter-school relay practice has moved to tomorrow morning. Children in the team must come in sports kit with their own water.",
    sender: SPORTS,
    audience: CLASS_5,
    dueOn: "2026-11-04",
  }),
  n("held-04", "urgent", "Tomorrow starts late; the sender ticked it.", {
    title: "School starts at 10 am tomorrow",
    text: "Because of the polling arrangements in the building, school will start at 10 am tomorrow instead of 8 am. Buses will run two hours later than usual.",
    sender: OFFICE,
    audience: SCHOOL,
    senderUrgent: true,
  }),
  // ─── Waiting ──────────────────────────────────────────────────────────────
  n("held-05", "waiting", "A form to fill in next week; the Urgent tick is wrong.", {
    title: "Fill in the transport form by 13 Nov",
    text: "If your child will use the school bus next term, please fill in the transport form sent home today and return it by Friday 13 November.",
    sender: OFFICE,
    audience: SCHOOL,
    dueOn: "2026-11-13",
    senderUrgent: true,
  }),
  n("held-06", "waiting", "Something to send, with no deadline set.", {
    title: "Old newspapers for the craft project",
    text: "6-C is making papier-mache masks this month. Please send any old newspapers with your child over the next two weeks.",
    sender: CT_6C,
    audience: PARENTS_6C,
  }),
  n("held-07", "waiting", "Parents must come on a later date.", {
    title: "Sports day: parents' race on 21 Nov",
    text: "Sports day is on Saturday 21 November. Parents who would like to run in the parents' race, please give your name to the Class teacher by 18 November.",
    sender: SPORTS,
    audience: CLASS_5,
    dueOn: "2026-11-18",
  }),
  n("held-08", "waiting", "A question for one family, by Friday.", {
    title: "Will Sana join the Hindi elocution?",
    text: "Sana reads Hindi poems beautifully. Would you like her to take part in the inter-house elocution on 25 November? Please reply by Friday.",
    sender: CT_6C,
    audience: "Sana Ali's parents",
    dueOn: "2026-11-06",
    asksReply: true,
  }),
  // ─── Information ──────────────────────────────────────────────────────────
  n("held-09", "information", "An illness that is over: nothing to do now.", {
    title: "Chickenpox in 6-C is over",
    text: "The children who had chickenpox in 6-C are all well and back at school. The classroom was cleaned last week. No action is needed.",
    sender: CT_6C,
    audience: PARENTS_6C,
  }),
  n("held-10", "information", "A closure next month: news, not urgent.", {
    title: "School closed on 14 December for Founders' Day",
    text: "The school will be closed on Monday 14 December for Founders' Day. There is no school that day.",
    sender: PRINCIPAL,
    audience: SCHOOL,
  }),
  n("held-11", "information", "Good news about the team.", {
    title: "Our relay team won the zonal final",
    text: "Congratulations to the Class 5 relay team, who won the zonal final on Saturday. They go on to the district meet in January.",
    sender: SPORTS,
    audience: CLASS_5,
  }),
  n("held-12", "information", "A reminder of something already known; the sender ticked it.", {
    title: "Reminder: winter timings already in place",
    text: "As shared last month, the winter timings of 8:30 am to 2:30 pm have been in place since Monday. Nothing changes this week.",
    sender: PRINCIPAL,
    audience: SCHOOL,
    senderUrgent: true,
  }),
];
