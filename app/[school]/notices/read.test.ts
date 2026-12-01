import { describe, expect, it } from "vitest";
import type { StaffActor } from "@/lib/school/staff-actor";
import { createMockSupabase, type MockResponses } from "@/lib/test-utils/supabase-mock";
import { readHeldNotices } from "./read";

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

describe("readHeldNotices", () => {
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
