import { describe, expect, it, vi } from "vitest";
import { changeSpec, draftFrom, editedVersion, fieldsOf } from "./index";
import { changeRuntime } from "./carry-out";
import { noticeChange, noticeSummary } from "./notices";
import { noticeRuntime, NOTICE_WORDS, type NoticeActions } from "./notices-run";
import { CARD_WORDS } from "../cards";

vi.mock("@/app/actions/memory", () => ({ saveMemoryEntry: vi.fn(), forgetMemoryEntry: vi.fn() }));
vi.mock("@/app/actions/attendance", () => ({ markAttendance: vi.fn(), takeBackAttendanceMark: vi.fn() }));
vi.mock("@/app/actions/marks", () => ({ saveMark: vi.fn() }));
vi.mock("@/app/actions/notices", () => ({ sendNotice: vi.fn() }));

const uid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const CARD_ID = uid(900);
const CTX = { slug: "dev-school", db: {} as never, cardId: CARD_ID };

const CARD = {
  audience: "section" as const,
  targets: [uid(31)],
  to: "Parents of 3-A",
  reaches: 32,
  noSignIn: 3,
  title: "PTM on Saturday",
  body: "Dear parents,\nThe PTM is on Saturday at 10 am.",
  dueOn: null,
  urgent: false,
  asksReply: false,
};

describe("the notice card", () => {
  it("reads who it goes to and how many it reaches, then the title and the words, and any deadline, Urgent or reply", () => {
    expect(changeSpec("draft_notice")).toBe(noticeChange);
    expect(noticeChange.lines(CARD)).toEqual([
      "To Parents of 3-A: 32 families today; 3 of them have no parent on Rahat yet",
      "PTM on Saturday",
      "Dear parents,\nThe PTM is on Saturday at 10 am.",
    ]);
    expect(noticeChange.lines({ ...CARD, audience: "child", targets: [uid(1)], to: "Aarav Mehta's parents", reaches: 1, noSignIn: 0, body: "", dueOn: "2026-11-06", urgent: true, asksReply: true })).toEqual([
      "To Aarav Mehta's parents: 1 family today",
      "PTM on Saturday",
      "Deadline: Friday, 6 November 2026",
      "Marked Urgent, so it goes to the top of their list. Edit to untick it.",
      "Asks the family for a reply",
    ]);
    expect(noticeChange.lines({ ...CARD, audience: "staff", targets: [], to: "All staff", reaches: 12 })[0]).toBe("To All staff: 12 members of staff today");
  });

  it("names its button for the send, since a notice has no draft, and says before the tap it cannot be called back", () => {
    expect(noticeChange.approve?.label(CARD)).toBe("Send to 32 families now");
    expect(noticeChange.approve?.label({ ...CARD, audience: "child", targets: [uid(1)], to: "Aarav Mehta's parents", reaches: 1, noSignIn: 0 })).toBe("Send to 1 family now");
    expect(noticeChange.approve?.label({ ...CARD, audience: "staff", targets: [], to: "All staff", reaches: 12 })).toBe("Send to 12 members of staff now");
    expect(noticeChange.approve?.cannotUndo).toBe("Once it is sent, it cannot be called back.");
    expect(CARD_WORDS.waitingOn("Send to 32 families now")).toBe('Nothing changes until you press "Send to 32 families now".');
  });

  it("opens Edit with the title, the words in a box of several lines, the deadline and Urgent, and checks the edit as the server does", () => {
    expect(fieldsOf(noticeChange, CARD).map((f) => [f.key, f.kind])).toEqual([
      ["title", "text"],
      ["body", "long"],
      ["dueOn", "date"],
      ["urgent", "check"],
    ]);
    expect(draftFrom(noticeChange, CARD)).toEqual({ title: "PTM on Saturday", body: CARD.body, dueOn: "", urgent: "" });
    expect(draftFrom(noticeChange, { ...CARD, urgent: true }).urgent).toBe("yes");
    expect(editedVersion(noticeChange, CARD, { title: "PTM moved to Monday", body: "It is on Monday.", dueOn: "2026-11-09", urgent: "" })).toEqual({ ...CARD, title: "PTM moved to Monday", body: "It is on Monday.", dueOn: "2026-11-09" });
    expect(editedVersion(noticeChange, CARD, { title: "", body: "x", dueOn: "" })).toBeNull();
    expect(editedVersion(noticeChange, CARD, { title: "x".repeat(121), body: "x", dueOn: "" })).toBeNull();
    expect(editedVersion(noticeChange, CARD, { title: "Two\nlines", body: "x", dueOn: "" })).toBeNull();
  });

  it("lets the sender untick the Urgent Rahat ticked, or tick it, before sending", () => {
    const urgent = { ...CARD, urgent: true };
    expect(editedVersion(noticeChange, urgent, { ...draftFrom(noticeChange, urgent), urgent: "" })).toEqual(CARD);
    expect(editedVersion(noticeChange, CARD, { ...draftFrom(noticeChange, CARD), urgent: "yes" })).toEqual(urgent);
  });

  it("refuses a reply asked of more than one child's parents, and targets that do not fit who it is for", () => {
    expect(noticeChange.schema.safeParse({ ...CARD, asksReply: true }).success).toBe(false);
    // A card proposed before Rahat stopped asking for replies still reads; one without it asks for none.
    const withoutIt: Record<string, unknown> = { ...CARD };
    delete withoutIt.asksReply;
    expect(noticeChange.schema.parse(withoutIt).asksReply).toBe(false);
    const child = { ...CARD, audience: "child" as const, targets: [uid(1)], to: "Aarav Mehta's parents", asksReply: true };
    expect(noticeChange.schema.parse(child).asksReply).toBe(true);
    expect(noticeChange.schema.safeParse({ ...CARD, targets: [] }).success).toBe(false);
    expect(noticeChange.schema.safeParse({ ...CARD, audience: "school", targets: [uid(31)] }).success).toBe(false);
  });

  it("keeps its line for What Rahat did for you within 300 characters", () => {
    expect(noticeSummary(CARD, 33)).toBe('Sent "PTM on Saturday" to Parents of 3-A, 33 families');
    const long = noticeSummary({ ...CARD, title: "x".repeat(120), to: `Parents of ${"Class 6, ".repeat(30)}` }, 400);
    expect(long.length).toBeLessThanOrEqual(300);
  });
});

