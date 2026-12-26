import { describe, expect, it } from "vitest";
import type { StaffActor } from "@/lib/school/staff-actor";
import { createMockSupabase, type MockResponses } from "@/lib/test-utils/supabase-mock";
import { readAskedReplies } from "./received";

/**
 * readAskedReplies() with Supabase mocked: the notices Mrs Sharma sent that
 * asked one child's parents for a reply, for her "For your information". A
 * notice she closed past its deadline (should-have a46) takes no more
 * replies, so it stays only for a reply that came before.
 */

const SCHOOL = "00000000-0000-4000-8000-000000000001";

const asked = (o: { notice_id: string; title: string; reply_count: number; withdrawn_at?: string | null }) => ({
  audience: "child",
  audience_label: "Aarav Sharma's parents",
  sent_at: "2026-12-14T05:00:00+00:00",
  due_on: "2026-12-15",
  level: "waiting",
  asks_reply: true,
  withdrawn_at: o.withdrawn_at ?? null,
  recipient_count: 1,
  no_sign_in_count: 0,
  done_count: 0,
  ...o,
});

function sharma(responses: MockResponses) {
  const supabase = createMockSupabase({ user: { id: "sharma" }, responses });
  const me = { supabase, schoolId: SCHOOL, slug: "sunrise", staffId: "s-sharma", userId: "sharma", role: "teacher", fullName: "Meena Sharma", codes: [] } as unknown as StaffActor;
  return { me, supabase };
}

describe("the replies Mrs Sharma asked for, in her For your information", () => {
  it("leaves out the trip consent she closed on 16 December with no reply from Aarav's parents, and keeps the one they replied to before she closed it", async () => {
    const { me, supabase } = sharma({
      "rpc.sent_notices": {
        data: [
          asked({ notice_id: "trip", title: "Trip consent", reply_count: 0 }),
          asked({ notice_id: "fair", title: "Book fair", reply_count: 1 }),
          asked({ notice_id: "bus", title: "Bus stop", reply_count: 0 }),
        ],
      },
      "notices.select": {
        data: [
          { id: "trip", closed_at: "2026-12-16T05:00:00+00:00" },
          { id: "fair", closed_at: "2026-12-16T05:00:00+00:00" },
        ],
      },
      "notice_recipients.select": { data: [{ notice_id: "fair", replied_at: "2026-12-15T06:00:00+00:00" }] },
    });
    const replies = await readAskedReplies(me);
    expect(replies.map((r) => [r.noticeId, r.repliedAt])).toEqual([
      ["fair", "2026-12-15T06:00:00+00:00"],
      ["bus", null],
    ]);
    // Only the notices still waiting on a reply are asked about, by id.
    expect(supabase.callsFor("notices").filter((c) => c.method === "in").map((c) => c.args)).toEqual([["id", ["trip", "bus"]]]);
  });

  it("does not read which notices were closed when every notice asking for a reply already has one", async () => {
    const { me, supabase } = sharma({
      "rpc.sent_notices": { data: [asked({ notice_id: "fair", title: "Book fair", reply_count: 1 })] },
      "notice_recipients.select": { data: [{ notice_id: "fair", replied_at: "2026-12-15T06:00:00+00:00" }] },
    });
    expect((await readAskedReplies(me)).map((r) => r.noticeId)).toEqual(["fair"]);
    expect(supabase.callsFor("notices")).toEqual([]);
  });

  it("a failed read of which notices were closed is an error, not a list still waiting for replies", async () => {
    const { me } = sharma({
      "rpc.sent_notices": { data: [asked({ notice_id: "trip", title: "Trip consent", reply_count: 0 })] },
      "notices.select": { error: { message: "permission denied", code: "42501" } },
    });
    await expect(readAskedReplies(me)).rejects.toThrow();
  });
});
