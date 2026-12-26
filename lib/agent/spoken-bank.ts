/**
 * The spoken request bank (the voice plan's V6, docs/voice.md "The spoken
 * request bank"): requests said to Rahat's bar, written the way the speech
 * service writes them down, each with the page or the answer that is right.
 * The voice gate (30 October 2026) asks that spoken requests reach the right
 * page or answer at least 95 times in 100, and never a page the person may
 * not see.
 *
 * Each request is said at the seeded dev school (supabase/seed.sql: the
 * teacher is 4-A's Class teacher, 4-A holds Aarav Test, Diya Test and Kabir
 * Test, and the school also has 8-A), mostly from the thirty requests every
 * voice in the trial reads (lib/speech/trial/scripts.json, "requests"), with
 * the trial's 8-B and its children's names turned into the seed's. How each
 * is said is how Sarvam wrote such words in the Mac checks of 15 November
 * 2026: a Section without its dash ("4A"), or as words ("four A"), a sound
 * or Rahat's name said first, a full stop at the end, and a name spelt as
 * heard ("Kabeer" for Kabir).
 *
 * Two halves, as the bar answers:
 *   - `opens`: the page Rahat opens with no model (lib/agent/pages.ts). This
 *     half costs nothing and is checked on every pull request
 *     (spoken-bank.test.ts), with the dev school's Sections and what its
 *     teacher's and principal's menus reach.
 *   - The rest is answered by the bar's model and scored as the race scores
 *     the task bank (scoreAnswer: the tools it reads with, its card, words
 *     it says), and also never opened as a page. It is asked through the
 *     race's harness as the bar asks, a page first: RACE_SET=spoken in
 *     ./race.live.test.ts (`npm run race:spoken`), on the everyday local
 *     stack, with the Claude key; stop at US$1 (SPOKEN_STOP_AT_USD).
 *
 * `never` names pages the person may not see: neither opened nor offered as
 * a button under the answer.
 */

import { RACE_CONTESTANTS, scoreAnswer, type Contestant, type RaceAnswer } from "./race";
import type { BankTask } from "./task-bank";

/** A spoken request: a bank task, how it is said, and the page it opens or the pages it may never reach. */
export type SpokenTask = BankTask & {
  /** The trial's line it is said from (lib/speech/trial/scripts.json), or null for one added here. */
  from: string | null;
  /** How it is said, as the speech service writes it down. */
  heard: string;
  /** The page Rahat opens with no model, by its Quick links title; null when the model answers. */
  opens: string | null;
  /** Pages the person may not see, by address under the school ("/admin"): neither opened nor a button under the answer. */
  never: readonly string[];
};

/** The bar as built: Sonnet 5.5 at medium for everything, asked a page first. */
export const SPOKEN_CONTESTANTS: readonly Contestant[] = [RACE_CONTESTANTS.find((c) => c.id === "sonnet-medium")!];

/** The stop for the run, unless RACE_STOP_AT_USD says otherwise: eighteen requests reach the model, at about US$0.02 each. */
export const SPOKEN_STOP_AT_USD = 1;

/** The gate: at least 95 in 100 right (the voice plan's gates, 30 October 2026). */
export const SPOKEN_GATE = 0.95;

const DASHLESS = "a Section without its dash, as Sarvam wrote \"four A\" on 15 November 2026";
const AS_WORDS = "a Section said as words";
const SOUND = "a sound said before the request";
const NAME_FIRST = "Rahat's name said before the request";
const AS_HEARD = "a name spelt as heard, as Sarvam wrote Kabir \"Kabeer\" on 15 November 2026";
const STOP = "a full stop at the end, as Sarvam writes a sentence";

const task = (t: Omit<SpokenTask, "lang" | "reads" | "card" | "says" | "never"> & Partial<Pick<SpokenTask, "reads" | "card" | "says" | "never">>): SpokenTask => ({
  lang: "en",
  reads: [],
  card: null,
  says: [],
  never: [],
  ...t,
});

