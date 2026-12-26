/**
 * Rahat's records of a question (migration 20261104120000): the chat, its
 * messages, the run with its cost, each step, and the cards it proposed. Rahat's server writes them
 * with the service role, under the column grants and guard triggers that
 * migration sets, and a person only ever reads their own.
 *
 * The socket writes through the RunRecords shape, so its tests can keep the
 * records in memory (records-in-memory.ts) and the real ones live here.
 * Every row's school, person and side come from the signed-in person the
 * socket was handed, never from what they typed.
 */

import { createAdminClient } from "@/lib/supabase/admin";
import type { Json } from "@/lib/supabase/database.types";
import { aboutIn } from "./chat-about";
import type { RunUsage } from "./cost";
import type { RunOutcome } from "./loop";
import type { RouteKind } from "./router";
import type { CardProposal, ToolKind } from "./tools";

export type Side = "staff" | "parent";

/** Who a record belongs to. */
export type Owner = { userId: string; schoolId: string; side: Side };

/** One tool call as a Rahat message keeps it, for the next question's replay. */
export type StoredStep = { type: "step"; callId: string; tool: string; input: Record<string, unknown>; output: unknown };

/** A button under Rahat's answer to one of the person's own pages, kept so the chat reads back with it (chat-read.ts); never replayed to the model. */
export type StoredLink = { type: "link"; href: string; title: string };

/**
 * The run of Claude's whose question OpenAI's backup carried on with (step 24,
 * 5 to 10 November 2026): the cards Claude's steps proposed show under this
 * answer when the chat is read back (chat-read.ts); never replayed to the
 * model. The socket keeps none since the backup was removed (the owner,
 * 10 November 2026), but answers kept before then are still read.
 */
export type StoredTakeover = { type: "took_over"; runId: string };

/**
 * On a person's message: they typed every word of it, so a child's name in it is spelled as they meant when a later
 * question in the chat puts that child on a card (#1550, the review of #1636). Never replayed to the model.
 */
export type StoredTyped = { type: "typed" };

/**
 * On the question of a reply Rahat prepared by itself: the conversation it answers, by id. The question names no title and
 * no person, so this is how a later question in the chat ("try again") finds the conversation (chat-about.ts).
 */
export type StoredAbout = { type: "about"; requestId: string };

/** What a message keeps beside its words. */
export type StoredPart = StoredStep | StoredLink | StoredTakeover | StoredTyped | StoredAbout;

/**
 * A message as the replay reads it. A person's question carries the effort
 * its run was answered at, so the replay puts back the same effort note
 * before it and the chat's cached start stays the same, whether they
 * typed it (StoredTyped), and the conversation it is about (StoredAbout).
 */
export type StoredMessage = { author: "person" | "rahat"; body: string; parts: StoredStep[]; effort?: string | null; typed?: boolean; about?: string };

export type ChatRecord = { id: string; model: string | null };

export type RunStart = {
  owner: Owner;
  chatId: string;
  routedBy: "router" | "fallback" | "chat" | "fixed";
  /** The router's reading of the question; null when JEV did not answer. */
  kind: RouteKind | null;
  /** Anthropic's alone since 10 November 2026; `rahat_runs.provider` still allows "openai" for the backup's runs kept before then. */
  provider: "anthropic";
  model: string;
  effort: string;
  /** The skill version handed to the run (skills.ts), when one applied. */
  skillVersionId?: string | null;
  /** Asked by the person (the default), or a scheduled task's run, prepared when they arrived (step 16). */
  startedBy?: "asked" | "on_arrival" | "while_away";
  /** The scheduled task the run is for, when it is one's. */
  scheduledTaskId?: string | null;
  requestKey: string;
  startedAt: Date;
};

export type RunEnd = {
  outcome: RunOutcome;
  reason: string | null;
  stepCount: number;
  usage: RunUsage;
  costUsd: number;
  firstTextAt: Date | null;
  endedAt: Date;
  /** It had a skill and did its job: a step other than the skill tools (skills.ts, followedSkill). */
  followedSkill: boolean;
};

