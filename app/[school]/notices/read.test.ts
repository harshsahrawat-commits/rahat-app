import { describe, expect, it } from "vitest";
import type { StaffActor } from "@/lib/school/staff-actor";
import { createMockSupabase, type MockResponses } from "@/lib/test-utils/supabase-mock";
import { readHeldNotices, readNotice } from "./read";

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

const tripRow = (o: { withdrawn_at?: string | null } = {}) => ({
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
  recipient_count: 34,
  no_sign_in_count: 2,
  class_level_ids: null,
  section_id: "sec-3a",
  teaching_group_id: null,
  student_id: null,
  subject_id: null,
  department_id: null,
  asks_reply: false,
  reminded_at: null,
});

describe("one notice a colleague who left passed on", () => {
  it("Mr Rao opens Mrs Sharma's Trip money notice he took over: he may remind and withdraw it, and it is marked as taken over, not as sent by him", async () => {
    const { me } = actor({ "notices.select": { data: tripRow() }, "rpc.notice_done_count": { data: 30 }, "rpc.notice_held_by_me": { data: true } });
    const n = await readNotice(me, "n1", "rao");
    expect(n).toEqual(expect.objectContaining({ mine: true, takenOver: true, senderName: "Meena Sharma", withdrawnBy: null }));
  });

  it("Mrs Sharma's own notice, opened by her, is hers and not taken over", async () => {
    const supabase = createMockSupabase({ user: { id: "sharma" }, responses: { "notices.select": { data: tripRow() }, "rpc.notice_done_count": { data: 30 } } });
    const me = { supabase, schoolId: SCHOOL, slug: "sunrise", staffId: "s-sharma", userId: "sharma", role: "teacher", fullName: "Meena Sharma", codes: [] } as unknown as StaffActor;
    const n = await readNotice(me, "n1", "sharma");
    expect(n).toEqual(expect.objectContaining({ mine: true, takenOver: false }));
    expect(supabase.callsFor("rpc.notice_held_by_me")).toEqual([]);
  });

  it("the admin opens Mrs Sharma's notice that Mr Rao withdrew after her last day: it says Mr Rao withdrew it, not Mrs Sharma", async () => {
    const supabase = createMockSupabase({
      user: { id: "adm" },
      responses: {
        "notices.select": { data: tripRow({ withdrawn_at: "2026-11-28T05:00:00+00:00" }) },
        "rpc.notice_done_count": { data: 30 },
        "rpc.notice_held_by_me": { data: false },
        "events.select": { data: [{ actor_id: "s-rao" }] },
        "staff.select": { data: { full_name: "Arjun Rao" } },
      },
    });
    const me = { supabase, schoolId: SCHOOL, slug: "sunrise", staffId: "s-adm", userId: "adm", role: "admin", fullName: "Office Admin", codes: [] } as unknown as StaffActor;
    const n = await readNotice(me, "n1", "adm");
    expect(n?.withdrawnBy).toEqual({ you: false, name: "Arjun Rao" });
  });

  it("the admin opens a notice Mrs Sharma withdrew herself: it names her, as before", async () => {
    const supabase = createMockSupabase({
      user: { id: "adm" },
      responses: {
        "notices.select": { data: tripRow({ withdrawn_at: "2026-11-18T05:00:00+00:00" }) },
        "rpc.notice_done_count": { data: 30 },
        "rpc.notice_held_by_me": { data: false },
        "events.select": { data: [{ actor_id: "s-sharma" }] },
      },
    });
    const me = { supabase, schoolId: SCHOOL, slug: "sunrise", staffId: "s-adm", userId: "adm", role: "admin", fullName: "Office Admin", codes: [] } as unknown as StaffActor;
    const n = await readNotice(me, "n1", "adm");
    expect(n?.withdrawnBy).toEqual({ you: false, name: "Meena Sharma" });
  });
});
