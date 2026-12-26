import { describe, expect, it, vi } from "vitest";
import type { AudienceRow } from "@/lib/notices/compose";
import { createMockSupabase } from "@/lib/test-utils/supabase-mock";
import { CARD_WAITING } from "../cards";
import type { ServerSupabase, StaffToolContext } from "./context";
import { noticeTools, NOTICES_SHOWN, REAL_NOTICE_READS, type NoticeReads, type ReceivedRow, type SentRow } from "./notices";
import type { AnyRahatTool } from "./shape";

const uid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const ctx: StaffToolContext = { db: {} as ServerSupabase, userId: "user-sharma", schoolId: "school-dev", slug: "dev-school", today: "2026-11-04", sections: async () => [], who: { admin: false, codes: [] } };

const SEC_3A = uid(31);
const SEC_3B = uid(32);
const CLASS_6 = uid(6);
const CLASS_7 = uid(7);

/** A Class teacher of 3-A who may also write to 3-B's parents and to the teachers of Classes 6 and 7. */
const ROWS: AudienceRow[] = [
  { audience: "section", target_id: SEC_3B, label: "3-B", sort_order: 2 },
  { audience: "section", target_id: SEC_3A, label: "3-A", sort_order: 1 },
  { audience: "staff_classes", target_id: CLASS_7, label: "Class 7", sort_order: 7 },
  { audience: "staff_classes", target_id: CLASS_6, label: "Class 6", sort_order: 6 },
];

const DRAFT = { audience: "section" as const, to: ["3 a"], title: "PTM on Saturday", body: "Dear parents,\nThe PTM is on Saturday at 10 am.", deadline: null, urgent: false };

function noticeReads(over: Partial<NoticeReads> = {}) {
  return {
    audiences: vi.fn(async () => ROWS),
    children: vi.fn(async () => [{ id: uid(1), name: "Aarav Mehta", admissionNo: "A-101", place: "3-A" }]),
    reach: vi.fn(async () => ({ count: 32, noSignIn: 3 })),
    sent: vi.fn(async (): Promise<SentRow[]> => []),
    received: vi.fn(async (): Promise<ReceivedRow[]> => []),
    ...over,
  } as NoticeReads & { audiences: ReturnType<typeof vi.fn>; children: ReturnType<typeof vi.fn>; reach: ReturnType<typeof vi.fn> };
}

const noticeTool = (name: string, reads: NoticeReads = noticeReads()): AnyRahatTool => noticeTools(ctx, reads).find((t) => t.name === name)!;

