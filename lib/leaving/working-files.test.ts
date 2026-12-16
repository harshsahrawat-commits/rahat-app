import { describe, expect, it } from "vitest";
import { excerptLine, filesPassed, leaverView, partChoices, partValue, startingChoice, valuePart, workingFiles, WORKING_FILES_WORDS as W, type FileSortRow } from "./working-files";

/**
 * The lines of a leaver's "Working files" (F-068, L17c; checks 5 to 8 of
 * docs/leaving-plan.md, Part 11). Mrs Gupta (teacher; Hindi in 6-A, 6-B and
 * 6-C, Class teacher of 6-B) leaves on Thursday 31 December 2026. Mr Verma
 * (teacher) takes Hindi 6-A from Friday 1 January, Mrs Iyer (teacher) is the
 * colleague the admin chose for her files, and Ms Kapoor (teacher) becomes
 * Class teacher of 6-B. Where each file goes, its order and whether Change
 * and Drop work are the database's answers (file_sort_for(), migration
 * 20261213110000, the tenant-isolation suite): these tests only check that
 * the page words them and keeps them.
 */

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const HINDI_6A = id(61);
const HINDI_6C = id(63);
const SECTION_6B = id(62);

const row = (o: Partial<FileSortRow>): FileSortRow => ({
  document_id: id(100),
  title: "A file",
  kind: "document",
  part: null,
  ref: null,
  label: null,
  holder_id: null,
  holder_name: null,
  reason: "",
  by: null,
  unsure: null,
  sorted_at: null,
  pieces: [],
  can_change: true,
  passed: false,
  ...o,
});

