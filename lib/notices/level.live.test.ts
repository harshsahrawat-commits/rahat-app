import { describe, it, expect } from "vitest";
import { readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { JEV_MODEL } from "@/lib/ai-models";
import { jevAsker, type Asked, type AskResult, type Reply } from "@/lib/jev/system-one";
import { decide, LEVEL_NO, LEVEL_QUESTIONS, levelAnswers, levelFromSender, levelState, nextSchoolDay, NOTICE_LEVELS, type LevelAnswers, type NoticeForLevel, type NoticeLevel } from "./level";
import { HELD_OUT_LEVEL_BANK, LEVEL_BANK, type BankNotice } from "./level-bank";

/**
 * The measurement decision 6a asks for before JEV decides any notice's level,
 * and the one the owner agreed to pay for on 9 November 2026: the labelled
 * notices (./level-bank.ts, the thirty and the twelve held out) through JEV,
 * three ways, with a report for the owner to judge.
 *   - "four questions": what Rahat ships (./level.ts): four yes-or-no
 *     questions about the words, the decision in code;
 *   - "one choice and a check": the candidate of 1 November 2026 (the note
 *     for this pull request): one Choice of when it is needed, worded as
 *     situations, read beside the first of the four questions, which says
 *     whether it asks anything at all;
 *   - "the first question": the one Choice the first version asked, with the
 *     sender's tick, the dates and its confidence floor of 0.6.
 * The first two share a request (they read the same state, which TypeSafe
 * reads and charges for once); the third sends its own, with its own state.
 * Beside them, the sender's own choices alone: the baseline JEV must beat
 * (docs/rahat-product-architecture.md, "Where JEV fits").
 *
 * It reports, for each bank, how many each way got right, how often the four
 * questions fell back, where the misses landed, every miss with all of JEV's
 * answers, the model version that answered (which lib/ai-models.ts then
 * pins), and the tokens spent. Every request and answer is written to one
 * JSON file and the report to a Markdown file beside it, so any case can be
 * sent again exactly.
 *
 * SKIPPED BY DEFAULT: it calls TypeSafe with a real key. Run it by hand, with
 * TYPESAFE_API_KEY in the environment or in .env.local:
 *
 *   npm run test:jev
 *
 * LEVEL_JEV_OUT names the folder for the two files (default: the system's
 * temporary folder). 84 requests of a few hundred tokens each, about a cent
 * at TypeSafe's published price; it stops at LEVEL_JEV_STOP_AT_USD (US$1).
 * It asserts only that every request was answered; the numbers are for the
 * owner.
 */

if (!process.env.TYPESAFE_API_KEY) {
  try {
    const match = readFileSync(".env.local", "utf8").match(/^TYPESAFE_API_KEY=(.+)$/m);
    if (match) process.env.TYPESAFE_API_KEY = match[1]!.trim().replace(/^["']|["']$/g, "");
  } catch {
    // No .env.local: nothing to load.
  }
}

const SKIP = process.env.SKIP_JEV !== "0" || !process.env.TYPESAFE_API_KEY;
// TypeSafe's published price for Jev 1.14: US$0.042 per million input tokens; output is free.
const DOLLARS_PER_INPUT_TOKEN = 0.042 / 1_000_000;
const STOP_AT_USD = Number(process.env.LEVEL_JEV_STOP_AT_USD ?? "1");
const OUT = process.env.LEVEL_JEV_OUT || tmpdir();

// ─── The candidate: one Choice of when, with a check ───────────────────────

type When = "today_or_tomorrow" | "by_a_later_day" | "nothing_asked";

const WHEN_QUESTION: Asked = {
  type: "choice",
  instructions: "When do the people in `audience` need to know or act on `notice`?",
  criteria: {
    today_or_tomorrow: "They must know it or act on it today or tomorrow, such as the school closing tomorrow, a child taken ill, or something to bring tomorrow.",
    by_a_later_day: "It asks them to do something by a later day, such as a form by next Friday or a meeting next month.",
    nothing_asked: "It tells them news, a result or a later event, and asks nothing of them now.",
  },
};

function whenLevel(n: NoticeForLevel, reply: Reply, asksAction: number): NoticeLevel {
  if (reply.type !== "choice") throw new Error("the when question is a Choice");
  const when = reply.choice as When;
  let level: NoticeLevel = when === "today_or_tomorrow" ? "urgent" : when === "by_a_later_day" && asksAction >= LEVEL_NO ? "waiting" : "information";
  if (n.dueOn !== null && n.dueOn <= nextSchoolDay(n.sentOn)) level = "urgent";
  if (level === "information" && (n.dueOn !== null || n.asksReply)) level = "waiting";
  return level;
}

// ─── The first version's one Choice, kept here to measure against ──────────

const FIRST_FLOOR = 0.6;

const FIRST_QUESTION: Asked = {
  type: "choice",
  instructions:
    "A school sends this `notice` to `audience`. How should it reach each person in `audience`? `sender_marked_urgent` is the sender's own view and may be wrong.",
  criteria: {
    urgent:
      "Urgent: they must know it or act on it today or tomorrow. For example a closure or a change to the next school day, a safety or health matter, or something about their child that cannot wait.",
    waiting:
      "Needs them, not urgently: it asks them to do something, such as bring, sign, pay, submit, reply or come to the school, by a date or soon.",
    information:
      "For information: news, a result or an event to know about, or a reminder of something already known, that asks nothing of them now.",
  },
};

function firstState(n: NoticeForLevel): Record<string, unknown> {
  return {
    notice: { title: n.title, text: n.text },
    sender: n.sender,
    audience: n.audience,
    sent_on: n.sentOn,
    deadline: n.dueOn,
    sender_marked_urgent: n.senderUrgent,
    asks_for_a_reply: n.asksReply,
  };
}

function firstLevel(n: NoticeForLevel, reply: Reply): { level: NoticeLevel; fellBack: boolean } {
  if (reply.type !== "choice") throw new Error("the first question is a Choice");
  const fellBack = reply.confidence < FIRST_FLOOR;
  const level = fellBack ? "information" : (reply.choice as NoticeLevel);
  return { level: n.asksReply && level === "information" ? "waiting" : level, fellBack };
}

// ─── The run ────────────────────────────────────────────────────────────────

type Row = {
  bank: string;
  b: BankNotice;
  answers: LevelAnswers;
  four: { level: NoticeLevel; fellBack: boolean };
  when: { level: NoticeLevel; reply: Reply };
  first: { level: NoticeLevel; fellBack: boolean; reply: Reply };
  sender: NoticeLevel;
  models: string[];
};

type Sent = { id: string; state: unknown; questions: Record<string, Asked>; result: AskResult };

const pct = (n: number, of: number) => (of === 0 ? "-" : `${Math.round((100 * n) / of)}%`);
const p2 = (x: number) => x.toFixed(2);

function choiceWords(reply: Reply): string {
  if (reply.type !== "choice") return "?";
  return `${reply.choice} (${Object.entries(reply.probabilities)
    .map(([k, v]) => `${k} ${p2(v)}`)
    .join(", ")}; confidence ${p2(reply.confidence)})`;
}

function bankReport(name: string, rows: Row[]): string[] {
  const n = rows.length;
  const right = (pick: (r: Row) => NoticeLevel) => rows.filter((r) => pick(r) === r.b.expected).length;
  const four = right((r) => r.four.level);
  const lines = [
    `### ${name} (${n} notices)`,
    "",
    `- Four questions (what Rahat ships): ${four}/${n} right (${pct(four, n)}); ${rows.filter((r) => r.four.fellBack).length} fell back to a quieter level on an unsettled answer`,
    `- One choice and a check: ${right((r) => r.when.level)}/${n} right (${pct(right((r) => r.when.level), n)})`,
    `- The first question, at its floor of ${FIRST_FLOOR}: ${right((r) => r.first.level)}/${n} right (${pct(right((r) => r.first.level), n)}); ${rows.filter((r) => r.first.fellBack).length} fell back`,
    `- The sender's own choices alone: ${right((r) => r.sender)}/${n} right (${pct(right((r) => r.sender), n)})`,
    "",
    "Four questions, label by what Rahat gave:",
    "",
  ];
  for (const expected of NOTICE_LEVELS) {
    lines.push(`- ${expected}: ${NOTICE_LEVELS.map((got) => `${got} ${rows.filter((r) => r.b.expected === expected && r.four.level === got).length}`).join(", ")}`);
  }
  const misses = rows.filter((r) => r.four.level !== r.b.expected || r.four.fellBack);
  lines.push("", misses.length === 0 ? "Every notice right, none fell back." : "Misses and fall-backs of the four questions:", "");
  for (const r of misses) {
    const a = r.answers;
    lines.push(
      `- **${r.b.id}** "${r.b.notice.title}": label ${r.b.expected}, Rahat ${r.four.level}${r.four.fellBack ? " (fell back)" : ""}. ` +
        `Asks something ${p2(a.asks_action)}, today or tomorrow ${p2(a.act_soon)}, the school day changes ${p2(a.day_changes)}, health or safety ${p2(a.health_or_safety)}` +
        `${r.b.notice.dueOn ? `; deadline ${r.b.notice.dueOn}` : ""}${r.b.notice.senderUrgent ? "; ticked Urgent" : ""}${r.b.notice.asksReply ? "; asks for a reply" : ""}. ` +
        `One choice: ${r.when.level}, ${choiceWords(r.when.reply)}. First question: ${r.first.level}, ${choiceWords(r.first.reply)}. Why the label: ${r.b.why}`,
    );
  }
  return [...lines, ""];
}

describe.skipIf(SKIP)("JEV on the labelled notices, three ways (live, costs about a cent)", () => {
  it("scores every notice in both banks and reports agreement, fall-backs and cost", async () => {
    const asker = jevAsker(process.env, fetch, undefined, 15_000)!;
    const rows: Row[] = [];
    const sent: Sent[] = [];
    let tokens = 0;
    const banks = [
      { name: "The thirty", notices: LEVEL_BANK },
      { name: "The twelve held out", notices: HELD_OUT_LEVEL_BANK },
    ];

    for (const bank of banks) {
      for (const b of bank.notices) {
        if (tokens * DOLLARS_PER_INPUT_TOKEN >= STOP_AT_USD) throw new Error(`stopped at US$${STOP_AT_USD}`);
        const leanState = levelState(b.notice);
        const leanQuestions = { ...LEVEL_QUESTIONS, when: WHEN_QUESTION };
        const lean = await asker.ask(leanState, leanQuestions);
        const firstQuestions = { level: FIRST_QUESTION };
        const old = await asker.ask(firstState(b.notice), firstQuestions);
        sent.push({ id: `${b.id}/lean`, state: leanState, questions: leanQuestions, result: lean });
        sent.push({ id: `${b.id}/first`, state: firstState(b.notice), questions: firstQuestions, result: old });
        tokens += (lean.usage?.inputTokens ?? 0) + (old.usage?.inputTokens ?? 0);

        const answers = levelAnswers(lean.answers);
        expect(answers, b.id).not.toBeNull();
        const four = decide(b.notice, answers!);
        rows.push({
          bank: bank.name,
          b,
          answers: answers!,
          four: { level: four.level, fellBack: four.fellBack },
          when: { level: whenLevel(b.notice, lean.answers.when!, answers!.asks_action), reply: lean.answers.when! },
          first: { ...firstLevel(b.notice, old.answers.level!), reply: old.answers.level! },
          sender: levelFromSender(b.notice),
          models: [lean.model, old.model],
        });
      }
    }

    const models = [...new Set(rows.flatMap((r) => r.models))];
    const all = rows.length;
    const report = [
      `# JEV on the labelled notices, ${new Date().toISOString().slice(0, 10)}`,
      "",
      `Asked of ${JEV_MODEL}, answered by ${models.join(", ")}. Thresholds: yes above 0.7, no below 0.3.`,
      "",
      ...banks.flatMap((bank) => bankReport(bank.name, rows.filter((r) => r.bank === bank.name))),
      `### All ${all}`,
      "",
      `- Four questions: ${rows.filter((r) => r.four.level === r.b.expected).length}/${all} right; one choice and a check: ${rows.filter((r) => r.when.level === r.b.expected).length}/${all}; the first question: ${rows.filter((r) => r.first.level === r.b.expected).length}/${all}; the sender alone: ${rows.filter((r) => r.sender === r.b.expected).length}/${all}`,
      `- Spent: ${sent.length} requests, ${tokens} input tokens, about US$${(tokens * DOLLARS_PER_INPUT_TOKEN).toFixed(4)}`,
      "",
    ].join("\n");

    const stamp = new Date().toISOString().replace(/[:.]/g, "-");
    const jsonPath = join(OUT, `notice-levels-${stamp}.json`);
    const mdPath = join(OUT, `notice-levels-${stamp}.md`);
    writeFileSync(jsonPath, JSON.stringify({ model: JEV_MODEL, answeredBy: models, sent }, null, 2));
    writeFileSync(mdPath, report);
    console.log(["", report, `Every request and answer: ${jsonPath}`, `This report: ${mdPath}`, ""].join("\n"));
    expect(rows).toHaveLength(LEVEL_BANK.length + HELD_OUT_LEVEL_BANK.length);
  }, 300_000);
});
