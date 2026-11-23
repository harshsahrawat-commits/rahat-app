import { describe, expect, it, vi } from "vitest";
import type { ChangeContext } from "./carry-out";
import { blanksIn, messageChange, messageSummary, replyChange, replySummary } from "./requests";
import { editedVersion, fieldsOf } from "./spec";
import { messageRuntime, replyRuntime, type MessageActions } from "./requests-run";
import type { ServerSupabase } from "../tools/context";

vi.mock("@/app/actions/requests", () => ({ sendRequest: vi.fn(), replyToRequest: vi.fn() }));

/** A message card and a reply card (capability 3, R11): what they read, and Approve sending exactly once through Messages' own actions. */

const uid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const CARD = uid(99);
const ctx: ChangeContext = { slug: "dev-school", db: {} as ServerSupabase, cardId: CARD };

const MESSAGE = {
  toKind: "staff",
  toStaffId: uid(2),
  to: "Ritu Sharma",
  toLabel: "Class teacher of 4-A",
  kind: "task",
  title: "Take 4-A's register",
  body: "I'm unwell today. Could you take 4-A's register?",
  aboutStudentId: null,
  aboutName: null,
  neededBy: "2026-11-13",
};

const REPLY = { requestId: uid(20), to: "Ritu Sharma", title: "Take 4-A's register", body: "Yes, I'll take it." };

function actions(over: Partial<MessageActions> = {}) {
  return {
    send: vi.fn(async () => ({ ok: true as const, id: uid(20), recipientName: "Ritu Sharma", recipientLabel: "Class teacher of 4-A", warning: null })),
    reply: vi.fn(async () => ({ ok: true as const })),
    ...over,
  } as unknown as MessageActions & { send: ReturnType<typeof vi.fn>; reply: ReturnType<typeof vi.fn> };
}

describe("the message card", () => {
  it("reads whom it goes to, the words, what is asked and by when, and says before the tap that it can't be called back", () => {
    expect(messageChange.lines(messageChange.schema.parse(MESSAGE))).toEqual([
      "To Ritu Sharma, Class teacher of 4-A",
      "Take 4-A's register",
      "I'm unwell today. Could you take 4-A's register?",
      "Something to do: they can say they'll do it, or decline with a reason.",
      "Needed by Friday, 13 November 2026",
    ]);
    const office = messageChange.schema.parse({ ...MESSAGE, toKind: "office", toStaffId: null, to: "The office", toLabel: null, kind: "question", neededBy: null, aboutStudentId: uid(10), aboutName: "Aarav Mehta" });
    expect(messageChange.lines(office).slice(0, 2)).toEqual(["To the office", "About Aarav Mehta"]);
    expect(messageChange.approve?.label(office)).toBe("Send to the office now");
    expect(messageChange.approve?.cannotUndo).toBe("Once it is sent, it can't be called back. While it is open, you can take it back in Messages.");
  });

  it("goes to one of the school's departments by its id, saying everyone in it can read it (D8)", () => {
    const finance = messageChange.schema.parse({ ...MESSAGE, toKind: "department", toStaffId: null, toDepartmentId: uid(30), to: "Finance", toLabel: null, kind: "question", neededBy: null });
    expect(messageChange.lines(finance).slice(0, 2)).toEqual(["To Finance", "Everyone in Finance can read it; whoever opens it first is handling it."]);
    expect(messageChange.approve?.label(finance)).toBe("Send to Finance now");
    expect(messageChange.schema.safeParse({ ...MESSAGE, toKind: "department", toStaffId: null, to: "Finance" }).success).toBe(false);
    expect(messageChange.schema.safeParse({ ...MESSAGE, toDepartmentId: uid(30) }).success).toBe(false);
  });

  it("refuses a colleague without their id, a family without its child, and a title on two lines", () => {
    expect(messageChange.schema.safeParse({ ...MESSAGE, toStaffId: null }).success).toBe(false);
    expect(messageChange.schema.safeParse({ ...MESSAGE, toKind: "family", toStaffId: null }).success).toBe(false);
    expect(messageChange.schema.safeParse({ ...MESSAGE, title: "Two\nlines" }).success).toBe(false);
  });

  it("keeps a short line of what was sent", () => {
    expect(messageSummary({ toKind: "office", to: "The office", title: "Aarav's TC form" })).toBe('Sent "Aarav\'s TC form" to the office');
    expect(replySummary({ to: "Ritu Sharma", title: "Take 4-A's register" })).toBe('Replied to Ritu Sharma on "Take 4-A\'s register"');
    expect(messageSummary({ toKind: "staff", to: "Ritu Sharma", title: "x".repeat(400) }).length).toBeLessThanOrEqual(300);
  });
});

