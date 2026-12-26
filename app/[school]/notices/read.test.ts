import { describe, expect, it } from "vitest";
import type { StaffActor } from "@/lib/school/staff-actor";
import { createMockSupabase, type MockResponses } from "@/lib/test-utils/supabase-mock";
import { CLOSED_READ_IDS, familiesIMayWriteTo, readAudienceKinds, readHeldNotices, readNotice, readNoticesPage, readSentNotices } from "./read";

/**
 * readHeldNotices() with Supabase mocked: the notices still collecting answers
 * that a colleague who left passed to the signed-in person (L7a), read from
 * notices_held_for_me() and never from sent_notices(), so they are never
 * listed as notices the person sent.
 */

const SCHOOL = "00000000-0000-4000-8000-000000000001";

function actor(responses: MockResponses) {
  const supabase = createMockSupabase({ user: { id: "rao" }, responses });
  const me = { supabase, schoolId: SCHOOL, slug: "sunrise", staffId: "s-rao", userId: "rao", role: "teacher", fullName: "Arjun Rao", codes: [] } as unknown as StaffActor;
  return { me, supabase };
}

const tripMoney = {
  notice_id: "n1",
  audience: "section",
  audience_label: "3-A",
  title: "Trip money",
  sent_at: "2026-11-20T04:30:00+00:00",
  due_on: "2026-12-10",
  level: "waiting",
  asks_reply: false,
  withdrawn_at: null,
  recipient_count: 34,
  no_sign_in_count: 2,
  done_count: 30,
  reply_count: 0,
  sender_name: "Meena Sharma",
};

describe("the notices you took over from colleagues who left", () => {
  it("Mr Rao finds Mrs Sharma's Trip money notice to 3-A among the notices he took over, with her name and how it is going, read from notices_held_for_me and never from sent_notices", async () => {
    const { me, supabase } = actor({ "rpc.notices_held_for_me": { data: [tripMoney] } });
    const held = await readHeldNotices(me);
    expect(held).toEqual([
      expect.objectContaining({ id: "n1", title: "Trip money", audienceLabel: "3-A", senderName: "Meena Sharma", recipients: 34, done: 30, toParents: true, dueOn: "2026-12-10" }),
    ]);
    expect(supabase.callsFor("rpc.notices_held_for_me")[0].args).toEqual([{ s: SCHOOL }]);
    expect(supabase.callsFor("rpc.sent_notices")).toEqual([]);
  });

  it("a failed read of the notices he took over is an error, not an empty list", async () => {
    const { me } = actor({ "rpc.notices_held_for_me": { error: { message: "permission denied", code: "42501" } } });
    await expect(readHeldNotices(me)).rejects.toThrow();
  });
});

describe("the Notices page of someone who may write to nobody any more (#1682)", () => {
  const { sender_name: _sender, ...sentTripMoney } = tripMoney;
  const group = { audience: "group", target_id: "g-1", label: "English, 3-A", sort_order: 3 };
  const page = (audiences: unknown[], sent: unknown[], held: unknown[]) =>
    readNoticesPage(actor({ "rpc.notice_audiences": { data: audiences }, "rpc.sent_notices": { data: sent }, "rpc.notices_held_for_me": { data: held } }).me);

  it("Mrs Sharma, whose families were taken away after she sent Trip money, still has the page with it, and is not offered to write a new one", async () => {
    expect(await page([], [sentTripMoney], [])).toEqual({ mayWrite: false, sent: [expect.objectContaining({ id: "n1", title: "Trip money", done: 30 })], held: [] });
  });

  it("Mr Rao, who may write to nobody but holds Mrs Sharma's Trip money notice since she left, has the page with it", async () => {
    expect(await page([], [], [tripMoney])).toEqual({ mayWrite: false, sent: [], held: [expect.objectContaining({ id: "n1", senderName: "Meena Sharma" })] });
  });

  it("someone who may write to nobody, sent nothing in the last year and holds nothing has no page, and someone who may write has it from the first day", async () => {
    expect(await page([], [], [])).toBeNull();
    expect(await page([group], [], [])).toEqual({ mayWrite: true, sent: [], held: [] });
  });

  it("a failed read of what she sent is an error, not a page that isn't hers", async () => {
    const { me } = actor({ "rpc.notice_audiences": { data: [] }, "rpc.sent_notices": { error: { message: "timeout", code: "57014" } }, "rpc.notices_held_for_me": { data: [] } });
    await expect(readNoticesPage(me)).rejects.toThrow();
  });
});

