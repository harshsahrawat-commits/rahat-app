// Choose children keeps to the Section it opened on, as Give houses does
// (app/[school]/admin/clubs/houses/page.test.ts): opened from the club's own
// page its address names none, and a page read again by itself
// (components/app/ReminderBar.tsx) would choose again and lose the ticks not
// saved yet. This calls the page as Next.js would, with its reads answered
// here.

import { isValidElement, type ReactElement } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import MoveOn from "@/components/app/MoveOn";

const CHESS = "3f0c6b1e-6a53-4c7a-9f0e-0d6b8a1c2e4f";
const { read, group } = vi.hoisted(() => ({ read: vi.fn(), group: vi.fn() }));
vi.mock("./read", () => ({ readChooseChildren: read }));
vi.mock("../read", () => ({ readGroup: group }));
vi.mock("./ChildrenManager", () => ({ default: () => null }));
vi.mock("@/lib/school/staff-actor", () => ({ staffForPage: async () => ({ schoolId: "school-1", role: "teacher" }) }));
vi.mock("../../../admin/school-words", async () => ({ schoolWords: async () => ({ terms: (await import("@/lib/terms")).DEFAULT_TERMS }) }));

import ChooseChildrenPage from "./page";

const eightB = {
  sessionId: "s-27",
  sections: [{ id: "8a", label: "8-A", inIt: 0 }, { id: "8b", label: "8-B", inIt: 1 }],
  shown: { id: "8b", label: "8-B", children: [] },
};

/** Where the page sends the person, or null when it shows itself. */
async function sentTo(asked: { section?: string | string[]; saved?: string }): Promise<string | null> {
  const drawn = await ChooseChildrenPage({ params: Promise.resolve({ school: "sunrise", studentGroupId: CHESS }), searchParams: Promise.resolve(asked) });
  return isValidElement(drawn) && drawn.type === MoveOn ? (drawn as ReactElement<{ href: string }>).props.href : null;
}

beforeEach(() => {
  read.mockReset().mockResolvedValue(eightB);
  group.mockReset().mockResolvedValue({ id: CHESS, name: "Chess Club", kind: "club", mayChange: true });
});

describe("Choose children keeps to the Section it opened on, so the ticks not saved yet stay", () => {
  it("opened with no Section, it sends Sunita (teacher; in charge of the Chess Club) on to 8-B, the one it chose, and there it shows itself", async () => {
    expect(await sentTo({})).toBe(`/sunrise/clubs/${CHESS}/children?section=8b`);
    expect(await sentTo({ section: "8b" })).toBeNull();
    expect(await sentTo({ section: "8b", saved: "2" })).toBeNull();
  });

  it("asked for a Section that isn't one of this session's, or for two at once, it sends her on the same way", async () => {
    expect(await sentTo({ section: "last-year-7a" })).toBe(`/sunrise/clubs/${CHESS}/children?section=8b`);
    expect(await sentTo({ section: ["8a", "8b"] })).toBe(`/sunrise/clubs/${CHESS}/children?section=8b`);
  });

  it("with no session or no Section yet it stays and says what comes first", async () => {
    read.mockResolvedValue({ sessionId: null, sections: [], shown: null });
    expect(await sentTo({})).toBeNull();
    read.mockResolvedValue({ sessionId: "s-27", sections: [], shown: null });
    expect(await sentTo({})).toBeNull();
  });

  it("someone who may not change who is in it goes to the club's own page instead, and nothing is read", async () => {
    group.mockResolvedValue({ id: CHESS, name: "Chess Club", kind: "club", mayChange: false });
    expect(await sentTo({ section: "8b" })).toBe(`/sunrise/clubs/${CHESS}`);
    expect(read).not.toHaveBeenCalled();
  });

  it("a house goes to its own page too, for Anita (admin) and for its House mistress, who may both change it: a child's house is given on Give houses alone", async () => {
    group.mockResolvedValue({ id: CHESS, name: "Udaigiri", kind: "house", mayChange: true });
    expect(await sentTo({})).toBe(`/sunrise/clubs/${CHESS}`);
    expect(await sentTo({ section: "8b" })).toBe(`/sunrise/clubs/${CHESS}`);
    expect(read).not.toHaveBeenCalled();
  });
});