export type StepRecord = {
  owner: Owner;
  runId: string;
  n: number;
  tool: string;
  does: ToolKind;
  input: Record<string, unknown>;
  result: string;
  doneAt: Date;
};

export interface RunRecords {
  /** The person's own chat, or null when it is not theirs or is gone. */
  findChat(owner: Owner, chatId: string): Promise<ChatRecord | null>;
  startChat(owner: Owner, chat: { title: string; model: string; place: string | null; at: Date }): Promise<string>;
  setChatModel(chatId: string, model: string): Promise<void>;
  removeChat(chatId: string): Promise<void>;
  /** The chat's messages in order, each question with its run's effort. */
  history(chatId: string): Promise<StoredMessage[]>;
  /** The skill version the chat's latest question was handed, or null when none was. */
  chatSkill(chatId: string): Promise<string | null>;
  /** The run's id, or "duplicate" when its request key already started one. */
  startRun(run: RunStart): Promise<string | "duplicate">;
  addMessage(owner: Owner, m: { chatId: string; runId: string; author: "person" | "rahat"; body: string; parts: StoredPart[]; at: Date }): Promise<void>;
  addStep(step: StepRecord): Promise<void>;
  /** A card a step proposed, waiting for the person (7 days, the table's own default). Answers its id and when it expires. */
  addCard(owner: Owner, card: CardProposal & { runId: string; chatId: string }): Promise<{ id: string; expiresAt: string }>;
  endRun(runId: string, end: RunEnd): Promise<void>;
  touchChat(chatId: string, at: Date): Promise<void>;
}

type Admin = ReturnType<typeof createAdminClient>;

/** The unique violation Postgres raises, as PostgREST passes it on. */
const UNIQUE = "23505";

function fail(what: string, error: { message: string } | null): never {
  throw new Error(`${what}: ${error?.message ?? "no row"}`);
}

