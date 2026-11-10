/**
 * Rahat's socket: the one door every question to Rahat goes through (docs/rahat-bar.md,
 * section 3). It starts or continues the person's chat, records
 * the run, opens with the school's briefing and the person's line, runs the
 * loop, streams the words back, keeps every step, and ends the run with its
 * cost. Nothing durable stays with the model's vendor: the chat is kept in
 * Rahat's own format and replayed on the next question.
 *
 * Every question of the bar's goes to Sonnet 5.5 at medium (the owner, 6
 * November 2026, after the race: "Send every question straight to Sonnet
 * 5.5"; router.ts, `fixedPick`). The model is kept for the whole chat (the
 * owner's answer 5), and the effort rides on a note placed before each
 * question so the chat's cached start is kept; a chat begun on Haiku before
 * then moves up to Sonnet. Every question is first matched to a page by
 * Rahat itself (pages.ts): a match opens the page with no model and nothing
 * recorded.
 *
 * The race's contestants hand in a router (router.ts) that reads the
 * question first, and a pick of their own: then a question the router reads
 * as going to a page is the only one matched, and a chat that began on Haiku
 * and then needs Sonnet moves up to Sonnet for the rest of the chat (the
 * owner, 6 November 2026, #620).
 *
 * When Claude's service fails (it is down, overloaded or unreachable, or its
 * answer breaks off), the backup carries on with the same question (step 24;
 * backup.ts; the owner, 5 November 2026). Claude's run ends as handed over
 * (reason HANDED_TO_BACKUP), and a run of the backup's, OpenAI's model at the
 * same effort, takes the question up from the steps Claude already took,
 * handed to it as the tool calls and results they were: nothing is read
 * twice and no card is proposed twice. Claude's half-written words and
 * thinking are not handed on; the backup writes the whole answer. If Claude
 * had already shown words or a card, the person reads ROADBLOCK in place of
 * the words until the backup's come ("We hit a roadblock, but we're going to
 * still help you."); otherwise the answer simply comes. The hand-over is
 * noted only in the runs (the owner's decision of 16 October 2026). The chat
 * keeps Claude as its model, so its next question goes to Claude first again
 * (the owner's answer 1a): the backup stands in for one question, and the
 * model is still chosen once per chat. When Claude's service has just failed
 * twice in a row, questions skip it for the backup for five minutes, then
 * one tries it again (claude-health.ts, the owner's option a), so nobody
 * waits on Claude's retries while it is down.
 *
 * When no model answers, the person reads "Rahat is taking longer than
 * usual. Please ask again in a minute." (CANT_ANSWER); at the step stop,
 * "This took longer than it should, so Rahat stopped. Try asking in smaller
 * steps." (the owner's answer S). Either way the run is recorded with its
 * reason.
 *
 * While Rahat reads, the person sees what it is doing (the owner, 6
 * November 2026): as each tool is called the socket streams Rahat's own
 * line for it (doing.ts), the line the bar shows (the owner's pick, 7
 * November 2026). A progress note Claude hands back between lookups is
 * streamed too (loop.ts), though none is asked for since that pick and the
 * bar shows none. Neither is kept with the answer or replayed to the model.
 *
 * A tool for a change proposes it as a card (tools/shape.ts): the socket
 * keeps the card with the step, before the model reads that a card is
 * waiting, and streams it to the person with Rahat's words, so the card
 * shows in the chat under the answer. Nothing changes until the person
 * approves it (card-decide.ts), except a change their own words already
 * decided (a reminder that goes off once, CardProposal.setAtOnce): while
 * they ask themselves, it is carried out as soon as it is kept, under their
 * sign-in as their Approve would be, and its card shows it done, with Undo.
 *
 * A read may also hand the person buttons to their own pages, where their
 * own presses are ("Open the notice: Trip forms"; tools/shape.ts,
 * PageLink): made from the record the read found, never from the model's
 * words, kept to a path on Rahat's own site and to a few an answer, and
 * shown under the answer once Rahat has answered. They are kept with the
 * answer, so the chat reads back with them, and never replayed to the model.
 *
 * A member of staff's skills (skills.ts) are read first: a
 * question that names one ("Friday absences") has that skill's steps handed
 * to its run, after the person's line, and its version stamped on the run
 * (`rahat_runs.skill_version_id`); such a question is a job, so it is never
 * matched to a page and takes at least the job's model and effort. A chat
 * keeps the skill it used, at the same version, for its later questions.
 * The person's line also names the skills they can say, and, on the day of
 * a job the habits engine found they do the same way, that Rahat may offer
 * to keep it as a skill once it has done it (skill-offers.ts); never in a
 * chat that already follows a skill. While such an offer is open, a short
 * question takes a job's model and effort too, since it may be that job.
 *
 * A scheduled task's run (step 16, due.ts) comes through here too, with the
 * task's words as the question: a new chat named after the task, the run
 * marked as prepared on the person's arrival and tied to its task, and
 * everything else as for a question they typed. A task that follows a skill
 * hands its run the skill's version in use now (skills-read.ts,
 * readSkillInUse), whatever its words name, and such a run is a job too.
 * Should the skill have stopped since due.ts looked, the words are answered
 * without it.
 *
 * A reply Rahat prepares by itself (capability 3, R12, prepare.ts) comes the
 * same way: words of Rahat's own as the question, a chat named after the
 * conversation, the run marked as prepared on arrival or while away with no
 * task, and a note after the person's line saying what Rahat is doing.
 *
 * Its records and the briefing are handed in (ask.ts wires the real ones),
 * so its tests run on a stand-in model and records kept in memory.
 */

