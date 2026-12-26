import { describe, expect, it } from "vitest";
import { familyUpdateItems, staffUpdateItems, updateKey } from "./rahat-update-items";

// "New updates in Rahat" under For your information (Harsh's answer F-285;
// later lane L-D, a94): each update the Rahat team released for the school
// reaches the member of staff for 30 days, or until they clear it.
describe("New updates in Rahat under a member of staff's For your information", () => {
  const update = (id: string, title: string, releasedAt: string, release = "full") => ({ id, title, words: `${title}.`, release, releasedAt });

  it("Tara (Rahat team) releases an update on 24 December and Tarun (teacher; Class teacher of 4-A) reads it that day, opening the updates page (check 1)", () => {
    const items = staffUpdateItems("dev-school", [update("u1", "Rahat now asks before it deletes anything", "2026-12-24T05:30:00Z")], "2026-12-24");
    expect(items).toEqual([
      {
        key: "rahat-update:u1",
        what: "New in Rahat: Rahat now asks before it deletes anything",
        detail: "New updates in Rahat",
        arrivedAt: "2026-12-24T05:30:00Z",
        href: "/dev-school/updates",
        action: "See updates",
      },
    ]);
  });

  it("a beta says Beta beside it (check 5)", () => {
    const [item] = staffUpdateItems("dev-school", [update("u2", "Voice for marks", "2026-12-24T05:30:00Z", "beta")], "2026-12-24");
    expect(item?.detail).toBe("New updates in Rahat · Beta");
  });

  it("Tarun, whose own feedback asked for the update, reads that on its item, and a beta keeps its Beta (b68)", () => {
    const [full, beta] = staffUpdateItems(
      "dev-school",
      [
        { ...update("u3", "Attendance in every lesson", "2026-12-24T05:30:00Z"), thanked: true },
        { ...update("u4", "Voice for marks", "2026-12-24T05:30:00Z", "beta"), thanked: true },
      ],
      "2026-12-24",
    );
    expect(full?.detail).toBe("New updates in Rahat · Your feedback asked for this");
    expect(beta?.detail).toBe("New updates in Rahat · Beta · Your feedback asked for this");
  });

  it("an update stays 30 days: released on 24 November it is gone on 24 December, but one from 25 November stays", () => {
    const items = staffUpdateItems(
      "dev-school",
      [update("old", "Older", "2026-11-24T05:30:00Z"), update("kept", "Kept", "2026-11-25T05:30:00Z")],
      "2026-12-24",
    );
    expect(items.map((i) => i.key)).toEqual([updateKey("kept")]);
  });
});

// The family side: the same update reaches a parent who has said yes to a
// child still at the school, once for the family however many of their
// children are there, and opens the family's updates page.
describe("New updates in Rahat under a family's For your information", () => {
  const update = (id: string, title: string, releasedAt: string, release = "full") => ({ id, title, words: `${title}.`, release, releasedAt });

  it("Pooja (parent; mother of Aarav in 4-A and Diya in 1-A) reads one item for Dev School's update, on both children's pages, opening her updates page", () => {
    const items = familyUpdateItems(
      [{ schoolId: "dev", studentIds: ["aarav", "diya"], updates: [update("u1", "Fees by UPI", "2026-12-24T05:30:00Z", "beta")] }],
      "2026-12-24",
    );
    expect(items).toEqual([
      {
        key: "rahat-update:u1",
        what: "New in Rahat: Fees by UPI",
        detail: "New updates in Rahat · Beta",
        arrivedAt: "2026-12-24T05:30:00Z",
        href: "/parent/updates",
        action: "See updates",
        studentId: "aarav",
        studentIds: ["aarav", "diya"],
        schoolId: "dev",
      },
    ]);
  });

  it("a family with children at two schools reads each school's own update under that school, and nothing from a school with no child of theirs", () => {
    const items = familyUpdateItems(
      [
        { schoolId: "dev", studentIds: ["aarav"], updates: [update("u1", "Dev's", "2026-12-24T05:30:00Z")] },
        { schoolId: "other", studentIds: ["kabir"], updates: [update("u2", "Other's", "2026-12-23T05:30:00Z")] },
        { schoolId: "none", studentIds: [], updates: [update("u3", "Nobody's", "2026-12-23T05:30:00Z")] },
      ],
      "2026-12-24",
    );
    expect(items.map((i) => [i.key, i.schoolId, i.studentIds])).toEqual([
      ["rahat-update:u1", "dev", ["aarav"]],
      ["rahat-update:u2", "other", ["kabir"]],
    ]);
  });

  it("a family's update stays 30 days too: released on 24 November it is gone on 24 December", () => {
    const items = familyUpdateItems([{ schoolId: "dev", studentIds: ["aarav"], updates: [update("old", "Older", "2026-11-24T05:30:00Z")] }], "2026-12-24");
    expect(items).toEqual([]);
  });
});
