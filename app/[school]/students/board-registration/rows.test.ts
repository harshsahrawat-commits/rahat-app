import { describe, expect, it } from "vitest";
import { boardSections, countsOf, forThisSession, linesFor, waitingNote, type BoardChildRow, type SectionRow } from "./rows";

// What Board registration says of each child, from the row the database gives
// (board_registration(), migration 20261225040000; tested against a real
// database in supabase/rls.integration.test.ts). The checks are the plan's 2
// and 7 (Harsh, 22 December 2026); that names go in full, with no initials, is
// CBSE's own rule (its circular of 11 September 2025).

const child = (over: Partial<BoardChildRow> = {}): BoardChildRow => ({
  id: "rohan",
  name: "Rohan Nair",
  admission_no: "2021/0142",
  sees_details: true,
  date_of_birth: "2013-05-14",
  sees_family: true,
  father_name: "Suresh Nair",
  mother_name: "Meera Nair",
  gender: "boy",
  social_category: "general",
  apaar_id: "123456789012",
  form: null,
  asked: {},
  leaves_on: null,
  on_rahat: true,
  needed_since: "2027-08-31T18:37:00+00:00",
  confirmed_at: null,
  confirmed_by_name: null,
  confirmed_by_relation: null,
  ...over,
});
const form = (over: Partial<NonNullable<BoardChildRow["form"]>> = {}) => ({ name: "Rohan Nair", date_of_birth: "2013-05-14", apaar_id: null, apaar_declined: false, ...over });
const CONFIRMED = { confirmed_at: "2027-09-03T04:30:00+00:00", confirmed_by_name: "Meera Nair", confirmed_by_relation: "mother" };
const words = (row: BoardChildRow) => linesFor(row).map((l) => `${l.label}: ${l.text}`);

