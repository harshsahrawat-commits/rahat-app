// One table of children's names written two ways, read by both places Rahat hears a name: the Rahat bar's attendance
// card (lib/agent/tools/register.ts) and the marks sheet's dictation (./spoken-marks.ts). Each row says what must happen
// when one child of the pair is in the Section and the teacher says the other way of writing it: the child is taken,
// because only that child fits, or Rahat asks. A pair of two different children (Aadhya and Aditya) is never taken
// one for the other. The rule (the coordinator, 22 December 2026, for #1544): a doubtful name is asked, never guessed,
// and no mark or absence ever lands on the wrong child; the same name is judged the same way in both places.
import { describe, expect, it } from "vitest";
import { matchChild as barMatch, saidBy, type RosterChild } from "@/lib/agent/tools/register";
import { matchChild as marksMatch, type SheetChild } from "./spoken-marks";

type Outcome = "taken" | "asked";
const T: Outcome = "taken";
const A: Outcome = "asked";

// [what the teacher says, how the school writes the child, the bar when Rahat asks by the teacher's word, the bar when
// Rahat asks by the school's spelling, the marks sheet]
type Row = [heard: string, school: string, barByTeachersWord: Outcome, barBySchoolsSpelling: Outcome, marks: Outcome];

// The same name, sounding the same once the usual spellings are smoothed (ee as i, oo as u, ksh as x, ph as f, th as
// t, w as v, a doubled letter once; nameKey in ./spoken-marks.ts). Taken everywhere, except that the bar takes a word
// of fewer than five letters by its sound only when Rahat asked by that very word ("week" sounds like Vik).
const SAME_SOUND: Row[] = [
  ["Puja", "Pooja", T, A, T],
  ["Pooja", "Puja", T, T, T],
  ["Gita", "Geeta", T, A, T],
  ["Geeta", "Gita", T, T, T],
  ["Tina", "Teena", T, A, T],
  ["Teena", "Tina", T, T, T],
  ["Vir", "Veer", T, A, T],
  ["Veer", "Vir", T, A, T],
  ["Neha", "Nehaa", T, A, T],
  ["Nil", "Neel", T, A, T],
  ["Ira", "Eera", T, A, T],
  ["Isha", "Eesha", T, A, T],
  ["Arav", "Aarav", T, A, T],
  ["Saai", "Sai", T, A, T],
  ["Anwi", "Anvi", T, A, T],
  ["Kabeer", "Kabir", T, T, T],
  ["Preeti", "Priti", T, T, T],
  ["Laxmi", "Lakshmi", T, T, T],
  ["Smita", "Smitha", T, T, T],
  ["Ashvin", "Ashwin", T, T, T],
  ["Sidharth", "Siddharth", T, T, T],
  ["Ishan", "Ishaan", T, T, T],
  ["Karthik", "Kartik", T, T, T],
  ["Jyothi", "Jyoti", T, T, T],
  ["Deepak", "Dipak", T, T, T],
  ["Navin", "Naveen", T, T, T],
  ["Suneel", "Sunil", T, T, T],
  ["Sanvi", "Saanvi", T, T, T],
  ["Kavya", "Kaavya", T, T, T],
  ["Warun", "Varun", T, T, T],
  ["Mehool", "Mehul", T, T, T],
  ["Kunaal", "Kunal", T, T, T],
  ["Raghaw", "Raghav", T, T, T],
  ["Zoyaa", "Zoya", T, T, T],
  ["Falguni", "Phalguni", T, T, T],
  ["Sudeep", "Sudip", T, T, T],
  ["Roopa", "Rupa", T, T, T],
  ["Bhavyaa", "Bhavya", T, T, T],
];

// The same name written a letter apart. The marks sheet takes a one-letter slip on a name of five letters or more when
// only one child fits (an a written as e, Mohammed and Mohammad; a letter left out, Sweta and Shweta); the bar does
// not take slips yet and asks, which #1550 brings in line. Shorter or further apart, both ask.
const A_LETTER_APART: Row[] = [
  ["Mohammad", "Mohammed", A, A, T],
  ["Ahmad", "Ahmed", A, A, T],
  ["Sweta", "Shweta", A, A, T],
  ["Ria", "Riya", A, A, A],
  ["Jay", "Jai", A, A, A],
  ["Deva", "Dev", A, A, A],
  ["Ayesha", "Aisha", A, A, A],
];

