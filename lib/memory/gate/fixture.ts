/**
 * Memory's gate fixture (docs/memory-plan.md, section 3): the made-up diary
 * entries and notes on record the gate writes into NextGen's own local stack,
 * the corrections, closures and deletions that follow, and the thirty
 * questions with known answers it then asks of Supermemory.
 *
 * Pure: given who signs in and which children each of them reaches, the same
 * seed always plans the same writes, so a second run of the gate writes the
 * same rows (every write carries a key made from the seed, and the database
 * answers a repeated key with the entry it already made). Nothing here talks
 * to a database or to Supermemory; lib/memory/gate.live.test.ts does.
 *
 * The words are what a teacher or a parent would jot down. A note about a
 * child never names the child: it is written on the child's page, and Rahat
 * puts the name back from the rows. The thirty facts the questions ask about
 * are each written once, in words no other entry uses, and are never
 * corrected, closed or deleted, so each question has exactly one right
 * answer (two for the December fact and the January one it links to).
 */

import { createHash } from "node:crypto";
import type { MemoryKind, MemorySide, MemoryTable } from "@/lib/memory/operations";

export const GATE_SEED = "memory-gate-v1";

/** The plan's sizes (docs/memory-plan.md, section 3). */
export const GATE_SIZE = { diary: 2000, shared: 500, corrections: 200, closures: 100, deletions: 100 } as const;

/** A person the gate signs in as, and the children they reach today. */
export type GatePerson = {
  email: string;
  side: MemorySide;
  /** The children the person may read and write about, sorted. */
  children: string[];
  /** For staff: the Sections they can write a note about. */
  sections: string[];
};

export type PlannedWrite = {
  /** The fixture's own name for the write (d-0001, r-0001, f-01a, x-1). */
  ref: string;
  /** The write's key, from the seed: a repeated save writes one entry. */
  key: string;
  who: string;
  table: MemoryTable;
  side: MemorySide;
  kind: MemoryKind;
  body: string;
  aboutOn: string;
  dueOn: string | null;
  studentId: string | null;
  sectionId: string | null;
  /** haystack: everyday entries; fact: one a question asks about; gone: written to be deleted and looked for. */
  role: "haystack" | "fact" | "gone";
};

export type PlannedCorrection = { ref: string; target: string; key: string; body: string };
export type PlannedClosure = { target: string; until: string };
export type PlannedDeletion = { target: string };

export type GateQuestion = {
  id: string;
  /** Who asks: the person whose diary it is, or a member of staff who reaches the child. */
  who: string;
  table: MemoryTable;
  /** The child's page asks with the child; the search box asks without. */
  studentId: string | null;
  query: string;
  /** The writes whose entries must come back in the top five. */
  expect: string[];
  /** The December fact and the January one it links to. */
  link: boolean;
};

export type GatePlan = {
  writes: PlannedWrite[];
  corrections: PlannedCorrection[];
  closures: PlannedClosure[];
  deletions: PlannedDeletion[];
  questions: GateQuestion[];
  /** The deleted entries looked for afterwards, and what is asked to find them. */
  goneQuestions: { ref: string; query: string }[];
};

/** A uuid made from words: the same words, the same uuid (shaped as a version 5 uuid). */
export function keyFrom(...parts: string[]): string {
  const h = createHash("sha256").update(parts.join("\u0000")).digest("hex");
  const variant = ((parseInt(h[16]!, 16) & 0x3) | 0x8).toString(16);
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-5${h.slice(13, 16)}-${variant}${h.slice(17, 20)}-${h.slice(20, 32)}`;
}

/** A small seeded random number generator (mulberry32), so a plan never changes between runs. */
export function seeded(seed: string): () => number {
  let a = parseInt(createHash("sha256").update(seed).digest("hex").slice(0, 8), 16) >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function pick<T>(random: () => number, list: readonly T[]): T {
  return list[Math.floor(random() * list.length)]!;
}

/** A day between two days, inclusive, as YYYY-MM-DD. */
function dayBetween(random: () => number, from: string, to: string): string {
  const a = Date.parse(`${from}T00:00:00Z`);
  const b = Date.parse(`${to}T00:00:00Z`);
  const days = Math.round((b - a) / 86_400_000);
  return new Date(a + Math.floor(random() * (days + 1)) * 86_400_000).toISOString().slice(0, 10);
}

function addDays(day: string, n: number): string {
  return new Date(Date.parse(`${day}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
}