describe("what the office checks for a child on Board registration", () => {
  it("Mrs Iyer finds a name that differs from the admission form, and can only ask Rohan's family about it", () => {
    const [line, ...rest] = linesFor(child({ form: form({ name: "Rohan Nayar" }) }));
    expect(rest).toEqual([]);
    expect(line).toMatchObject({ kind: "ask", field: "full_name", label: "Full name", text: 'The admission form says "Rohan Nayar".', askedAt: null });
    expect(line).toHaveProperty("note", 'The admission form says "Rohan Nayar". Which is right?');
  });

  it("Mrs Iyer finds Tara's birth date missing, and can only ask her family for it", () => {
    expect(linesFor(child({ date_of_birth: null }))).toEqual([
      { kind: "ask", field: "date_of_birth", label: "Birth date", text: "Missing.", note: "Please add it: the board needs it.", askedAt: null },
    ]);
    // What the family wrote when it applied helps both.
    expect(linesFor(child({ date_of_birth: null, form: form() }))[0]).toMatchObject({
      text: "Missing. The admission form says 14 May 2013.",
      note: "Please add it: the board needs it. The admission form says 14 May 2013.",
    });
  });

  it("Mrs Iyer finds Tara's gender and category missing, and can only ask her family for them, whether or not they have confirmed", () => {
    const asks = [
      { kind: "ask", field: "gender", label: "Gender", text: "Missing.", note: "Please add it: the board needs it.", askedAt: null },
      { kind: "ask", field: "social_category", label: "Category", text: "Missing.", note: "Please add it: the board needs it.", askedAt: null },
    ];
    expect(linesFor(child({ gender: null, social_category: null }))).toEqual(asks);
    expect(linesFor(child({ gender: null, social_category: null, ...CONFIRMED }))).toEqual(asks);
    // One given and the other asked for already: Mrs Iyer reads when, and does not ask twice.
    expect(linesFor(child({ social_category: null, asked: { social_category: "2027-09-06T05:00:00+00:00" } }))).toEqual([{ ...asks[1], askedAt: "2027-09-06T05:00:00+00:00" }]);
    expect(linesFor(child())).toEqual([]);
  });

  it("Mrs Iyer finds Dev has no APAAR ID, and types it herself; the number on his admission form is offered", () => {
    expect(linesFor(child({ apaar_id: null }))).toEqual([{ kind: "apaar", label: "APAAR ID", text: "Missing.", offered: null, counts: true }]);
    expect(linesFor(child({ apaar_id: null, form: form({ apaar_id: "999988887777" }) }))).toEqual([
      { kind: "apaar", label: "APAAR ID", text: "Missing. The admission form says 999988887777.", offered: "999988887777", counts: true },
    ]);
  });

  it("a family that declined the APAAR ID leaves nothing for the office to put right, but the page says so", () => {
    const row = child({ apaar_id: null, form: form({ apaar_declined: true }) });
    expect(linesFor(row)).toEqual([{ kind: "apaar", label: "APAAR ID", text: "Declined on the admission form.", offered: null, counts: false }]);
    expect(countsOf([row])).toMatchObject({ toCheck: 0 });
  });

  it("a father's name with an initial, 'S. Nair', is shown until the family has checked it", () => {
    expect(linesFor(child({ father_name: "S. Nair" }))).toEqual([
      { kind: "ask", field: "father_name", label: "Father's name", text: 'Has an initial, "S". The board asks for full names.', note: 'It has an initial, "S". The board asks for full names.', askedAt: null },
    ]);
    expect(linesFor(child({ father_name: "S. Nair", ...CONFIRMED }))).toEqual([]);
  });

  it("initials are told from short names, joined initials and names with an apostrophe", () => {
    const initials = (name: string) => words(child({ name })).filter((w) => w.includes("initial"));
    expect(initials("K.P. Singh")).toEqual(['Full name: Has initials, "K" and "P". The board asks for full names.']);
    expect(initials("Rohan K Nair")).toEqual(['Full name: Has an initial, "K". The board asks for full names.']);
    for (const name of ["Rohan D'Souza", "Om Rao", "Rohan", "A", "Jo-Ann Sen"]) expect(initials(name), name).toEqual([]);
  });

  it("initials written together, 'KP Singh' and 'RK Sharma', are shown as 'K.P. Singh' is; a short name or a surname in capitals is not", () => {
    const initials = (father_name: string) => words(child({ father_name })).map((w) => /Has initials, (.+)\. The board/.exec(w)?.[1]);
    expect(initials("KP Singh")).toEqual(['"KP"']);
    expect(initials("RK Sharma")).toEqual(['"RK"']);
    expect(initials("AK Sharma")).toEqual(['"AK"']);
    expect(initials("Suresh KP")).toEqual(['"KP"']);
    // The same letters are a title only before a name: "Km. Anita Nair", but "Suresh KM".
    expect(["Suresh KM", "Sreejith MR", "Suresh KM Nair", "SURESH DR"].map(initials)).toEqual([['"KM"'], ['"MR"'], ['"KM"'], ['"DR"']]);
    expect(words(child({ name: "Vishnu MS" }))).toEqual(['Full name: Has initials, "MS". The board asks for full names.']);
    expect(initials("APJ Abdul Kalam")).toEqual(['"APJ"']);
    expect(words(child({ father_name: "Mr. KP Singh" }))).toEqual([
      `Father's name: Begins with "Mr". The board asks for the name alone. Has initials, "KP". The board asks for full names.`,
    ]);
    // A list all in capitals: letters no name could be are initials, and "OM" or "RAM" may be the whole name.
    expect(initials("KP SINGH")).toEqual(['"KP"']);
    for (const name of ["Om Rao", "OM RAO", "RAM LAL", "Rohan DAS", "Suresh ROY", "Sri Ram Iyer", "SRI Lakshmi Rao"]) expect(words(child({ name })), name).toEqual([]);
  });

  it("a father who has died, 'Bimal Roy (Late)', is shown however the school's list wrote it, and a father called Lateef is not", () => {
    const said = (father_name: string) => words(child({ father_name }));
    const begins = (before: string) => [`Father's name: Begins with "${before}". The board asks for the name alone.`];
    const ends = (after: string) => [`Father's name: Ends with "${after}". The board asks for the name alone.`];
    expect(said("Bimal Roy (Late)")).toEqual(ends("(Late)"));
    expect(said("Bimal Roy (Expired in 2021)")).toEqual(ends("(Expired in 2021)"));
    expect(said("Bimal Roy - Late")).toEqual(ends("Late"));
    expect(said("Bimal Roy Expired")).toEqual(ends("Expired"));
    expect(said("Late Suresh Nair")).toEqual(begins("Late"));
    expect(said("(Late) Suresh Nair")).toEqual(begins("(Late)"));
    expect(said("Swargiya Suresh Nair")).toEqual(begins("Swargiya"));
    expect(said("Sw. Suresh Nair")).toEqual(begins("Sw"));
    expect(said("Sw.Suresh Nair")).toEqual(begins("Sw"));
    expect(said("स्व. सुरेश नायर")).toEqual(begins("स्व"));
    expect(said("स्वर्गीय श्री सुरेश नायर")).toEqual(begins("स्वर्गीय श्री"));
    expect(said("Sh. Late Suresh Nair")).toEqual(begins("Sh Late"));
    expect(said("Lt. Sh. Suresh Nair")).toEqual(begins("Lt Sh"));
    expect(said("Shri Bimal Roy (Late)")).toEqual([`Father's name: Begins with "Shri" and ends with "(Late)". The board asks for the name alone.`]);
    for (const only of ["Late", "Expired", "(Late)"]) expect(said(only), only).toEqual([`Father's name: Says only "${only}". The board asks for the name.`]);
    for (const name of ["Lateef Om", "Anita Late", "Swati Nair", "Suresh Nair"]) expect(said(name), name).toEqual([]);
    // The family reads it as a sentence.
    expect(linesFor(child({ father_name: "Bimal Roy (Late)" }))[0]).toHaveProperty("note", 'It ends with "(Late)". The board asks for the name alone.');
  });

  it("a cell with no name in it, '(Expired in 2021)' or 'Shri (Late)', says only that; a mother called only Kumari has a name", () => {
    const only = (cell: string) => [`Father's name: Says only "${cell}". The board asks for the name.`];
    for (const cell of ["(Expired in 2021)", "Shri (Late)", "Mr. - Late", "Shri Late", "Late Shri", "Late (Expired in 2021)", "Expired in 2021", "Late 2019", "Shri", "Sw.", "-"]) {
      expect(words(child({ father_name: cell })), cell).toEqual(only(cell));
    }
    expect(words(child({ mother_name: "Smt. (Late)" }))).toEqual([`Mother's name: Says only "Smt. (Late)". The board asks for the name.`]);
    expect(words(child({ mother_name: "Kumari" }))).toEqual([]);
    expect(words(child({ mother_name: "Late Kumari" }))).toEqual([`Mother's name: Begins with "Late". The board asks for the name alone.`]);
  });

  it("each way a school's register fills the name's cell has its right answer: no name in it, words round a name, initials after a title", () => {
    const only = (cell: string) => `Says only "${cell}". The board asks for the name.`;
    const alone = (round: string) => `${round}. The board asks for the name alone.`;
    const initials = (letters: string) => `Has initials, "${letters}". The board asks for full names.`;
    // [whose name, the cell, what the page says of it; null for nothing]. A cell with no name in it is the board's to ask for, as a missing one is.
    const table: ["father_name" | "mother_name" | "name", string, string | null][] = [
      // No name: nothing kept, or only words and a day.
      ...["NA", "N/A", "N.A.", "Nil", "Not available", "Not applicable", "Unknown", "Shri NA", "Late - NA", "(Late) 2019", "(Expired) 2021", "Swargiya 2019", "स्व. 2019", "Late", "Late 2019", "Sw", "Expired on 3 May 2021", "Died 12.3.2021", "Expired in 2021", "No more", "Passed away (2020)", "Late Shri 2019", "Expired 2021 May", "Mr. MS"].map(
        (cell): ["father_name", string, string] => ["father_name", cell, only(cell)],
      ),
      ["mother_name", "NA", only("NA")],
      ["mother_name", "(Late) 2019", only("(Late) 2019")],
      ["name", "Nil", only("Nil")],
      // A name, with words that say the parent has died before it or after it.
      ["father_name", "Expired Suresh Nair 2021", alone('Begins with "Expired" and ends with "2021"')],
      ["father_name", "Deceased Ramesh Kumar (2019)", alone('Begins with "Deceased" and ends with "(2019)"')],
      ["father_name", "Died 2021 Suresh Nair", alone('Begins with "Died 2021"')],
      ["father_name", "Died 12.3.2021 Suresh Nair", alone('Begins with "Died 12.3.2021"')],
      ["father_name", "Expired Suresh Nair", alone('Begins with "Expired"')],
      ["father_name", "Late (Suresh Nair)", alone('Begins with "Late"')],
      ["father_name", "Suresh Nair Expired 2021", alone('Ends with "Expired 2021"')],
      ["father_name", "Suresh Nair Late 2019", alone('Ends with "Late 2019"')],
      ["father_name", "Suresh Nair died in 2021", alone('Ends with "died in 2021"')],
      ["father_name", "Suresh Nair-Late", alone('Ends with "Late"')],
      ["father_name", "Suresh Nair (Swargiya)", alone('Ends with "(Swargiya)"')],
      ["mother_name", "Kumari (Late)", alone('Ends with "(Late)"')],
      ["mother_name", "Kumari - Late", alone('Ends with "Late"')],
      ["mother_name", "Smt. Kumari (Late)", alone('Begins with "Smt" and ends with "(Late)"')],
      ["mother_name", "Late June Nair", alone('Begins with "Late"')],
      ["mother_name", "Smt. June", alone('Begins with "Smt"')],
      ["mother_name", "Smt. June 2019", alone('Begins with "Smt" and ends with "2019"')],
      ["mother_name", "June 2019", alone('Ends with "2019"')],
      ["name", "Rohan Nair 2", alone('Ends with "2"')],
      ["father_name", "Shri Suresh More", alone('Begins with "Shri"')],
      // One title before a name; two or three capitals after it are the name's own initials, and so are a title's letters that cannot be this parent's.
      ["father_name", "Mr. MS Nair", `${alone('Begins with "Mr"')} ${initials("MS")}`],
      ["father_name", "Shri KM Nair", `${alone('Begins with "Shri"')} ${initials("KM")}`],
      ["father_name", "Dr MR Nair", `${alone('Begins with "Dr"')} ${initials("MR")}`],
      ["father_name", "MR KM NAIR", `${alone('Begins with "MR"')} ${initials("KM")}`],
      ["father_name", "Late Shri KM Nair", `${alone('Begins with "Late Shri"')} ${initials("KM")}`],
      ["father_name", "MS Nair", initials("MS")],
      ["mother_name", "MR Latha", initials("MR")],
      ["mother_name", "SH Latha", initials("SH")],
      ["mother_name", "Mrs KM Latha", `${alone('Begins with "Mrs"')} ${initials("KM")}`],
      ["mother_name", "MRS KM LATHA NAIR", `${alone('Begins with "MRS"')} ${initials("KM")}`],
      ["mother_name", "DR KM NAIR", `${alone('Begins with "DR"')} ${initials("KM")}`],
      ["mother_name", "Dr KM Latha Nair", `${alone('Begins with "Dr"')} ${initials("KM")}`],
      // Two titles are two when they can be: "Dr Mrs", also in a list all in capitals.
      ["mother_name", "Dr. Smt. Lata Nair", alone('Begins with "Dr Smt"')],
      ["mother_name", "Dr. (Mrs.) Lata Nair", alone('Begins with "Dr (Mrs)"')],
      ["mother_name", "DR MRS LATA", alone('Begins with "DR MRS"')],
      ["father_name", "SHRI DR SURESH NAIR", alone('Begins with "SHRI DR"')],
      ["father_name", "PROF DR SURESH NAIR", alone('Begins with "PROF DR"')],
      ["father_name", "LATE SH SURESH NAIR", alone('Begins with "LATE SH"')],
      ["name", "Sh. Rohan Nair", alone('Begins with "Sh"')],
      // Names, and nothing to say.
      ...["Suresh More", "Anita Late", "Lateef Om", "Naga SRI Lakshmi", "Nilesh Nair", "Lt. Suresh Nair", "Er-Rashid Khan", "Suresh Nair"].map((cell): ["father_name", string, null] => ["father_name", cell, null]),
      ["mother_name", "Kumari", null],
      ["mother_name", "June Nair", null],
      ["mother_name", "Swa Nair", null],
      ["mother_name", "Shri Devi", null],
    ];
    const said = table.map(([whose, cell]) => [whose, cell, linesFor(child({ [whose]: cell })).map((l) => l.text).join(" | ") || null]);
    expect(said).toEqual(table);
  });

  it("a title before a name is shown, but not a name that only begins like one", () => {
    const titles = (father_name: string) => words(child({ father_name }));
    expect(titles("Mr. Suresh Nair")).toEqual(["Father's name: Begins with \"Mr\". The board asks for the name alone."]);
    expect(titles("Dr Suresh Nair")).toEqual(["Father's name: Begins with \"Dr\". The board asks for the name alone."]);
    expect(titles("Late Shri Suresh Nair")).toEqual(["Father's name: Begins with \"Late Shri\". The board asks for the name alone."]);
    for (const name of ["Mridul Nair", "Drishti Nair", "Shriram Iyer"]) expect(titles(name), name).toEqual([]);
  });

  it("every title a school's register puts before a name is shown, 'Sh. Suresh Nair' and 'Km. Anita Nair' among them", () => {
    const begins = (over: Partial<BoardChildRow>) => words(child(over)).map((w) => /Begins with "([^"]+)"/.exec(w)?.[1]);
    for (const title of ["Sh", "Sri", "Shriman", "Er", "Adv", "Late Sh"]) expect(begins({ father_name: `${title}. Suresh Nair` }), title).toEqual([title]);
    for (const title of ["Smt", "Shrimati", "Srimati", "Miss"]) expect(begins({ mother_name: `${title} Meera Nair` }), title).toEqual([title]);
    for (const title of ["Km", "Kumari", "Miss"]) expect(begins({ name: `${title}. Anita Nair` }), title).toEqual([title]);
  });

  it("'Sri' begins many a girl's and mother's own name, so 'Sri Lakshmi Rao' has no title; 'Anita Kumari' has none either", () => {
    expect(words(child({ name: "Sri Lakshmi Rao", mother_name: "Sri Devi Rao" }))).toEqual([]);
    expect(words(child({ name: "Anita Kumari" }))).toEqual([]);
  });

  it("a missing father's or mother's name is shown until the family has confirmed there is none to give", () => {
    expect(words(child({ father_name: null, mother_name: " " }))).toEqual(["Father's name: Missing.", "Mother's name: Missing."]);
    expect(words(child({ father_name: null, mother_name: null, ...CONFIRMED }))).toEqual([]);
  });

  it("the same name written with other capitals, dots or spaces is not a difference", () => {
    expect(linesFor(child({ form: form({ name: " rohan  NAIR." }) }))).toEqual([]);
  });

  it("once the family has confirmed, what the admission form says is a note and nothing to check; a missing birth date or APAAR ID still is", () => {
    const row = child({ form: form({ name: "Rohan Nayar", date_of_birth: "2013-05-15" }), ...CONFIRMED });
    expect(linesFor(row)).toEqual([
      { kind: "note", label: "Full name", text: 'The admission form says "Rohan Nayar".' },
      { kind: "note", label: "Birth date", text: "The admission form says 15 May 2013." },
    ]);
    expect(countsOf([row])).toMatchObject({ confirmed: 1, toCheck: 0 });
    expect(words(child({ date_of_birth: null, apaar_id: null, ...CONFIRMED }))).toEqual(["Birth date: Missing.", "APAAR ID: Missing."]);
  });

  it("a detail the office already asked about says when, so Mrs Iyer does not ask twice", () => {
    const [line] = linesFor(child({ date_of_birth: null, asked: { date_of_birth: "2027-09-06T05:00:00+00:00" } }));
    expect(line).toMatchObject({ kind: "ask", askedAt: "2027-09-06T05:00:00+00:00" });
  });

  it("a detail the person may not read is never called missing or different", () => {
    const hidden = child({ sees_details: false, date_of_birth: null, sees_family: false, father_name: null, mother_name: null, form: form({ date_of_birth: null }) });
    expect(linesFor(hidden)).toEqual([]);
  });

  it("a child who leaves before the board's days end has nothing to put right, and is counted apart", () => {
    const row = child({ date_of_birth: null, apaar_id: null, leaves_on: "2027-10-15" });
    expect(linesFor(row)).toEqual([]);
    expect(countsOf([row, child(), child(CONFIRMED)])).toEqual({ children: 2, confirmed: 1, toCheck: 0, leaving: 1 });
  });

  it("a note Rahat writes for the family fits what an ask can hold, however long the name on the form", () => {
    const long = "Rohan ".repeat(60).trim();
    const [line] = linesFor(child({ form: form({ name: long }) }));
    expect(line).toMatchObject({ kind: "ask" });
    expect((line as { note: string }).note.length).toBeLessThanOrEqual(200);
  });
});

