import { describe, expect, it } from "vitest";
import {
  choiceSpeller,
  classCountsBySession,
  MAX_SUBJECTS_AT_ONCE,
  parseSubjectList,
  planCopy,
  planTaughtChanges,
  sessionNotEnded,
  sortNewSubjects,
  summariseClassSubjects,
  todayInIndia,
  type TaughtRow,
} from "./logic";

/**
 * The rules behind the Subjects pages, tested directly: they decide what is
 * added, which session a page shows, and, above all, which rows a save keeps.
 */

function row(id: string, subject: string, taughtTo = "whole_section", choice: string | null = null, klass = "c1"): TaughtRow {
  return { id, class_level_id: klass, subject_id: subject, taught_to: taughtTo, choice_block: choice };
}

describe("parseSubjectList", () => {
  it("reads one subject per line or separated by commas, cleaned as the database stores names", () => {
    expect(parseSubjectList("English, Hindi\n  Environmental   Studies \r\n\n,Mathematics,")).toEqual({
      ok: true,
      names: ["English", "Hindi", "Environmental Studies", "Mathematics"],
    });
  });

  it("keeps a name typed twice once, in its first spelling", () => {
    expect(parseSubjectList("Hindi\nhindi\nHINDI, English")).toEqual({ ok: true, names: ["Hindi", "English"] });
  });

  it("refuses an empty list, a name over 60 characters, and a pasted document", () => {
    expect(parseSubjectList(" \n , ")).toEqual({ ok: false, reason: "empty" });
    expect(parseSubjectList(undefined)).toEqual({ ok: false, reason: "empty" });
    expect(parseSubjectList(`English\n${"x".repeat(61)}`)).toEqual({ ok: false, reason: "too_long", name: "x".repeat(61) });
    const many = Array.from({ length: MAX_SUBJECTS_AT_ONCE + 1 }, (_, i) => `Subject ${i}`).join("\n");
    expect(parseSubjectList(many)).toEqual({ ok: false, reason: "too_many" });
    expect(parseSubjectList("a".repeat(100_000))).toEqual({ ok: false, reason: "too_many" });
  });

  it("accepts exactly 60 characters", () => {
    expect(parseSubjectList("y".repeat(60))).toEqual({ ok: true, names: ["y".repeat(60)] });
  });
});

describe("sortNewSubjects", () => {
  it("adds only names the school does not have, and reports the others in the stored spelling", () => {
    expect(
      sortNewSubjects(
        ["english", "Mathematics", "sanskrit"],
        [
          { name: "English", archived_at: null },
          { name: "Sanskrit", archived_at: "2026-05-01T00:00:00Z" },
        ],
      ),
    ).toEqual({ toAdd: ["Mathematics"], alreadyListed: ["English"], noLongerOffered: ["Sanskrit"] });
  });
});

describe("todayInIndia and sessionNotEnded", () => {
  it("reads the day in India, which starts five and a half hours before UTC's", () => {
    expect(todayInIndia(new Date("2026-03-31T18:29:00Z"))).toBe("2026-03-31");
    expect(todayInIndia(new Date("2026-03-31T18:31:00Z"))).toBe("2026-04-01");
  });

  it("counts a session as not ended through its last day", () => {
    expect(sessionNotEnded("2027-03-31", "2027-03-31")).toBe(true);
    expect(sessionNotEnded("2027-03-31", "2027-04-01")).toBe(false);
  });
});

describe("classCountsBySession", () => {
  it("counts each Class once per session", () => {
    const rows = [
      { ...row("r1", "hindi", "whole_section", null, "c1"), session_id: "s1" },
      { ...row("r2", "hindi", "whole_section", null, "c2"), session_id: "s1" },
      { ...row("r3", "hindi", "whole_section", null, "c1"), session_id: "s2" },
      { ...row("r4", "english", "whole_section", null, "c3"), session_id: "s1" },
    ];
    expect(classCountsBySession(rows, "hindi")).toEqual(
      new Map([
        ["s1", 2],
        ["s2", 1],
      ]),
    );
    expect(classCountsBySession(rows, "french").size).toBe(0);
  });
});

