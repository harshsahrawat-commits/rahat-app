// Give houses keeps to the Section it opened on. Opened from "Clubs, houses
// and teams" its address names none, and the page then chooses the first
// Section with a child who has no house. An open page is read again by itself
// (when a reminder falls due, components/app/ReminderBar.tsx), and would
// choose again: what the admin had chosen and not saved went with it. So it
// sends the admin on to the address of the Section it chose. This calls the
// page as Next.js would, with its reads answered here.

import { isValidElement, type ReactElement } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import MoveOn from "@/components/app/MoveOn";

const read = vi.hoisted(() => vi.fn());
vi.mock("./read", () => ({ readHousesPage: read }));
vi.mock("./HousesManager", () => ({ default: () => null }));
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => ({}) }));
vi.mock("../../guard", () => ({ isAdminOf: async () => true, requireAdminSchool: async () => ({ id: "school-1", slug: "sunrise" }) }));
vi.mock("../../school-words", async () => ({ schoolWords: async () => ({ terms: (await import("@/lib/terms")).DEFAULT_TERMS }) }));

import GiveHousesPage from "./page";

const SECTION = { className: "Class VIII", children: 30 };
const eightB = {
  sessionId: "s-27",
  houses: [{ id: "nilgiri", name: "Nilgiri", colour: "blue" }],
  inSchool: { nilgiri: 38 },
  sections: [{ id: "8a", label: "8-A", without: 0, ...SECTION }, { id: "8b", label: "8-B", without: 2, ...SECTION }],
  shown: { id: "8b", label: "8-B", children: [] },
};

/** Where the page sends the admin, or null when it shows itself. */
async function sentTo(asked: { section?: string | string[]; saved?: string }): Promise<string | null> {
  const drawn = await GiveHousesPage({ params: Promise.resolve({ school: "sunrise" }), searchParams: Promise.resolve(asked) });
  return isValidElement(drawn) && drawn.type === MoveOn ? (drawn as ReactElement<{ href: string }>).props.href : null;
}

beforeEach(() => read.mockReset().mockResolvedValue(eightB));

describe("Give houses keeps to the Section it opened on, so the admin's choices not saved yet stay", () => {
  it("opened with no Section, it sends Anita (admin) on to 8-B, the one it chose, and there it shows itself", async () => {
    expect(await sentTo({})).toBe("/sunrise/admin/clubs/houses?section=8b");
    expect(await sentTo({ section: "8b" })).toBeNull();
    expect(await sentTo({ section: "8b", saved: "2" })).toBeNull();
  });

  it("asked for a Section that isn't one of this session's, or for two at once, it sends her on the same way", async () => {
    expect(await sentTo({ section: "last-year-7a" })).toBe("/sunrise/admin/clubs/houses?section=8b");
    expect(await sentTo({ section: ["8a", "8b"] })).toBe("/sunrise/admin/clubs/houses?section=8b");
  });

  it("with no house, no session or no Section yet it stays and says what comes first", async () => {
    read.mockResolvedValue({ ...eightB, houses: [], shown: null });
    expect(await sentTo({})).toBeNull();
    read.mockResolvedValue({ ...eightB, sessionId: null, sections: [], shown: null });
    expect(await sentTo({})).toBeNull();
    read.mockResolvedValue({ ...eightB, sections: [], shown: null });
    expect(await sentTo({})).toBeNull();
  });
});