import type { ModelMessage, SystemModelMessage } from "ai";
import { RAHAT_BAR_MODEL } from "@/lib/ai-models";
import { todayInIndia } from "@/lib/attendance/register";
import { CANT_ANSWER, MAX_WORDS, STOPPED } from "./bar-words";
import { CARD_NOT_SET, CARD_SET_AT_ONCE, type ShownCard } from "./cards";
import { titleFrom } from "./chat-turns";
import type { Adapter, Provider } from "./adapters";
import { backupRequestKey, HANDED_TO_BACKUP, type Backup } from "./backup";
import type { ClaudeHealth, ClaudeResult } from "./claude-health";
import type { Briefing } from "./briefing";
import { costUsd, isPriced, NO_USAGE } from "./cost";
import { doingLine } from "./doing";
import { runLoop, STEP_STOP, type LoopStep, type RunOutcome } from "./loop";
import type { Owner, RunRecords, RunStart, StoredMessage, StoredPart, StoredStep } from "./records";
import { firstPick, fixedPick, laterPick, type ModelPick, type RouteKind, type Router } from "./router";
import { offersNote, todaysOffers, type SkillOffer } from "./skill-offers";
import { followedSkill, namedSkill, skillsNote, type ShelfSkill } from "./skills";
import type { AnyRahatTool } from "./tools";
import { ownPath, type PageLink } from "./tools/shape";

// The lines a person reads from the socket, and the longest question, live
// with the bar's other words, which the browser reads too (bar-words.ts).
export { CANT_ANSWER, MAX_WORDS, ROADBLOCK, STOPPED } from "./bar-words";

/** A tool's output is cut to this many characters when kept for the replay. */
export const KEPT_OUTPUT = 4000;

/** The most buttons to the person's own pages one answer shows. */
export const MAX_LINKS = 3;


/** The person asking, as the server established them from their sign-in. */
export type Asker = Owner & {
  /** The member of staff's row in this school, for their line in the briefing; null for a parent. */
  staffId: string | null;
};

