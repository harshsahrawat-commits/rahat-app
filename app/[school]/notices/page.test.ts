import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { createMockSupabase, type MockResponses } from "@/lib/test-utils/supabase-mock";
import NoticesPage from "./page";

/**
 * The Notices page as Mrs Sharma (teacher) sees it, before and after the admin
 * takes "Send notices to parents" away from her (#1682): what the page draws
 * from readNoticesPage(), whose own reads are tested in read.test.ts.
 */

const SCHOOL = "00000000-0000-4000-8000-000000000001";
const state: { supabase?: ReturnType<typeof createMockSupabase> } = {};

vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/client", () => ({ createClient: vi.fn() }));
vi.mock("@/lib/school/staff-actor", () => ({
  staffForPage: async () => ({ supabase: state.supabase, schoolId: SCHOOL, slug: "sunrise", staffId: "s1", userId: "u1", role: "teacher", fullName: "Meena Sharma", codes: [] }),
}));
vi.mock("@/lib/school/signed-in-as", () => ({ signedInAs: async () => ({ as: "unknown" }) }));
vi.mock("@/lib/settings/read", () => ({ readSchoolSettings: async () => ({}) }));
vi.mock("@/lib/terms", async (load) => {
  const real = await load<typeof import("@/lib/terms")>();
  return { ...real, termsFor: () => real.DEFAULT_TERMS };
});

const notice = (notice_id: string, title: string) => ({
  notice_id,
  audience: "section",
  audience_label: "3-A",
  title,
  sent_at: "2026-11-20T04:30:00+00:00",
  due_on: "2026-12-10",
  level: "waiting",
  asks_reply: false,
  withdrawn_at: null,
  recipient_count: 34,
  no_sign_in_count: 2,
  done_count: 30,
  reply_count: 0,
});
const TRIP = notice("n1", "Trip money");
const BOOKS = { ...notice("n2", "Library books"), sender_name: "Arjun Rao" };
const GROUP = { audience: "group", target_id: "g-1", label: "English, 3-A", sort_order: 3 };

/** The page's words, and where its links lead. */
async function page(audiences: unknown[], sent: unknown[], held: unknown[]) {
  const responses: MockResponses = { "rpc.notice_audiences": { data: audiences }, "rpc.sent_notices": { data: sent }, "rpc.notices_held_for_me": { data: held } };
  state.supabase = createMockSupabase({ user: { id: "u1" }, responses });
  const html = renderToStaticMarkup(createElement("div", null, await NoticesPage({ params: Promise.resolve({ school: "sunrise" }) })));
  return { words: html.replace(/<[^>]+>/g, " ").replace(/&#x27;/g, "'"), links: [...html.matchAll(/href="([^"]*)"/g)].map((m) => m[1]!) };
}

const NOBODY = "There is nobody you can send a new one to. If that's wrong, ask the admin to update it in School set-up.";

describe("the Notices page of Mrs Sharma (teacher)", () => {
  it("while she may write to the families of a group: Write notice, and the notices she sent", async () => {
    const { words, links } = await page([GROUP], [TRIP], []);
    expect(links).toEqual(["/sunrise/notices/new", "/sunrise/notices/n1"]);
    expect(words).toContain("Notices you send reach the families and staff you choose");
    expect(words).not.toContain(NOBODY);
  });

  it("once Send notices to parents is taken away from her: the Trip money notice she sent stays, Write notice is gone and a line says why", async () => {
    const { words, links } = await page([], [TRIP], []);
    expect(links).toEqual(["/sunrise/notices/n1"]);
    expect(words).toContain("Trip money");
    expect(words).toContain(NOBODY);
    expect(words).not.toContain("Write notice");
    expect(words).not.toContain("Notices you send reach");
  });

  it("with only a notice she took over from Mr Rao, who left: that one, and no empty list of notices she sent", async () => {
    const { words, links } = await page([], [], [BOOKS]);
    expect(links).toEqual(["/sunrise/notices/n2"]);
    expect(words).toContain("From Arjun Rao");
    expect(words).toContain(NOBODY);
    expect(words).not.toContain("Notices you sent");
    expect(words).not.toContain("You haven't sent a notice yet");
  });

  it("who has none of these is told who the page is for", async () => {
    const { words, links } = await page([], [], []);
    expect(words).toContain("This page is for the staff who send notices.");
    expect(links).not.toContain("/sunrise/notices/new");
  });
});