describe("summariseClassSubjects", () => {
  it("lists whole-Section subjects and each named choice, alphabetically", () => {
    const names: Record<string, string> = { m: "Mathematics", e: "English", h: "Hindi", s: "Sanskrit", f: "French", a: "Art" };
    expect(
      summariseClassSubjects(
        [
          row("1", "m"),
          row("2", "e"),
          row("3", "s", "by_choice", "Second language"),
          row("4", "h", "by_choice", "Second language"),
          row("5", "f", "by_choice", "second language"),
          row("6", "a", "by_choice", "Elective"),
          row("7", "gone"),
        ],
        (id) => names[id],
      ),
    ).toEqual({
      whole: ["English", "Mathematics"],
      choices: [
        { name: "Elective", subjects: ["Art"] },
        { name: "Second language", subjects: ["French", "Hindi", "Sanskrit"] },
      ],
    });
  });
});

describe("choiceSpeller", () => {
  it("gives a typed name the spelling the Class already uses, whatever its case", () => {
    const spell = choiceSpeller([null, "Second language"]);
    expect(spell("second LANGUAGE")).toBe("Second language");
    expect(spell("Elective")).toBe("Elective");
    // A new name keeps the spelling it was first given.
    expect(spell("ELECTIVE")).toBe("Elective");
  });
});

describe("planTaughtChanges", () => {
  const existing = [
    row("r-hindi", "hindi"),
    row("r-sanskrit", "sanskrit", "by_choice", "Second language"),
    row("r-maths", "maths"),
  ];

  it("updates a row in place, removes only what is set to not taught, and adds the new", () => {
    expect(
      planTaughtChanges(existing, [
        { subjectId: "hindi", taughtTo: "by_choice", choiceBlock: "Second language" },
        { subjectId: "sanskrit", taughtTo: null, choiceBlock: null },
        { subjectId: "english", taughtTo: "whole_section", choiceBlock: null },
      ]),
    ).toEqual([
      { kind: "update", id: "r-hindi", subjectId: "hindi", taughtTo: "by_choice", choiceBlock: "Second language" },
      { kind: "delete", id: "r-sanskrit", subjectId: "sanskrit" },
      { kind: "insert", subjectId: "english", taughtTo: "whole_section", choiceBlock: null },
    ]);
  });

  it("never touches a subject it was not given", () => {
    const changes = planTaughtChanges(existing, [{ subjectId: "hindi", taughtTo: null, choiceBlock: null }]);
    expect(changes).toEqual([{ kind: "delete", id: "r-hindi", subjectId: "hindi" }]);
  });

  it("changes nothing when nothing differs, and drops a choice name for a whole-Section subject", () => {
    expect(
      planTaughtChanges(existing, [
        { subjectId: "hindi", taughtTo: "whole_section", choiceBlock: "stray" },
        { subjectId: "sanskrit", taughtTo: "by_choice", choiceBlock: "Second language" },
        { subjectId: "french", taughtTo: null, choiceBlock: null },
      ]),
    ).toEqual([]);
  });

  it("renames a choice in place", () => {
    expect(
      planTaughtChanges(existing, [{ subjectId: "sanskrit", taughtTo: "by_choice", choiceBlock: "Language II" }]),
    ).toEqual([
      { kind: "update", id: "r-sanskrit", subjectId: "sanskrit", taughtTo: "by_choice", choiceBlock: "Language II" },
    ]);
  });
});

describe("planCopy", () => {
  it("gives the target exactly the source's subjects, keeping the rows both have", () => {
    const source = [row("s-hindi", "hindi"), row("s-sanskrit", "sanskrit", "by_choice", "Second language"), row("s-english", "english")];
    const target = [row("t-hindi", "hindi", "by_choice", "Elective", "c2"), row("t-english", "english", "whole_section", null, "c2"), row("t-maths", "maths", "whole_section", null, "c2")];
    expect(planCopy(source, target)).toEqual([
      { kind: "update", id: "t-hindi", subjectId: "hindi", taughtTo: "whole_section", choiceBlock: null },
      { kind: "insert", subjectId: "sanskrit", taughtTo: "by_choice", choiceBlock: "Second language" },
      { kind: "delete", id: "t-maths", subjectId: "maths" },
    ]);
  });

  it("empties the target when the source has nothing", () => {
    expect(planCopy([], [row("t1", "hindi", "whole_section", null, "c2")])).toEqual([
      { kind: "delete", id: "t1", subjectId: "hindi" },
    ]);
  });
});