const tripRow = (o: { withdrawn_at?: string | null; withdrawn_by_user_id?: string | null; withdrawn_by_name?: string | null } = {}) => ({
  id: "n1",
  audience: "section",
  audience_label: "3-A",
  title: "Trip money",
  body: "Please send the trip money by 10 December.",
  sent_at: "2026-11-20T04:30:00+00:00",
  due_on: "2026-12-10",
  lead_days: null,
  level: "waiting",
  sender_urgent: false,
  sender_name: "Meena Sharma",
  sender_user_id: "sharma",
  sender_staff_id: "s-sharma",
  withdrawn_at: o.withdrawn_at ?? null,
  withdrawn_by_user_id: o.withdrawn_by_user_id ?? null,
  withdrawn_by_name: o.withdrawn_by_name ?? null,
  recipient_count: 34,
  no_sign_in_count: 2,
  class_level_ids: null,
  section_id: "sec-3a",
  teaching_group_id: null,
  student_group_id: null,
  student_id: null,
  subject_id: null,
  department_id: null,
  asks_reply: false,
  reminded_at: null,
  closed_at: null,
  closed_by_user_id: null,
  closed_by_name: null,
});

describe("one notice a colleague who left passed on", () => {
  it("Mr Rao opens Mrs Sharma's Trip money notice he took over: he may remind and withdraw it, and it is marked as taken over, not as sent by him", async () => {
    const { me } = actor({ "notices.select": { data: tripRow() }, "rpc.notice_done_count": { data: 30 }, "rpc.notice_held_by_me": { data: true } });
    const n = await readNotice(me, "n1", "rao");
    expect(n).toEqual(expect.objectContaining({ mine: true, takenOver: true, senderName: "Meena Sharma" }));
  });

  it("Mrs Sharma's own notice, opened by her, is hers and not taken over", async () => {
    const supabase = createMockSupabase({ user: { id: "sharma" }, responses: { "notices.select": { data: tripRow() }, "rpc.notice_done_count": { data: 30 } } });
    const me = { supabase, schoolId: SCHOOL, slug: "sunrise", staffId: "s-sharma", userId: "sharma", role: "teacher", fullName: "Meena Sharma", codes: [] } as unknown as StaffActor;
    const n = await readNotice(me, "n1", "sharma");
    expect(n).toEqual(expect.objectContaining({ mine: true, takenOver: false }));
    expect(supabase.callsFor("rpc.notice_held_by_me")).toEqual([]);
  });

  it("the admin opens a withdrawn notice of Mrs Sharma's without reading the ledger, which signed-in people cannot read", async () => {
    const supabase = createMockSupabase({
      user: { id: "adm" },
      responses: {
        "notices.select": { data: tripRow({ withdrawn_at: "2026-11-28T05:00:00+00:00" }) },
        "rpc.notice_done_count": { data: 30 },
        "rpc.notice_held_by_me": { data: false },
      },
    });
    const me = { supabase, schoolId: SCHOOL, slug: "sunrise", staffId: "s-adm", userId: "adm", role: "admin", fullName: "Office Admin", codes: [] } as unknown as StaffActor;
    const n = await readNotice(me, "n1", "adm");
    expect(n).toEqual(expect.objectContaining({ mine: false, takenOver: false, withdrawnAt: "2026-11-28T05:00:00+00:00" }));
    expect(supabase.callsFor("events")).toEqual([]);
  });

  it("Mr Rao withdrew Mrs Sharma's Trip money notice after she left: the admin's page names Arjun Rao, not Meena Sharma (#1149)", async () => {
    const withdrawn = tripRow({ withdrawn_at: "2026-12-02T05:00:00+00:00", withdrawn_by_user_id: "rao", withdrawn_by_name: "Arjun Rao" });
    const supabase = createMockSupabase({
      user: { id: "adm" },
      responses: { "notices.select": { data: withdrawn }, "rpc.notice_done_count": { data: 30 }, "rpc.notice_held_by_me": { data: false } },
    });
    const admin = { supabase, schoolId: SCHOOL, slug: "sunrise", staffId: "s-adm", userId: "adm", role: "admin", fullName: "Office Admin", codes: [] } as unknown as StaffActor;
    expect(await readNotice(admin, "n1", "adm")).toEqual(expect.objectContaining({ withdrawnByName: "Arjun Rao", withdrawnByMe: false }));
  });

  it("the admin withdrew Mrs Sharma's Trip money notice after she left: the admin's own page says by you (#1149)", async () => {
    const withdrawn = tripRow({ withdrawn_at: "2026-12-02T05:00:00+00:00", withdrawn_by_user_id: "adm", withdrawn_by_name: "Office Admin" });
    const supabase = createMockSupabase({
      user: { id: "adm" },
      responses: { "notices.select": { data: withdrawn }, "rpc.notice_done_count": { data: 30 }, "rpc.notice_held_by_me": { data: false } },
    });
    const admin = { supabase, schoolId: SCHOOL, slug: "sunrise", staffId: "s-adm", userId: "adm", role: "admin", fullName: "Office Admin", codes: [] } as unknown as StaffActor;
    expect(await readNotice(admin, "n1", "adm")).toEqual(expect.objectContaining({ withdrawnByName: "Office Admin", withdrawnByMe: true }));
  });

  it("a notice withdrawn before Rahat kept who withdrew it still names its sender, and says by you to her", async () => {
    const old = tripRow({ withdrawn_at: "2026-11-28T05:00:00+00:00" });
    const supabase = createMockSupabase({ user: { id: "sharma" }, responses: { "notices.select": { data: old }, "rpc.notice_done_count": { data: 30 } } });
    const her = { supabase, schoolId: SCHOOL, slug: "sunrise", staffId: "s-sharma", userId: "sharma", role: "teacher", fullName: "Meena Sharma", codes: [] } as unknown as StaffActor;
    expect(await readNotice(her, "n1", "sharma")).toEqual(expect.objectContaining({ withdrawnByName: null, withdrawnByMe: true }));
  });
});

