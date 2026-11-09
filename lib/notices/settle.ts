/**
 * JEV's level for a notice just sent (docs/build-plan.md, decision 6a): read
 * the notice as it was kept, ask JEV (lib/notices/level.ts, decideLevel) and
 * record the answer once through set_notice_level(), which only Rahat's
 * server may call (migration 20261029180000). send_notice() has already
 * given the notice its level from the sender's own choices, so a notice is
 * never without one: without a JEV key, or when JEV cannot answer, nothing
 * is recorded here and the sender's choices stand.
 *
 * It runs while the sender waits on Send, before their notice's page opens,
 * so the page shows the level the people reached will see. JEV answers most
 * requests in about 100 ms, and the adapter gives up after five seconds and
 * one retry (lib/jev/system-one.ts).
 *
 * The reads and the write are handed in, so the tests run without a
 * database. Nothing here throws: a failure is logged, without the notice's
 * words, and the sender's level stands.
 */

import type { Asker } from "@/lib/jev/system-one";
import { decideLevel, type LevelDecision, type NoticeForLevel } from "./level";

export type SettleDeps = {
  /** JEV, or null without a key. */
  asker: Asker | null;
  /** The notice as it was kept, or null when it cannot be read or its level is already settled. */
  read: (noticeId: string) => Promise<NoticeForLevel | null>;
  /** set_notice_level(): an error's words, or null when it was recorded. */
  record: (noticeId: string, decision: LevelDecision) => Promise<string | null>;
};

/** What happened: JEV's level recorded, the sender's left standing, or a step that failed. */
export type SettleOutcome = "jev" | "sender" | "unread" | "unrecorded";

export async function settleNoticeLevel(deps: SettleDeps, noticeId: string): Promise<SettleOutcome> {
  if (!deps.asker) return "sender";
  let notice: NoticeForLevel | null;
  try {
    notice = await deps.read(noticeId);
  } catch (err) {
    console.error("[notice-level] reading the notice failed:", err instanceof Error ? err.message : "unknown error");
    return "unread";
  }
  if (!notice) {
    console.error("[notice-level] the notice could not be read, or its level is already settled");
    return "unread";
  }
  const decision = await decideLevel(notice, deps.asker);
  if (decision.by !== "jev") return "sender";
  const error = await deps.record(noticeId, decision).catch((err: unknown) => (err instanceof Error ? err.message : "unknown error"));
  if (error) {
    console.error("[notice-level] recording JEV's level failed:", error);
    return "unrecorded";
  }
  return "jev";
}
