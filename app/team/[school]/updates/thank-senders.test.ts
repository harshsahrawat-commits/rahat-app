// @vitest-environment happy-dom
// The Rahat team's page of a school's new updates (Harsh's answer F-285),
// drawn as Tara (Rahat team) sees it: under each update stands the feedback
// that update answers, with how many people it thanks, and Thank senders
// links that group to that update and no other (later lane L-D, b68).

import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createMockSupabase, type CallRecord } from "@/lib/test-utils/supabase-mock";

const { mockCreateClient, thank, team } = vi.hoisted(() => ({ mockCreateClient: vi.fn(), thank: vi.fn(), team: { on: true, code: true } }));
vi.mock("@/lib/supabase/server", () => ({ createClient: mockCreateClient }));
vi.mock("@/lib/supabase/access", () => ({ isRahatTeam: async () => team.on, hasTypedTeamCode: async () => team.code }));
vi.mock("@/app/actions/rahat-updates", () => ({ releaseRahatUpdate: vi.fn(), thankSendersForUpdate: (...a: unknown[]) => thank(...a) }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: () => {} }) }));

import { TEAM_UPDATES_WORDS } from "@/lib/updates/words";
import TeamUpdatesPage from "./page";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const T = TEAM_UPDATES_WORDS.thanks;
const SCHOOL = "5b0a4c1e-2f3d-4e5a-8b6c-7d8e9f0a1b2c";
const id = (n: number) => `5a1d0000-0000-4000-8000-00000000000${n}`;
const FEES = id(1);
const DELETES = id(2);
const RECEIPT = id(3);
const ASK = id(4);
const BACK = id(5);

const updates = [
  { id: FEES, title: "Fees by UPI", words: "Pay by UPI.", release: "beta", for_whom: "families", released_at: "2026-12-24T06:30:00Z" },
  { id: DELETES, title: "Rahat asks before it deletes", words: "Every delete asks first.", release: "full", for_whom: "everyone", released_at: "2026-12-23T05:30:00Z" },
];
const feedback: Record<string, unknown[]> = {
  [FEES]: [{ group_id: RECEIPT, title: "A receipt for each payment", answer: "build_for_every_school", senders: 2, linked: false }],
  [DELETES]: [
    { group_id: ASK, title: "Ask before anything is deleted", answer: "build_for_this_school", senders: 1, linked: false },
    { group_id: BACK, title: "Bring back what was deleted", answer: "build_for_this_school", senders: 3, linked: true },
  ],
};

async function open() {
  const supabase = createMockSupabase({
    user: { id: "tara" },
    responses: {
      "rpc.team_schools": { data: [{ school_id: SCHOOL, slug: "dev-school", name: "Dev School", case_id: null, case_opened_at: null }] },
      "rpc.team_rahat_updates": { data: updates },
      "rpc.team_update_feedback": (chain: CallRecord[]) => ({ data: feedback[(chain[0]?.args[0] as { p_update: string }).p_update] }),
    },
  });
  mockCreateClient.mockResolvedValue(supabase);
  const drawn = await TeamUpdatesPage({ params: Promise.resolve({ school: "dev-school" }) });
  const page = document.createElement("div");
  document.body.append(page);
  const root = createRoot(page);
  act(() => root.render(createElement("div", null, drawn)));
  const card = (title: string) => [...page.querySelectorAll<HTMLElement>("section > ul > li")].find((li) => li.textContent?.includes(title))!;
  const row = (update: string, group: string) => [...card(update).querySelectorAll<HTMLElement>("li")].find((li) => li.textContent?.includes(group));
  return {
    supabase,
    text: () => page.textContent ?? "",
    row: (update: string, group: string) => row(update, group)?.textContent ?? null,
    press: (update: string, group: string) => act(async () => row(update, group)!.querySelector("button")!.click()),
    buttons: (update: string) => [...card(update).querySelectorAll("button")].map((b) => b.getAttribute("aria-label")),
    close: () => {
      act(() => root.unmount());
      page.remove();
    },
  };
}

beforeEach(() => {
  thank.mockReset();
  Object.assign(team, { on: true, code: true });
});

describe("Tara (Rahat team) reads the feedback each update answers and thanks its senders (b68)", () => {
  it("each group stands under its own update, with the team's choice to build it, never that it is built, and how many it thanks; one already linked says Thanked and has no button", async () => {
    const page = await open();
    expect(page.row("Fees by UPI", "A receipt for each payment")).toContain("Chosen to build for every school · Thanks 2 people at this school");
    expect(page.row("Rahat asks before", "Ask before anything is deleted")).toContain("Chosen to build for this school · Thanks 1 person at this school");
    expect(page.row("Rahat asks before", "Bring back what was deleted")).toContain(T.thanked);
    expect(page.row("Fees by UPI", "Ask before anything is deleted")).toBeNull();
    expect(page.buttons("Fees by UPI")).toEqual(["Thank senders: A receipt for each payment"]);
    expect(page.buttons("Rahat asks before")).toEqual(["Thank senders: Ask before anything is deleted"]);
    page.close();
  });

  it("Thank senders links that group to the update it stands under, and then says they were thanked", async () => {
    thank.mockResolvedValue({ ok: true, value: undefined });
    const page = await open();
    await page.press("Rahat asks before", "Ask before anything is deleted");
    expect(thank.mock.calls).toEqual([[{ updateId: DELETES, groupId: ASK }]]);
    expect(page.row("Rahat asks before", "Ask before anything is deleted")).toContain(T.done);
    page.close();
  });

  it("a refused press says why beside the button, never that anyone was thanked", async () => {
    thank.mockResolvedValue({ ok: false, error: T.refusals.group });
    const page = await open();
    await page.press("Fees by UPI", "A receipt for each payment");
    const row = page.row("Fees by UPI", "A receipt for each payment");
    expect(row).toContain(T.refusals.group);
    expect(row).not.toContain(T.done);
    page.close();
  });

  it("someone off the team, or without the authenticator app's code, is shown nothing and nothing is read", async () => {
    for (const who of [{ on: false }, { code: false }]) {
      Object.assign(team, { on: true, code: true }, who);
      const page = await open();
      expect(page.text()).toBe("");
      expect(page.supabase.calls).toEqual([]);
      page.close();
    }
  });
});