describe("draft_notice", () => {
  it("proposes the notice Rahat wrote as a card that cannot be undone, with who it reaches today, and sends nothing", async () => {
    const reads = noticeReads();
    const done = await noticeTool("draft_notice", reads).run(DRAFT, undefined);
    expect(done.card).toEqual({
      tool: "draft_notice",
      title: "Send a notice to Parents of 3-A",
      cannotUndo: true,
      proposal: {
        audience: "section",
        targets: [SEC_3A],
        to: "Parents of 3-A",
        reaches: 32,
        noSignIn: 3,
        title: "PTM on Saturday",
        body: "Dear parents,\nThe PTM is on Saturday at 10 am.",
        dueOn: null,
        urgent: false,
        asksReply: false,
      },
    });
    expect(done.output).toEqual({ waiting: CARD_WAITING, to: "Parents of 3-A", reaches: "Reaches 32 families today." });
    expect(reads.reach).toHaveBeenCalledWith(ctx, "section", [SEC_3A]);
  });

  // #616: "Please attend to the forms for Friday's trip. Thank you." was all a draft said on 5 November 2026.
  it("asks for a whole notice parents can act on, with a day named written as its date, and no fact of its own", () => {
    const { description } = noticeTool("draft_notice");
    expect(description).toMatch(/a whole notice parents can act on, saying what it is about, when it is, and what they must do and by when/);
    expect(description).toMatch(/a day they named written as its date/);
    expect(description).toMatch(/Add no fact they did not give/);
  });

  it("names several Classes in the school's order, and all staff with no targets", async () => {
    const reads = noticeReads({ audiences: vi.fn(async () => [...ROWS, { audience: "staff", target_id: null, label: "All staff", sort_order: 0 }]) });
    const classes = await noticeTool("draft_notice", reads).run({ ...DRAFT, audience: "staff_classes", to: ["class 7", "Class 6"] }, undefined);
    expect(classes.card?.proposal).toMatchObject({ targets: [CLASS_6, CLASS_7], to: "Teachers of Class 6, Class 7" });
    const staff = await noticeTool("draft_notice", reads).run({ ...DRAFT, audience: "staff", to: [] }, undefined);
    expect(staff.card?.proposal).toMatchObject({ audience: "staff", targets: [], to: "All staff" });
    expect((staff.output as { reaches: string }).reaches).toBe("Reaches 32 members of staff today.");
  });

  it("never sends a named Class or Section to the whole school or all staff", async () => {
    const reads = noticeReads({
      audiences: vi.fn(async () => [...ROWS, { audience: "school", target_id: null, label: "The whole school", sort_order: 0 }, { audience: "staff", target_id: null, label: "All staff", sort_order: 0 }]),
    });
    for (const input of [{ audience: "school", to: ["3 a"] }, { audience: "staff", to: ["Class 6"] }]) {
      const out = await noticeTool("draft_notice", reads).run({ ...DRAFT, ...input }, undefined);
      expect(out.card, input.audience).toBeUndefined();
      expect(out.output, input.audience).toMatchObject({ notProposed: expect.stringContaining(input.to[0]!) });
    }
    expect((await noticeTool("draft_notice", reads).run({ ...DRAFT, audience: "school", to: [] }, undefined)).card?.proposal).toMatchObject({ audience: "school", targets: [] });
  });

  it("proposes a notice to the families of the Chess Club for Sunita, who is in charge of it, and offers her nobody else", async () => {
    const CHESS = uid(51);
    const TEAM = uid(52);
    const rows: AudienceRow[] = [
      { audience: "student_group", target_id: CHESS, label: "Chess Club", sort_order: 1 },
      { audience: "student_group", target_id: TEAM, label: "Football (team)", sort_order: 2 },
    ];
    const reads = noticeReads({ audiences: vi.fn(async () => rows) });
    const club = await noticeTool("draft_notice", reads).run({ ...DRAFT, audience: "student_group", to: ["chess club"] }, undefined);
    expect(club.card?.proposal).toMatchObject({ audience: "student_group", targets: [CHESS], to: "Parents of Chess Club" });
    expect((club.output as { reaches: string }).reaches).toBe("Reaches 32 families today.");
    const team = await noticeTool("draft_notice", reads).run({ ...DRAFT, audience: "student_group", to: ["football team"] }, undefined);
    expect(team.card?.proposal).toMatchObject({ targets: [TEAM] });
    // Her reach is the club's families: no child of a Section to look for.
    const child = await noticeTool("draft_notice", reads).run({ ...DRAFT, audience: "child", to: ["Aarav"] }, undefined);
    expect(child.output).toEqual({
      notProposed: expect.stringContaining("can't send a notice"),
      mayWriteTo: [{ audience: "student_group", means: "Parents of a house, club or team", choices: ["Chess Club", "Football (team)"] }],
    });
    expect(noticeTool("draft_notice").description).toContain("student_group (parents of the children in one house, club or team)");
  });

  it("finds one child's parents by name and asks which when several fit, never asking them for a reply", async () => {
    const one = await noticeTool("draft_notice").run({ ...DRAFT, audience: "child", to: ["Aarav"] }, undefined);
    expect(one.card?.proposal).toMatchObject({ audience: "child", targets: [uid(1)], to: "Aarav Mehta's parents", asksReply: false });
    const twins = noticeReads({
      children: vi.fn(async () => [
        { id: uid(1), name: "Aarav Mehta", admissionNo: "A-101", place: "3-A" },
        { id: uid(2), name: "Aarav Singh", admissionNo: null, place: "5-B" },
      ]),
    });
    const several = await noticeTool("draft_notice", twins).run({ ...DRAFT, audience: "child", to: ["Aarav"] }, undefined);
    expect(several.card).toBeUndefined();
    expect(several.output).toEqual({ notProposed: expect.stringContaining("Ask the person"), children: ["Aarav Mehta, 3-A, admission no. A-101", "Aarav Singh, 5-B"] });
    const exact = await noticeTool("draft_notice", twins).run({ ...DRAFT, audience: "child", to: ["Aarav Singh"] }, undefined);
    expect(exact.card?.proposal).toMatchObject({ targets: [uid(2)] });
  });

  it("sends Rahat to a message when the family should answer: a notice can't be answered (R10's second part)", () => {
    const tool = noticeTool("draft_notice");
    expect(tool.description).toContain("use draft_message");
    expect(Object.keys((tool.input as unknown as { shape: Record<string, unknown> }).shape)).not.toContain("asksReply");
  });

  it("says who the person may write to when they ask for a group not theirs, and proposes nothing", async () => {
    const school = await noticeTool("draft_notice").run({ ...DRAFT, audience: "school", to: [] }, undefined);
    expect(school.card).toBeUndefined();
    expect(school.output).toEqual({
      notProposed: expect.stringContaining("can't send a notice"),
      mayWriteTo: [
        { audience: "section", means: "Parents of a Section", choices: ["3-A", "3-B"] },
        { audience: "child", means: "One child's parents" },
        { audience: "staff_classes", means: "Teachers of some Classes", choices: ["Class 6", "Class 7"] },
      ],
    });
    const other = await noticeTool("draft_notice").run({ ...DRAFT, to: ["4-A"] }, undefined);
    expect(other.output).toEqual({ notProposed: expect.stringContaining("4-A"), choices: ["3-A", "3-B"] });
    // A teacher with no group of hers to write to, and a child within her reach.
    const oneChild = noticeReads({ audiences: vi.fn(async () => [{ audience: "child", target_id: null, label: "One child's parents", sort_order: 0 }]) });
    expect((await noticeTool("draft_notice", oneChild).run({ ...DRAFT, audience: "child", to: ["Aarav"] }, undefined)).card?.proposal).toMatchObject({ audience: "child", targets: [uid(1)] });
    expect((await noticeTool("draft_notice", oneChild).run(DRAFT, undefined)).output).toMatchObject({ mayWriteTo: [{ audience: "child", means: "One child's parents" }] });
    const none = await noticeTool("draft_notice", noticeReads({ audiences: vi.fn(async () => []) })).run(DRAFT, undefined);
    expect(none.output).toEqual({ notProposed: expect.stringContaining("may not send notices") });
  });

  it("proposes nothing for a deadline that has passed, a group with nobody in it today, or one out of reach", async () => {
    const reads = noticeReads();
    expect((await noticeTool("draft_notice", reads).run({ ...DRAFT, deadline: "2026-11-03" }, undefined)).output).toEqual({ notProposed: expect.stringContaining("has passed") });
    expect(reads.audiences).not.toHaveBeenCalled();
    expect((await noticeTool("draft_notice", noticeReads({ reach: vi.fn(async () => ({ count: 0, noSignIn: 0 })) })).run(DRAFT, undefined)).output).toEqual({ notProposed: "Nobody is in this group today." });
    expect((await noticeTool("draft_notice", noticeReads({ reach: vi.fn(async () => null) })).run(DRAFT, undefined)).output).toMatchObject({ notProposed: expect.any(String) });
  });

  it("keeps a deadline and Urgent the person gave, and the title on one line", async () => {
    const done = await noticeTool("draft_notice").run({ ...DRAFT, title: "Science fair:\n bring your model", deadline: "2026-11-06", urgent: true }, undefined);
    expect(done.card?.proposal).toMatchObject({ title: "Science fair: bring your model", dueOn: "2026-11-06", urgent: true });
  });
});