describe("Approve on a message", () => {
  it("sends the approved words once, keyed by the card, marked as Rahat's words the person approved", async () => {
    const a = actions();
    const done = await messageRuntime(a).carryOut(MESSAGE, ctx);
    expect(a.send).toHaveBeenCalledWith(
      "dev-school",
      CARD,
      { kind: "task", toKind: "staff", toStaffId: uid(2), toDepartmentId: null, title: "Take 4-A's register", body: "I'm unwell today. Could you take 4-A's register?", aboutStudentId: null, neededBy: "2026-11-13" },
      true,
    );
    expect(done).toEqual({
      ok: true,
      summary: 'Sent "Take 4-A\'s register" to Ritu Sharma',
      before: null,
      after: { requestId: uid(20), to: "Ritu Sharma", title: "Take 4-A's register" },
      undoWith: { requestId: uid(20) },
    });
  });

  it("sends a department's message to that department", async () => {
    const a = actions();
    const finance = { ...MESSAGE, toKind: "department", toStaffId: null, toDepartmentId: uid(30), to: "Finance", toLabel: null, kind: "question", neededBy: null };
    expect((await messageRuntime(a).carryOut(finance, ctx)).ok).toBe(true);
    expect(a.send.mock.calls[0]![2]).toMatchObject({ toKind: "department", toStaffId: null, toDepartmentId: uid(30) });
  });

  it("says the database's refusal in words, and has no Undo", async () => {
    const refused = await messageRuntime(actions({ send: vi.fn(async () => ({ ok: false as const, error: "You can't write to that person." })) })).carryOut(MESSAGE, ctx);
    expect(refused).toEqual({ ok: false, reason: "refused", words: "Rahat couldn't send it: You can't write to that person." });
    expect((await messageRuntime(actions()).carryOut({ ...MESSAGE, toStaffId: null }, ctx)).ok).toBe(false);
    expect(await messageRuntime(actions()).undo({ after: null, undoWith: null }, ctx)).toEqual({
      ok: false,
      words: "A message that was sent can't be called back. While a conversation you started is open, you can take it back in Messages.",
    });
  });
});

describe("Approve on a reply", () => {
  it("writes the approved reply once on the conversation, keyed by the card", async () => {
    const a = actions();
    expect(replyChange.lines(replyChange.schema.parse(REPLY))).toEqual(['On "Take 4-A\'s register"', "Yes, I'll take it."]);
    const done = await replyRuntime(a).carryOut(REPLY, ctx);
    expect(a.reply).toHaveBeenCalledWith("dev-school", uid(20), CARD, "Yes, I'll take it.", null, true);
    expect(done).toMatchObject({ ok: true, summary: 'Replied to Ritu Sharma on "Take 4-A\'s register"' });
    const closed = await replyRuntime(actions({ reply: vi.fn(async () => ({ ok: false as const, error: "That conversation is closed." })) })).carryOut(REPLY, ctx);
    expect(closed).toEqual({ ok: false, reason: "refused", words: "Rahat couldn't send it: That conversation is closed." });
  });

  it("shows Rahat's note under a reply drafted around a blank, and holds Send until the blank is filled in (#727)", async () => {
    const drafted = { ...REPLY, body: "Friday's test covers [which chapters].", needs: "Your records don't say which chapters Friday's test covers." };
    const parsed = replyChange.schema.parse(drafted);
    expect(replyChange.lines(parsed)).toEqual(['On "Take 4-A\'s register"', "Friday's test covers [which chapters].", "Rahat's note: Your records don't say which chapters Friday's test covers."]);
    expect(blanksIn(parsed.body)).toEqual(["[which chapters]"]);
    expect(replyChange.ready?.(parsed)).toBe("Fill in [which chapters] before you send it. Press Edit to change the words.");
    expect(fieldsOf(replyChange, drafted)).toEqual([{ key: "body", label: "Your reply", kind: "long", hint: "Replace each part in square brackets with your answer." }]);
    // The card never sends a blank, and nor does Approve on the server.
    const a = actions();
    expect(await replyRuntime(a).carryOut(drafted, ctx)).toEqual({ ok: false, reason: "not_valid", words: "Fill in [which chapters] before you send it. Press Edit to change the words." });
    expect(a.reply).not.toHaveBeenCalled();
    // Filled in through Edit, it is ready, and the note still says why it was left.
    const filled = editedVersion(replyChange, drafted, { body: "Friday's test covers chapters 4 and 5." });
    expect(filled).toMatchObject({ body: "Friday's test covers chapters 4 and 5.", needs: drafted.needs });
    expect(replyChange.ready?.(replyChange.schema.parse(filled))).toBeNull();
    expect((await replyRuntime(a).carryOut(filled!, ctx)).ok).toBe(true);
    // A reply the person dictated has no note and is ready at once.
    expect(replyChange.ready?.(replyChange.schema.parse(REPLY))).toBeNull();
    expect(fieldsOf(replyChange, REPLY)).toEqual([{ key: "body", label: "Your reply", kind: "long" }]);
  });
});
