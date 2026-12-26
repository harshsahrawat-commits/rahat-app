import { createElement, type ReactElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createMockSupabase, type MockResponses } from "@/lib/test-utils/supabase-mock";
import NoticePage from "./page";

/**
 * "Families who haven't done it" on the page of a notice Sunita (teacher in
 * charge of the Chess Club) sent to the club's families: the page's own use of
 * familiesIMayWriteTo(). She writes to the club together, and to one family
 * only where her own reach goes, so the page offers "Message family" beside
 * Kabir, whom she also teaches, and never beside Aarav.
 */

const SCHOOL = "00000000-0000-4000-8000-000000000001";
const NOTICE = "00000000-0000-4000-8000-0000000000aa";
const AARAV = "00000000-0000-4000-8000-000000000011";
const KABIR = "00000000-0000-4000-8000-000000000012";
const state: { supabase?: ReturnType<typeof createMockSupabase>; audience: string; mine: boolean } = { audience: "student_group", mine: true };

vi.mock("server-only", () => ({}));
vi.mock("@/app/actions/paper-forms", () => ({ paperSlipLink: vi.fn(), recordPaperForm: vi.fn(), markPaperFormMistake: vi.fn() }));
vi.mock("@/lib/supabase/client", () => ({ createClient: vi.fn() }));
vi.mock("@/lib/school/staff-actor", () => ({
  staffForPage: async () => ({ supabase: state.supabase, schoolId: SCHOOL, slug: "sunrise", staffId: "s1", userId: "u1", role: "teacher", fullName: "Sunita Verma", codes: ["notices.send"] }),
}));
vi.mock("@/lib/settings/read", () => ({ readSchoolSettings: async () => ({}) }));
vi.mock("@/lib/terms", async (load) => {
  const real = await load<typeof import("@/lib/terms")>();
  return { ...real, termsFor: () => real.DEFAULT_TERMS };
});
vi.mock("../received", () => ({ staffNotices: async () => [] }));
vi.mock("@/lib/documents/signing/family-file-reads", () => ({ readNoticeFamilyFiles: async () => null }));
vi.mock("@/lib/documents/signing/notice-forms", async (load) => ({ ...(await load<object>()), readNoticeConsents: async () => null }));
vi.mock("@/lib/documents/signing/paper-forms", async (load) => ({ ...(await load<object>()), paperFormFamilies: async () => new Map() }));
vi.mock("../read", async (load) => ({
  ...(await load<typeof import("../read")>()),
  mayWriteAgain: async () => false,
  readNotice: async () => ({
    id: NOTICE,
    audience: state.audience,
    targets: ["chess"],
    audienceLabel: "Parents of Chess Club",
    title: "The Chess Club's match",
    body: "Send the form by Friday.",
    sentAt: "2026-12-22T04:00:00Z",
    dueOn: "2026-12-30",
    level: "waiting",
    withdrawnAt: null,
    closedAt: null,
    recipients: 2,
    noSignIn: 0,
    done: 0,
    toParents: true,
    asksReply: false,
    replies: 0,
    mine: state.mine,
    takenOver: false,
    remindedAt: null,
  }),
}));

type Props = { children?: ReactNode; waiting?: unknown; canMessage?: unknown };
/** The page's list of waiting families, drawn alone: the rest of the page is other tests' matter. */
function waitingList(node: ReactNode): ReactElement<Props> | null {
  if (Array.isArray(node)) return node.map(waitingList).find(Boolean) ?? null;
  if (!node || typeof node !== "object") return null;
  const el = node as ReactElement<Props>;
  return el.props?.waiting && el.props.canMessage ? el : waitingList(el.props?.children);
}

async function messageLinks(responses: MockResponses = {}): Promise<string[]> {
  const row = (student_id: string, full_name: string, section_label: string) => ({ student_id, full_name, section_id: section_label, section_label, on_rahat: true });
  state.supabase = createMockSupabase({
    user: { id: "u1" },
    responses: {
      "rpc.notice_waiting_families": { data: [row(AARAV, "Aarav Test", "4-A"), row(KABIR, "Kabir Test", "8-B")] },
      "rpc.children_in_scope": { data: [KABIR] },
      ...responses,
    },
  });
  const list = waitingList(await NoticePage({ params: Promise.resolve({ school: "sunrise", noticeId: NOTICE }), searchParams: Promise.resolve({}) }));
  const html = renderToStaticMarkup(createElement("div", null, list));
  expect(html).toContain("Aarav Test");
  expect(html).toContain("Kabir Test");
  return [...html.matchAll(/href="([^"]*messages[^"]*)"/g)].map((m) => m[1]!);
}

beforeEach(() => Object.assign(state, { audience: "student_group", mine: true }));

describe("Sunita opens the notice she sent to the Chess Club's families", () => {
  it("she messages Kabir's family, whom she teaches, and not Aarav's, whom she only has in the club", async () => {
    expect(await messageLinks()).toEqual([`/sunrise/messages/new?child=${KABIR}`]);
  });

  it("a failed read of whom she may write to is an error, not a page with no links or with every link", async () => {
    await expect(messageLinks({ "rpc.children_in_scope": { error: { message: "permission denied", code: "42501" } } })).rejects.toThrow();
  });

  it("a notice to a Section keeps the link beside each family, and one somebody else sent has none", async () => {
    state.audience = "section";
    expect(await messageLinks()).toHaveLength(2);
    Object.assign(state, { audience: "student_group", mine: false });
    expect(await messageLinks()).toEqual([]);
  });
});
