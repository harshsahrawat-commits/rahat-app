/**
 * The race's harness (the Rahat bar plan, step 23; ./race.ts holds the
 * contestants, the score and the report): it asks each question of each
 * contestant through Rahat's own socket (./socket.ts), as the bar asks it,
 * and keeps what the person would have seen (the words, the cards) beside
 * the run's own record (the tools it called, its models, its cost) and how
 * long the answer took.
 *
 * Who asks, and with what records, tools and vendors, is the caller's
 * (`seatFor`): stand-in models and records in memory in race-run.test.ts,
 * which costs nothing; the seeded dev school's people for the paid run. The
 * contestant is put on top of the seat: its model and effort (deps.pick),
 * and a router that asks JEV only when the contestant needs JEV's reading. Questions are asked one at a
 * time, so one answer's wait is not another's.
 *
 * The race measures the models, so it sends no question to a page. A set
 * asked as the bar asks (`asBar`: the spoken bank, spoken-bank.ts) keeps the
 * seat's page matcher and reads no kind first, as the bar reads none, so a
 * short request opens its page with no model, and the page it opened and
 * the buttons under an answer are kept.
 */

import { randomUUID } from "node:crypto";
import { wrapLanguageModel, type LanguageModel } from "ai";
import type { Adapter, Provider } from "./adapters";
import type { RunRecords } from "./records";
import { FAILED_LINE } from "./loop";
import type { Contestant, RaceAnswer, TimelineEntry } from "./race";
import type { Router } from "./router";
import { ask, type Asker, type SocketDeps } from "./socket";
import type { BankTask, BankWho } from "./task-bank";
import type { AnyRahatTool } from "./tools";

/** Who asks a question, and with what: a member of the seeded school, or a stand-in. */
export type RaceSeat = { asker: Asker; deps: SocketDeps; tools: readonly AnyRahatTool[] };

type Counts = { modelCalls: number; jevCalls: number };

/** A model whose every call is counted, through the AI SDK's own middleware (read through Context7, 5 November 2026). */
function counted(model: LanguageModel, counts: Counts): LanguageModel {
  if (typeof model === "string") return model;
  return wrapLanguageModel({
    model,
    middleware: {
      specificationVersion: "v4",
      wrapStream: async ({ doStream }) => {
        counts.modelCalls += 1;
        return doStream();
      },
      wrapGenerate: async ({ doGenerate }) => {
        counts.modelCalls += 1;
        return doGenerate();
      },
    },
  });
}

/** The records, passed through, keeping each run's model and cost, each step's tool, and where a step failed. */
function watched(records: RunRecords, seen: { models: string[]; tools: string[]; failedAt: number[]; costUsd: number }): RunRecords {
  return {
    ...records,
    async startRun(run) {
      const id = await records.startRun(run);
      if (id !== "duplicate") seen.models.push(run.model);
      return id;
    },
    async addStep(step) {
      if (step.result === FAILED_LINE) seen.failedAt.push(seen.tools.length);
      seen.tools.push(step.tool);
      return records.addStep(step);
    },
    async endRun(runId, end) {
      seen.costUsd += end.costUsd;
      return records.endRun(runId, end);
    },
  };
}

/** JEV's router from the seat, which the race hands in itself: the bar has none (socket.ts). */
function jevOf(seat: RaceSeat): Router {
  if (!seat.deps.router) throw new Error("a contestant that asks JEV needs a seat with JEV's router");
  return seat.deps.router;
}

/** The seat with the contestant on top of it; `asBar`, with the seat's pages and no router, as the bar asks. */
export function contestantDeps(seat: RaceSeat, contestant: Contestant, counts: Counts, records: RunRecords, asBar = false): SocketDeps {
  // The bar reads no kind, whoever answers: with a router, the socket would try a page only for a question read as "go".
  const jev = contestant.asksJev && !asBar ? jevOf(seat) : null;
  const router: Router | null = jev
    ? {
        read(words, earlier) {
          counts.jevCalls += 1;
          return jev.read(words, earlier);
        },
      }
    : asBar
      ? null
      : { read: async () => null };
  const adapterFor = (provider: Provider): Adapter => {
    const adapter = seat.deps.adapterFor(provider);
    return { ...adapter, model: (id) => counted(adapter.model(id), counts) };
  };
  return {
    ...seat.deps,
    records,
    router,
    adapterFor,
    // The race measures the models, so no question is sent to a page instead (pages.ts); the bar tries one first.
    pages: asBar ? seat.deps.pages : undefined,
    ...(contestant.pick ? { pick: contestant.pick } : { pick: undefined }),
  };
}