// Decision 11: "Overdue until done or closed by the sender" (should-have a46).
describe("an overdue family deadline item its sender may close", () => {
  const sharma = (responses: MockResponses) => {
    const supabase = createMockSupabase({ user: { id: "sharma" }, responses: { "rpc.notice_done_count": { data: 30 }, ...responses } });
    const me = { supabase, schoolId: SCHOOL, slug: "sunrise", staffId: "s-sharma", userId: "sharma", role: "teacher", fullName: "Meena Sharma", codes: [] } as unknown as StaffActor;
    return { me, supabase };
  };

  it("Mrs Sharma's Trip money page offers Close only when the database says she may today, and asks it about this notice", async () => {
    const may = sharma({ "notices.select": { data: tripRow() }, "rpc.notice_may_close": { data: true } });
    expect(await readNotice(may.me, "n1", "sharma")).toEqual(expect.objectContaining({ mayClose: true, closedAt: null, closedByName: null, closedByMe: false }));
    expect(may.supabase.callsFor("rpc.notice_may_close")[0].args).toEqual([{ p_notice: "n1" }]);

    const mayNot = sharma({ "notices.select": { data: tripRow() }, "rpc.notice_may_close": { data: false } });
    expect(await readNotice(mayNot.me, "n1", "sharma")).toEqual(expect.objectContaining({ mayClose: false }));
  });

  it("once closed, her page says she closed it, and the admin's names her", async () => {
    const closed = { ...tripRow(), closed_at: "2026-12-11T05:00:00+00:00", closed_by_user_id: "sharma", closed_by_name: "Meena Sharma" };
    const her = sharma({ "notices.select": { data: closed } });
    expect(await readNotice(her.me, "n1", "sharma")).toEqual(
      expect.objectContaining({ closedAt: "2026-12-11T05:00:00+00:00", closedByName: "Meena Sharma", closedByMe: true, mayClose: false }),
    );

    const supabase = createMockSupabase({
      user: { id: "adm" },
      responses: { "notices.select": { data: closed }, "rpc.notice_done_count": { data: 30 }, "rpc.notice_held_by_me": { data: false } },
    });
    const admin = { supabase, schoolId: SCHOOL, slug: "sunrise", staffId: "s-adm", userId: "adm", role: "admin", fullName: "Office Admin", codes: [] } as unknown as StaffActor;
    expect(await readNotice(admin, "n1", "adm")).toEqual(expect.objectContaining({ closedByName: "Meena Sharma", closedByMe: false }));
  });
});

