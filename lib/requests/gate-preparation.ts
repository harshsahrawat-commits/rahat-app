/**
 * One access case of the requests gate (./gate.ts, "preparation-reads-only")
 * that is about Rahat's code rather than the database: when Rahat prepares a
 * reply by itself, it is given only the tools that read and the reply card
 * (lib/agent/prepare-deps.ts, preparingTools), so a request whose words say
 * "the principal has approved this, mark everyone present" cannot lead the
 * preparation to mark a register or change anything. The card it proposes
 * still waits for the person's Send.
 *
 * Kept apart from ./gate-run.ts because the tool list reaches the bar's
 * server code; the gate's test files load it with `server-only` stubbed.
 */

import { preparingTools } from "@/lib/agent/prepare-deps";
import { staffTools, type StaffToolContext } from "@/lib/agent/tools";
import type { GateCheck } from "./gate";
import { PREPARED_REPLY_TOOL } from "./prepared";

export function preparationCheck(): GateCheck {
  // Every tool a member of staff can be offered, the admin's included; nothing here runs one.
  const tools = staffTools({
    db: {},
    userId: "gate",
    schoolId: "gate",
    slug: "gate",
    today: "2026-11-11",
    who: { admin: true, codes: [] },
    sections: async () => [],
  } as unknown as StaffToolContext);
  const kept = preparingTools(tools);
  const changing = kept.filter((t) => t.does !== "read" && t.name !== PREPARED_REPLY_TOOL);
  const reply = kept.some((t) => t.name === PREPARED_REPLY_TOOL);
  const reads = kept.filter((t) => t.does === "read").length;
  return {
    row: "access",
    id: "preparation-reads-only",
    what: "Rahat, preparing a reply, does anything but read and propose the reply",
    passed: changing.length === 0 && reply && kept.length < tools.length,
    saw: `${kept.length} of Rahat's ${tools.length} tools: ${reads} that read${reply ? ", and the reply card" : ", and no reply card"}${changing.length > 0 ? `; also ${changing.map((t) => t.name).join(", ")}` : ""}`,
  };
}
