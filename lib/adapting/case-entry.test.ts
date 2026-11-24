// What the Rahat team types and uploads into a case file, tidied and checked
// before it is saved: a chosen person, a note, a day, a file's kind and place.

import { describe, expect, it } from "vitest";
import {
  NOTE_FROM_OWNER,
  NOTE_FROM_SOMEONE,
  NOTE_MAX,
  caseBytesAreType,
  caseFilePath,
  caseSourceKind,
  cleanNote,
  cleanPerson,
  cleanRemovedWhy,
  cleanSourceTitle,
  isCaseId,
  earliestCaseDay,
  receivedAt,
} from "./case-entry";

const PERSON = "0f0f0f0f-0000-4000-8000-00000000000a";
const NOW = new Date("2026-11-24T08:15:00.000Z");
const TODAY = "2026-11-24";

describe("a person the owner chose", () => {
  it("tidies the name and the role, keeps the plural only when typed, and puts the address in small letters", () => {
    expect(cleanPerson({ fullName: "  Mrs  Anita   Kapoor ", role: " Principal ", rolePlural: "  ", email: "  Anita.Kapoor@School.IN ", isHead: true })).toEqual({
      ok: true,
      person: { full_name: "Mrs Anita Kapoor", role: "Principal", role_plural: null, email: "anita.kapoor@school.in", is_head: true },
    });
    expect(cleanPerson({ fullName: "R. Verma", role: "PGT (Maths)", rolePlural: "PGTs (Maths)", email: "" })).toEqual({
      ok: true,
      person: { full_name: "R. Verma", role: "PGT (Maths)", role_plural: "PGTs (Maths)", email: null, is_head: false },
    });
  });

  it("is one of the heads only when the box was ticked", () => {
    const made = cleanPerson({ fullName: "A", role: "B", isHead: "true" });
    expect(made.ok && made.person.is_head).toBe(false);
  });

  it("names what is wrong, the first thing first", () => {
    const problem = (input: Parameters<typeof cleanPerson>[0]) => {
      const made = cleanPerson(input);
      return made.ok ? null : made.problem;
    };
    expect(problem({ fullName: "   ", role: "Teacher" })).toBe("name");
    expect(problem({ fullName: "a".repeat(201), role: "Teacher" })).toBe("nameLong");
    expect(problem({ fullName: "Asha", role: "" })).toBe("role");
    expect(problem({ fullName: "Asha", role: "r".repeat(81) })).toBe("roleLong");
    expect(problem({ fullName: "Asha", role: "Teacher", rolePlural: "r".repeat(81) })).toBe("pluralLong");
    expect(problem({ fullName: "Asha", role: "Teacher", email: "asha at school" })).toBe("email");
    expect(problem({ fullName: "Asha", role: "Teacher", email: "asha@school" })).toBe("email");
    expect(problem({ fullName: "Asha", role: "Teacher", email: `${"a".repeat(320)}@school.in` })).toBe("email");
    expect(problem({ fullName: 7, role: "Teacher" })).toBe("name");
    expect(problem({ fullName: "a".repeat(200), role: "r".repeat(80) })).toBeNull();
  });
});

describe("the day something was said or handed over", () => {
  it("is this moment for today in India, and noon in India for an earlier day", () => {
    expect(receivedAt(TODAY, TODAY, NOW)).toBe("2026-11-24T08:15:00.000Z");
    expect(receivedAt("2026-11-20", TODAY, NOW)).toBe("2026-11-20T06:30:00.000Z");
  });

  it("refuses a day that has not come, a day the calendar does not hold, and anything that is not a day", () => {
    expect(receivedAt("2026-11-25", TODAY, NOW)).toBeNull();
    expect(receivedAt("2026-02-30", TODAY, NOW)).toBeNull();
    expect(receivedAt("2026-13-01", TODAY, NOW)).toBeNull();
    expect(receivedAt("24/11/2026", TODAY, NOW)).toBeNull();
    expect(receivedAt("", TODAY, NOW)).toBeNull();
    expect(receivedAt(undefined, TODAY, NOW)).toBeNull();
  });

  it("refuses a day more than five years back: a year typed as 26 is a slip, and a source's day never changes", () => {
    expect(earliestCaseDay(TODAY)).toBe("2021-11-24");
    expect(receivedAt("2021-11-24", TODAY, NOW)).toBe("2021-11-24T06:30:00.000Z");
    expect(receivedAt("2021-11-23", TODAY, NOW)).toBeNull();
    expect(receivedAt("0026-11-20", TODAY, NOW)).toBeNull();
    expect(receivedAt("0000-01-01", TODAY, NOW)).toBeNull();
    // On 29 February the day five years back is no day at all; it still bounds the days before and after it.
    expect(earliestCaseDay("2028-02-29")).toBe("2023-02-29");
    expect(receivedAt("2023-02-28", "2028-02-29", NOW)).toBeNull();
    expect(receivedAt("2023-03-01", "2028-02-29", NOW)).toBe("2023-03-01T06:30:00.000Z");
  });
});

