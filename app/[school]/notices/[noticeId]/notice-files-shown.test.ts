// The files a notice to families went with, on the staff's page of it
// (page.tsx): Mrs Rao opens the zoo trip's form as 4-A's families do (Harsh,
// 22 December 2026). Who may read them is the database's rule.

import type { ReactElement, ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";
import { createMockSupabase, type MockResult } from "@/lib/test-utils/supabase-mock";
import NoticeFiles from "@/components/notices/NoticeFiles";
import NoticePage from "./page";

const NOTICE = "00000000-0000-4000-8000-0000000000aa";
const rahat = vi.hoisted(() => ({ supabase: null as unknown, notice: {} as { toParents?: boolean; withdrawnAt?: string | null } }));

vi.mock("server-only", () => ({}));
vi.mock("@/lib/school/staff-actor", () => ({
  staffForPage: async () => ({ supabase: rahat.supabase, schoolId: "00000000-0000-4000-8000-000000000001", slug: "sunrise", staffId: "s1", userId: "u1", role: "teacher", fullName: "Mrs Rao", codes: ["notices.send"] }),
}));
vi.mock("@/lib/settings/read", () => ({ readSchoolSettings: async () => ({}) }));
vi.mock("@/lib/terms", async (load) => {
  const real = await load<typeof import("@/lib/terms")>();
  return { ...real, termsFor: () => real.DEFAULT_TERMS };
});
vi.mock("../received", () => ({ staffNotices: async () => [] }));
vi.mock("@/lib/documents/notice-templates", async (load) => ({ ...(await load<object>()), readNoticeTemplate: async () => null }));
vi.mock("@/lib/documents/signing/family-file-reads", () => ({ readNoticeFamilyFiles: async () => null }));
vi.mock("@/lib/documents/signing/notice-forms", async (load) => ({ ...(await load<object>()), readNoticeConsents: async () => null }));
vi.mock("../read", async (load) => ({
  ...(await load<typeof import("../read")>()),
  mayWriteAgain: async () => false,
  readNotice: async () => ({
    id: NOTICE,
    audience: "section",
    targets: ["4-a"],
    audienceLabel: "Parents of 4-A",
    title: "Zoo trip",
    body: "On 15 January. The form is on paper too.",
    sentAt: "2027-01-06T04:00:00Z",
    dueOn: null,
    level: "information",
    withdrawnAt: null,
    closedAt: null,
    recipients: 30,
    noSignIn: 0,
    done: 0,
    toParents: true,
    asksReply: false,
    replies: 0,
    mine: true,
    takenOver: false,
    remindedAt: null,
    ...rahat.notice,
  }),
}));

type Shown = { files: { id: string; name: string }[]; at: (id: string) => string };
const shownIn = (node: ReactNode): Shown | null => {
  if (Array.isArray(node)) return node.map(shownIn).find(Boolean) ?? null;
  if (!node || typeof node !== "object") return null;
  const el = node as ReactElement<Shown & { children?: ReactNode }>;
  return el.type === NoticeFiles ? el.props : shownIn(el.props?.children);
};
async function open(notice: typeof rahat.notice, files: MockResult) {
  rahat.notice = notice;
  rahat.supabase = createMockSupabase({ user: { id: "u1" }, responses: { "notice_added_files.select": files } });
  const shown = shownIn(await NoticePage({ params: Promise.resolve({ school: "sunrise", noticeId: NOTICE }), searchParams: Promise.resolve({}) }))!;
  return shown.files.map((f) => [f.name, shown.at(f.id)]);
}
const form = { id: "f-1", name: "Zoo trip form.pdf" };

describe("Mrs Rao opens her notice about the zoo trip", () => {
  it("finds the form she added under its words, also after she withdrew it, each opening at the staff's own address", async () => {
    const listed = [["Zoo trip form.pdf", `/api/notices/${NOTICE}/added-files/f-1`]];
    expect(await open({}, { data: [form] })).toEqual(listed);
    expect(await open({ withdrawnAt: "2027-01-06T06:00:00Z" }, { data: [form] })).toEqual(listed);
  });

  it("files that can't be read stop the page, never a notice that seems to have none", async () => {
    await expect(open({}, { error: { message: "down" } })).rejects.toThrow();
  });
});