function noticeActions(over: Partial<NoticeActions> = {}) {
  return { send: vi.fn(async () => ({ ok: true as const, id: uid(500), recipients: 33, noSignIn: 3 })), ...over } as NoticeActions & { send: ReturnType<typeof vi.fn> };
}

describe("carrying out the notice card", () => {
  it("is the server half of draft_notice", () => {
    expect(changeRuntime("draft_notice")).not.toBeNull();
  });

  it("sends the approved notice through the notices page's own action, keyed by the card so it is sent once", async () => {
    const a = noticeActions();
    const done = await noticeRuntime(a).carryOut({ ...CARD, dueOn: "2026-11-06", urgent: true }, CTX);
    expect(a.send).toHaveBeenCalledWith("dev-school", CARD_ID, {
      audience: "section",
      targets: [uid(31)],
      title: "PTM on Saturday",
      body: CARD.body,
      dueOn: "2026-11-06",
      leadDays: "",
      urgent: true,
      asksReply: false,
    });
    expect(done).toEqual({
      ok: true,
      summary: 'Sent "PTM on Saturday" to Parents of 3-A, 33 families',
      before: null,
      after: { noticeId: uid(500), to: "Parents of 3-A", title: "PTM on Saturday", recipients: 33, noSignIn: 3 },
      undoWith: { noticeId: uid(500) },
    });
  });

  it("passes the action's refusal on in its words, and refuses a version that is not a notice", async () => {
    const refused = noticeActions({ send: vi.fn(async () => ({ ok: false as const, error: "The deadline has passed." })) });
    expect(await noticeRuntime(refused).carryOut(CARD, CTX)).toEqual({ ok: false, reason: "refused", words: "Rahat couldn't send the notice: The deadline has passed." });
    expect(await noticeRuntime(noticeActions()).carryOut({ title: "PTM" }, CTX)).toMatchObject({ ok: false, reason: "not_valid" });
  });

  it("never calls a sent notice back, and says how to withdraw it", async () => {
    const a = noticeActions();
    expect(await noticeRuntime(a).undo({ after: { noticeId: uid(500) }, undoWith: { noticeId: uid(500) } }, CTX)).toEqual({ ok: false, words: NOTICE_WORDS.noUndo });
    expect(a.send).not.toHaveBeenCalled();
  });
});