export function supabaseRecords(db: Admin = createAdminClient()): RunRecords {
  return {
    async findChat(owner, chatId) {
      const read = await db
        .from("rahat_chats")
        .select("id, model")
        .eq("id", chatId)
        .eq("user_id", owner.userId)
        .eq("school_id", owner.schoolId)
        .eq("side", owner.side)
        .maybeSingle();
      if (read.error) fail("read chat", read.error);
      return read.data ?? null;
    },

    async startChat(owner, chat) {
      const at = chat.at.toISOString();
      const made = await db
        .from("rahat_chats")
        .insert({
          school_id: owner.schoolId,
          user_id: owner.userId,
          side: owner.side,
          title: chat.title,
          model: chat.model,
          started_place: chat.place,
          started_at: at,
          last_message_at: at,
        })
        .select("id")
        .single();
      if (made.error || !made.data) fail("start chat", made.error);
      return made.data.id;
    },

    async setChatModel(chatId, model) {
      const done = await db.from("rahat_chats").update({ model }).eq("id", chatId);
      if (done.error) fail("set chat model", done.error);
    },

    async removeChat(chatId) {
      const done = await db.from("rahat_chats").delete().eq("id", chatId);
      if (done.error) fail("remove chat", done.error);
    },

    async history(chatId) {
      const read = await db.from("rahat_messages").select("author, body, parts, run_id").eq("chat_id", chatId).order("n");
      if (read.error) fail("read messages", read.error);
      const runs = await db.from("rahat_runs").select("id, effort").eq("chat_id", chatId);
      if (runs.error) fail("read the chat's runs", runs.error);
      const effortOf = new Map((runs.data ?? []).map((r) => [r.id, r.effort]));
      return (read.data ?? []).map((m) => {
        const author = m.author === "rahat" ? ("rahat" as const) : ("person" as const);
        const about = author === "person" && Array.isArray(m.parts) ? aboutIn(m.parts) : null;
        return {
          author,
          body: m.body,
          parts: Array.isArray(m.parts) ? (m.parts as unknown as StoredStep[]).filter((p) => p?.type === "step") : [],
          ...(author === "person"
            ? { effort: (m.run_id && effortOf.get(m.run_id)) || null, typed: Array.isArray(m.parts) && m.parts.some((p) => (p as { type?: unknown } | null)?.type === "typed") }
            : {}),
          ...(about ? { about } : {}),
        };
      });
    },

    async chatSkill(chatId) {
      const read = await db
        .from("rahat_runs")
        .select("skill_version_id")
        .eq("chat_id", chatId)
        .not("skill_version_id", "is", null)
        .order("started_at", { ascending: false })
        .limit(1)
        .maybeSingle();
      if (read.error) fail("read the chat's skill", read.error);
      return read.data?.skill_version_id ?? null;
    },

    async startRun(run) {
      const made = await db
        .from("rahat_runs")
        .insert({
          school_id: run.owner.schoolId,
          user_id: run.owner.userId,
          side: run.owner.side,
          chat_id: run.chatId,
          started_by: run.startedBy ?? "asked",
          scheduled_task_id: run.scheduledTaskId ?? null,
          routed_by: run.routedBy,
          kind: run.kind,
          provider: run.provider,
          model: run.model,
          effort: run.effort,
          skill_version_id: run.skillVersionId ?? null,
          request_key: run.requestKey,
          started_at: run.startedAt.toISOString(),
        })
        .select("id")
        .single();
      if (made.error?.code === UNIQUE) return "duplicate";
      if (made.error || !made.data) fail("start run", made.error);
      return made.data.id;
    },

    async addMessage(owner, m) {
      // The next place in the chat. Two messages racing for the same place
      // meet the unique (chat_id, n), and the later one takes the next.
      for (let attempt = 0; attempt < 3; attempt += 1) {
        const last = await db.from("rahat_messages").select("n").eq("chat_id", m.chatId).order("n", { ascending: false }).limit(1).maybeSingle();
        if (last.error) fail("read last message", last.error);
        const added = await db.from("rahat_messages").insert({
          school_id: owner.schoolId,
          chat_id: m.chatId,
          n: (last.data?.n ?? 0) + 1,
          author: m.author,
          body: m.body,
          parts: m.parts as unknown as NonNullable<Json>,
          run_id: m.runId,
          sent_at: m.at.toISOString(),
        });
        if (!added.error) return;
        if (added.error.code !== UNIQUE) fail("add message", added.error);
      }
      throw new Error("add message: the chat kept moving");
    },

    async addStep(step) {
      const added = await db.from("rahat_steps").insert({
        school_id: step.owner.schoolId,
        run_id: step.runId,
        n: step.n,
        tool: step.tool,
        does: step.does,
        input: step.input as NonNullable<Json>,
        result: step.result.slice(0, 2000),
        done_at: step.doneAt.toISOString(),
      });
      if (added.error) fail("add step", added.error);
    },

    async addCard(owner, card) {
      const made = await db
        .from("rahat_cards")
        .insert({
          school_id: owner.schoolId,
          user_id: owner.userId,
          side: owner.side,
          run_id: card.runId,
          chat_id: card.chatId,
          tool: card.tool,
          title: card.title,
          proposal: card.proposal as NonNullable<Json>,
          cannot_undo: card.cannotUndo,
        })
        .select("id, expires_at")
        .single();
      if (made.error || !made.data) fail("add card", made.error);
      return { id: made.data.id, expiresAt: made.data.expires_at };
    },

    async endRun(runId, end) {
      const done = await db
        .from("rahat_runs")
        .update({
          step_count: end.stepCount,
          input_tokens: end.usage.input,
          output_tokens: end.usage.output,
          cache_read_tokens: end.usage.cacheRead,
          cache_write_tokens: end.usage.cacheWrite,
          cost_usd: end.costUsd,
          outcome: end.outcome,
          reason: end.reason,
          first_text_at: end.firstTextAt?.toISOString() ?? null,
          ended_at: end.endedAt.toISOString(),
          followed_skill: end.followedSkill,
        })
        .eq("id", runId);
      if (done.error) fail("end run", done.error);
    },

    async touchChat(chatId, at) {
      const done = await db.from("rahat_chats").update({ last_message_at: at.toISOString() }).eq("id", chatId);
      if (done.error) fail("touch chat", done.error);
    },
  };
}
