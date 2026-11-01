import { describe, expect, it } from "vitest";
import type { DiaryRow } from "@/components/memory/my-memory";
import { parentMemory } from "./memory-view";

/** My memory on the parent side: the parent's own diary at a school, in the lists the page shows. */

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
    expect(m.notes.map((n) => [n.view.entryId, n.heading, n.childId])).toEqual([
      ["riya", "Riya Sharma", "s1"],
      ["trip", "Not about a child", null],
      ["gone", "A child no longer linked to you", null],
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
