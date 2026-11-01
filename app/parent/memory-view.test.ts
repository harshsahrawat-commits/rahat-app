import { describe, expect, it } from "vitest";
import type { DiaryRow } from "@/components/memory/my-memory";
import { parentCardHeading, parentCardNotes, parentCards, parentMemory } from "./memory-view";

/** My memory on the parent side: the parent's own diary at a school, in the cards and lists the page shows. */

const row = (extra: Partial<DiaryRow> = {}): DiaryRow => ({
  entry_id: "e1",
  kind: "note",
  body: "Ask about the Agra trip money.",
  about_on: "2026-10-28",
  until_on: null,
  due_on: null,
  done_at: null,
  noted_at: "2026-10-28T06:00:00Z",
  corrected: false,
  student_id: null,
  child_name: null,
  child_masked: false,
  section_id: null,
  section: null,
  application_id: null,
  staff_id: null,
  colleague: null,
  ...extra,
});

describe("parentMemory", () => {
  it("names the child each note is about, or says it is about none, or a child no longer linked", () => {
    const m = parentMemory([
      row({ entry_id: "riya", student_id: "s1", child_name: "Riya Sharma" }),
      row({ entry_id: "trip" }),
      row({ entry_id: "gone", child_masked: true }),
    ]);
    expect(m.notes.map((n) => [n.view.entryId, n.heading, n.childId, n.card])).toEqual([
      ["riya", "Riya Sharma", "s1", "child:s1"],
      ["trip", "Not about a child", null, "none"],
      ["gone", "A child no longer linked to you", null, "masked"],
    ]);
    expect(m.notes[0]!.view.meta).toBe("Noted Wednesday, 28 October 2026.");
  });

  it("keeps preferences apart from notes, and what is no longer true aside in each", () => {
    const m = parentMemory([
      row({ entry_id: "n1" }),
      row({ entry_id: "n2", until_on: "2026-10-30" }),
      row({ entry_id: "p1", kind: "preference", body: "Calls after 6 pm." }),
      row({ entry_id: "p2", kind: "preference", until_on: "2026-10-30" }),
    ]);
    expect(m.notes.map((n) => n.view.entryId)).toEqual(["n1"]);
    expect(m.notesClosed.map((n) => n.view.entryId)).toEqual(["n2"]);
    expect(m.preferences.map((n) => n.view.entryId)).toEqual(["p1"]);
    expect(m.preferencesClosed.map((n) => n.view.entryId)).toEqual(["p2"]);
  });
});

describe("parentCards", () => {
  const children = [
    { id: "s1", fullName: "Riya Sharma", classLabel: "4-A" },
    { id: "s2", fullName: "Kabir Sharma", classLabel: null },
  ];
  const m = parentMemory([
    row({ entry_id: "r1", student_id: "s1", child_name: "Riya Sharma", body: "New shoes for sports day." }),
    row({ entry_id: "r2", student_id: "s1", child_name: "Riya Sharma", noted_at: "2026-10-20T06:00:00Z", about_on: "2026-10-20" }),
    row({ entry_id: "r3", student_id: "s1", child_name: "Riya Sharma", noted_at: "2026-10-10T06:00:00Z", about_on: "2026-10-10" }),
    row({ entry_id: "r4", student_id: "s1", child_name: "Riya Sharma", until_on: "2026-10-30" }),
    row({ entry_id: "trip" }),
    row({ entry_id: "p1", kind: "preference", body: "Calls after 6 pm." }),
  ]);

  it("gives every child at the school a card, even with nothing noted, then what is about no child and What I prefer", () => {
    const cards = parentCards(m, children);
    expect(cards.map((c) => [c.key, c.heading, c.sub, c.entries.length])).toEqual([
      ["child:s1", "Riya Sharma", "4-A, 3 notes", 2],
      ["child:s2", "Kabir Sharma", "", 0],
      ["none", "Not about a child", "1 note", 1],
      ["ways", "What I prefer", "", 1],
    ]);
    expect(cards[0]!.entries[0]).toEqual({ entryId: "r1", body: "New shoes for sports day.", tag: "Noted Wednesday, 28 October 2026.", closed: false });
    // A card opens in place, so its link carries no address; a card with nothing has no link.
    expect(cards.map((c) => c.link)).toEqual([
      { text: "See all 3", href: null },
      null,
      { text: "See it", href: null },
      { text: "See it, or add one", href: null },
    ]);
    expect(cards[1]!.empty).toBe("Nothing noted yet.");
  });

  it("keeps a card whose notes are all no longer true, with its link to them", () => {
    const closedOnly = parentMemory([
      row({ entry_id: "k1", student_id: "s2", child_name: "Kabir Sharma", until_on: "2026-10-30" }),
      row({ entry_id: "k2", student_id: "s2", child_name: "Kabir Sharma", until_on: "2026-10-29" }),
      row({ entry_id: "old", until_on: "2026-10-30" }),
      row({ entry_id: "gone", child_masked: true, until_on: "2026-10-30" }),
      row({ entry_id: "left", student_id: "s9", child_name: "Meera Sharma", until_on: "2026-10-30" }),
    ]);
    const cards = parentCards(closedOnly, children);
    expect(cards.map((c) => [c.key, c.heading, c.sub, c.entries.length, c.link?.text ?? null, c.empty])).toEqual([
      ["child:s1", "Riya Sharma", "4-A", 0, null, "Nothing noted yet."],
      ["child:s2", "Kabir Sharma", "", 0, "See the 2 notes that are no longer true", "Nothing here is still true."],
      ["child:s9", "Meera Sharma", "", 0, "See the 1 note that is no longer true", "Nothing here is still true."],
      ["masked", "Children no longer linked to you", "", 0, "See the 1 note that is no longer true", "Nothing here is still true."],
      ["none", "Not about a child", "", 0, "See the 1 note that is no longer true", "Nothing here is still true."],
      ["ways", "What I prefer", "", 0, "Add one", "Nothing here yet."],
    ]);
    expect(parentCardNotes(closedOnly, "child:s2").closed.map((n) => n.view.entryId)).toEqual(["k1", "k2"]);
    expect(parentCardHeading("child:s9", closedOnly, children)).toBe("Meera Sharma");
  });

  it("opens one card's whole list, with what is no longer true apart", () => {
    const list = parentCardNotes(m, "child:s1");
    expect(list.notes.map((n) => n.view.entryId)).toEqual(["r1", "r2", "r3"]);
    expect(list.closed.map((n) => n.view.entryId)).toEqual(["r4"]);
    expect(parentCardNotes(m, "ways").notes.map((n) => n.view.entryId)).toEqual(["p1"]);
    expect(parentCardHeading("child:s2", m, children)).toBe("Kabir Sharma");
    expect(parentCardHeading("child:gone", m, children)).toBeNull();
  });
});