export type AskInput = {
  asker: Asker;
  words: string;
  /** The chat to continue; a new chat when empty. */
  chatId?: string | null;
  /** The page the person asked from. */
  place?: string | null;
  /** The browser's own key for this question, so a retried request starts one run, not two. */
  requestKey: string;
  tools?: readonly AnyRahatTool[];
  signal?: AbortSignal;
  /**
   * A scheduled task's run (due.ts): its chat is named after the task, and the run is kept as
   * prepared on the person's arrival or, by Rahat's clock, while they were away (away.ts).
   */
  scheduled?: { taskId: string; title: string; startedBy?: "on_arrival" | "while_away"; skillId?: string | null } | null;
  /**
   * Work Rahat prepares by itself, nobody having asked (capability 3, R12;
   * prepare.ts: a reply on a conversation that waits for the person): its
   * chat is named `title`, the run is kept as prepared on the person's
   * arrival or while they were away, and `note` tells the model what it is
   * doing, after the person's line. As for a scheduled task, it never moves
   * to a page and nothing is carried out at once.
   */
  ahead?: { title: string; note: string; startedBy: "on_arrival" | "while_away" } | null;
};

export type SocketEvent =
  | { type: "refused"; reason: "empty" | "too_long" | "no_chat" | "duplicate" }
  /** Rahat matched a page to go to (pages.ts); no model ran and nothing was recorded. */
  | { type: "go"; href: string; title: string }
  | { type: "start"; chatId: string; runId: string }
  /** Claude broke off after showing words or a card, and the backup carries on: the words so far give way to ROADBLOCK until the backup's come. */
  | { type: "roadblock" }
  | { type: "text"; text: string }
  /** Rahat's own line for the lookup that has just started ("Reading 4-A's register for today…"; doing.ts). */
  | { type: "doing"; line: string }
  /** One of Claude's own progress notes between lookups, written by the model (adapters/anthropic.ts). */
  | { type: "note"; text: string }
  /** A card Rahat proposed in this answer, waiting for Approve, Edit or Decline. */
  | { type: "card"; card: ShownCard }
  /** A button under the answer to one of the person's own pages, from a read (tools/shape.ts, PageLink). */
  | { type: "link"; link: PageLink }
  /** `notice` is the line Rahat shows in place of, or after, its words; null when it answered. */
  | { type: "end"; outcome: RunOutcome; notice: string | null };

export type SocketDeps = {
  records: RunRecords;
  briefing: (asker: Asker, today: string) => Promise<Briefing>;
  adapterFor: (provider: Provider) => Adapter;
  /**
   * What reads a question's kind before it is answered: JEV for the race's
   * contestants (race-run.ts). None in the bar itself, where every question
   * goes to Sonnet 5.5 at medium (the owner, 6 November 2026).
   */
  router?: Router | null;
  /** The backup that answers when Claude cannot (backup.ts, from the hand switch); none, Claude alone. */
  backup?: Backup | null;
  /** Claude's health from the server's own questions (claude-health.ts): while it is failing, questions skip Claude for the backup. */
  health?: ClaudeHealth;
  /**
   * A new chat's model and effort in place of the router's table, from the
   * router's reading of the question: only the race's contestants pick
   * (race.ts). The bar itself takes `fixedPick`.
   */
  pick?: (kind: RouteKind | null) => ModelPick & { routedBy: RunStart["routedBy"] };
  /** The page a question asks to go to, when Rahat can match it without a model (pages.ts). */
  pages?: (words: string) => Promise<{ href: string; title: string } | null>;
  /** The person's skills (skills-read.ts): the ones they can use, and a version a chat already uses. Staff only. */
  skills?: {
    shelf(): Promise<ShelfSkill[]>;
    version(versionId: string): Promise<ShelfSkill | null>;
    /** A skill's version in use now, for a scheduled task that follows it; null once it is not. */
    inUse?(skillId: string): Promise<ShelfSkill | null>;
    /** The person's open skill offers (skill-offers-read.ts), the habits engine's. */
    offers?(): Promise<SkillOffer[]>;
  };
  /**
   * Carries out a card the person's own words already decided
   * (CardProposal.setAtOnce: a reminder that goes off once), under their
   * sign-in, as their Approve would (card-decide.ts): the card as it stands
   * then, and why in words when it could not be carried out; null when it
   * was not decided, and it waits for Approve. Only while the person is
   * asking themselves: none when Rahat's clock asks for them while they are
   * away (ask.ts, awayAsker).
   */
  setAtOnce?: (cardId: string) => Promise<{
    card: ShownCard;
    words: string | null;
    /** What the model is told of it beside "it is done": a new document's id and name. */
    told?: Record<string, unknown>;
    /** A button under the answer to what it made ("Open PTM circular"). */
    link?: PageLink;
  } | null>;
  now?: () => Date;
};