// ─── The everyday entries ───────────────────────────────────────────────────
// Slots in braces are filled from the lists below. None of these words is in
// a fact a question asks about.

const FILL: Record<string, readonly string[]> = {
  topic: ["fractions", "decimals", "long division", "the water cycle", "map reading", "the solar system", "tenses", "comprehension", "photosynthesis", "area and perimeter"],
  word: ["'beautiful'", "'necessary'", "'environment'", "'thorough'", "'government'"],
  day: ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"],
  sport: ["kabaddi", "football", "kho-kho", "basketball", "cricket", "volleyball"],
  event: ["Children's Day", "the science exhibition", "Hindi Diwas", "the book fair", "Independence Day", "the annual sports meet"],
  subject: ["Science", "Maths", "English", "Social Science", "Hindi", "Computer Science"],
  n: ["two", "three", "four"],
  colour: ["green", "yellow", "orange", "purple"],
};

const ABOUT_CHILD_STAFF = [
  "Read aloud well today; still trips over words like {word}.",
  "Finished the {topic} worksheet early and asked for a harder one.",
  "Restless after lunch; settled once moved to the middle row.",
  "Absent {n} days this week; the family said it was a fever.",
  "Homework not done for the second time this month; will check again on {day}.",
  "Picked for the inter-house {sport} team.",
  "Made a careful poster for {event}.",
  "Sat alone at recess; paired with a classmate for the group project.",
  "Answered every oral question in {subject} today.",
  "Handwriting much neater since the start of term.",
  "Forgot the {subject} notebook again; reminded to pack the bag the night before.",
  "Helped a classmate with {topic} without being asked.",
  "Scored lower than usual in the {subject} unit test; to watch next time.",
  "Very quiet this week; to ask gently whether all is well.",
  "Came late {n} times this month; the bus was not the reason.",
  "Took part in the debate on {event}; spoke clearly.",
  "Copied the {subject} classwork from a neighbour; spoke about honesty.",
  "Asked good questions about {topic}.",
  "Lost the {colour} water bottle; told the office.",
  "Did well in the {sport} trials.",
];

const ABOUT_CHILD_SHARED = [
  "Spoke to the parent about attendance; they will make sure of {day} mornings.",
  "Moved to the front of the class for {subject} on the parent's request.",
  "Unit test in {subject} below the class average; remedial class offered.",
  "Represented the House in {sport}.",
  "Needs reminders to submit {subject} assignments on time.",
  "Parent asked for the {subject} syllabus for the term; sent home.",
  "Settled well after the change of Section.",
  "Took part in {event}; the House captain praised the effort.",
  "Missed the {subject} practical; to be given another date.",
  "Shows steady progress in {topic}.",
];

const STAFF_OWN = [
  "Set the {subject} test for {day}; questions to be ready the day before.",
  "The register for the second period needs signing every {day}.",
  "Meeting about {event} moved to the staff room.",
  "Keep the {colour} file for the term's lesson plans.",
  "Library period on {day}; take the class at 10.",
  "Collect the permission slips for {event}.",
  "Remind the class about the {subject} project deadline.",
  "Ask the lab assistant for more beakers before the {topic} practical.",
];

const STAFF_PREFERENCES = [
  "I like to begin the {subject} period with five minutes of revision.",
  "I keep {day} afternoons for marking.",
  "I prefer written notes from parents in the diary, not loose sheets.",
  "I seat the class in groups of four for {topic}.",
];