// Two different children: never one for the other, in either direction.
const TWO_CHILDREN: Row[] = [
  ["Aadhya", "Aditya", A, A, A],
  ["Aditya", "Aadhya", A, A, A],
  ["Rohan", "Rohit", A, A, A],
  ["Rohit", "Rohan", A, A, A],
  ["Riya", "Diya", A, A, A],
  ["Diya", "Riya", A, A, A],
  ["Isha", "Nisha", A, A, A],
  ["Nisha", "Isha", A, A, A],
  ["Divya", "Diya", A, A, A],
  ["Arnav", "Aarav", A, A, A],
];

const child = (id: string, name: string, roll: string): RosterChild => ({ id, name, rollNo: roll, admissionNo: `NP-${roll}` });

/** The Section: the child as the school writes them, and a child no one could mix up with them. */
const sectionWith = (school: string): RosterChild[] => [child("c1", `${school} Mehta`, "1"), child("c2", "Zubin Rao", "2")];

/** What the bar does when the teacher says "Mark <heard> absent today" and Rahat asks for `askedBy`. */
function bar(heard: string, askedBy: string, section: RosterChild[], meant: string): Outcome | "wrong child" {
  const m = barMatch(section, askedBy);
  if (!("found" in m) || !saidBy(`Mark ${heard} absent today`, askedBy, m.found, section)) return "asked";
  return m.found.id === meant ? "taken" : "wrong child";
}

/** What the marks sheet does when the teacher says "<heard> forty". */
function marks(heard: string, section: RosterChild[], meant: string): Outcome | "wrong child" {
  const sheet: SheetChild[] = section.map((c) => ({ studentId: c.id, name: c.name, rollNo: c.rollNo }));
  const m = marksMatch({ words: [heard], rollNo: null }, sheet);
  if (m.kind !== "one") return "asked";
  return m.studentId === meant ? "taken" : "wrong child";
}

describe("a child's name written two ways, in the Rahat bar and on the marks sheet", () => {
  it.each(SAME_SOUND)("takes \"%s\" for %s, the same name sounding the same", (heard, school, byWord, bySchool, onSheet) => {
    const section = sectionWith(school);
    expect([bar(heard, heard, section, "c1"), bar(heard, school, section, "c1"), marks(heard, section, "c1")]).toEqual([byWord, bySchool, onSheet]);
  });

  it.each(A_LETTER_APART)("judges \"%s\" for %s, the same name a letter apart, as the table says", (heard, school, byWord, bySchool, onSheet) => {
    const section = sectionWith(school);
    expect([bar(heard, heard, section, "c1"), bar(heard, school, section, "c1"), marks(heard, section, "c1")]).toEqual([byWord, bySchool, onSheet]);
  });

  it.each(TWO_CHILDREN)("never takes \"%s\" for %s, another child", (heard, school, byWord, bySchool, onSheet) => {
    const section = sectionWith(school);
    expect([bar(heard, heard, section, "c1"), bar(heard, school, section, "c1"), marks(heard, section, "c1")]).toEqual([byWord, bySchool, onSheet]);
  });

  it("asks which child when both ways of writing one sounding name are two children of the Section, in both places", () => {
    for (const [heard, school] of SAME_SOUND) {
      const section = [child("c1", `${heard} Mehta`, "1"), child("c3", `${school} Mehta`, "3")];
      expect([bar(heard, heard, section, "c1"), marks(heard, section, "c1")], `${heard} and ${school}`).toEqual([A, A]);
    }
  });

  it("takes the child whose name was said when the other of two different children is in the Section too, in both places", () => {
    for (const [heard, school] of TWO_CHILDREN) {
      const section = [child("c1", `${heard} Mehta`, "1"), child("c3", `${school} Mehta`, "3")];
      expect([bar(heard, heard, section, "c1"), marks(heard, section, "c1")], `${heard} and ${school}`).toEqual([T, T]);
    }
  });
});
