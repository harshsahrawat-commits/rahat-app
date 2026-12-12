import { describe, expect, it } from "vitest";
import {
  cardHeading,
  comingUp,
  filterHref,
  filterItems,
  memoryCards,
  memoryItems,
  withoutOpenRahatPromises,
  memoryMode,
  PAGE_SIZE,
  preferences,
  readFilter,
  searchItems,
  searchPool,
  type DiaryRow,
  type OwnRecordRow,
} from "./my-memory";

/** My memory: what a member of staff wrote, in the cards and lists the page shows, and its filter. */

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
        diary({ entry_id: "cable", noted_at: "2026-10-09T06:00:00Z", about_on: "2026-10-09" }),
        diary({ entry_id: "calls", kind: "preference", noted_at: "2026-10-31T06:00:00Z" }),
      ],
      [record()],
      "Section",
    );
    expect(items.map((i) => [i.view.entryId, i.heading, i.readers, i.card])).toEqual([
      ["slips", "Section 8-B", "Only you", "section:8b"],
      ["r1", "Priya Singh", "On the record: read by the staff who teach Priya", "child:priya"],
      ["aarav", "Aarav Gupta", "Only you", "child:aarav"],
      ["cable", "Not about a child", "Only you", "none"],
    ]);
    // The person's own note on record goes without their name.
    expect(items[1]!.view.meta).toBe("Noted Thursday, 29 October 2026.");
    // A card's short line says who reads it and when it was noted, or by when a promise is due.
    expect(items.map((i) => i.tag)).toEqual([
      "Only you, promise, by Friday, 6 November 2026.",
      "On the record, noted Thursday, 29 October 2026.",
      "Only you, noted Wednesday, 28 October 2026.",
      "Only you, noted Friday, 9 October 2026.",
    ]);
  });

  it("keeps a promise Rahat picked up off the child's card while it shows under Promises, so one sentence never shows twice (#488)", () => {
    const rows = [
      diary({ entry_id: "note", student_id: "aarav", child_name: "Aarav Gupta", body: "I'll ring Aarav's mother tomorrow about the picnic." }),
      diary({ entry_id: "open", kind: "commitment", student_id: "aarav", child_name: "Aarav Gupta", due_on: "2026-11-06", body: "I'll ring Aarav's mother tomorrow about the picnic." }),
      diary({ entry_id: "done", kind: "commitment", student_id: "aarav", child_name: "Aarav Gupta", due_on: "2026-11-01", done_at: "2026-11-01T06:00:00Z", body: "Send the slips." }),
      diary({ entry_id: "mine", kind: "commitment", student_id: "aarav", child_name: "Aarav Gupta", due_on: "2026-11-07", body: "Call the bus driver." }),
    ];
    const items = memoryItems(rows, [], "Section");
    const open = comingUp(rows, "2026-11-02", new Set(["open", "done"]));
    // Only the open promise Rahat picked up leaves the cards; a done one and the person's own stay.
    expect(withoutOpenRahatPromises(items, open).map((i) => i.view.entryId).sort()).toEqual(["done", "mine", "note"]);
    // Nothing is lost to a search, which reads every item.
    expect(items.map((i) => i.view.entryId).sort()).toEqual(["done", "mine", "note", "open"]);
  });

  it("names what it cannot show: a child the person no longer teaches, an application, a colleague", () => {
    const items = memoryItems(
      [
        diary({ entry_id: "gone", child_masked: true, noted_at: "2026-10-03T06:00:00Z", about_on: "2026-10-03" }),
        diary({ entry_id: "app", application_id: "a1", noted_at: "2026-10-02T06:00:00Z" }),
        diary({ entry_id: "col", staff_id: "s1", colleague: "Arjun Mehta", noted_at: "2026-10-01T06:00:00Z" }),
      ],
      [record({ id: "r-app", student_id: null, child_name: null, application_id: "a1", noted_at: "2026-10-04T06:00:00Z" })],
      "Division",
    );
    expect(items.map((i) => [i.heading, i.readers, i.childId, i.card])).toEqual([
      ["An admission application", "On the record: read by everyone who handles admissions", null, "application"],
      ["A child you no longer teach", "Only you", null, "masked"],
      ["An admission application", "Only you", null, "application"],
      ["About Arjun Mehta", "Only you", null, "colleague:s1"],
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

  it("reads what the address carries, and falls back to every card", () => {
    expect(readFilter({})).toEqual({ words: "", about: "", closed: false, shown: PAGE_SIZE });
    expect(readFilter({ q: "  slips ", about: "child:aarav", closed: "1", shown: "40" })).toEqual({
      words: "slips",
      about: "child:aarav",
      closed: true,
      shown: 40,
    });
    expect(readFilter({ shown: "-3" })).toMatchObject({ shown: PAGE_SIZE });
    expect(memoryMode(readFilter({}))).toBe("cards");
    expect(memoryMode(readFilter({ about: "none" }))).toBe("card");
    expect(memoryMode(readFilter({ q: "slips", about: "none" }))).toBe("search");
  });

  it("keeps what is still true unless asked, by card and by every word", () => {
    const ids = (f: Partial<ReturnType<typeof readFilter>>) => filterItems(items, { ...readFilter({}), ...f }).map((i) => i.view.entryId);
    expect(ids({})).toEqual(["r1", "aarav", "slips"]);
    expect(ids({ closed: true })).toContain("old");
    expect(ids({ about: "child:aarav" })).toEqual(["aarav"]);
    expect(ids({ about: "none" })).toEqual(["slips"]);
    expect(ids({ words: "SLOWLY reads" })).toEqual(["aarav"]);
    // The words find the child's name too.
    expect(ids({ words: "priya" })).toEqual(["r1"]);
  });

  it("looks for the words in the preferences too, named as how the person likes to work", () => {
    const ways = preferences(
      [
        diary({ entry_id: "calls", kind: "preference", body: "No calls before 9 am.", noted_at: "2026-10-31T06:00:00Z" }),
        diary({ entry_id: "lunch", kind: "preference", body: "No calls at lunch.", until_on: "2026-10-30" }),
      ],
      "Section",
    );
    const pool = searchPool(items, ways);
    const found = (f: Partial<ReturnType<typeof readFilter>>) =>
      filterItems(pool, { ...readFilter({}), ...f }).map((i) => [i.view.entryId, i.heading]);
    expect(found({ words: "calls" })).toEqual([["calls", "How I like to work"]]);
    expect(found({ words: "calls", closed: true })).toEqual([
      ["calls", "How I like to work"],
      ["lunch", "How I like to work"],
    ]);
    // The cards keep the preferences on their own card: the items hold none.
    expect(filterItems(items, { ...readFilter({}), words: "calls" })).toEqual([]);
  });

  it("writes the address back, leaving out what is as it starts", () => {
    expect(filterHref("/dev-school/memory", readFilter({}))).toBe("/dev-school/memory");
    expect(filterHref("/dev-school/memory", { ...readFilter({ q: "PTM slips", closed: "1" }), shown: 40 })).toBe(
      "/dev-school/memory?q=PTM+slips&closed=1&shown=40",
    );
  });
});

describe("the cards", () => {
  const at = { slug: "dev-school", base: "/dev-school/memory", closed: false, places: new Map([["priya", "8-B"]]) };
  const items = memoryItems(
    [
      diary({ entry_id: "p2", student_id: "priya", child_name: "Priya Singh", body: "New glasses in November.", noted_at: "2026-10-20T06:00:00Z", about_on: "2026-10-20" }),
      diary({ entry_id: "p3", student_id: "priya", child_name: "Priya Singh", body: "Likes the library period.", noted_at: "2026-10-10T06:00:00Z", about_on: "2026-10-10" }),
      diary({ entry_id: "kabir", student_id: "kabir", child_name: "Kabir Khan", body: "Reads slowly aloud.", noted_at: "2026-10-12T06:00:00Z", about_on: "2026-10-12" }),
      diary({ entry_id: "test", section_id: "8b", section: "8-B", body: "Move the spelling test.", noted_at: "2026-10-28T06:00:00Z", about_on: "2026-10-28" }),
      diary({ entry_id: "cable", body: "The projector needs the grey cable.", noted_at: "2026-10-09T06:00:00Z", about_on: "2026-10-09" }),
      diary({ entry_id: "gone", child_masked: true, noted_at: "2026-10-01T06:00:00Z", about_on: "2026-10-01" }),
    ],
    [record({ noted_at: "2026-10-29T06:00:00Z" })],
    "Section",
  );
  const ways = preferences([diary({ entry_id: "w1", kind: "preference", body: "Calls after 6 pm." })], "Section").current;

  it("puts each child first, newest first, then the Sections, the children no longer taught, what is about no child, and how the person likes to work", () => {
    const cards = memoryCards(items, ways, at);
    expect(cards.map((c) => [c.heading, c.sub])).toEqual([
      ["Priya Singh", "8-B, 3 notes"],
      ["Kabir Khan", "1 note"],
      ["Section 8-B", "1 note"],
      ["Children you no longer teach", "1 note"],
      ["Not about a child", "1 note"],
      ["How I like to work", ""],
    ]);
  });

  it("shows a card's two newest entries, and leads a child's card to the child's page and any other to its whole list here", () => {
    const [priya, kabir, section, , none, how] = memoryCards(items, ways, at);
    expect(priya!.entries.map((e) => [e.entryId, e.tag])).toEqual([
      ["r1", "On the record, noted Thursday, 29 October 2026."],
      ["p2", "Only you, noted Tuesday, 20 October 2026."],
    ]);
    expect(priya!.link).toEqual({ text: "See all 3 on Priya's page", href: "/dev-school/students/priya#notes" });
    expect(kabir!.link).toEqual({ text: "Kabir's page", href: "/dev-school/students/kabir#notes" });
    expect(section!.link).toEqual({ text: "See it", href: "/dev-school/memory?about=section%3A8b#your-notes" });
    expect(none!.link!.href).toBe("/dev-school/memory?about=none#your-notes");
    expect(how!.entries.map((e) => [e.body, e.tag])).toEqual([["Calls after 6 pm.", ""]]);
    expect(how!.link).toEqual({ text: "See it, or add one", href: "/dev-school/memory?about=ways#your-notes" });
    // Asked to show what is no longer true, a card's list keeps asking.
    expect(memoryCards(items, [], { ...at, closed: true }).at(-1)!.link).toEqual({ text: "Add one", href: "/dev-school/memory?about=ways&closed=1#your-notes" });
  });

  it("names the card whose whole list shows, and nothing for a card the person holds nothing on", () => {
    expect(cardHeading("child:priya", items.find((i) => i.card === "child:priya"))).toBe("Priya Singh");
    expect(cardHeading("masked", items.find((i) => i.card === "masked"))).toBe("Children you no longer teach");
    expect(cardHeading("ways", undefined)).toBe("How I like to work");
    expect(cardHeading("section:gone", undefined)).toBeNull();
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

  it("marks the promises Rahat picked up from the person's notes, and only those", () => {
    const list = comingUp(
      [
        diary({ entry_id: "rahats", kind: "commitment", body: "I'll call Mrs Gupta on Friday.", due_on: "2026-11-06" }),
        diary({ entry_id: "own", kind: "commitment", body: "Send the PTM slips", due_on: "2026-11-07" }),
      ],
      "2026-11-01",
      new Set(["rahats"]),
    );
    expect(list.map((p) => [p.entryId, p.byRahat])).toEqual([
      ["rahats", true],
      ["own", false],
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

describe("searchItems (the memory plan, pull request 8)", () => {
  const items = memoryItems(
    [
      diary({ entry_id: "calls", body: "Mother asks for calls after 6 pm.", noted_at: "2026-10-28T06:00:00Z" }),
      diary({ entry_id: "phonics", body: "Kabir mixes up b and d; try phonics cards.", student_id: "kabir", child_name: "Kabir Rao", noted_at: "2026-10-20T06:00:00Z" }),
      diary({ entry_id: "reading", body: "Kabir's reading log is missing again.", student_id: "kabir", child_name: "Kabir Rao", noted_at: "2026-10-25T06:00:00Z" }),
      diary({ entry_id: "old", body: "Reading corner books to return.", until_on: "2026-10-30", noted_at: "2026-10-30T06:00:00Z" }),
    ],
    [],
    "Section",
  );
  const asked = (words: string, extra: Partial<ReturnType<typeof readFilter>> = {}) => ({ ...readFilter({ q: words }), ...extra });

  it("puts what stands clear by meaning first, then the other entries holding the words, and leaves out the rest", () => {
    // Supermemory scores every entry a little alike (the probe of 1 November 2026).
    const { items: kept, way } = searchItems(items, asked("reading"), [
      { entryId: "phonics", similarity: 0.68 },
      { entryId: "calls", similarity: 0.56 },
      { entryId: "reading", similarity: 0.55 },
    ]);
    expect(way).toBe("meaning");
    expect(kept.map((i) => i.view.entryId)).toEqual(["phonics", "reading"]);
  });

  it("keeps a close group above the first clear drop, the closest first", () => {
    const { items: kept } = searchItems(items, asked("letters"), [
      { entryId: "reading", similarity: 0.66 },
      { entryId: "phonics", similarity: 0.7 },
      { entryId: "calls", similarity: 0.58 },
    ]);
    expect(kept.map((i) => i.view.entryId)).toEqual(["phonics", "reading"]);
  });

  it("finds nothing by meaning when no entry stands clear of the others", () => {
    const { items: kept, way } = searchItems(items, asked("bus"), [
      { entryId: "calls", similarity: 0.55 },
      { entryId: "phonics", similarity: 0.54 },
      { entryId: "reading", similarity: 0.53 },
    ]);
    expect(way).toBe("meaning");
    expect(kept).toEqual([]);
  });

  it("drops what Supermemory found that is not the person's own before looking for the drop, and keeps the rest of the filter", () => {
    const { items: kept } = searchItems(items, asked("reading", { about: "child:kabir" }), [
      { entryId: "someone-elses", similarity: 0.99 },
      { entryId: "calls", similarity: 0.9 },
      { entryId: "old", similarity: 0.9 },
      { entryId: "phonics", similarity: 0.66 },
      { entryId: "reading", similarity: 0.6 },
    ]);
    // "calls" is about no child, and "old" is no longer true: the filter leaves both out.
    expect(kept.map((i) => i.view.entryId)).toEqual(["phonics", "reading"]);
  });

  it("matches the words in the person's own entries when Supermemory cannot answer", () => {
    const { items: kept, way } = searchItems(items, asked("reading"), null);
    expect(way).toBe("words");
    expect(kept.map((i) => i.view.entryId)).toEqual(["reading"]);
  });

  it("is the plain filter when there are no words", () => {
    const { items: kept, way } = searchItems(items, readFilter({}), [{ entryId: "phonics", similarity: 0.9 }]);
    expect(way).toBe("words");
    expect(kept.map((i) => i.view.entryId)).toEqual(["calls", "reading", "phonics"]);
  });
});