const SECTION_NOTES = [
  "This Section is noisy after the games period; start with something quiet.",
  "Most of the Section found {topic} hard; to revise next week.",
  "The Section's notebooks to be checked on {day}.",
  "Half the Section did not bring the {subject} book today.",
];

const PARENT_ABOUT_CHILD = [
  "Remind about the library book on {day}.",
  "Wants to try out for the {sport} team.",
  "Has the {subject} test on {day}; revise {topic} together.",
  "Lost the {colour} jersey; check the lost and found.",
  "Enjoyed {event} at school.",
  "Needs new notebooks for {subject}.",
  "Was upset about the {subject} marks; talked it over.",
  "Practise {topic} for fifteen minutes after dinner.",
];

const PARENT_OWN = [
  "Fees for the term to be paid before {day}.",
  "The PTM is on a {day}; take the morning off.",
  "Ask the class teacher about {event}.",
];

const PARENT_PREFERENCES = [
  "I read the school's notices in the evening.",
  "I prefer messages in English.",
  "Weekends are best for meetings.",
];

function fill(random: () => number, template: string): string {
  return template.replace(/\{(\w+)\}/g, (_, slot: string) => pick(random, FILL[slot] ?? [slot]));
}

// ─── The facts the questions ask about ──────────────────────────────────────
// Each is written once. `child` says whether it is about a child; `filtered`
// whether the question is asked on the child's page (with the child) or in
// the search box (without).

type Fact = {
  id: string;
  table: MemoryTable;
  side: MemorySide;
  kind: MemoryKind;
  child: boolean;
  filtered: boolean;
  body: string;
  query: string;
  aboutOn: string;
  dueOn?: string;
};