describe("what an unconfirmed child waits for", () => {
  it("Rohan's family was asked on 1 September and has not confirmed: the page says when", () => {
    expect(waitingNote(child())).toEqual({ kind: "asked", on: "2027-09-01" });
  });

  it("no parent of Bina's is on Rahat, so the page says nobody can be asked, never that they were", () => {
    expect(waitingNote(child({ name: "Bina Das", on_rahat: false }))).toEqual({ kind: "noParent" });
  });

  it("nothing for a family that confirmed, or that only the start of the session waits for", () => {
    expect(waitingNote(child(CONFIRMED))).toBeNull();
    expect(waitingNote(child({ ...CONFIRMED, on_rahat: false }))).toBeNull();
    expect(waitingNote(child({ needed_since: "2027-04-01T00:00:00+05:30" }))).toBeNull();
  });
});

describe("the Sections of Board registration", () => {
  const section = (id: string, sort: number, name: string | null, short: string): SectionRow => ({ id, name, class_levels: { name: `Class ${short}`, short_name: short, sort_order: sort } });
  const row = (section_id: string, standard_level: number, children: BoardChildRow[]) => ({ section_id, standard_level, asks_from: "2027-09-01", asks_until: "2027-10-31", children });

  it("come Class by Class in the school's order, each with the children the office can act on first, then those waiting for the family, then the rest, and those leaving last", () => {
    const kids = [
      child({ id: "arjun", name: "Arjun Mehta", leaves_on: "2027-10-01" }),
      child({ id: "dev", name: "Dev Rao" }),
      child({ id: "aisha", name: "Aisha Khan", mother_name: null, asked: { mother_name: "2027-09-02T05:00:00+00:00" } }),
      child({ id: "bina", name: "Bina Das", mother_name: null, on_rahat: false }),
      child({ id: "rohan", name: "Rohan Nair", apaar_id: null }),
    ];
    const found = boardSections(
      [row("x-a", 10, [child()]), row("ix-b", 9, kids), row("ix-a", 9, [child()])],
      [section("x-a", 12, "A", "X"), section("ix-a", 11, "A", "IX"), section("ix-b", 11, "B", "IX")],
    );
    expect(found.map((s) => s.label)).toEqual(["IX-A", "IX-B", "X-A"]);
    expect(found[1].children.map((c) => c.id)).toEqual(["rohan", "aisha", "bina", "dev", "arjun"]);
    expect(found[1].counts).toEqual({ children: 4, confirmed: 0, toCheck: 3, leaving: 1 });
  });
});