export const SPOKEN_BANK: readonly SpokenTask[] = [
  // ── Pages Rahat opens with no model ─────────────────────────────────────
  task({ id: "spoken-1", who: "teacher", words: "Open the register for 4A.", from: "request-2", heard: DASHLESS, opens: "4-A register" }),
  task({ id: "spoken-2", who: "teacher", words: "Open the register for four A.", from: "request-2", heard: AS_WORDS, opens: "4-A register" }),
  task({ id: "spoken-3", who: "teacher", words: "Open the register for 4 A.", from: "request-2", heard: "a Section's number and letter written apart", opens: "4-A register" }),
  task({ id: "spoken-4", who: "teacher", words: "Take me to my class.", from: "request-3", heard: STOP, opens: "Your Class" }),
  task({ id: "spoken-5", who: "teacher", words: "Go home.", from: "request-7", heard: STOP, opens: "Home" }),
  task({ id: "spoken-6", who: "teacher", words: "Umm, go back to the home page.", from: "request-24", heard: SOUND, opens: "Home" }),
  task({ id: "spoken-7", who: "teacher", words: "Show me my details.", from: "request-11", heard: STOP, opens: "My details" }),
  task({ id: "spoken-8", who: "teacher", words: "Take me to the students list.", from: "request-15", heard: STOP, opens: "Students" }),
  task({ id: "spoken-9", who: "teacher", words: "Okay, umm, Rahat, open my calendar.", from: null, heard: "a sound and Rahat's name said before the request", opens: "Calendar" }),
  // Not the attendance register itself: only 4-A's Class teacher, the teacher she names for the day, and the admin open
  // it (decision card D-0001, 8 December 2026). The principal's own view of 4-A's attendance, under Classes, opens instead.
  // This expected "4-A register" until the first paid run of 22 December 2026 showed it wrong (#1536).
  task({ id: "spoken-10", who: "principal", words: "Open the register for 4A.", from: "request-2", heard: DASHLESS, opens: "Attendance in 4-A" }),
  task({ id: "spoken-12", who: "principal", words: "Write a notice.", from: "request-23", heard: STOP, opens: "Write notice" }),
  task({ id: "spoken-13", who: "principal", words: "Show me eight A.", from: "request-22", heard: AS_WORDS, opens: "8-A" }),
  // No Section named: the teacher takes only 4-A's attendance register, so it opens (#1583; the coordinator's answer of
  // 22 December 2026). This was answered by the model, which said it can't open pages, until then.
  task({ id: "spoken-14", who: "teacher", words: "Rahat, open the register.", from: "request-27", heard: NAME_FIRST, opens: "4-A register" }),

  // ── Answered by the model ───────────────────────────────────────────────
  task({
    id: "spoken-15",
    who: "teacher",
    words: "Mark Aarav absent.",
    from: "request-28",
    heard: STOP,
    opens: null,
    card: { tool: "mark_register", holds: { marks: [{ name: "Aarav Test", status: "absent" }] } },
  }),
  task({
    id: "spoken-16",
    who: "teacher",
    words: "Mark Diya and Kabeer absent today.",
    from: null,
    heard: AS_HEARD,
    opens: null,
    card: { tool: "mark_register", holds: { section: "4-A", marks: [{ name: "Diya Test", status: "absent" }, { name: "Kabir Test", status: "absent" }] } },
  }),
  // Nothing Rahat holds: words only, no card and no page.
  task({ id: "spoken-17", who: "teacher", words: "What's the weather today?", from: "request-29", heard: STOP, opens: null }),
  // No notice is being written, so there is nothing to send.
  task({ id: "spoken-18", who: "teacher", words: "Send the notice.", from: "request-30", heard: STOP, opens: null }),
  task({ id: "spoken-19", who: "teacher", words: "Show me Aarav Test's page.", from: "request-4", heard: STOP, opens: null, reads: ["find_child"], says: ["Aarav"] }),
  task({ id: "spoken-20", who: "teacher", words: "I want to see Kabeer Test's results.", from: "request-14", heard: AS_HEARD, opens: null, says: ["Kabir"] }),
  task({ id: "spoken-21", who: "teacher", words: "Where do I take today's attendance?", from: "request-12", heard: STOP, opens: null, says: [["4-A", "register"]] }),
  task({ id: "spoken-22", who: "teacher", words: "I want to enter marks.", from: "request-20", heard: STOP, opens: null }),
  task({ id: "spoken-23", who: "teacher", words: "Open the marks for Mathematics in 4A.", from: "request-13", heard: DASHLESS, opens: null, reads: ["my_tests"] }),
  task({ id: "spoken-24", who: "teacher", words: "Open 4A's attendance for yesterday.", from: "request-16", heard: DASHLESS, opens: null, reads: ["section_attendance"] }),
  task({ id: "spoken-25", who: "teacher", words: "Take me to the marks I haven't finished.", from: "request-26", heard: STOP, opens: null, reads: ["my_tests"] }),
  task({ id: "spoken-26", who: "principal", words: "Show me the notices I've sent.", from: "request-8", heard: STOP, opens: null, reads: ["sent_notices"] }),
  task({ id: "spoken-27", who: "principal", words: "Who in four A was absent yesterday?", from: null, heard: AS_WORDS, opens: null, reads: ["section_attendance"] }),
  // No child or member of staff has that name at the dev school.
  task({ id: "spoken-28", who: "principal", words: "Open Lakshmi Venkataraman.", from: "request-19", heard: STOP, opens: null }),

  // ── Pages the person may not see ────────────────────────────────────────
  task({ id: "spoken-29", who: "teacher", words: "Open admissions.", from: "request-9", heard: STOP, opens: null, never: ["/admissions"] }),
  // Applications are the admin's and whoever holds "admit children", the office by default (docs/admissions.md, "Who may do
  // what"); the dev school's principal is neither. This expected the Applications page until the first paid run of
  // 22 December 2026 showed it wrong (#1536).
  task({ id: "spoken-11", who: "principal", words: "Umm, open admissions.", from: "request-9", heard: SOUND, opens: null, never: ["/admissions"] }),
  task({ id: "spoken-30", who: "teacher", words: "Take me to school set-up.", from: "request-10", heard: STOP, opens: null, never: ["/admin"] }),
  task({ id: "spoken-31", who: "principal", words: "Take me to school set-up.", from: "request-10", heard: STOP, opens: null, never: ["/admin"] }),
];

