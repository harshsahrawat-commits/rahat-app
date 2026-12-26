import { describe, expect, it } from "vitest";
import type { ToPrepare } from "@/lib/requests/prepared";
import { z } from "zod";
import { MAX_PREPARED, prepareReplies, preparedReplyKey, type PrepareDeps } from "./prepare";
import { preparingTools } from "./prepare-deps";
import type { AnyRahatTool } from "./tools";

/** Preparing a member of staff's replies when they arrive: each conversation's last message once, a few a visit. */

const USER = "user-sharma";
const convo = (n: number, lastMessageAt = `2026-11-09T0${n}:00:00.000Z`): ToPrepare => ({
  id: `eeeeeeee-0000-4000-8000-00000000000${n}`,
  title: `Question ${n}`,
  askerName: "Sunita Mehta",
  lastMessageAt,
});

function deps(over: Partial<PrepareDeps> & { runs?: unknown[] } = {}): PrepareDeps & { runs: unknown[] } {
  const runs = over.runs ?? [];
  return {
    userId: USER,
    waiting: async () => [convo(1)],
    replyCards: async () => new Map(),
    started: async () => new Set(),
    run: async (job) => {
      runs.push(job);
      return `run-${runs.length}`;
    },
    ...over,
    runs,
  };
}

describe("preparing replies on arrival", () => {
  it("runs one preparation per waiting question, keyed by the conversation, the person and its last message", async () => {
    const d = deps();
    expect(await prepareReplies(d)).toEqual({ prepared: 1 });
    expect(d.runs).toEqual([
      {
        conversation: convo(1),
        requestKey: preparedReplyKey(convo(1).id, USER, convo(1).lastMessageAt),
        words: "Prepare my reply to this message.",
        title: "Reply to Sunita Mehta: Question 1",
        note: expect.stringContaining(`read_message (id ${convo(1).id})`),
      },
    ]);
    const { words, note } = d.runs[0] as { words: string; note: string };
    for (const asker of [convo(1).title, "Sunita", "Mehta"]) expect(`${words} ${note}`).not.toContain(asker);
  });

  it("starts nothing when nothing waits, reading no cards or runs", async () => {
    let read = false;
    const d = deps({
      waiting: async () => [],
      replyCards: async () => {
        read = true;
        return new Map();
      },
    });
    expect(await prepareReplies(d)).toEqual({ prepared: 0 });
    expect(read).toBe(false);
  });

  it("skips a conversation whose last message was already prepared, or that has a reply card made since it", async () => {
    const one = convo(1);
    const two = convo(2);
    const three = convo(3);
    const d = deps({
      waiting: async () => [three, two, one],
      started: async (keys) => new Set(keys.filter((k) => k === preparedReplyKey(one.id, USER, one.lastMessageAt))),
      // Two has a reply card the person asked for after its last message; three's card answers an earlier message.
      replyCards: async () =>
        new Map([
          [two.id, "2026-11-09T02:30:00.000Z"],
          [three.id, "2026-11-09T01:00:00.000Z"],
        ]),
    });
    expect(await prepareReplies(d)).toEqual({ prepared: 1 });
    expect(d.runs.map((r) => (r as { conversation: ToPrepare }).conversation.id)).toEqual([three.id]);
  });

  it("prepares at most a few a visit, the newest first as handed in; the rest wait for the next visit", async () => {
    const all = [convo(5), convo(4), convo(3), convo(2), convo(1)];
    const d = deps({ waiting: async () => all });
    expect(await prepareReplies(d)).toEqual({ prepared: MAX_PREPARED });
    expect(d.runs.map((r) => (r as { conversation: ToPrepare }).conversation.id)).toEqual(all.slice(0, MAX_PREPARED).map((c) => c.id));
  });

  it("counts only the runs that started: another tab that started the same key first leaves none", async () => {
    const d = deps({ run: async () => null });
    expect(await prepareReplies(d)).toEqual({ prepared: 0 });
  });
});

describe("the tools a preparation runs with", () => {
  const tool = (name: string, does: AnyRahatTool["does"]): AnyRahatTool => ({ name, does, description: name, input: z.object({}), run: async () => ({ output: {}, line: "" }) });

  it("every read and the reply card, and no other card or page", () => {
    const tools = [tool("read_message", "read"), tool("read_register", "read"), tool("draft_reply", "draft"), tool("draft_message", "draft"), tool("mark_register", "draft"), tool("open_page", "go")];
    expect(preparingTools(tools).map((t) => t.name)).toEqual(["read_message", "read_register", "draft_reply"]);
  });

  it("for the office's answers, every read and the answer card alone", () => {
    const tools = [tool("admission_questions", "read"), tool("entry_claims", "read"), tool("answer_admission_question", "draft"), tool("decide_entry_claim", "draft"), tool("draft_reply", "draft")];
    expect(preparingTools(tools, "answer_admission_question").map((t) => t.name)).toEqual(["admission_questions", "entry_claims", "answer_admission_question"]);
  });
});

describe("the key of a prepared reply", () => {
  it("is the same for the same conversation, person and last message, and new for a new message or another person", () => {
    const key = preparedReplyKey("r1", "user-1", "2026-11-08T04:00:00Z");
    expect(key).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-5[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    expect(preparedReplyKey("r1", "user-1", "2026-11-08T04:00:00.000Z")).toBe(key);
    expect(preparedReplyKey("r1", "user-1", "2026-11-08T05:00:00Z")).not.toBe(key);
    expect(preparedReplyKey("r1", "user-2", "2026-11-08T04:00:00Z")).not.toBe(key);
    expect(preparedReplyKey("r2", "user-1", "2026-11-08T04:00:00Z")).not.toBe(key);
  });
});