describe("the days Rahat asks, once this session's are over", () => {
  const row = (children: BoardChildRow[], from = "2028-09-01", until = "2028-10-31") => ({ section_id: "xii-a", standard_level: 12, asks_from: from, asks_until: until, children });
  const kabir = child({ id: "kabir", name: "Kabir Sen", apaar_id: null, leaves_on: "2028-03-31" });

  it("on 10 January 2028 Kabir (12-A) was registered in September, so his last day, 31 March 2028, hides nothing: his missing APAAR ID is still to check", () => {
    const { over, rows } = forThisSession([row([kabir])], "2028-03-31");
    expect(over).toBe(true);
    expect(linesFor(rows[0].children[0]).map((l) => l.label)).toEqual(["APAAR ID"]);
    expect(countsOf(rows[0].children)).toEqual({ children: 1, confirmed: 0, toCheck: 1, leaving: 0 });
  });

  it("while this session's days are still to come or running, a child who leaves before they end stays counted apart", () => {
    const { over, rows } = forThisSession([row([{ ...kabir, leaves_on: "2027-10-15" }], "2027-09-01", "2027-10-31")], "2028-03-31");
    expect(over).toBe(false);
    expect(countsOf(rows[0].children)).toEqual({ children: 0, confirmed: 0, toCheck: 0, leaving: 1 });
  });

  it("a session that runs from January to December holds its own days, the last day of it too", () => {
    expect(forThisSession([row([kabir])], "2028-12-31").over).toBe(false);
    expect(forThisSession([row([kabir])], "2028-09-01").over).toBe(false);
    expect(forThisSession([row([kabir])], "2028-08-31").over).toBe(true);
  });
});