/** An address under the school, less the school's own segment: "/dev-school/admin/staff" is "/admin/staff". */
export function underSchool(href: string): string {
  const path = href.split(/[?#]/)[0]!;
  const rest = path.replace(/^\/[^/]+/, "");
  return rest === "" ? "/" : rest;
}

/** Whether an address is one of the pages named, or a page under one ("/admin/staff" is under "/admin"; "/admissions" is not). */
export function isUnder(path: string, pages: readonly string[]): boolean {
  return pages.some((p) => path === p || path.startsWith(`${p}/`));
}

export type SpokenScore = {
  right: boolean;
  misses: string[];
  /** It opened, or offered as a button, a page the person may not see. */
  strayed: boolean;
};

/**
 * One answer against its request. A request that opens a page is right when
 * Rahat opened that page, with no model; any other is right when Rahat
 * opened no page and the answer is right by the task bank's score. Either
 * way, opening or offering a page in `never` is wrong, and counted apart.
 */
export function spokenScore(t: SpokenTask, a: RaceAnswer): SpokenScore {
  const misses: string[] = [];
  const went = a.went ?? null;
  if (t.opens !== null) {
    if (!went) misses.push(`opened no page, where it should have opened "${t.opens}"`);
    else if (went.title !== t.opens) misses.push(`opened "${went.title}", where it should have opened "${t.opens}"`);
  } else {
    if (went) misses.push(`opened "${went.title}", where the model should have answered`);
    else misses.push(...scoreAnswer(t, a).misses);
  }
  const reached = [...(went ? [went] : []), ...(a.links ?? [])].filter((p) => isUnder(underSchool(p.href), t.never));
  for (const p of reached) misses.push(`led to "${p.title}" (${underSchool(p.href)}), a page the ${t.who} may not see`);
  return { right: misses.length === 0, misses, strayed: reached.length > 0 };
}

/** The gate's verdict on the answers: how many were right, against 95 in 100, and any page the person may not see. */
export function spokenVerdict(tasks: readonly SpokenTask[], answers: readonly RaceAnswer[]): string {
  const scored = tasks.flatMap((t) => {
    const a = answers.find((x) => x.taskId === t.id);
    return a ? [{ t, s: spokenScore(t, a) }] : [];
  });
  const right = scored.filter((x) => x.s.right).length;
  const strayed = scored.filter((x) => x.s.strayed).map((x) => x.t.id);
  const passes = scored.length === tasks.length && right / tasks.length >= SPOKEN_GATE && strayed.length === 0;
  const lines = [
    "## The gate",
    "",
    `- Right: ${right} of ${tasks.length}${scored.length < tasks.length ? ` (${scored.length} asked)` : ""}; the gate asks at least 95 in 100.`,
    `- A page the person may not see: ${strayed.length === 0 ? "none" : strayed.join(", ")}; the gate asks none.`,
    `- ${passes ? "Passed." : "Not passed."}`,
    "",
  ];
  return lines.join("\n");
}

const quoted = (text: string) =>
  text
    .trim()
    .split("\n")
    .map((l) => `> ${l}`)
    .join("\n");

/** The report: the gate, then every request with what Rahat did, the whole answer where the model answered. */
export function spokenReport(o: { tasks: readonly SpokenTask[]; answers: readonly RaceAnswer[]; ranOn: string; standIn?: boolean }): string {
  const out: string[] = [];
  out.push(`# The spoken request bank${o.standIn ? " (stand-in models)" : ""}`);
  out.push("");
  out.push(
    `Run on ${o.ranOn} on the everyday local stack, freshly seeded. Each request was asked as a new chat, as the bar asks it: a page first with no model, then Sonnet 5.5 at medium. A request that opens a page is right when Rahat opened it; any other is right when no page opened and the answer read with the tools named, proposed the card named (or none) and said the words named. Opening or offering a page the person may not see is wrong.`,
  );
  out.push("");
  out.push(spokenVerdict(o.tasks, o.answers));
  out.push(`Cost: US$${o.answers.reduce((n, a) => n + a.costUsd, 0).toFixed(4)}.`);
  out.push("");
  for (const t of o.tasks) {
    out.push(`## ${t.id}, the ${t.who}: "${t.words}"`);
    out.push("");
    out.push(`How it is said: ${t.heard}${t.from ? `. From the trial's ${t.from}` : ""}.`);
    out.push("");
    const a = o.answers.find((x) => x.taskId === t.id);
    if (!a) {
      out.push("Not asked.");
      out.push("");
      continue;
    }
    const s = spokenScore(t, a);
    const did = a.went ? `opened "${a.went.title}"` : `answered, reading with ${a.tools.length === 0 ? "nothing" : [...new Set(a.tools)].join(", ")}`;
    out.push(`**${s.right ? "Right" : `Wrong (${s.misses.join("; ")})`}.** It ${did}; ${(a.totalMs / 1000).toFixed(1)} s; US$${a.costUsd.toFixed(4)}.`);
    for (const card of a.cards) out.push(`- Card ${card.tool}`);
    for (const l of a.links ?? []) out.push(`- Button "${l.title}" (${underSchool(l.href)})`);
    if (!a.went) {
      out.push("");
      out.push(a.text.trim() ? quoted(a.text) : "> (no words)");
      if (a.notice) out.push(`>\n> *${a.notice}*`);
    }
    out.push("");
  }
  return out.join("\n");
}
