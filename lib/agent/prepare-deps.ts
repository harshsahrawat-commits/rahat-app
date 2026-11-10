/**
 * The real reads and run for the replies Rahat prepares when a member of
 * staff arrives (./prepare.ts holds the rule; POST /api/rahat/due wires
 * this).
 *
 * Everything is read under the person's own sign-in: their conversations
 * through the Messages pages' own read (lib/requests/read.ts), so only the
 * conversations they are a side of; their own waiting cards and their own
 * runs, by the row rules of `rahat_cards` and `rahat_runs`. The run is the
 * socket's, as for a question the person typed (staffAsker and ask), with
 * only the tools that read and the reply card (`draft_reply`): it looks
 * things up as the person may, and proposes the reply and nothing else.
 */

import { todayInIndia } from "@/lib/attendance/register";
import { conversationsToPrepare, PREPARED_REPLY_TOOL } from "@/lib/requests/prepared";
import { readRequests } from "@/lib/requests/read";
import { readData } from "@/lib/supabase/read-guard";
import type { PrepareDeps } from "./prepare";
import { ask, type Asker, type SocketDeps } from "./socket";
import type { AnyRahatTool } from "./tools";
import type { ServerSupabase } from "./tools/context";

/** The tools a preparation may use: every read, and the reply card alone among the cards. */
export function preparingTools(tools: readonly AnyRahatTool[]): AnyRahatTool[] {
  return tools.filter((t) => t.does === "read" || t.name === PREPARED_REPLY_TOOL);
}

export function realPrepareDeps(
  who: { db: ServerSupabase; asker: Asker; deps: SocketDeps; tools: AnyRahatTool[] },
  mode: "on_arrival" | "while_away" = "on_arrival",
): PrepareDeps {
  const { db, asker } = who;
  return {
    userId: asker.userId,
    async waiting() {
      if (!asker.staffId) return [];
      const requests = await readRequests(db, [asker.schoolId], { staffId: asker.staffId, childIds: new Set() });
      return conversationsToPrepare(requests, asker.staffId, todayInIndia());
    },
    async replyCards(requestIds) {
      if (requestIds.length === 0) return new Map();
      const rows =
        readData(
          await db
            .from("rahat_cards")
            .select("proposal, created_at")
            .eq("school_id", asker.schoolId)
            .eq("side", "staff")
            .eq("tool", PREPARED_REPLY_TOOL)
            .eq("status", "waiting")
            .gt("expires_at", new Date().toISOString())
            .in("proposal->>requestId", [...requestIds]),
        ) ?? [];
      const newest = new Map<string, string>();
      for (const r of rows) {
        const id = (r.proposal as Record<string, unknown> | null)?.requestId;
        if (typeof id !== "string") continue;
        const was = newest.get(id);
        if (was === undefined || Date.parse(r.created_at) > Date.parse(was)) newest.set(id, r.created_at);
      }
      return newest;
    },
    async started(keys) {
      if (keys.length === 0) return new Set();
      const rows = readData(await db.from("rahat_runs").select("request_key").eq("school_id", asker.schoolId).in("request_key", [...keys])) ?? [];
      return new Set(rows.map((r) => r.request_key));
    },
    async run({ requestKey, words, title, note }) {
      let runId: string | null = null;
      for await (const event of ask(
        { asker, words, chatId: null, place: null, requestKey, tools: preparingTools(who.tools), ahead: { title, note, startedBy: mode } },
        who.deps,
      )) {
        if (event.type === "start") runId = event.runId;
      }
      return runId;
    },
  };
}
