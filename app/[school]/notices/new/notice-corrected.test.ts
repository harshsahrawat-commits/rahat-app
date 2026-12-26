// "Withdraw & edit" (page.tsx, ?from=): the form opens filled in from the
// notice Mrs Rao withdrew, with the files she had added to it (Harsh, 22
// December 2026).

import type { ReactElement, ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";
import { createMockSupabase, type MockResult } from "@/lib/test-utils/supabase-mock";
import NoticeForm, { type NoticeDraft } from "./NoticeForm";
import WriteNoticePage from "./page";

const NOTICE = "00000000-0000-4000-8000-0000000000aa";
const rahat = vi.hoisted(() => ({ supabase: null as unknown, withdrawnAt: null as string | null }));

vi.mock("server-only", () => ({}));
vi.mock("@/lib/school/staff-actor", () => ({
  staffForPage: async () => ({ supabase: rahat.supabase, schoolId: "00000000-0000-4000-8000-000000000001", slug: "sunrise", staffId: "s1", role: "teacher", fullName: "Mrs Rao", codes: ["notices.send"] }),
}));
vi.mock("@/lib/settings/read", () => ({ readSchoolSettings: async () => ({}) }));
vi.mock("@/lib/terms", async (load) => {
  const real = await load<typeof import("@/lib/terms")>();
  return { ...real, termsFor: () => real.DEFAULT_TERMS };
});
vi.mock("@/lib/documents/signing/notice-forms", async (load) => ({ ...(await load<object>()), readAttachableForms: async () => [] }));
vi.mock("../../calendar-reads", () => ({ schoolCalendars: async () => null }));
vi.mock("../read", () => ({
  readAudienceKinds: async () => [{ audience: "school", options: [] }],
  readNotice: async () => ({ id: NOTICE, audience: "school", targets: [], title: "Zoo trip", body: "On 15 January.", dueOn: null, leadDays: null, urgent: false, asksReply: false, mine: true, withdrawnAt: rahat.withdrawnAt }),
}));

const formIn = (node: ReactNode): ReactElement<{ draft: NoticeDraft | null }> | null => {
  if (Array.isArray(node)) return node.map(formIn).find(Boolean) ?? null;
  if (!node || typeof node !== "object") return null;
  const el = node as ReactElement<{ children?: ReactNode; draft: NoticeDraft | null }>;
  return el.type === NoticeForm ? el : formIn(el.props?.children);
};
async function opens(withdrawnAt: string | null, files: MockResult) {
  rahat.withdrawnAt = withdrawnAt;
  const supabase = createMockSupabase({ user: { id: "u1" }, responses: { "notice_added_files.select": files } });
  rahat.supabase = supabase;
  const page = await WriteNoticePage({ params: Promise.resolve({ school: "sunrise" }), searchParams: Promise.resolve({ from: NOTICE }) });
  return { draft: formIn(page)!.props.draft, asked: supabase.callsFor("notice_added_files").filter((c) => c.method !== "select") };
}
const added = [
  { file_id: "form", name: "Zoo trip form.pdf" },
  { file_id: "map", name: "Zoo map.jpg" },
];

describe("Mrs Rao withdraws the zoo trip's notice to correct it", () => {
  it("the form and the map she had added are on the corrected one, in her order", async () => {
    const { draft, asked } = await opens("2027-01-06T05:00:00Z", { data: added });
    expect(draft?.files).toEqual([
      { fileId: "form", name: "Zoo trip form.pdf" },
      { fileId: "map", name: "Zoo map.jpg" },
    ]);
    expect(asked.map((c) => [c.method, ...c.args])).toEqual([
      ["eq", "notice_id", NOTICE],
      ["order", "position", { ascending: true }],
    ]);
  });

  it("a notice still standing fills in nothing, and files that can't be read stop the page rather than being left behind unsaid", async () => {
    expect((await opens(null, { data: added })).draft).toBeNull();
    await expect(opens("2027-01-06T05:00:00Z", { error: { message: "down" } })).rejects.toThrow();
  });
});
