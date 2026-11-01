import { describe, expect, it } from "vitest";
import type { NewNoteAbout } from "@/lib/memory/new-notes";
import { NOTE_ITEM_COPY, noteItem, noteItemKey } from "./note-item";

function note(over: Partial<NewNoteAbout> = {}): NewNoteAbout {
  return {
    chainId: "c1",
    studentId: "priya",
    writerName: "Ritu Sharma",
    notedAt: "2026-11-09T05:00:00Z",
    childName: "Priya Singh",
    sectionLabel: "4-A",
    yourClass: false,
    ...over,
  };
}

describe("a colleague's new note in For your information", () => {
  it("says who added a note about whom, as the owner agreed it", () => {
    expect(noteItem("dev-school", note()).what).toBe("Ritu Sharma added a note about Priya Singh");
  });

  it("opens the notes on the child's page", () => {
    const item = noteItem("dev-school", note());
    expect(item.href).toBe("/dev-school/students/priya#notes");
    expect(item.action).toBe(NOTE_ITEM_COPY.action);
  });

  it("says it is on the record, and the child's Section; and Your class to their Class teacher", () => {
    expect(noteItem("dev-school", note()).detail).toBe("For the record · 4-A");
    expect(noteItem("dev-school", note({ yourClass: true })).detail).toBe("For the record · Your class · 4-A");
    expect(noteItem("dev-school", note({ sectionLabel: "" })).detail).toBe("For the record");
  });

  it("arrives when the note was first written, and keeps the note's own key through a correction", () => {
    const item = noteItem("dev-school", note());
    expect(item.arrivedAt).toBe("2026-11-09T05:00:00Z");
    expect(item.key).toBe(noteItemKey("c1"));
    expect(item.key).toBe("record-note:c1");
  });
});