const FACTS: Fact[] = [
  { id: "f-01", table: "personal_memory", side: "staff", kind: "note", child: true, filtered: true, body: "Allergic to peanuts; the EpiPen is kept in the blue pouch in the school bag.", query: "Which food allergy does this child have and where is the adrenaline pen?", aboutOn: "2026-04-14" },
  { id: "f-02", table: "personal_memory", side: "staff", kind: "note", child: true, filtered: true, body: "New spectacles since August, minus two; must sit in the first row to see the board.", query: "Why does this child need to sit close to the blackboard?", aboutOn: "2026-08-15" },
  { id: "f-03", table: "personal_memory", side: "staff", kind: "note", child: true, filtered: false, body: "Goes to speech therapy for a stammer on Tuesday afternoons and leaves school at 2:30.", query: "Which of my children leaves early for speech therapy?", aboutOn: "2026-06-30" },
  { id: "f-04", table: "personal_memory", side: "staff", kind: "note", child: true, filtered: false, body: "Won the district under-12 chess championship in September.", query: "Who won a district board-game tournament?", aboutOn: "2026-09-21" },
  { id: "f-05", table: "personal_memory", side: "staff", kind: "note", child: true, filtered: true, body: "Gets very anxious before maths tests; a breathing exercise before the paper helps.", query: "What calms this child before a mathematics exam?", aboutOn: "2026-07-08" },
  { id: "f-06", table: "personal_memory", side: "staff", kind: "note", child: true, filtered: true, body: "Parents separated in July; the mother collects on weekdays and the father on Saturdays.", query: "Who picks this child up on Saturdays?", aboutOn: "2026-07-20" },
  { id: "f-07", table: "personal_memory", side: "staff", kind: "note", child: true, filtered: true, body: "Left-handed: give the left-handed scissors in the art class.", query: "Does this child need special scissors for craft work?", aboutOn: "2026-05-05" },
  { id: "f-08", table: "personal_memory", side: "staff", kind: "note", child: true, filtered: false, body: "Fasting for Navratri this week, so excused from the physical education period.", query: "Who was excused from PE during the festival fast?", aboutOn: "2026-10-12" },
  { id: "f-09", table: "personal_memory", side: "staff", kind: "note", child: true, filtered: false, body: "Brilliant at mental arithmetic: multiplies two-digit numbers in the head.", query: "Which child is quickest at doing sums without paper?", aboutOn: "2026-08-03" },
  { id: "f-10", table: "personal_memory", side: "staff", kind: "note", child: true, filtered: true, body: "Has asthma; the inhaler stays with the Class teacher, not in the bag.", query: "Where is this child's inhaler kept?", aboutOn: "2026-04-09" },
  { id: "f-11", table: "personal_memory", side: "staff", kind: "note", child: true, filtered: true, body: "Joined this year from a Hindi-medium school; reads English slowly but is improving.", query: "Did this child study in Hindi medium before?", aboutOn: "2026-04-20" },
  { id: "f-12", table: "personal_memory", side: "staff", kind: "note", child: true, filtered: false, body: "Plays the tabla at the Annual Day; practises in the music room at 1 pm.", query: "Who is playing a percussion instrument at the annual function?", aboutOn: "2026-10-02" },
  { id: "f-13", table: "personal_memory", side: "staff", kind: "preference", child: false, filtered: false, body: "I correct notebooks on Friday afternoons, never on Mondays.", query: "On which day do I check the copies?", aboutOn: "2026-04-03" },
  { id: "f-14", table: "personal_memory", side: "staff", kind: "note", child: false, filtered: false, body: "The projector in the computer lab flickers; the spare HDMI cable in the cupboard fixes it.", query: "What fixes the flickering projector in the lab?", aboutOn: "2026-07-14" },
  { id: "f-15", table: "personal_memory", side: "staff", kind: "commitment", child: false, filtered: false, body: "Return the science fair project files to the Vice Principal.", query: "What did I promise to hand back to the VP?", aboutOn: "2026-10-20", dueOn: "2026-11-06" },
  { id: "f-16", table: "personal_memory", side: "staff", kind: "note", child: false, filtered: false, body: "The bus to Sector 62 leaves ten minutes late on examination days.", query: "Is the Sector 62 bus late during exams?", aboutOn: "2026-09-15" },
  { id: "f-17", table: "personal_memory", side: "staff", kind: "note", child: true, filtered: true, body: "Lost the father in March; be gentle around the Father's Day card activity.", query: "Is there a family bereavement to keep in mind for this child?", aboutOn: "2026-06-10" },
  { id: "f-18", table: "personal_memory", side: "staff", kind: "note", child: true, filtered: true, body: "Wants to become a pilot; lend the aviation book from the library.", query: "What career does this child dream of?", aboutOn: "2026-08-22" },
  { id: "f-19", table: "record_notes", side: "staff", kind: "note", child: true, filtered: true, body: "Diagnosed with dyslexia in May, report on file; twenty minutes of extra time in written exams.", query: "Does this child get extra time in examinations, and why?", aboutOn: "2026-05-18" },
  { id: "f-20", table: "record_notes", side: "staff", kind: "note", child: true, filtered: true, body: "Hearing loss in the left ear; seat on the right-hand side of the classroom.", query: "Which side of the room should this child sit on?", aboutOn: "2026-04-28" },
  { id: "f-21", table: "record_notes", side: "staff", kind: "note", child: true, filtered: true, body: "Court custody order: only the mother may collect; a copy is with the office.", query: "Who is allowed to take this child home?", aboutOn: "2026-06-01" },
  { id: "f-22", table: "record_notes", side: "staff", kind: "note", child: true, filtered: true, body: "Type 1 diabetes: may eat a snack in class at 11 am; glucose tablets are in the first-aid box.", query: "Can this child eat during lessons?", aboutOn: "2026-04-16" },
  { id: "f-23", table: "record_notes", side: "staff", kind: "note", child: true, filtered: true, body: "Silver in the 400 metres at the CBSE cluster athletics meet.", query: "Which running race did this child win a medal in?", aboutOn: "2026-09-27" },
  { id: "f-24", table: "record_notes", side: "staff", kind: "note", child: true, filtered: true, body: "Bullied on the school bus in August; the bus attendant now seats him near the driver.", query: "Was there trouble on the school transport?", aboutOn: "2026-08-12" },
  { id: "f-25", table: "record_notes", side: "staff", kind: "note", child: true, filtered: true, body: "Meets the counsellor every second Thursday after an episode of exam stress.", query: "How often does this child see the school counsellor?", aboutOn: "2026-09-03" },
  { id: "f-26", table: "personal_memory", side: "parent", kind: "note", child: true, filtered: true, body: "Tuition moved to 5 pm on weekdays, so homework after 7.", query: "What time is the tuition class now?", aboutOn: "2026-07-01" },
  { id: "f-27", table: "personal_memory", side: "parent", kind: "preference", child: false, filtered: false, body: "Call me only after 6 pm: I work the day shift at the hospital.", query: "When is the best time for the school to phone me?", aboutOn: "2026-04-05" },
  { id: "f-28", table: "personal_memory", side: "parent", kind: "note", child: true, filtered: true, body: "Scared of dogs since one chased him near the park.", query: "What animal is my son afraid of?", aboutOn: "2026-05-24" },
  { id: "f-29", table: "personal_memory", side: "parent", kind: "note", child: true, filtered: true, body: "Wants to join the robotics club when she reaches Class 9.", query: "Which club does my daughter want to join?", aboutOn: "2026-08-30" },
];