/** A chat's title, from its first question (shared with the Your chats page, which names a new chat the same way). */
export { titleFrom } from "./chat-turns";

/** A tool's output as the replay keeps it: whole when short, its start when long. */
export function keptOutput(output: unknown): unknown {
  let text: string;
  try {
    text = JSON.stringify(output) ?? "null";
  } catch {
    return { cut: true, start: "" };
  }
  return text.length <= KEPT_OUTPUT ? JSON.parse(text) : { cut: true, start: text.slice(0, KEPT_OUTPUT) };
}

/** A step as a Rahat message keeps it, for the replay. */
function storedStep(s: LoopStep): StoredStep {
  return { type: "step", callId: s.callId, tool: s.tool, input: s.input, output: s.output };
}

/**
 * The chat so far as the model reads it. A question comes back behind the
 * same effort note it was asked with, so what the model read last time is
 * read the same way again, from the cache. A Rahat message's steps are
 * replayed as the tool calls and results they were, when every tool they
 * used is still on offer; otherwise only Rahat's words are, because a model
 * refuses a call to a tool it was not given.
 */
export function replay(
  history: readonly StoredMessage[],
  toolNames: ReadonlySet<string>,
  effortNote?: (effort: string) => SystemModelMessage,
): ModelMessage[] {
  const out: ModelMessage[] = [];
  for (const m of history) {
    if (m.author === "person") {
      if (effortNote && m.effort) out.push(effortNote(m.effort));
      out.push({ role: "user", content: m.body });
      continue;
    }
    const steps = m.parts.filter((p) => p.type === "step");
    if (steps.length > 0 && steps.every((s) => toolNames.has(s.tool))) {
      out.push({
        role: "assistant",
        content: steps.map((s) => ({ type: "tool-call" as const, toolCallId: s.callId, toolName: s.tool, input: s.input })),
      });
      out.push({
        role: "tool",
        content: steps.map((s) => ({
          type: "tool-result" as const,
          toolCallId: s.callId,
          toolName: s.tool,
          output: { type: "json" as const, value: (s.output ?? null) as never },
        })),
      });
    }
    if (m.body.length > 0) out.push({ role: "assistant", content: m.body });
  }
  return out;
}

/** Claude's vendor, whose models the router picks; the backup is OpenAI's. */
const PROVIDER: Provider = "anthropic";

