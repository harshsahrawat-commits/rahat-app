/**
 * Rahat's records kept in memory, for the socket's tests: the same
 * RunRecords shape as the real ones (records.ts), with the rules the
 * database keeps that the socket relies on (a request key starts one run,
 * a chat is found only by its owner, a message's place is the next one).
 *
 * Imported only by tests.
 */

import { aboutIn } from "./chat-about";
import type { ChatRecord, Owner, RunEnd, RunRecords, RunStart, StepRecord, StoredPart, StoredStep } from "./records";
import type { CardProposal } from "./tools";

export type MemoryChat = Owner & ChatRecord & { title: string; place: string | null; startedAt: Date; lastMessageAt: Date };
export type MemoryMessage = { chatId: string; runId: string; n: number; author: "person" | "rahat"; body: string; parts: StoredPart[] };
export type MemoryRun = RunStart & { id: string; end: RunEnd | null };
export type MemoryCard = Owner & CardProposal & { id: string; runId: string; chatId: string; expiresAt: string };

export function memoryRecords() {
  const chats: MemoryChat[] = [];
  const messages: MemoryMessage[] = [];
  const runs: MemoryRun[] = [];
  const steps: StepRecord[] = [];
  const cards: MemoryCard[] = [];
  let next = 0;
  const id = (kind: string) => `${kind}-${(next += 1)}`;

  const records: RunRecords = {
    async findChat(owner, chatId) {
      const c = chats.find((x) => x.id === chatId && x.userId === owner.userId && x.schoolId === owner.schoolId && x.side === owner.side);
      return c ? { id: c.id, model: c.model } : null;
    },
    async startChat(owner, chat) {
      const c: MemoryChat = { ...owner, id: id("chat"), model: chat.model, title: chat.title, place: chat.place, startedAt: chat.at, lastMessageAt: chat.at };
      chats.push(c);
      return c.id;
    },
    async setChatModel(chatId, model) {
      const c = chats.find((x) => x.id === chatId);
      if (c) c.model = model;
    },
    async removeChat(chatId) {
      const i = chats.findIndex((x) => x.id === chatId);
      if (i >= 0) chats.splice(i, 1);
    },
    async history(chatId) {
      return messages
        .filter((m) => m.chatId === chatId)
        .sort((a, b) => a.n - b.n)
        .map((m) => ({
          author: m.author,
          body: m.body,
          // As the database read does: the replay takes only the tool calls.
          parts: m.parts.filter((p): p is StoredStep => p.type === "step"),
          ...(m.author === "person" ? { effort: runs.find((r) => r.id === m.runId)?.effort ?? null, typed: m.parts.some((p) => p.type === "typed") } : {}),
          ...(m.author === "person" && aboutIn(m.parts) ? { about: aboutIn(m.parts)! } : {}),
        }));
    },
    async chatSkill(chatId) {
      return runs.findLast((r) => r.chatId === chatId && r.skillVersionId)?.skillVersionId ?? null;
    },
    async startRun(run) {
      if (runs.some((r) => r.requestKey === run.requestKey)) return "duplicate";
      const r: MemoryRun = { ...run, id: id("run"), end: null };
      runs.push(r);
      return r.id;
    },
    async addMessage(_owner, m) {
      const n = messages.filter((x) => x.chatId === m.chatId).length + 1;
      messages.push({ chatId: m.chatId, runId: m.runId, n, author: m.author, body: m.body, parts: m.parts });
    },
    async addStep(step) {
      steps.push(step);
    },
    async addCard(owner, card) {
      const c: MemoryCard = { ...owner, ...card, id: id("card"), expiresAt: "2026-11-11T04:30:00.000Z" };
      cards.push(c);
      return { id: c.id, expiresAt: c.expiresAt };
    },
    async endRun(runId, end) {
      const r = runs.find((x) => x.id === runId);
      if (!r) throw new Error("no run");
      if (r.end) throw new Error("a finished run is kept as it was");
      r.end = end;
    },
    async touchChat(chatId, at) {
      const c = chats.find((x) => x.id === chatId);
      if (c) c.lastMessageAt = at;
    },
  };
  return { records, chats, messages, runs, steps, cards };
}
