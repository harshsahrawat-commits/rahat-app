import { describe, expect, it } from "vitest";
import {
  childChoices,
  comingUp,
  filterHref,
  filterItems,
  memoryItems,
  PAGE_SIZE,
  preferences,
  readFilter,
  type DiaryRow,
  type OwnRecordRow,
} from "./my-memory";

/** My memory: what a member of staff wrote, in the lists the page shows, and its filter. */

const diary = (extra: Partial<DiaryRow> = {}): DiaryRow => ({
  entry_id: "d1",
  kind: "note",
  body: "Mother asks for calls after 6 pm.",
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

const record = (extra: Partial<OwnRecordRow> = {}): OwnRecordRow => ({
  id: "r1",
  student_id: "priya",
  application_id: null,
  body: "Must sit in front: weak eyesight, parents told.",
  about_on: "2026-10-29",
  until_on: null,
  noted_at: "2026-10-29T06:00:00Z",
  corrected: false,
  child_name: "Priya Singh",
  ...extra,
});

describe("memoryItems", () => {
  it("lists notes, promises and notes on record newest first, each with what it is about and who reads it", () => {
    const items = memoryItems(
      [
        diary({ entry_id: "aarav", student_id: "aarav", child_name: "Aarav Gupta", noted_at: "2026-10-28T06:00:00Z" }),
        diary({ entry_id: "slips", kind: "commitment", due_on: "2026-11-06", section_id: "8b", section: "8-B", noted_at: "2026-10-30T06:00:00Z" }),
        diary({ entry_id: "cable", noted_at: "2026-10-09T06:00:00Z" }),
        diary({ entry_id: "calls", kind: "preference", noted_at: "2026-10-31T06:00:00Z" }),
      ],
      [record()],
      "Section",
    );
    expect(items.map((i) => [i.view.entryId, i.heading, i.readers, i.group])).toEqual([
      ["slips", "Section 8-B", "Only you", "promises"],
      ["r1", "Priya Singh", "On the record: read by the staff who teach Priya", "record"],
      ["aarav", "Aarav Gupta", "Only you", "notes"],
      ["cable", "Not about a child", "Only you", "notes"],
    ]);
    // The person's own note on record goes without their name.
    expect(items[1]!.view.meta).toBe("Noted Thursday, 29 October 2026.");
  });

  it("names what it cannot show: a child the person no longer teaches, an application, a colleague", () => {
    const items = memoryItems(
      [
        diary({ entry_id: "gone", child_masked: true, noted_at: "2026-10-03T06:00:00Z" }),
        diary({ entry_id: "app", application_id: "a1", noted_at: "2026-10-02T06:00:00Z" }),
        diary({ entry_id: "col", staff_id: "s1", colleague: "Arjun Mehta", noted_at: "2026-10-01T06:00:00Z" }),
      ],
      [record({ id: "r-app", student_id: null, child_name: null, application_id: "a1", noted_at: "2026-10-04T06:00:00Z" })],
      "Division",
    );
    expect(items.map((i) => [i.heading, i.readers, i.childId])).toEqual([
      ["An admission application", "On the record: read by everyone who handles admissions", null],
      ["A child you no longer teach", "Only you", null],
      ["An admission application", "Only you", null],
      ["About Arjun Mehta", "Only you", null],
    ]);
  });
});

describe("the filter", () => {
  const items = memoryItems(
    [
      diary({ entry_id: "aarav", student_id: "aarav", child_name: "Aarav Gupta", body: "Reads slowly aloud." }),
      diary({ entry_id: "slips", kind: "commitment", due_on: "2026-11-06", body: "Send the PTM slips." }),
      diary({ entry_id: "old", body: "Sits near the window.", until_on: "2026-10-30" }),
    ],
    [record()],
    "Section",
  );

  it("reads what the address carries, and falls back to everything current", () => {
    expect(readFilter({})).toEqual({ words: "", about: "", kind: "all", closed: false, shown: PAGE_SIZE });
    expect(readFilter({ q: "  slips ", about: "aarav", kind: "promises", closed: "1", shown: "40" })).toEqual({
      words: "slips",
      about: "aarav",
      kind: "promises",
      closed: true,
      shown: 40,
    });
    expect(readFilter({ kind: "everything", shown: "-3" })).toMatchObject({ kind: "all", shown: PAGE_SIZE });
  });

  it("keeps what is still true unless asked, by kind, by child and by every word", () => {
    const ids = (f: Partial<ReturnType<typeof readFilter>>) => filterItems(items, { ...readFilter({}), ...f }).map((i) => i.view.entryId);
    expect(ids({})).toEqual(["r1", "aarav", "slips"]);
    expect(ids({ closed: true })).toContain("old");
    expect(ids({ kind: "promises" })).toEqual(["slips"]);
    expect(ids({ kind: "record" })).toEqual(["r1"]);
    expect(ids({ about: "aarav" })).toEqual(["aarav"]);
    expect(ids({ about: "none" })).toEqual(["slips"]);
    expect(ids({ words: "SLOWLY reads" })).toEqual(["aarav"]);
    // The words find the child's name too.
    expect(ids({ words: "priya" })).toEqual(["r1"]);
  });

  it("writes the address back, leaving out what is as it starts", () => {
    expect(filterHref("/dev-school/memory", readFilter({}))).toBe("/dev-school/memory");
    expect(filterHref("/dev-school/memory", { ...readFilter({ q: "PTM slips", kind: "promises" }), shown: 40 })).toBe(
      "/dev-school/memory?q=PTM+slips&kind=promises&shown=40",
    );
  });

  it("offers the children the person wrote about, by name", () => {
    expect(childChoices(items)).toEqual([
      { id: "aarav", name: "Aarav Gupta" },
      { id: "priya", name: "Priya Singh" },
    ]);
  });
});

describe("Coming up and How I like to work", () => {
  it("lists the promises still to keep, soonest first, and says when one is past its day", () => {
    const list = comingUp(
      [
        diary({ entry_id: "later", kind: "commitment", body: "Call Mrs Gupta", due_on: "2026-11-10" }),
        diary({ entry_id: "soon", kind: "commitment", body: "Send the PTM slips", due_on: "2026-11-06" }),
        diary({ entry_id: "late", kind: "commitment", body: "Return the register", due_on: "2026-10-30" }),
        diary({ entry_id: "done", kind: "commitment", due_on: "2026-11-02", done_at: "2026-11-01T05:00:00Z" }),
        diary({ entry_id: "untrue", kind: "commitment", due_on: "2026-11-03", until_on: "2026-11-01" }),
        diary({ entry_id: "note" }),
      ],
      "2026-11-01",
    );
    expect(list.map((p) => [p.entryId, p.when, p.overdue])).toEqual([
      ["late", "Was due Friday, 30 October 2026", true],
      ["soon", "By Friday, 6 November 2026", false],
      ["later", "By Tuesday, 10 November 2026", false],
    ]);
  });

  it("keeps the preferences apart from the list, with what is no longer true aside", () => {
    const ways = preferences(
      [diary({ entry_id: "p1", kind: "preference" }), diary({ entry_id: "p2", kind: "preference", until_on: "2026-10-30" }), diary({ entry_id: "n1" })],
      "Section",
    );
    expect(ways.current.map((w) => w.view.entryId)).toEqual(["p1"]);
    expect(ways.closed.map((w) => w.view.entryId)).toEqual(["p2"]);
  });
});