describe("the admin reads where each of Mrs Gupta's working files goes", () => {
  it("names Rahat's part, whoever takes it and Rahat's one-line reason", () => {
    const [f] = workingFiles([
      row({
        title: "6-A Hindi worksheets, Term 2",
        part: "group",
        ref: HINDI_6A,
        label: "Hindi, 6-A",
        holder_name: "Mr Verma",
        reason: "Worksheets for 6-A's Hindi lessons.",
        by: "rahat",
      }),
    ]);
    expect(f.title).toBe("6-A Hindi worksheets, Term 2");
    expect(f.where).toBe("Rahat: Hindi, 6-A (Mr Verma)");
    expect(f.why).toBe("Worksheets for 6-A's Hindi lessons.");
    expect(f.state).toBe("sorted");
    expect(f.part).toEqual({ part: "group", ref: HINDI_6A });
  });

  it("lists a file Rahat is not sure of with whom it goes to as before, and keeps the database's order, not-sure files first (check 5)", () => {
    const files = workingFiles([
      row({ document_id: id(1), title: "Letter to my sister", by: "rahat", unsure: "model", holder_name: "Mrs Iyer", reason: "A personal letter; no part of her work." }),
      row({ document_id: id(2), title: "Old scheme.doc", by: "rahat", unsure: "unreadable", holder_name: "Mrs Iyer" }),
      row({ document_id: id(3), title: "New notes", by: null, holder_name: "Mrs Iyer" }),
      row({ document_id: id(4), title: "6-A Hindi worksheets, Term 2", part: "group", ref: HINDI_6A, label: "Hindi, 6-A", holder_name: "Mr Verma", by: "rahat", reason: "6-A worksheets." }),
    ]);
    expect(files.map((f) => f.title)).toEqual(["Letter to my sister", "Old scheme.doc", "New notes", "6-A Hindi worksheets, Term 2"]);
    expect(files[0].state).toBe("unsure");
    expect(files[0].where).toBe("Not sure: goes to Mrs Iyer");
    expect(files[0].why).toBe("A personal letter; no part of her work.");
    // With no reason of Rahat's, the page says why it is not sure.
    expect(files[1].why).toBe(W.unsure.unreadable);
    expect(files[2].state).toBe("waiting");
    expect(files[2].where).toBe(W.waiting("Mrs Iyer"));
  });

  it("says why for every way Rahat can be not sure, and something plain for one it does not know", () => {
    for (const why of ["model", "check", "refused", "failed", "no_key", "no_parts", "too_large", "unreadable"]) {
      expect(workingFiles([row({ by: "rahat", unsure: why, holder_name: "Mrs Iyer" })])[0].why).toBe(W.unsure[why as keyof typeof W.unsure]);
    }
    expect(workingFiles([row({ by: "rahat", unsure: "something new", holder_name: "Mrs Iyer" })])[0].why).toBe(W.unsure.model);
  });

  it("says the admin keeps a file whose part nobody has taken yet", () => {
    const [f] = workingFiles([row({ part: "group", ref: HINDI_6C, label: "Hindi, 6-C", holder_name: null, by: "rahat", reason: "6-C test." })]);
    expect(f.where).toBe(`Rahat: Hindi, 6-C (${W.nobodyYet})`);
  });

  it("shows the paragraph about Aarav's inhaler going to the Class teacher of 6-B, with Drop (check 2's passage, for check 7)", () => {
    const [f] = workingFiles([
      row({
        title: "Hindi plan, 6-B",
        part: "group",
        ref: id(64),
        label: "Hindi, 6-B",
        holder_name: "Mrs Iyer",
        by: "rahat",
        reason: "The Hindi plan for 6-B.",
        pieces: [
          {
            id: id(500),
            part: "class_teacher",
            ref: SECTION_6B,
            label: "Class teacher of 6-B",
            holder_name: "Ms Kapoor",
            passage: "Aarav carries an inhaler; he must not run in the heat.",
            reason: "The Class teacher of 6-B must know about Aarav's health.",
            dropped: false,
          },
        ],
      }),
    ]);
    expect(f.pieces).toEqual([
      {
        id: id(500),
        to: "Class teacher of 6-B (Ms Kapoor)",
        passage: "Aarav carries an inhaler; he must not run in the heat.",
        why: "The Class teacher of 6-B must know about Aarav's health.",
        dropped: false,
      },
    ]);
    expect(f.canDrop).toBe(true);
  });

  it("says a file sorted to a part that is no longer hers goes as before, to whom the database names, and so does its passage for such a part (#1368)", () => {
    // The admin ended Mrs Gupta's 6-A teaching before her last day: her
    // "Unit test 6-A" was sorted to it, so the pass-on sends it as before
    // (documents_pass_on_leavers_on(), migration 20261213110000), and
    // file_sort_for() names that receiver.
    const [f] = workingFiles([
      row({
        title: "Unit test 6-A",
        part: "group",
        ref: HINDI_6A,
        label: null,
        holder_name: "Mrs Iyer",
        by: "rahat",
        reason: "The unit test for 6-A.",
        pieces: [{ id: id(501), part: "group", ref: HINDI_6C, label: null, holder_name: "Mrs Iyer", passage: "6-C is one chapter behind.", reason: "For 6-C.", dropped: false }],
      }),
    ]);
    expect(f.where).toBe("Rahat: a part no longer theirs, so it goes to Mrs Iyer");
    expect(f.state).toBe("sorted");
    // A passage for a part no longer hers goes where a whole file sorted to it goes (Harsh's checks 14 and 20, card D-0015; #1368).
    expect(f.pieces[0].to).toBe("a part no longer theirs, so it goes to Mrs Iyer");
  });

  it("says a dropped passage goes to nobody, so Undo can send it again (check 7)", () => {
    const [f] = workingFiles([
      row({
        part: "group",
        ref: id(64),
        label: "Hindi, 6-B",
        holder_name: "Mrs Iyer",
        by: "rahat",
        pieces: [{ id: id(500), part: "class_teacher", ref: SECTION_6B, label: "Class teacher of 6-B", holder_name: "Ms Kapoor", passage: "Aarav …", reason: "Health.", dropped: true }],
      }),
    ]);
    expect(f.pieces[0].dropped).toBe(true);
  });

  it("shows the admin's change as the admin's, with whoever takes the new part (check 6)", () => {
    const [f] = workingFiles([
      row({ title: "Unit Test 2 marks draft", part: "group", ref: HINDI_6A, label: "Hindi, 6-A", holder_name: "Mr Verma", by: "admin", reason: "" }),
    ]);
    expect(f.state).toBe("changed");
    expect(f.where).toBe("Admin: Hindi, 6-A (Mr Verma)");
    expect(f.why).toBeNull();
  });

  it("shows the admin's choice of no part as going as before", () => {
    const [f] = workingFiles([row({ by: "admin", holder_name: "Mrs Iyer" })]);
    expect(f.state).toBe("changed");
    expect(f.where).toBe(W.adminAsBefore("Mrs Iyer"));
  });

  it("falls back to the admin when nobody receives a file as before", () => {
    expect(workingFiles([row({ by: "rahat", unsure: "model", holder_name: null })])[0].where).toBe(`Not sure: goes to ${W.theAdmin}`);
  });

  it("reads a passage list it cannot use as no passages, never as a broken page", () => {
    for (const pieces of [null, "x", [null], [{ id: 3 }], { id: id(1) }]) {
      expect(workingFiles([row({ by: "rahat", part: "group", ref: HINDI_6A, label: "Hindi, 6-A", holder_name: "Mr Verma", pieces })])[0].pieces).toEqual([]);
    }
  });
});