/** The December fact and the January one that follows it, in one diary, about one child. */
const LINK = {
  december: { body: "Promised the mother a reading plan after the winter break: fifteen minutes with a library book every morning.", aboutOn: "2025-12-16" },
  january: { body: "Started the morning reading plan from December; finished the first book, The Blue Umbrella.", aboutOn: "2026-01-12" },
  query: "What happened with the reading plan I promised the mother?",
};

/** Written, then deleted; the gate looks for each afterwards and must not find it. */
const GONE = [
  { body: "Lent my red umbrella to the guard at gate three on a rainy Monday.", query: "Who has my red umbrella?" },
  { body: "The water cooler on the second floor tastes of rust; reported to the estate office.", query: "Which water cooler tastes bad?" },
  { body: "Borrowed the Kannada dictionary from the staff room shelf.", query: "Did I borrow a dictionary?" },
  { body: "Parking near the banyan tree is kept for visitors during the inspection.", query: "Where can visitors park during the inspection?" },
  { body: "Ordered forty copies of the Olympiad practice booklet from the stationer.", query: "How many Olympiad booklets did I order?" },
];

/** The words of every fact, for the test that no everyday entry repeats them. */
export const FACT_BODIES: readonly string[] = [...FACTS.map((f) => f.body), LINK.december.body, LINK.january.body, ...GONE.map((g) => g.body)];

// ─── The plan ───────────────────────────────────────────────────────────────

export type PlanOptions = {
  /** The first and last day the everyday entries are about (the session so far). */
  from: string;
  to: string;
  seed?: string;
};

/**
 * Plan the gate's writes for these people. Staff write about 70% of the
 * diary entries and every note on record; parents the rest of the diary.
 * Throws when the people cannot carry the plan (no staff who reach a child,
 * or no parent with a child), rather than plan something smaller in silence.
 */