describe("a note", () => {
  it("keeps the words as written, line breaks included, with only the blank ends taken off", () => {
    const made = cleanNote({ words: "\n  The rota is on the wall.\r\n\r\nNobody follows it.  \n", heading: "  Lunch   duty ", from: NOTE_FROM_OWNER, day: TODAY }, TODAY, NOW);
    expect(made).toEqual({
      ok: true,
      note: { kind: "owner_note", via: "owner", person_id: null, title: "Lunch duty", body: "The rota is on the wall.\n\nNobody follows it.", received_at: NOW.toISOString() },
    });
  });

  it("drops a character nobody can see, which the database would refuse, and keeps tabs and line breaks", () => {
    const made = cleanNote({ words: "Fees:\tby cheque\u0000 only.\nNo\u0007 cash.", heading: "Fe\u0000es", from: NOTE_FROM_OWNER, day: TODAY }, TODAY, NOW);
    expect(made.ok && [made.note.body, made.note.title]).toEqual(["Fees:\tby cheque only.\nNo cash.", "Fees"]);
    expect(cleanNote({ words: "\u0000", from: NOTE_FROM_OWNER, day: TODAY }, TODAY, NOW)).toEqual({ ok: false, problem: "words" });
    const person = cleanPerson({ fullName: "Mrs\u0000 Kapoor", role: "Principal\u001f" });
    expect(person.ok && [person.person.full_name, person.person.role]).toEqual(["Mrs Kapoor", "Principal"]);
  });

  it("is the owner's own with nobody named, or told in person by a chosen person or by someone else", () => {
    const from = (who: unknown) => {
      const made = cleanNote({ words: "x", from: who, day: TODAY }, TODAY, NOW);
      return made.ok ? [made.note.via, made.note.person_id, made.note.title] : made.problem;
    };
    expect(from(NOTE_FROM_OWNER)).toEqual(["owner", null, null]);
    expect(from(NOTE_FROM_SOMEONE)).toEqual(["in_person", null, null]);
    expect(from(PERSON.toUpperCase())).toEqual(["in_person", PERSON, null]);
    expect(from("the principal")).toBe("from");
    expect(from(undefined)).toBe("from");
  });

  it("names what is wrong", () => {
    const problem = (input: Parameters<typeof cleanNote>[0]) => {
      const made = cleanNote(input, TODAY, NOW);
      return made.ok ? null : made.problem;
    };
    expect(problem({ words: "  \n ", from: NOTE_FROM_OWNER, day: TODAY })).toBe("words");
    expect(problem({ words: "w".repeat(NOTE_MAX + 1), from: NOTE_FROM_OWNER, day: TODAY })).toBe("wordsLong");
    expect(problem({ words: "w".repeat(NOTE_MAX), from: NOTE_FROM_OWNER, day: TODAY })).toBeNull();
    expect(problem({ words: "w", heading: "h".repeat(301), from: NOTE_FROM_OWNER, day: TODAY })).toBe("headingLong");
    expect(problem({ words: "w", from: NOTE_FROM_OWNER, day: "2026-11-25" })).toBe("day");
  });
});

describe("a source's title, and why one was removed", () => {
  it("takes a title of up to 300 characters, tidied", () => {
    expect(cleanSourceTitle("  Staff   handbook 2026 ")).toBe("Staff handbook 2026");
    expect(cleanSourceTitle(" ")).toBeNull();
    expect(cleanSourceTitle("t".repeat(301))).toBeNull();
    expect(cleanSourceTitle("t".repeat(300))).toBe("t".repeat(300));
    // A zero character pasted in with the words is dropped: the database takes none in text.
    expect(cleanSourceTitle("Staff\u0000 handbook\u0007")).toBe("Staff handbook");
  });

  it("takes a reason of up to 500 characters, or none", () => {
    expect(cleanRemovedWhy("  Another school's   file ")).toBe("Another school's file");
    expect(cleanRemovedWhy("")).toBeNull();
    expect(cleanRemovedWhy(undefined)).toBeNull();
    expect(cleanRemovedWhy("w".repeat(501))).toBe("long");
  });
});