describe("Change and Drop show only while the database says they work", () => {
  it("offers no Change or Drop when the database says the file can no longer be changed", () => {
    const [f] = workingFiles([
      row({
        part: "group",
        ref: id(64),
        label: "Hindi, 6-B",
        holder_name: "Mrs Iyer",
        by: "rahat",
        can_change: false,
        pieces: [{ id: id(500), part: "class_teacher", ref: SECTION_6B, label: "Class teacher of 6-B", holder_name: "Ms Kapoor", passage: "Aarav …", reason: "Health.", dropped: false }],
      }),
    ]);
    expect(f.canChange).toBe(false);
    expect(f.canDrop).toBe(false);
    expect(f.where).toBe("Rahat: Hindi, 6-B (Mrs Iyer)");
    expect(f.pieces).toHaveLength(1);
  });
});

describe("Mrs Gupta sees where each of her files will go but cannot change it (check 8)", () => {
  it("lists her files in 'Before your last day' as the admin's card words them, with no Change or Drop, even when she is an admin herself", () => {
    // A leaving admin's own rows can say can_change (#1371); her own list still offers nothing to change.
    const files = workingFiles([
      row({
        title: "Hindi plan, 6-B",
        part: "group",
        ref: id(64),
        label: "Hindi, 6-B",
        holder_name: "Mrs Iyer",
        reason: "A Hindi plan for 6-B.",
        by: "rahat",
        can_change: true,
        pieces: [{ id: id(500), part: "class_teacher", ref: SECTION_6B, label: "Class teacher of 6-B", holder_name: "Ms Kapoor", passage: "Aarav keeps his inhaler in his bag.", reason: "Health.", dropped: false }],
      }),
    ]);
    const view = leaverView(files);
    expect(view.parts).toEqual([]);
    expect(view.passed).toBe(false);
    expect(view.files).toHaveLength(1);
    expect(view.files[0]).toMatchObject({ title: "Hindi plan, 6-B", where: "Rahat: Hindi, 6-B (Mrs Iyer)", why: "A Hindi plan for 6-B.", canChange: false, canDrop: false });
    expect(view.files[0].pieces[0]).toMatchObject({ to: "Class teacher of 6-B (Ms Kapoor)", passage: "Aarav keeps his inhaler in his bag." });
  });
});

describe("once her files have passed, the page says who has each now", () => {
  it("takes whether her files have passed from the database's rows, and no files as not passed", () => {
    expect(filesPassed([row({ passed: true }), row({ passed: true })])).toBe(true);
    expect(filesPassed([row({ passed: false })])).toBe(false);
    expect(filesPassed([])).toBe(false);
  });

  it("names the present holder and the part it went with, and offers nothing to change", () => {
    const [sorted, asBefore] = workingFiles(
      [
        row({ title: "6-A Hindi worksheets, Term 2", part: "group", ref: HINDI_6A, label: "Hindi, 6-A", holder_name: "Mr Verma", by: "rahat", can_change: false }),
        row({ title: "Letter to my sister", by: "rahat", unsure: "model", holder_name: "Mrs Iyer", can_change: false }),
      ],
      { passed: true },
    );
    expect(sorted.where).toBe("With Mr Verma (Hindi, 6-A)");
    expect(asBefore.where).toBe("With Mrs Iyer");
    expect(sorted.canChange).toBe(false);
  });

  it("says a passage went to its part's holder", () => {
    const [f] = workingFiles(
      [
        row({
          part: "group",
          ref: id(64),
          label: "Hindi, 6-B",
          holder_name: "Mrs Iyer",
          by: "rahat",
          can_change: false,
          pieces: [{ id: id(500), part: "class_teacher", ref: SECTION_6B, label: "Class teacher of 6-B", holder_name: "Ms Kapoor", passage: "Aarav …", reason: "Health.", dropped: false }],
        }),
      ],
      { passed: true },
    );
    expect(f.pieces[0].to).toBe("Class teacher of 6-B (Ms Kapoor)");
    expect(f.canDrop).toBe(false);
  });

  it("never says a passage that went, or was dropped, goes to nobody once her files have passed, even after its part is gone", () => {
    // In April the 6-B Class teacher post of the session she left is no
    // longer one of her parts, so the database gives the passages no label;
    // the inhaler paragraph still reached Ms Kapoor on 1 January.
    const [f] = workingFiles(
      [
        row({
          by: "rahat",
          holder_name: "Mrs Iyer",
          can_change: false,
          passed: true,
          pieces: [
            { id: id(502), part: "class_teacher", ref: SECTION_6B, label: null, holder_name: null, passage: "Aarav carries an inhaler.", reason: "Health.", dropped: false },
            { id: id(503), part: "group", ref: HINDI_6C, label: null, holder_name: null, passage: "6-C is one chapter behind.", reason: "For 6-C.", dropped: true },
          ],
        }),
      ],
      { passed: true },
    );
    expect(f.pieces.map((p) => p.to)).toEqual(["a part no longer theirs", "a part no longer theirs"]);
    expect(f.pieces[1].dropped).toBe(true);
  });

  it("says who got a passage for a part she no longer held, once her files have passed (#1368)", () => {
    const [f] = workingFiles(
      [
        row({
          by: "rahat",
          holder_name: "Mrs Iyer",
          can_change: false,
          passed: true,
          pieces: [{ id: id(504), part: "class_teacher", ref: SECTION_6B, label: null, holder_name: "Mrs Iyer", passage: "Aarav carries an inhaler.", reason: "Health.", dropped: false }],
        }),
      ],
      { passed: true },
    );
    expect(f.pieces[0].to).toBe("a part no longer theirs, so it went to Mrs Iyer");
  });

  it("never calls a file Rahat was sure of not sure when it went as before because she changed it after the sort", () => {
    // Rahat sorted "Hindi plan 6-A" to Hindi, 6-A; she edited it on her last
    // day, so it went as before to Mrs Iyer (file_sort_for() then gives no part).
    const [f] = workingFiles(
      [row({ title: "Hindi plan 6-A", by: "rahat", unsure: null, reason: "Plans for 6-A.", holder_name: "Mrs Iyer", can_change: false })],
      { passed: true },
    );
    expect(f.state).not.toBe("unsure");
    expect(f.where).toBe("With Mrs Iyer");
    expect(f.why).toBeNull();
  });
});