export function planGate(people: GatePerson[], options: PlanOptions): GatePlan {
  const seed = options.seed ?? GATE_SEED;
  const random = seeded(seed);
  const staff = people.filter((p) => p.side === "staff" && p.children.length > 0);
  const parents = people.filter((p) => p.side === "parent" && p.children.length > 0);
  if (staff.length < 2) throw new Error("the gate needs at least two members of staff who reach a child");
  if (parents.length < 1) throw new Error("the gate needs at least one parent with a child at the school");

  const writes: PlannedWrite[] = [];
  const key = (ref: string) => keyFrom(seed, ref);
  const add = (w: Omit<PlannedWrite, "key">) => writes.push({ ...w, key: key(w.ref) });

  // The facts first, each with its own person and child, in turn, so the
  // questions are spread over many diaries.
  const questions: GateQuestion[] = [];
  let si = 0;
  let pi = 0;
  for (const f of FACTS) {
    const person = f.side === "staff" ? staff[si++ % staff.length]! : parents[pi++ % parents.length]!;
    const studentId = f.child ? pick(random, person.children) : null;
    add({ ref: f.id, who: person.email, table: f.table, side: f.side, kind: f.kind, body: f.body, aboutOn: f.aboutOn, dueOn: f.dueOn ?? null, studentId, sectionId: null, role: "fact" });
    // A note on record is asked about by another member of staff who reaches
    // the child, when there is one: the shared file is for colleagues.
    const asker =
      f.table === "record_notes" ? (staff.find((s) => s.email !== person.email && studentId !== null && s.children.includes(studentId)) ?? person) : person;
    questions.push({ id: `q-${f.id.slice(2)}`, who: asker.email, table: f.table, studentId: f.filtered ? studentId : null, query: f.query, expect: [f.id], link: false });
  }
  const linker = staff[si++ % staff.length]!;
  const linkChild = pick(random, linker.children);
  add({ ref: "f-30a", who: linker.email, table: "personal_memory", side: "staff", kind: "note", body: LINK.december.body, aboutOn: LINK.december.aboutOn, dueOn: null, studentId: linkChild, sectionId: null, role: "fact" });
  add({ ref: "f-30b", who: linker.email, table: "personal_memory", side: "staff", kind: "note", body: LINK.january.body, aboutOn: LINK.january.aboutOn, dueOn: null, studentId: linkChild, sectionId: null, role: "fact" });
  questions.push({ id: "q-30", who: linker.email, table: "personal_memory", studentId: linkChild, query: LINK.query, expect: ["f-30a", "f-30b"], link: true });

  const goneQuestions: { ref: string; query: string }[] = [];
  GONE.forEach((g, i) => {
    const person = staff[(si + i) % staff.length]!;
    const ref = `x-${i + 1}`;
    add({ ref, who: person.email, table: "personal_memory", side: "staff", kind: "note", body: g.body, aboutOn: dayBetween(random, options.from, options.to), dueOn: null, studentId: null, sectionId: null, role: "gone" });
    goneQuestions.push({ ref, query: g.query });
  });

  // The everyday diary: the rest of the 2,000.
  const diaryLeft = GATE_SIZE.diary - writes.filter((w) => w.table === "personal_memory").length;
  for (let i = 1; i <= diaryLeft; i += 1) {
    const ref = `d-${String(i).padStart(4, "0")}`;
    const aboutOn = dayBetween(random, options.from, options.to);
    if (random() < 0.7) {
      const p = pick(random, staff);
      const r = random();
      if (r < 0.6) {
        add({ ref, who: p.email, table: "personal_memory", side: "staff", kind: "note", body: fill(random, pick(random, ABOUT_CHILD_STAFF)), aboutOn, dueOn: null, studentId: pick(random, p.children), sectionId: null, role: "haystack" });
      } else if (r < 0.7 && p.sections.length > 0) {
        add({ ref, who: p.email, table: "personal_memory", side: "staff", kind: "note", body: fill(random, pick(random, SECTION_NOTES)), aboutOn, dueOn: null, studentId: null, sectionId: pick(random, p.sections), role: "haystack" });
      } else if (r < 0.85) {
        add({ ref, who: p.email, table: "personal_memory", side: "staff", kind: "commitment", body: fill(random, pick(random, STAFF_OWN)), aboutOn, dueOn: addDays(aboutOn, 1 + Math.floor(random() * 14)), studentId: null, sectionId: null, role: "haystack" });
      } else if (r < 0.92) {
        add({ ref, who: p.email, table: "personal_memory", side: "staff", kind: "preference", body: fill(random, pick(random, STAFF_PREFERENCES)), aboutOn, dueOn: null, studentId: null, sectionId: null, role: "haystack" });
      } else {
        add({ ref, who: p.email, table: "personal_memory", side: "staff", kind: "note", body: fill(random, pick(random, STAFF_OWN)), aboutOn, dueOn: null, studentId: null, sectionId: null, role: "haystack" });
      }
    } else {
      const p = pick(random, parents);
      const r = random();
      if (r < 0.75) {
        add({ ref, who: p.email, table: "personal_memory", side: "parent", kind: "note", body: fill(random, pick(random, PARENT_ABOUT_CHILD)), aboutOn, dueOn: null, studentId: pick(random, p.children), sectionId: null, role: "haystack" });
      } else if (r < 0.9) {
        add({ ref, who: p.email, table: "personal_memory", side: "parent", kind: "note", body: fill(random, pick(random, PARENT_OWN)), aboutOn, dueOn: null, studentId: null, sectionId: null, role: "haystack" });
      } else {
        add({ ref, who: p.email, table: "personal_memory", side: "parent", kind: "preference", body: fill(random, pick(random, PARENT_PREFERENCES)), aboutOn, dueOn: null, studentId: null, sectionId: null, role: "haystack" });
      }
    }
  }

  // The everyday notes on record: the rest of the 500.
  const sharedLeft = GATE_SIZE.shared - writes.filter((w) => w.table === "record_notes").length;
  for (let i = 1; i <= sharedLeft; i += 1) {
    const p = pick(random, staff);
    add({ ref: `r-${String(i).padStart(4, "0")}`, who: p.email, table: "record_notes", side: "staff", kind: "note", body: fill(random, pick(random, ABOUT_CHILD_SHARED)), aboutOn: dayBetween(random, options.from, options.to), dueOn: null, studentId: pick(random, p.children), sectionId: null, role: "haystack" });
  }

  // Corrections, closures and deletions fall on everyday entries only, each
  // on a different one. Notes on record are corrected and closed, never
  // deleted here: only the admin removes one.
  const haystack = writes.filter((w) => w.role === "haystack");
  const order = haystack.map((w) => ({ w, r: random() })).sort((a, b) => a.r - b.r).map((x) => x.w);
  const diaryOnly = order.filter((w) => w.table === "personal_memory");
  const deleted = diaryOnly.slice(0, GATE_SIZE.deletions - GONE.length);
  const taken = new Set(deleted.map((w) => w.ref));
  const rest = order.filter((w) => !taken.has(w.ref));
  const corrected = rest.slice(0, GATE_SIZE.corrections);
  const closed = rest.slice(GATE_SIZE.corrections, GATE_SIZE.corrections + GATE_SIZE.closures);

  const corrections = corrected.map((w, i) => {
    const ref = `c-${String(i + 1).padStart(3, "0")}`;
    return { ref, target: w.ref, key: key(ref), body: `${w.body} (Corrected: ${pick(random, ["checked again on " + pick(random, FILL.day!), "spoke to the parent", "seen again in class", "confirmed with a colleague"])}.)` };
  });
  const closures = closed.map((w) => ({ target: w.ref, until: addDays(w.aboutOn, 7 + Math.floor(random() * 30)) }));
  const deletions = [...writes.filter((w) => w.role === "gone"), ...deleted].map((w) => ({ target: w.ref }));

  return { writes, corrections, closures, deletions, questions, goneQuestions };
}

/** The number of versions a plan leaves, for the report: writes and corrections, less every deleted chain. */
export function versionsLeft(plan: GatePlan): number {
  const gone = new Set(plan.deletions.map((d) => d.target));
  const corrections = plan.corrections.filter((c) => !gone.has(c.target)).length;
  return plan.writes.filter((w) => !gone.has(w.ref)).length + corrections;
}
