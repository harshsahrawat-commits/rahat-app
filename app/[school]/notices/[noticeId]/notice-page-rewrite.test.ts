import type { ReactElement, ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";
import { createMockSupabase, type MockResponses } from "@/lib/test-utils/supabase-mock";
import NoticePage from "./page";
import WithdrawNotice from "./WithdrawNotice";

/**
 * The notice page offers "Withdraw & edit" by what the database answers (#1683):
 * the page's own use of mayWriteAgain, with notice_reach saying yes and then
 * refusing.
 */

const SCHOOL = "00000000-0000-4000-8000-000000000001";
const NOTICE = "00000000-0000-4000-8000-0000000000aa";
const state: { supabase?: ReturnType<typeof createMockSupabase> } = {};

vi.mock("server-only", () => ({}));
vi.mock("@/lib/school/staff-actor", () => ({
  staffForPage: async () => ({ supabase: state.supabase, schoolId: SCHOOL, slug: "sunrise", staffId: "s1", userId: "u1", role: "teacher", fullName: "Meena Sharma", codes: ["notices.send"] }),
}));
vi.mock("@/lib/settings/read", () => ({ readSchoolSettings: async () => ({}) }));
vi.mock("@/lib/terms", async (load) => {
  const real = await load<typeof import("@/lib/terms")>();
  return { ...real, termsFor: () => real.DEFAULT_TERMS };
});
vi.mock("../received", () => ({ staffNotices: async () => [] }));
vi.mock("@/lib/documents/notice-templates", async (load) => ({ ...(await load<object>()), readNoticeTemplate: async () => null }));
vi.mock("../read", async (load) => ({
  ...(await load<typeof import("../read")>()),
  readNotice: async () => ({
    id: NOTICE,
    audience: "section",
    targets: ["3-a"],
    audienceLabel: "Staff of 3-A",
    title: "PTM",
    body: "Come at nine.",
    sentAt: "2026-12-22T04:00:00Z",
    dueOn: null,
    level: "information",
    withdrawnAt: null,
    closedAt: null,
    recipients: 3,
    noSignIn: 0,
    done: 0,
    toParents: false,
    asksReply: false,
    replies: 0,
    mine: true,
    takenOver: false,
    remindedAt: null,
  }),
}));

function find(node: ReactNode): ReactElement<{ rewritable: boolean }> | null {
  if (Array.isArray(node)) return node.map(find).find(Boolean) ?? null;
  if (!node || typeof node !== "object") return null;
  const el = node as ReactElement<{ children?: ReactNode; rewritable: boolean }>;
  return el.type === WithdrawNotice ? el : find(el.props?.children);
}

async function open(responses: MockResponses) {
  state.supabase = createMockSupabase({
    user: { id: "u1" },
    responses: { "rpc.notice_audiences": { data: [{ audience: "section", target_id: "3-a", label: "3-A", sort_order: 0 }] }, ...responses },
  });
  return find(await NoticePage({ params: Promise.resolve({ school: "sunrise", noticeId: NOTICE }), searchParams: Promise.resolve({}) }));
}

describe("Mrs Sharma opens a notice she sent", () => {
  it("is offered Withdraw & edit while the database would send it again, asked for this school and these families", async () => {
    const button = await open({ "rpc.notice_reach": { data: [{ recipient_count: 3, no_sign_in_count: 0 }] } });
    expect(button?.props.rewritable).toBe(true);
    expect(state.supabase!.callsFor("rpc.notice_reach").map((c) => c.args[0])).toEqual([{ p_school_id: SCHOOL, p_audience: "section", p_targets: ["3-a"] }]);
  });

  it("is not offered it once the database refuses", async () => {
    const button = await open({ "rpc.notice_reach": { error: { message: "refused", code: "42501", hint: "notice_not_allowed" } } });
    expect(button?.props.rewritable).toBe(false);
  });
});