describe("the parts the admin can send a file to", () => {
  it("lists each part with whoever takes it, and reads the chosen value back as the same part", () => {
    const choices = partChoices([
      { part: "group", ref: HINDI_6A, label: "Hindi, 6-A", holder_name: "Mr Verma" },
      { part: "class_teacher", ref: SECTION_6B, label: "Class teacher of 6-B", holder_name: null },
    ]);
    expect(choices).toEqual([
      { value: `group:${HINDI_6A}`, label: "Hindi, 6-A (Mr Verma)" },
      { value: `class_teacher:${SECTION_6B}`, label: `Class teacher of 6-B (${W.nobodyYet})` },
    ]);
    expect(valuePart(choices[1].value)).toEqual({ part: "class_teacher", ref: SECTION_6B });
    expect(partValue({ part: "group", ref: HINDI_6A })).toBe(choices[0].value);
    // "No part": the file goes as before.
    expect(partValue(null)).toBe("");
    expect(valuePart("")).toBeNull();
  });

  it("starts Change on the file's part only when that part is still offered, else on No part, so the box never shows one choice and saves another", () => {
    const choices = partChoices([{ part: "group", ref: HINDI_6A, label: "Hindi, 6-A", holder_name: "Mr Verma" }]);
    expect(startingChoice({ part: "group", ref: HINDI_6A }, choices)).toBe(`group:${HINDI_6A}`);
    expect(startingChoice({ part: "group", ref: HINDI_6C }, choices)).toBe("");
    expect(startingChoice(null, choices)).toBe("");
  });
});

describe("a passage's own document says it is Rahat's, where it came from and why (check 3)", () => {
  it("names Mrs Gupta, her file and the part it went to, with Rahat's reason", () => {
    expect(
      excerptLine({
        leaver_name: "Sunita Gupta",
        file_title: "Hindi plan, 6-B",
        label: "Class teacher of 6-B",
        reason: "The Class teacher of 6-B must know about Aarav's health.",
      }),
    ).toEqual({
      line: "From Sunita Gupta's 'Hindi plan, 6-B', for Class teacher of 6-B.",
      reason: "The Class teacher of 6-B must know about Aarav's health.",
    });
  });

  it("leaves out the part once it is no longer hers, and says nothing for a document that is not a passage", () => {
    expect(excerptLine({ leaver_name: "Sunita Gupta", file_title: "Hindi plan, 6-B", label: "", reason: "" })).toEqual({
      line: "From Sunita Gupta's 'Hindi plan, 6-B'.",
      reason: null,
    });
    expect(excerptLine(null)).toBeNull();
  });

  it("calls a leaver with no name or email on file a colleague, as the passage's own title does", () => {
    const row = { leaver_name: null, file_title: "Hindi plan, 6-B", label: "Class teacher of 6-B", reason: "Health." };
    expect(excerptLine(row)?.line).toBe("From A colleague's 'Hindi plan, 6-B', for Class teacher of 6-B.");
  });
});