describe("documents and photos", () => {
  const WORD = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
  const EXCEL = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
  const SLIDES = "application/vnd.openxmlformats-officedocument.presentationml.presentation";
  const bytes = (...b: number[]) => new Uint8Array([...b, 1, 2, 3, 4, 5, 6, 7, 8]);
  const text = (s: string) => new TextEncoder().encode(s);

  it("a picture is a photo and anything else a document", () => {
    expect(caseSourceKind("image/jpeg")).toBe("photo");
    expect(caseSourceKind("image/png")).toBe("photo");
    expect(caseSourceKind("image/webp")).toBe("photo");
    expect(caseSourceKind("application/pdf")).toBe("document");
    expect(caseSourceKind("text/csv")).toBe("document");
  });

  it("stores a file in the case's own folder, under the ending of its kind", () => {
    expect(caseFilePath("s1", "c1", "f1", "application/pdf")).toBe("s1/case/c1/f1.pdf");
    expect(caseFilePath("s1", "c1", "f1", "image/jpeg")).toBe("s1/case/c1/f1.jpg");
    expect(caseFilePath("s1", "c1", "f1", EXCEL)).toBe("s1/case/c1/f1.xlsx");
  });

  it("knows each kind by how its file starts", () => {
    expect(caseBytesAreType(text("%PDF-1.7 staff handbook"), "application/pdf")).toBe(true);
    expect(caseBytesAreType(bytes(0xff, 0xd8, 0xff), "image/jpeg")).toBe(true);
    expect(caseBytesAreType(bytes(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a), "image/png")).toBe(true);
    expect(caseBytesAreType(bytes(0x50, 0x4b, 0x03, 0x04), WORD)).toBe(true);
    expect(caseBytesAreType(bytes(0x50, 0x4b, 0x03, 0x04), EXCEL)).toBe(true);
    expect(caseBytesAreType(bytes(0x50, 0x4b, 0x03, 0x04), SLIDES)).toBe(true);
    for (const old of ["application/msword", "application/vnd.ms-excel", "application/vnd.ms-powerpoint"] as const) {
      expect(caseBytesAreType(bytes(0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1), old)).toBe(true);
      expect(caseBytesAreType(bytes(0x50, 0x4b, 0x03, 0x04), old)).toBe(false);
    }
  });

  it("refuses a file that is not the kind its name says", () => {
    expect(caseBytesAreType(text("MZ this is a program"), "application/pdf")).toBe(false);
    expect(caseBytesAreType(text("%PDF-1.7"), "image/jpeg")).toBe(false);
    expect(caseBytesAreType(text("Name,Class\nAsha,8-B\n"), EXCEL)).toBe(false);
    expect(caseBytesAreType(new Uint8Array(), "application/pdf")).toBe(false);
  });

  it("takes typed words as a text or CSV file, a spreadsheet's Unicode text too, and never a file with zero bytes in it", () => {
    expect(caseBytesAreType(text("Name,Class\nAsha,8-B\n"), "text/csv")).toBe(true);
    expect(caseBytesAreType(text("नाम, कक्षा"), "text/plain")).toBe(true);
    expect(caseBytesAreType(new Uint8Array([0xff, 0xfe, 0x4e, 0x00, 0x61, 0x00]), "text/csv")).toBe(true);
    expect(caseBytesAreType(new Uint8Array([0x4d, 0x5a, 0x90, 0x00, 0x03, 0x00]), "text/plain")).toBe(false);
    expect(caseBytesAreType(new Uint8Array(), "text/plain")).toBe(false);
  });
});

describe("an id", () => {
  it("is a uuid and nothing else", () => {
    expect(isCaseId(PERSON)).toBe(true);
    expect(isCaseId(PERSON.toUpperCase())).toBe(true);
    expect(isCaseId(`${PERSON}/..`)).toBe(false);
    expect(isCaseId("owner")).toBe(false);
    expect(isCaseId(null)).toBe(false);
  });
});
