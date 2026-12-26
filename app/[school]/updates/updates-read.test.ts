import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createMockSupabase } from "@/lib/test-utils/supabase-mock";

/**
 * A new update in Rahat on the staff side (Harsh's answer F-285), with
 * Supabase mocked: Tarun (teacher; Class teacher of 4-A) reads a thank-you on
 * the update that answers his own feedback and on no other, on New updates in
 * Rahat and under For your information (b68). Which updates those are is the
 * database's own rule, my_rahat_update_thanks(), proven in the
 * tenant-isolation suite (migration 20261224140000).
 */

const { mockCreateClient, mockStaffForPage } = vi.hoisted(() => ({ mockCreateClient: vi.fn(), mockStaffForPage: vi.fn() }));
vi.mock("@/lib/supabase/server", () => ({ createClient: mockCreateClient }));
vi.mock("@/lib/school/staff-actor", async (real) => ({ ...(await real<object>()), staffForPage: mockStaffForPage }));

import { staffInformation } from "../information";
import UpdatesPage from "./page";

const SCHOOL = "5b0a4c1e-2f3d-4e5a-8b6c-7d8e9f0a1b2c";
const HIS = "5a1d0000-0000-4000-8000-000000000001";
const OTHER = "5a1d0000-0000-4000-8000-000000000002";
const updates = [
  { id: OTHER, title: "Late fees in the Library", words: "The librarian sees each late fee.", release: "beta", released_at: "2026-12-24T06:30:00Z" },
  { id: HIS, title: "Rahat asks before it deletes", words: "Every delete asks first.", release: "full", released_at: "2026-12-24T05:30:00Z" },
];

function signedIn(responses = {}) {
  const supabase = createMockSupabase({
    user: { id: "tarun" },
    responses: { "rpc.my_rahat_updates": { data: updates }, "rpc.my_rahat_update_thanks": { data: [{ id: HIS }] }, ...responses },
  });
  mockCreateClient.mockResolvedValue(supabase);
  mockStaffForPage.mockResolvedValue({ supabase, schoolId: SCHOOL, userId: "tarun", staffId: "tarun-staff", role: "teacher", slug: "dev-school" });
  return supabase;
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-12-24T09:00:00Z"));
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("Tarun (teacher) reads the update his own feedback asked for (b68)", () => {
  it("on New updates in Rahat, that update alone says \"Thank you: your feedback asked for this.\"", async () => {
    const supabase = signedIn();
    const html = renderToStaticMarkup(createElement("div", null, await UpdatesPage({ params: Promise.resolve({ school: "dev-school" }) })));
    const cards = html.split("<li").slice(1);
    expect(cards.map((c) => [updates.find((u) => c.includes(u.title))?.id, c.includes("Thank you: your feedback asked for this.")])).toEqual([
      [OTHER, false],
      [HIS, true],
    ]);
    expect(supabase.callsFor("rpc.my_rahat_update_thanks").map((c) => c.args[0])).toEqual([{ p_school: SCHOOL, p_side: "staff" }]);
  });

  it("under For your information, that update's line alone says \"Your feedback asked for this\"", async () => {
    const supabase = signedIn();
    const list = await staffInformation("dev-school");
    expect(list?.items.map((i) => [i.key, i.detail])).toEqual([
      [`rahat-update:${OTHER}`, "New updates in Rahat · Beta"],
      [`rahat-update:${HIS}`, "New updates in Rahat · Your feedback asked for this"],
    ]);
    expect(supabase.callsFor("rpc.my_rahat_update_thanks").map((c) => c.args[0])).toEqual([{ p_school: SCHOOL, p_side: "staff" }]);
  });

  it("when his thank-you cannot be read, the page and the list both say something failed, never quietly leave it out", async () => {
    signedIn({ "rpc.my_rahat_update_thanks": { data: null, error: { message: "boom" } } });
    await expect(UpdatesPage({ params: Promise.resolve({ school: "dev-school" }) })).rejects.toThrow();
    await expect(staffInformation("dev-school")).rejects.toThrow();
  });
});
