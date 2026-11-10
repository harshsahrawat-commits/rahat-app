import { describe, expect, it, vi } from "vitest";
import type { ChangeContext } from "./carry-out";
import { changeRuntime } from "./carry-out";
import { changeSpec } from "./index";
import { parentChangeRuntime } from "./parent-diary-run";
import { PARENT_MESSAGE_TOOL, PARENT_REPLY_TOOL, parentMessageChange, parentMessageSummary, parentMessageTitle, parentReplyChange, parentReplySummary } from "./parent-messages";
import { parentMessageRuntime, parentReplyRuntime } from "./parent-messages-run";
import { MESSAGE_TOOL, REPLY_TOOL } from "./requests";
import type { ServerSupabase } from "../tools/context";

vi.mock("next/server", () => ({ after: vi.fn() }));
vi.mock("@/app/actions/requests", () => ({ sendRequest: vi.fn(), replyToRequest: vi.fn() }));

/** A parent's message card and reply card (capability 3, R11): what they read, and Approve sending once, as the parent's own Send does. */

const uid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const SCHOOL = uid(1);
const MEERA = uid(4);
const AARAV = { id: uid(10), name: "Aarav Mehta" };
const REQ = uid(20);
const CARD = uid(99);

const MESSAGE = { toKind: "staff", toStaffId: MEERA, to: "Meera Iyer", toLabel: "Hindi teacher of 4-A", child: AARAV, body: "Which chapters are in next week's Hindi test?" };
const REPLY = { requestId: REQ, to: "Meera Iyer", title: "Which chapters are in next week's Hindi test?", body: "Thank you, that helps." };

type Rpc = { data: unknown; error: { code?: string; hint?: string | null; message?: string } | null };

function db(answer: Rpc = { data: [{ request_id: REQ, recipient_name: "Meera Iyer", recipient_label: "Hindi teacher of 4-A" }], error: null }) {
  const rpc = vi.fn(async (_name: string, _args: Record<string, unknown>) => answer);
  return { rpc, ctx: { slug: "", db: { rpc } as unknown as ServerSupabase, cardId: CARD } satisfies ChangeContext };
}

describe("a parent's message card", () => {
  it("reads whom it goes to, the child, and the words, and says before the tap that it can't be called back", () => {
    const m = parentMessageChange.schema.parse(MESSAGE);
    expect(parentMessageChange.lines(m)).toEqual(["To Meera Iyer, Hindi teacher of 4-A", "About Aarav Mehta", "Which chapters are in next week's Hindi test?"]);
    expect(parentMessageTitle(m)).toBe("Send this to Meera Iyer?");
    expect(parentMessageChange.approve?.label(m)).toBe("Send to Meera Iyer now");
    expect(parentMessageChange.approve?.cannotUndo).toBe("Once it is sent, it can't be called back.");
    const office = parentMessageChange.schema.parse({ ...MESSAGE, toKind: "office", toStaffId: null, to: "The office", toLabel: null });
    expect(parentMessageChange.lines(office)[0]).toBe("To the office");
    expect(parentMessageTitle(office)).toBe("Send this to the office?");
    expect(changeSpec(PARENT_MESSAGE_TOOL)).toBe(parentMessageChange);
    expect(changeSpec(PARENT_REPLY_TOOL)).toBe(parentReplyChange);
  });

  it("refuses another family, a colleague without their id, and a message about no child", () => {
    expect(parentMessageChange.schema.safeParse({ ...MESSAGE, toKind: "family", toStaffId: null }).success).toBe(false);
    expect(parentMessageChange.schema.safeParse({ ...MESSAGE, toStaffId: null }).success).toBe(false);
    expect(parentMessageChange.schema.safeParse({ ...MESSAGE, child: null }).success).toBe(false);
    expect(parentMessageChange.schema.safeParse({ ...MESSAGE, body: " " }).success).toBe(false);
  });

  it("keeps a short line of what was sent", () => {
    expect(parentMessageSummary(parentMessageChange.schema.parse(MESSAGE))).toBe("Wrote to Meera Iyer about Aarav Mehta");
    expect(parentReplySummary(REPLY)).toBe('Replied to Meera Iyer on "Which chapters are in next week\'s Hindi test?"');
    expect(parentMessageSummary({ toKind: "staff", to: "x".repeat(400), child: AARAV }).length).toBeLessThanOrEqual(300);
  });
});