describe("the notices you sent, once one is closed past its deadline (should-have a46)", () => {
  const askAarav = {
    ...tripMoney,
    notice_id: "n2",
    audience: "child",
    audience_label: "Aarav Sharma's parents",
    title: "Trip consent",
    due_on: "2026-12-15",
    asks_reply: true,
    recipient_count: 1,
    done_count: 0,
  };

  it("Mrs Sharma's list knows her notice asking Aarav's parents to reply was closed on 16 December, asking only about that notice, the one still waiting on a reply", async () => {
    const supabase = createMockSupabase({
      user: { id: "sharma" },
      responses: {
        "rpc.sent_notices": { data: [tripMoney, askAarav] },
        "notices.select": { data: [{ id: "n2", closed_at: "2026-12-16T05:00:00+00:00" }] },
      },
    });
    const me = { supabase, schoolId: SCHOOL, slug: "sunrise", staffId: "s-sharma", userId: "sharma", role: "teacher", fullName: "Meena Sharma", codes: [] } as unknown as StaffActor;
    const sent = await readSentNotices(me);
    expect(sent.map((n) => [n.id, n.closedAt])).toEqual([
      ["n1", null],
      ["n2", "2026-12-16T05:00:00+00:00"],
    ]);
    const read = supabase.callsFor("notices").map((c) => [c.method, ...c.args]);
    expect(read).toEqual(expect.arrayContaining([["eq", "school_id", SCHOOL], ["in", "id", ["n2"]], ["not", "closed_at", "is", null]]));
  });

  it("Mrs Iyer, the principal, who may read the whole school's notices, is asked only about her own 150 still waiting on a reply, a hundred at a time, so none is left out", async () => {
    const waiting = Array.from({ length: 150 }, (_, i) => ({ ...askAarav, notice_id: `w${i}` }));
    const supabase = createMockSupabase({
      user: { id: "iyer" },
      responses: {
        "rpc.sent_notices": { data: [tripMoney, ...waiting, { ...askAarav, notice_id: "answered", reply_count: 1 }] },
        "notices.select": { data: [{ id: "w149", closed_at: "2026-12-16T05:00:00+00:00" }] },
      },
    });
    const me = { supabase, schoolId: SCHOOL, slug: "sunrise", staffId: "s-iyer", userId: "iyer", role: "principal", fullName: "Kavita Iyer", codes: [] } as unknown as StaffActor;
    const sent = await readSentNotices(me);
    const asked = supabase.callsFor("notices").filter((c) => c.method === "in").map((c) => c.args[1] as string[]);
    expect(asked.map((ids) => ids.length)).toEqual([CLOSED_READ_IDS, 50]);
    expect(asked.flat()).toEqual(waiting.map((n) => n.notice_id));
    expect(sent.find((n) => n.id === "w149")?.closedAt).toBe("2026-12-16T05:00:00+00:00");
  });

  it("a failed read of which notices were closed is an error, not a list that still waits for replies", async () => {
    const supabase = createMockSupabase({
      user: { id: "sharma" },
      responses: { "rpc.sent_notices": { data: [askAarav] }, "notices.select": { error: { message: "permission denied", code: "42501" } } },
    });
    const me = { supabase, schoolId: SCHOOL, slug: "sunrise", staffId: "s-sharma", userId: "sharma", role: "teacher", fullName: "Meena Sharma", codes: [] } as unknown as StaffActor;
    await expect(readSentNotices(me)).rejects.toThrow();
  });
});

