import { describe, expect, it } from "vitest";
import { staffUpdateItems, updateKey } from "./rahat-update-items";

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

  it("an update stays 30 days: released on 24 November it is gone on 24 December, but one from 25 November stays", () => {
    const items = staffUpdateItems(
      "dev-school",
      [update("old", "Older", "2026-11-24T05:30:00Z"), update("kept", "Kept", "2026-11-25T05:30:00Z")],
      "2026-12-24",
    );
    expect(items.map((i) => i.key)).toEqual([updateKey("kept")]);
  });
});