/** One question asked of one contestant, as a new chat; `asBar`, a page first, as the bar asks. */
export async function askOne(task: BankTask, contestant: Contestant, seat: RaceSeat, now: () => number = Date.now, asBar = false): Promise<RaceAnswer> {
  const counts: Counts = { modelCalls: 0, jevCalls: 0 };
  const seen = { models: [] as string[], tools: [] as string[], failedAt: [] as number[], costUsd: 0 };
  const deps = contestantDeps(seat, contestant, counts, watched(seat.deps.records, seen), asBar);
  const cards: RaceAnswer["cards"] = [];
  let went: RaceAnswer["went"] = null;
  const links: NonNullable<RaceAnswer["links"]> = [];
  let text = "";
  let notice: string | null = null;
  let outcome: RaceAnswer["outcome"] = "failed";
  let firstWordsMs: number | null = null;
  const timeline: TimelineEntry[] = [];
  const started = now();
  for await (const e of ask({ asker: seat.asker, words: task.words, requestKey: randomUUID(), tools: [...seat.tools] }, deps)) {
    if (e.type === "doing") {
      timeline.push({ ms: now() - started, kind: "doing", text: e.line });
    } else if (e.type === "note") {
      timeline.push({ ms: now() - started, kind: "note", text: e.text });
    } else if (e.type === "text") {
      if (firstWordsMs === null) {
        firstWordsMs = now() - started;
        timeline.push({ ms: firstWordsMs, kind: "words", text: e.text });
      }
      text += e.text;
    } else if (e.type === "card") {
      cards.push({ tool: e.card.tool, proposal: e.card.proposal });
    } else if (e.type === "go") {
      // A page opened in place of an answer: nothing ran, and that is the whole of it.
      went = { href: e.href, title: e.title };
      outcome = "done";
    } else if (e.type === "choice") {
      // Rahat's own "Which Section?" in place of an answer: nothing ran, and its buttons are the whole of it.
      text = e.ask;
      links.push(...e.links.map((l) => ({ href: l.href, title: l.title })));
      outcome = "done";
    } else if (e.type === "link") {
      links.push({ href: e.link.href, title: e.link.title });
    } else if (e.type === "refused") {
      outcome = "refused";
    } else if (e.type === "end") {
      outcome = e.outcome;
      notice = e.notice;
    }
  }
  return {
    taskId: task.id,
    contestantId: contestant.id,
    outcome,
    tools: seen.tools,
    ...(seen.failedAt.length > 0 ? { failedAt: seen.failedAt } : {}),
    cards,
    ...(asBar ? { went, links } : {}),
    text,
    notice,
    models: seen.models,
    firstWordsMs,
    totalMs: now() - started,
    costUsd: Math.round(seen.costUsd * 1_000_000) / 1_000_000,
    modelCalls: counts.modelCalls,
    jevCalls: counts.jevCalls,
    timeline,
  };
}

/**
 * Every question of `tasks` asked of every contestant, one contestant at a
 * time, in the bank's order. `onAnswer` hears each answer as it comes, so a
 * long run can be followed and kept.
 */
export async function runRace(o: {
  tasks: readonly BankTask[];
  contestants: readonly Contestant[];
  /** The seat for each question: its person, and the question itself for a stand-in that plays one script per question. */
  seatFor: (who: BankWho, contestant: Contestant, task: BankTask) => Promise<RaceSeat>;
  onAnswer?: (a: RaceAnswer) => void;
  now?: () => number;
  /** Ask as the bar asks, a page first (the spoken bank); the race asks the models only. */
  asBar?: boolean;
}): Promise<RaceAnswer[]> {
  const answers: RaceAnswer[] = [];
  for (const contestant of o.contestants) {
    for (const task of o.tasks) {
      const a = await askOne(task, contestant, await o.seatFor(task.who, contestant, task), o.now, o.asBar ?? false);
      answers.push(a);
      o.onAnswer?.(a);
    }
  }
  return answers;
}
