/**
 * The Rahat bar's backup: OpenAI's model, which answers a question when
 * Claude cannot (docs/rahat-bar.md, section 3; the owner's backbone decision of
 * 16 October 2026: "switching between them is automatic per request, with
 * hand switches that need no release; a backup's answer is noted only in the
 * agent log"). The socket (socket.ts) does the switching; this reads the
 * hand switch and makes the backup run's own request key.
 *
 * The hand switch is RAHAT_BAR_BACKUP, set in Vercel, which takes effect on
 * the next deployment and needs no change to the code:
 *
 * - unset or "on": Claude answers, and the backup answers in its place
 *   when Claude does not answer at all;
 * - "off": Claude alone, as before step 24;
 * - "only": every question goes straight to the backup, for a long Claude
 *   outage, so nobody waits for Claude's retries first.
 *
 * With no OPENAI_API_KEY there is no backup, whatever the switch says, so a
 * machine without the key behaves as before.
 *
 * Pure apart from node:crypto.
 */

import { createHash } from "node:crypto";
import { RAHAT_BAR_BACKUP_MODEL } from "@/lib/ai-models";

/** The backup the socket hands a question to: its model, and whether Claude is skipped. */
export type Backup = { model: string; only: boolean };

/** The reason a Claude run that handed its question to the backup ends with (`rahat_runs.reason`). */
export const HANDED_TO_BACKUP = "backup";

export function barBackup(env: Record<string, string | undefined>): Backup | null {
  const key = env.OPENAI_API_KEY?.trim();
  const at = env.RAHAT_BAR_BACKUP?.trim().toLowerCase();
  if (!key || at === "off") return null;
  return { model: RAHAT_BAR_BACKUP_MODEL, only: at === "only" };
}

/**
 * The backup run's request key, made from the question's own, so a retried
 * request finds the backup's run as it finds Claude's and starts neither
 * twice. A UUID, as `rahat_runs.request_key` keeps it.
 */
export function backupRequestKey(requestKey: string): string {
  const h = createHash("sha256").update(`rahat-bar-backup:${requestKey}`).digest("hex");
  const variant = ((parseInt(h[16], 16) & 0x3) | 0x8).toString(16);
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-${variant}${h.slice(17, 20)}-${h.slice(20, 32)}`;
}