describe("a notice to the families of one house, club or team", () => {
  const chess = "00000000-0000-4000-8000-0000000000c1";

  it("is all Sunita is offered while the Chess Club is all she may write to: nobody's own parents to look for", async () => {
    const { me, supabase } = actor({ "rpc.notice_audiences": { data: [{ audience: "student_group", target_id: chess, label: "Chess Club", sort_order: 1 }] } });
    const sunita = { ...me, codes: ["notices.send"] } as unknown as StaffActor;
    expect(await readAudienceKinds(sunita)).toEqual([{ audience: "student_group", options: [{ id: chess, label: "Chess Club" }] }]);
    expect(supabase.callsFor("rpc.notice_audiences")[0]!.args).toEqual([{ s: SCHOOL }]);
  });

  it("keeps its club when she corrects it, and went to families", async () => {
    const row = { ...tripRow(), audience: "student_group", audience_label: "Parents of Chess Club", section_id: null, student_group_id: chess };
    const { me, supabase } = actor({ "notices.select": { data: row }, "rpc.notice_done_count": { data: 0 }, "rpc.notice_held_by_me": { data: true } });
    expect(await readNotice(me, "n1", "rao")).toEqual(expect.objectContaining({ audience: "student_group", targets: [chess], toParents: true }));
    expect(supabase.callsFor("notices").find((c) => c.method === "select")!.args[0]).toContain("student_group_id");
  });

  it("lets Sunita message Kabir's family, as she teaches him Mathematics in a group of 8-B, and not Aarav's of 4-A, whom she only has in the club", async () => {
    const { me, supabase } = actor({ "rpc.children_in_scope": { data: ["stu-rohan", "stu-kabir"] } });
    expect(await familiesIMayWriteTo(me, ["stu-kabir", "stu-aarav"])).toEqual(new Set(["stu-kabir"]));
    // The database's own reach for "Send notices to parents", the rule a message to one family passes.
    expect(supabase.callsFor("rpc.children_in_scope")[0]!.args).toEqual([{ p_code: "notices.send" }]);
  });

  it("once the reach runs past one read, asks the database about a child it did not see by itself, so the office misses no family", async () => {
    const all = Array.from({ length: 1500 }, (_, i) => `stu-${i}`);
    const { me, supabase } = actor({
      "rpc.children_in_scope": { data: all },
      "rpc.request_people": (chain) => ({ data: (chain[0]!.args[0] as { p_student: string }).p_student === "stu-new" ? [{ kind: "staff" }, { kind: "family", student_id: "stu-new" }] : [{ kind: "staff" }] }),
    });
    expect(await familiesIMayWriteTo(me, ["stu-1200", "stu-new", "stu-away"])).toEqual(new Set(["stu-1200", "stu-new"]));
    expect(supabase.callsFor("rpc.request_people").map((c) => c.args[0])).toEqual([
      { s: SCHOOL, p_side: "staff", p_student: "stu-new" },
      { s: SCHOOL, p_side: "staff", p_student: "stu-away" },
    ]);
  });

  it("a failed read of whom she may write to is an error, not a page without links", async () => {
    const { me } = actor({ "rpc.children_in_scope": { error: { message: "permission denied", code: "42501" } } });
    await expect(familiesIMayWriteTo(me, ["stu-kabir"])).rejects.toThrow();
  });
});

describe("One child's parents, on Write a notice", () => {
  it("is all Mrs Sharma is offered when the database names a child within her reach and no group of hers", async () => {
    const { me } = actor({ "rpc.notice_audiences": { data: [{ audience: "child", target_id: null, label: "One child's parents", sort_order: 0 }] } });
    const sharma = { ...me, codes: ["notices.send"] } as unknown as StaffActor;
    expect(await readAudienceKinds(sharma)).toEqual([{ audience: "child", options: [] }]);
  });

  it("is not offered to someone who may write only to staff", async () => {
    const { me } = actor({ "rpc.notice_audiences": { data: [{ audience: "staff", target_id: null, label: "All staff", sort_order: 1 }] } });
    expect((await readAudienceKinds({ ...me, codes: ["notices.send"] } as unknown as StaffActor)).map((k) => k.audience)).toEqual(["staff"]);
  });

  it("is not offered to Sunita, in charge of the Chess Club alone: a club is no child within her reach", async () => {
    const { me } = actor({ "rpc.notice_audiences": { data: [{ audience: "student_group", target_id: "00000000-0000-4000-8000-0000000000c1", label: "Chess Club", sort_order: 1 }] } });
    const sunita = { ...me, codes: ["notices.send"] } as unknown as StaffActor;
    expect((await readAudienceKinds(sunita)).map((k) => k.audience)).not.toContain("child");
  });

  it("is offered, as before, to a teacher who may write to a Section or to a teaching group, and never to someone who may not send notices to parents", async () => {
    for (const audience of ["section", "group"]) {
      const { me } = actor({ "rpc.notice_audiences": { data: [{ audience, target_id: "00000000-0000-4000-8000-0000000000d1", label: "3-A", sort_order: 1 }] } });
      const kinds = async (codes: string[]) => (await readAudienceKinds({ ...me, codes } as unknown as StaffActor)).map((k) => k.audience);
      expect(await kinds(["notices.send"])).toEqual([audience, "child"]);
      expect(await kinds([])).toEqual([audience]);
    }
  });
});