export async function* ask(input: AskInput, deps: SocketDeps): AsyncGenerator<SocketEvent> {
  const now = deps.now ?? (() => new Date());
  const { records } = deps;
  const owner: Owner = { userId: input.asker.userId, schoolId: input.asker.schoolId, side: input.asker.side };
  const words = input.words.trim();
  if (words.length === 0) {
    yield { type: "refused", reason: "empty" };
    return;
  }
  if (words.length > MAX_WORDS) {
    yield { type: "refused", reason: "too_long" };
    return;
  }

  // The person's own chat to continue, if they named one, and what was
  // said in it so far.
  const chat = input.chatId ? await records.findChat(owner, input.chatId) : null;
  if (input.chatId && !chat) {
    yield { type: "refused", reason: "no_chat" };
    return;
  }
  const history = chat ? await records.history(chat.id) : [];

  // The skill this question names, or the one its chat already uses, handed
  // to the run and stamped on it. A chat keeps the version it started with,
  // also when the person names that skill again after its steps changed; a
  // different skill named in the chat takes that one's version in use.
  const shelf = deps.skills ? await deps.skills.shelf() : [];
  // A scheduled task that follows a skill takes that skill's version in use now.
  const taskSkillId = input.scheduled?.skillId ?? null;
  const scheduledSkill = taskSkillId && deps.skills?.inUse ? await deps.skills.inUse(taskSkillId) : null;
  const named = scheduledSkill ?? namedSkill(words, shelf);
  let using: ShelfSkill | null = named;
  if (chat && deps.skills) {
    const keptId = await records.chatSkill(chat.id);
    const kept = keptId ? await deps.skills.version(keptId) : null;
    if (kept && (!named || named.skillId === kept.skillId)) using = kept;
  }
  // The jobs Rahat may offer to keep as a skill today. An offer is only a
  // note for the model, so a failed read loses the note, never the answer.
  let offers: SkillOffer[] = [];
  if (!using && deps.skills?.offers) {
    try {
      offers = todaysOffers(await deps.skills.offers(), todayInIndia(now()));
    } catch (error) {
      console.error("[rahat] the skill offers could not be read:", error instanceof Error ? error.message : "error");
    }
  }

  // With a router (the race's), it reads the question (and, in a chat, the
  // one before it). A new chat takes its model and starting effort from the
  // table; a chat keeps its model and takes only the effort, or moves up
  // from Haiku to Sonnet when the question needs it. A question that names a
  // skill is a job, however short it reads. With none (the bar's), nothing
  // is read and every question takes Sonnet 5.5 at medium.
  const router = deps.router ?? null;
  const earlier = history.findLast((m) => m.author === "person")?.body ?? null;
  const kind = router ? await router.read(words, earlier).catch(() => null) : null;
  // A question asked while an offer is open may be that job, and only a
  // job's effort reliably does it and then makes the offer: in the browser
  // check of 5 November 2026, "Mark 8-A's register for today: ..." read as a
  // count, and at its low effort Rahat proposed the register and said nothing
  // of the offer. A chat begun on the lighter model moves up for it.
  const offerJob = offers.length > 0;
  const pickKind: RouteKind | null = (named || offerJob) && (kind === "go" || kind === "fact" || kind === "count") ? "job" : kind;
  // A scheduled task's run, or work Rahat prepares ahead, is never a move to
  // a page: nobody is there to be moved, so its words are answered like any
  // other question. With no router every question is tried, since the match
  // is strict (pages.ts).
  const byRahat = Boolean(input.scheduled || input.ahead);
  if ((router ? kind === "go" : true) && !named && !byRahat && deps.pages) {
    const page = await deps.pages(words).catch(() => null);
    if (page) {
      yield { type: "go", href: page.href, title: page.title };
      return;
    }
  }
  let model: string;
  let effort: string;
  let routedBy: RunStart["routedBy"];
  let movedUp = false;
  if (chat) {
    const kept = chat.model ?? RAHAT_BAR_MODEL;
    ({ model, effort } = router ? laterPick(kept, pickKind) : fixedPick(kept));
    movedUp = model !== kept;
    // A chat moved up was routed by the router, or by the fixed pick; one that kept its model, by the chat.
    routedBy = movedUp ? (router ? "router" : "fixed") : "chat";
  } else if (deps.pick) {
    ({ model, effort, routedBy } = deps.pick(pickKind));
  } else {
    ({ model, effort, routedBy } = router ? firstPick(pickKind) : { ...fixedPick(null), routedBy: "fixed" as const });
  }
  if (!isPriced(model)) throw new Error(`the Rahat bar has no price for ${model}`);
  const backup = deps.backup ?? null;
  if (backup && !isPriced(backup.model)) throw new Error(`the Rahat bar has no price for ${backup.model}`);

  // The chat, named from its first question; its model is kept for the
  // whole chat, or moved up once from Haiku to Sonnet.
  let chatId: string;
  if (chat) {
    chatId = chat.id;
    if (!chat.model || movedUp) await records.setChatModel(chatId, model);
  } else {
    const title = input.scheduled ? input.scheduled.title : input.ahead ? input.ahead.title : words;
    chatId = await records.startChat(owner, { title: titleFrom(title), model, place: input.place ?? null, at: now() });
  }
  const fresh = !chat;

  // Who answers first: Claude, on the chat's model, unless the hand switch
  // sends every question to the backup, or Claude has just failed twice in
  // a row (claude-health.ts: for five minutes, then one question tries it
  // again). The chat's model stays Claude's either way.
  const health = backup && !backup.only ? (deps.health ?? null) : null;
  const skipClaude = backup !== null && (backup.only || (health?.skipClaude(now()) ?? false));
  let provider: Provider = skipClaude ? "openai" : PROVIDER;
  let runModel = skipClaude && backup ? backup.model : model;
  // What this question taught about Claude's service, told once.
  let untold = health !== null && !skipClaude;
  const tell = (result: ClaudeResult) => {
    if (!untold) return;
    untold = false;
    health?.report(result, now());
  };
  const startedAt = now();
  const runStart: RunStart = {
    owner,
    chatId,
    routedBy,
    kind,
    provider,
    model: runModel,
    effort,
    skillVersionId: using?.versionId ?? null,
    ...(input.scheduled ? { startedBy: input.scheduled.startedBy ?? "on_arrival", scheduledTaskId: input.scheduled.taskId } : {}),
    ...(input.ahead && !input.scheduled ? { startedBy: input.ahead.startedBy } : {}),
    requestKey: input.requestKey,
    startedAt,
  };
  const started = await records.startRun(runStart);
  if (started === "duplicate") {
    tell("unknown");
    if (fresh) await records.removeChat(chatId);
    yield { type: "refused", reason: "duplicate" };
    return;
  }
  let runId = started;

  // From here the run is on record, so it is always ended, whatever
  // happens: a fault, no model answering, or the person leaving the page
  // (the stream is dropped and this generator is closed early).
  const tools = input.tools ?? [];
  // What the person has said in this chat, for a tool that may take only
  // what they named: the register card (#631).
  const heard = [...history.filter((m) => m.author === "person").map((m) => m.body), words].join("\n");
  let outcome: RunOutcome = "failed";
  let reason: string | null = "loop_error";
  let text = "";
  let steps: LoopStep[] = [];
  let usage = NO_USAGE;
  let firstTextAt: Date | null = null;
  let left = true;
  let notice: string | null = null;
  // Cards kept during a step, streamed with the next words or at the end.
  const cards: ShownCard[] = [];
  // Buttons the reads made, each page once, shown under the answer.
  const links: PageLink[] = [];
  let shownLinks: PageLink[] = [];
  // Claude's steps and run, when the backup carried its question on.
  let takenOver: { steps: LoopStep[]; runId: string | null } = { steps: [], runId: null };
  // The tools of the steps on record, as each is kept: a run the person
  // leaves mid-answer ends before the loop's last event hands back its steps.
  // Claude's and the backup's alike, when the backup carried the question on.
  const tookTools: string[] = [];
  // A button to one of Rahat's own pages, each page once, up to MAX_LINKS.
  const addLink = (l: PageLink) => {
    if (links.length < MAX_LINKS && ownPath(l.href) && l.title.trim().length > 0 && !links.some((x) => x.href === l.href)) links.push({ href: l.href, title: l.title.trim().slice(0, 80) });
  };
  const keepStep = async (step: LoopStep) => {
    await records.addStep({ owner, runId, n: step.n, tool: step.tool, does: step.does, input: step.input, result: step.line, doneAt: now() });
    tookTools.push(step.tool);
    for (const l of step.links ?? []) addLink(l);
    if (!step.card) return;
    const card = await records.addCard(owner, { ...step.card, runId, chatId });
    // Set at once, when the person's own words decided it and they asked
    // themselves: what the model reads is what came of it. A card that
    // could not be decided waits for Approve, as any card does.
    if (step.card.setAtOnce && deps.setAtOnce && !byRahat) {
      const set = await deps.setAtOnce(card.id).catch(() => null);
      if (set) {
        cards.push(set.card);
        const done = set.card.state === "done";
        // What it made, beside "it is done" (a new document's id), and a button to it.
        step.output = done ? { ...(set.told ?? {}), done: CARD_SET_AT_ONCE } : { notDone: set.words ?? CARD_NOT_SET };
        if (done && set.link) addLink(set.link);
        return;
      }
    }
    cards.push({
      id: card.id,
      runId,
      tool: step.card.tool,
      title: step.card.title,
      proposal: step.card.proposal,
      final: null,
      edited: false,
      cannotUndo: step.card.cannotUndo,
      state: "waiting",
      failed: null,
      expiresAt: card.expiresAt,
      change: null,
    });
  };

  try {
    try {
      await records.addMessage(owner, { chatId, runId, author: "person", body: words, parts: [], at: startedAt });
      yield { type: "start", chatId, runId };
      const today = todayInIndia(startedAt);
      let briefing: Briefing;
      try {
        briefing = await deps.briefing(input.asker, today);
      } catch (error) {
        reason = "briefing";
        throw error;
      }
      const notes = [briefing.person, skillsNote(shelf, using, scheduledSkill !== null && using === scheduledSkill), offersNote(offers), input.ahead?.note ?? null].filter(
        (n): n is string => n !== null,
      );
      for (;;) {
        const adapter = deps.adapterFor(provider);
        // The cached opening (Rahat's rules and the school), then the person's
        // line; the latest question carries the second cache mark, so each
        // later step of this run re-reads the chat so far from the cache. The
        // effort rides on a note before each question where the vendor has
        // one, and on the whole run where it does not. A backup that took the
        // question over reads Claude's steps after it, as the calls they were.
        const instructions: SystemModelMessage[] = [
          { role: "system", content: briefing.cached, providerOptions: adapter.cacheMark },
          { role: "system", content: notes.join("\n\n") },
        ];
        const note = adapter.effortNote?.bind(adapter);
        const toolNames = new Set(tools.map((t) => t.name));
        const messages: ModelMessage[] = [
          ...replay(history, toolNames, note),
          ...(note ? [note(effort)] : []),
          { role: "user", content: words, providerOptions: adapter.cacheMark },
          ...(takenOver.steps.length > 0 ? replay([{ author: "rahat", body: "", parts: takenOver.steps.map(storedStep) }], toolNames) : []),
        ];
        // With the backup standing by, Claude is tried twice rather than
        // three times, so the person waits less before the backup answers.
        const canHandOver = backup !== null && provider === PROVIDER;
        let shown = false;
        for await (const event of runLoop({
          model: adapter.model(runModel),
          providerOptions: note ? undefined : adapter.effort(effort),
          instructions,
          messages,
          tools,
          abortSignal: input.signal,
          onStep: keepStep,
          heard,
          // The backup's steps count with Claude's against the one stop.
          stepStop: Math.max(1, STEP_STOP - takenOver.steps.length),
          ...(canHandOver ? { maxRetries: 1 } : {}),
        })) {
          while (cards.length > 0) {
            shown = true;
            yield { type: "card", card: cards.shift()! };
          }
          if (event.type === "text") {
            shown = true;
            firstTextAt ??= now();
            yield event;
          } else if (event.type === "call") {
            yield { type: "doing", line: doingLine(event.tool, event.input, today) };
          } else if (event.type === "note") {
            yield event;
          } else {
            ({ outcome, reason, text, steps, usage } = event);
          }
        }
        // Claude's service failed: the backup carries on with the question.
        // A fault of Rahat's own, the step stop or the person leaving is not
        // handed over.
        const serviceFailed = outcome === "unavailable" || (outcome === "failed" && reason === "model_error");
        // Claude answered (or reached the step stop), failed, or taught
        // nothing (the person left, a fault of Rahat's own).
        if (provider === PROVIDER) tell(serviceFailed && !input.signal?.aborted ? "failed" : outcome === "done" || outcome === "stopped" ? "answered" : "unknown");
        if (!canHandOver || !serviceFailed || input.signal?.aborted) break;
        const next = await records.startRun({ ...runStart, provider: "openai", model: backup.model, requestKey: backupRequestKey(input.requestKey), startedAt: now() });
        if (next === "duplicate") break;
        const claude = { runId, model: runModel, outcome, steps, usage, firstTextAt };
        runId = next;
        provider = "openai";
        runModel = backup.model;
        takenOver = { steps, runId: claude.runId };
        outcome = "failed";
        reason = "loop_error";
        text = "";
        steps = [];
        usage = NO_USAGE;
        firstTextAt = null;
        try {
          await records.endRun(claude.runId, {
            outcome: claude.outcome,
            reason: HANDED_TO_BACKUP,
            stepCount: claude.steps.length,
            usage: claude.usage,
            costUsd: costUsd(claude.model, claude.usage),
            firstTextAt: claude.firstTextAt,
            endedAt: now(),
            // The backup's run holds the question's use of its skill.
            followedSkill: false,
          });
        } catch (error) {
          // The answer matters more than the record of Claude's run.
          console.error("[rahat] the handed-over run could not be ended:", error instanceof Error ? error.message : "error");
        }
        yield { type: "start", chatId, runId };
        if (shown || cards.length > 0) yield { type: "roadblock" };
      }
    } catch {
      outcome = "failed";
    }
    left = false;
  } finally {
    if (left) {
      outcome = "cancelled";
      reason = "left";
    }
    // A question that never reached Claude's answer (the briefing failed,
    // or the person left mid-answer) taught nothing about its service.
    tell("unknown");
    // What the person reads: Rahat's words; the stop line after them; or,
    // when no words came, the line that says Rahat cannot answer.
    const silent = text.trim().length === 0;
    notice = outcome === "stopped" ? STOPPED : outcome === "unavailable" || outcome === "failed" || (outcome === "done" && silent) ? CANT_ANSWER : null;
    const body = notice === null ? text : outcome === "stopped" && !silent ? `${text.trimEnd()}\n\n${STOPPED}` : notice;
    // The buttons go with words Rahat wrote, never with a line in their place.
    shownLinks = !silent && (outcome === "done" || outcome === "stopped") ? links : [];
    // Claude's steps, when the backup carried its question on, come first,
    // so the chat's next question replays every step of this one.
    const parts: StoredPart[] = [
      ...[...takenOver.steps, ...steps].map((s) => ({ ...storedStep(s), output: keptOutput(s.output) })),
      ...shownLinks.map((l): StoredPart => ({ type: "link", href: l.href, title: l.title })),
      ...(takenOver.runId ? [{ type: "took_over" as const, runId: takenOver.runId }] : []),
    ];
    const endedAt = now();
    await records.addMessage(owner, { chatId, runId, author: "rahat", body: body.slice(0, 20000), parts, at: endedAt });
    await records.endRun(runId, {
      outcome,
      reason,
      stepCount: steps.length,
      usage,
      costUsd: costUsd(runModel, usage),
      firstTextAt,
      endedAt,
      // Counted as a use of its skill only when it did the skill's job, not
      // when it only talked about the skill (#599), from the steps on record
      // as the backfill reads them, also when the person left mid-answer.
      // After a hand-over this run holds the question's use, Claude's steps
      // included, and Claude's handed run none, so it counts once.
      followedSkill: followedSkill(using, tookTools),
    });
    await records.touchChat(chatId, endedAt);
  }
  while (cards.length > 0) yield { type: "card", card: cards.shift()! };
  for (const link of shownLinks) yield { type: "link", link };
  yield { type: "end", outcome, notice };
}