describe("Approve on a parent's message", () => {
  it("sends the approved words once, as a question about the child, keyed by the card, at the chat's school, marked as Rahat's words the parent approved", async () => {
    const { rpc, ctx } = db();
    const done = await parentMessageRuntime(SCHOOL).carryOut(MESSAGE, ctx);
    expect(rpc).toHaveBeenCalledTimes(1);
    expect(rpc).toHaveBeenCalledWith("send_request", {
      p_school_id: SCHOOL,
      p_request_key: CARD,
      p_side: "parent",
      p_to_kind: "staff",
      p_to_staff_id: MEERA,
      p_kind: "question",
      p_title: "Which chapters are in next week's Hindi test?",
      p_body: "Which chapters are in next week's Hindi test?",
      p_about_student_id: AARAV.id,
      p_drafted: true,
    });
    expect(done).toEqual({
      ok: true,
      summary: "Wrote to Meera Iyer about Aarav Mehta",
      before: null,
      after: { requestId: REQ, to: "Meera Iyer", title: "Which chapters are in next week's Hindi test?" },
      undoWith: { requestId: REQ },
    });
  });

  it("makes the title from the message's first line, as the parent's own New message does", async () => {
    const { rpc, ctx } = db();
    await parentMessageRuntime(SCHOOL).carryOut({ ...MESSAGE, body: "Hindi test chapters?\nAarav was away on Monday." }, ctx);
    expect(rpc.mock.calls[0][1]).toMatchObject({ p_title: "Hindi test chapters?", p_body: "Hindi test chapters?\nAarav was away on Monday." });
  });

  it("says the database's refusal in words, never sends a changed card, and has no Undo", async () => {
    const out = db({ data: null, error: { code: "42501", hint: "request_out_of_reach" } });
    expect(await parentMessageRuntime(SCHOOL).carryOut(MESSAGE, out.ctx)).toEqual({ ok: false, reason: "refused", words: "Rahat couldn't send it: That's not someone you can write to about this." });
    const notParent = db({ data: null, error: { code: "42501" } });
    expect(await parentMessageRuntime(SCHOOL).carryOut(MESSAGE, notParent.ctx)).toEqual({ ok: false, reason: "refused", words: "Rahat couldn't send it: You can write only about your own child." });
    const bad = db();
    expect((await parentMessageRuntime(SCHOOL).carryOut({ ...MESSAGE, toKind: "family" }, bad.ctx)).ok).toBe(false);
    expect(bad.rpc).not.toHaveBeenCalled();
    expect(await parentMessageRuntime(SCHOOL).undo({ after: null, undoWith: null }, bad.ctx)).toEqual({ ok: false, words: "A message that was sent can't be called back." });
  });
});

describe("Approve on a parent's reply", () => {
  it("writes the approved reply once on the conversation, keyed by the card, marked as Rahat's words", async () => {
    expect(parentReplyChange.lines(parentReplyChange.schema.parse(REPLY))).toEqual(['On "Which chapters are in next week\'s Hindi test?"', "Thank you, that helps."]);
    const { rpc, ctx } = db({ data: null, error: null });
    const done = await parentReplyRuntime().carryOut(REPLY, ctx);
    expect(rpc).toHaveBeenCalledWith("reply_to_request", { p_request_id: REQ, p_message_key: CARD, p_body: "Thank you, that helps.", p_drafted: true });
    expect(done).toMatchObject({ ok: true, summary: 'Replied to Meera Iyer on "Which chapters are in next week\'s Hindi test?"', undoWith: { requestId: REQ } });
  });

  it("says a closed conversation's refusal in words", async () => {
    const { ctx } = db({ data: null, error: { code: "P0001", hint: "request_closed" } });
    expect(await parentReplyRuntime().carryOut(REPLY, ctx)).toEqual({ ok: false, reason: "refused", words: "Rahat couldn't send it: This conversation has closed." });
  });
});

describe("which side carries out which card", () => {
  it("the parent's runtime knows the parent's Messages cards and not the staff's, and the staff's not the parent's", () => {
    const parent = parentChangeRuntime(SCHOOL);
    expect(parent(PARENT_MESSAGE_TOOL)).not.toBeNull();
    expect(parent(PARENT_REPLY_TOOL)).not.toBeNull();
    expect(parent(MESSAGE_TOOL)).toBeNull();
    expect(parent(REPLY_TOOL)).toBeNull();
    expect(changeRuntime(PARENT_MESSAGE_TOOL)).toBeNull();
    expect(changeRuntime(PARENT_REPLY_TOOL)).toBeNull();
  });
});