describe("sent_notices and notices_for_me", () => {
  it("lists the notices the person sent with how each is going", async () => {
    const sent: SentRow = { title: "PTM on Saturday", to: "Parents of 3-A", sentAt: "2026-11-03T05:00:00Z", dueOn: "2026-11-06", withdrawn: false, recipients: 32, noSignIn: 3, done: 20, toParents: true, asksReply: false, replies: 0 };
    const read = await noticeTool("sent_notices", noticeReads({ sent: vi.fn(async () => [sent]) })).run({}, undefined);
    expect(read.output).toEqual({
      notices: [{ title: "PTM on Saturday", to: "Parents of 3-A", sentAt: "2026-11-03T05:00:00Z", deadline: "2026-11-06", reached: 32, childrenWithNoParentOnRahat: 3, markedDone: 20, withdrawn: false }],
    });
    // With no deadline there is no Done to press (Harsh, 22 December 2026), so there is no count to tell.
    const undated = await noticeTool("sent_notices", noticeReads({ sent: vi.fn(async () => [{ ...sent, dueOn: null }]) })).run({}, undefined);
    expect((undated.output as { notices: object[] }).notices[0]).not.toHaveProperty("markedDone");
    expect((await noticeTool("sent_notices").run({}, undefined)).output).toEqual({ none: "You haven't sent a notice yet." });
  });

  it("lists the notices that reached the person, newest first, leaving out withdrawn ones and cutting long words", async () => {
    const row = (n: number, over: Partial<ReceivedRow> = {}): ReceivedRow => ({ title: `Notice ${n}`, body: "Short", from: "Mr Rao", to: "All staff", sentAt: "2026-11-03T05:00:00Z", dueOn: null, doneAt: null, forMe: true, withdrawn: false, waiting: false, ...over });
    const rows = [row(0, { body: "x".repeat(2000) }), row(1, { withdrawn: true }), row(2, { forMe: false, to: "Parents of the whole school" }), row(3, { dueOn: "2026-11-06", waiting: true }), ...Array.from({ length: NOTICES_SHOWN }, (_, i) => row(10 + i))];
    const read = await noticeTool("notices_for_me", noticeReads({ received: vi.fn(async () => rows) })).run({}, undefined);
    const out = read.output as { notices: { title: string; words: string; forThisPerson: boolean; done?: boolean; waitingForThem?: boolean }[]; olderNotListed?: number };
    expect(out.notices).toHaveLength(NOTICES_SHOWN);
    expect(out.notices.map((n) => n.title)).not.toContain("Notice 1");
    expect(out.notices[0]!.words.length).toBeLessThanOrEqual(600);
    expect(out.notices[1]).toMatchObject({ title: "Notice 2", forThisPerson: false });
    expect(out.notices[1]).not.toHaveProperty("done");
    expect(out.notices[1]).not.toHaveProperty("waitingForThem");
    // Only a notice with a deadline has a Done to press.
    expect(out.notices[2]).toMatchObject({ title: "Notice 3", done: false, waitingForThem: true });
    expect(out.notices[0]).not.toHaveProperty("done");
    expect(out.olderNotListed).toBe(3);
  });

  it("says which notices still wait for the person: one with no deadline until they clear it from their own list (Harsh, 22 December 2026)", async () => {
    const row = (id: string, over: object = {}) => ({
      notice_id: id, audience: "staff", audience_label: "All staff", sender_name: "Mr Rao", sender_staff_id: null, sent_by_me: false, title: id, body: "Short", sent_at: "2026-11-03T05:00:00Z",
      due_on: null, lead_days: null, level: "urgent", withdrawn_at: null, withdrawn_by_name: null, for_me: true, done_at: null, reminded_at: null, ...over,
    });
    const rows = [
      row("cleared"), row("kept"), row("todo", { due_on: "2026-11-06" }), row("done", { due_on: "2026-11-06", done_at: "2026-11-04T05:00:00Z" }),
      row("information", { level: "information" }), row("families", { for_me: false }), row("withdrawn", { withdrawn_at: "2026-11-04T05:00:00Z" }),
    ];
    const db = createMockSupabase({ responses: { "rpc.staff_notices": { data: rows, error: null }, "cleared_items.select": { data: [{ item_key: "notice:cleared" }] } } });
    const got = await REAL_NOTICE_READS.received({ db, schoolId: "s1" } as never);
    expect(got.filter((n) => n.waiting).map((n) => n.title)).toEqual(["kept", "todo"]);
    expect(db.callsFor("cleared_items")).toContainEqual(expect.objectContaining({ method: "in", args: ["item_key", ["notice:cleared", "notice:kept"]] }));
  });
});
