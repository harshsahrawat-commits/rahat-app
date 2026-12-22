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
// Rahat asks by the school's spelling, the marks sheet], when the teacher spoke the name: the speech service chose its spelling]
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

// The same name written a letter apart. Both places take a one-letter slip on a name of five letters or more when
// only one child fits (an a written as e, Mohammed and Mohammad; a letter left out, Sweta and Shweta): one rule for
// both (the coordinator, 22 December 2026, for #1550). Shorter or further apart, both ask.
const A_LETTER_APART: Row[] = [
  ["Mohammad", "Mohammed", T, T, T],
  ["Ahmad", "Ahmed", T, T, T],
  ["Sweta", "Shweta", T, T, T],
  ["Ria", "Riya", A, A, A],
  ["Jay", "Jai", A, A, A],
  ["Deva", "Dev", A, A, A],
  ["Ayesha", "Aisha", A, A, A],
  // Ways of writing one name kept together in ./different-names.ts, so they still pass as a slip.
  ["Atharv", "Atharva", T, T, T],
  ["Shourya", "Shaurya", T, T, T],
  ["Aadya", "Aadhya", T, T, T],
  // One name written two ways by one sound (an h after a consonant, "ck", "iy", y), or kept together in
  // ./different-names.ts, found in the review of #1636: never another child's name, so taken when only one child fits.
  ["Shreya", "Sreya", T, T, T],
  ["Sreya", "Shreya", T, T, T],
  ["Sonia", "Soniya", T, T, T],
  ["Soniya", "Sonia", T, T, T],
  ["Kavya", "Kaviya", T, T, T],
  ["Kaviya", "Kavya", T, T, T],
  ["Mohammed", "Muhammed", T, T, T],
  ["Muhammed", "Mohammed", T, T, T],
  ["Siddharth", "Siddarth", T, T, T],
  ["Siddarth", "Siddharth", T, T, T],
  ["Vikram", "Vickram", T, T, T],
  ["Vickram", "Vikram", T, T, T],
  ["Divya", "Dhivya", T, T, T],
  ["Dhivya", "Divya", T, T, T],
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
  // A slip apart, each a name of its own (./different-names.ts): asked even when only one child fits, because the
  // teacher may have meant another child (#1550, after the review of #1544 found "Vijay forty" given to Vinay).
  ["Vijay", "Vinay", A, A, A],
  ["Vinay", "Vijay", A, A, A],
  ["Tarun", "Varun", A, A, A],
  ["Varun", "Tarun", A, A, A],
  ["Kiran", "Karan", A, A, A],
  ["Karan", "Kiran", A, A, A],
  ["Vivaan", "Vihaan", A, A, A],
  ["Vihaan", "Vivaan", A, A, A],
  ["Anaya", "Ananya", A, A, A],
  ["Ananya", "Anaya", A, A, A],
  ["Navya", "Kavya", A, A, A],
  ["Kavya", "Navya", A, A, A],
  ["Ishani", "Ishaan", A, A, A],
  ["Ishaan", "Ishani", A, A, A],
  ["Mohit", "Rohit", A, A, A],
  ["Rohit", "Mohit", A, A, A],
  ["Ankita", "Ankit", A, A, A],
  ["Ankit", "Ankita", A, A, A],
  ["Harsha", "Harsh", A, A, A],
  ["Harsh", "Harsha", A, A, A],
  // Longer names a slip and a half apart, each a name of its own, found by comparing common long names after the
  // review of #1586 (22 December 2026): the slip rule alone would take one for the other.
  ["Narendra", "Surendra", A, A, A],
  ["Surendra", "Narendra", A, A, A],
  ["Surendra", "Virendra", A, A, A],
  ["Virendra", "Surendra", A, A, A],
  ["Ravindra", "Rajendra", A, A, A],
  ["Rajendra", "Ravindra", A, A, A],
  ["Rajendra", "Gajendra", A, A, A],
  ["Gajendra", "Rajendra", A, A, A],
  ["Rajkumar", "Ramkumar", A, A, A],
  ["Ramkumar", "Rajkumar", A, A, A],
  ["Ramakrishna", "Radhakrishna", A, A, A],
  ["Radhakrishna", "Ramakrishna", A, A, A],
  ["Balakrishna", "Ramakrishna", A, A, A],
  ["Ramakrishna", "Balakrishna", A, A, A],
  ["Satyanarayan", "Suryanarayan", A, A, A],
  ["Suryanarayan", "Satyanarayan", A, A, A],
  ["Jayalakshmi", "Vijayalakshmi", A, A, A],
  ["Vijayalakshmi", "Jayalakshmi", A, A, A],
  ["Jayashree", "Vijayashree", A, A, A],
  ["Vijayashree", "Jayashree", A, A, A],
  ["Rajeshwari", "Maheshwari", A, A, A],
  ["Maheshwari", "Rajeshwari", A, A, A],
  ["Rameshwari", "Parameshwari", A, A, A],
  ["Parameshwari", "Rameshwari", A, A, A],
  ["Gnaneshwari", "Dhaneshwari", A, A, A],
  ["Dhaneshwari", "Gnaneshwari", A, A, A],
  ["Ramanathan", "Somanathan", A, A, A],
  ["Somanathan", "Ramanathan", A, A, A],
  ["Venkatesh", "Venkatesan", A, A, A],
  ["Venkatesan", "Venkatesh", A, A, A],
  ["Nishant", "Sushant", A, A, A],
  ["Sushant", "Nishant", A, A, A],
  ["Priyansh", "Reyansh", A, A, A],
  ["Reyansh", "Priyansh", A, A, A],
  ["Divyansh", "Devansh", A, A, A],
  ["Devansh", "Divyansh", A, A, A],
  ["Divyanshi", "Divyansh", A, A, A],
  ["Divyansh", "Divyanshi", A, A, A],
  ["Prasanna", "Prasanth", A, A, A],
  ["Prasanth", "Prasanna", A, A, A],
  ["Vasanthi", "Vasant", A, A, A],
  ["Vasant", "Vasanthi", A, A, A],
  // Names of their own a small slip from another common name, found by comparing about 400 common names after round 2
  // of the review of #1586 (22 December 2026).
  ["Harpreet", "Gurpreet", A, A, A],
  ["Gurpreet", "Harpreet", A, A, A],
  ["Indira", "Indra", A, A, A],
  ["Indra", "Indira", A, A, A],
  ["Rehan", "Rohan", A, A, A],
  ["Rohan", "Rehan", A, A, A],
  ["Rehana", "Rehan", A, A, A],
  ["Rehan", "Rehana", A, A, A],
  ["Rekha", "Rakhi", A, A, A],
  ["Rakhi", "Rekha", A, A, A],
  ["Sandeep", "Mandeep", A, A, A],
  ["Mandeep", "Sandeep", A, A, A],
  ["Amandeep", "Mandeep", A, A, A],
  ["Mandeep", "Amandeep", A, A, A],
  ["Imran", "Simran", A, A, A],
  ["Simran", "Imran", A, A, A],
  ["Chetan", "Chetna", A, A, A],
  ["Chetna", "Chetan", A, A, A],
  ["Arshad", "Irshad", A, A, A],
  ["Irshad", "Arshad", A, A, A],
  ["Vandana", "Chandana", A, A, A],
  ["Chandana", "Vandana", A, A, A],
  ["Chandan", "Chandni", A, A, A],
  ["Chandni", "Chandan", A, A, A],
  ["Chandan", "Chandana", A, A, A],
  ["Chandana", "Chandan", A, A, A],
  ["Raina", "Naina", A, A, A],
  ["Naina", "Raina", A, A, A],
  ["Kriti", "Kirti", A, A, A],
  ["Kirti", "Kriti", A, A, A],
  ["Kriti", "Keerthi", A, A, A],
  ["Keerthi", "Kriti", A, A, A],
  // Found by the bank of the names-in-context thread (22 December 2026): Preeti is a name of its own beside Kriti.
  ["Preeti", "Kriti", A, A, A],
  ["Priti", "Kriti", A, A, A],
  ["Preethi", "Kriti", A, A, A],
  ["Kriti", "Preeti", A, A, A],
  ["Kamran", "Karan", A, A, A],
  ["Karan", "Kamran", A, A, A],
  ["Harish", "Harsh", A, A, A],
  ["Harsh", "Harish", A, A, A],
  ["Harish", "Aarush", A, A, A],
  ["Aarush", "Harish", A, A, A],
  ["Hitesh", "Ritesh", A, A, A],
  ["Ritesh", "Hitesh", A, A, A],
  ["Aniket", "Ankit", A, A, A],
  ["Ankit", "Aniket", A, A, A],
  ["Shreyas", "Shreya", A, A, A],
  ["Shreya", "Shreyas", A, A, A],
  ["Sonam", "Sonal", A, A, A],
  ["Sonal", "Sonam", A, A, A],
  ["Kajal", "Kamal", A, A, A],
  ["Kamal", "Kajal", A, A, A],
  ["Kamala", "Komal", A, A, A],
  ["Komal", "Kamala", A, A, A],
  ["Sania", "Sonia", A, A, A],
  ["Sonia", "Sania", A, A, A],
  ["Varsha", "Harsha", A, A, A],
  ["Harsha", "Varsha", A, A, A],
  ["Ayesha", "Ayush", A, A, A],
  ["Ayush", "Ayesha", A, A, A],
  // "Shreeya" is read as Shriya (ee as i, as Preeti and Priti), a name of its own beside Shreya in ./different-names.ts.
  ["Shreeya", "Shreya", A, A, A],
  ["Shreya", "Shreeya", A, A, A],
];

const child = (id: string, name: string, roll: string): RosterChild => ({ id, name, rollNo: roll, admissionNo: `NP-${roll}` });

/** The Section: the child as the school writes them, and a child no one could mix up with them. */
const sectionWith = (school: string): RosterChild[] => [child("c1", `${school} Mehta`, "1"), child("c2", "Zubin Rao", "2")];

/**
 * What the bar does when the teacher says, or types, "Mark <heard> absent today" and Rahat asks for `askedBy`. A
 * spoken name's spelling is the speech service's guess; a typed one is the teacher's own.
 */
function bar(heard: string, askedBy: string, section: RosterChild[], meant: string, how: "spoken" | "typed" = "spoken"): Outcome | "wrong child" {
  const said = `Mark ${heard} absent today`;
  const typed = how === "typed" ? said : null;
  const m = barMatch(section, askedBy, { typed });
  if (!("found" in m) || !saidBy(said, askedBy, m.found, section, typed)) return "asked";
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

  it("asks which child when both ways of writing one sounding name are two children of the Section and the name was spoken, in both places", () => {
    for (const [heard, school] of SAME_SOUND) {
      const section = [child("c1", `${heard} Mehta`, "1"), child("c3", `${school} Mehta`, "3")];
      expect([bar(heard, heard, section, "c1"), marks(heard, section, "c1")], `${heard} and ${school}`).toEqual([A, A]);
    }
  });

  it("takes the child whose name the teacher typed in the bar, spelled as typed, when the other way of writing it is another child of the Section", () => {
    for (const [heard, school] of SAME_SOUND) {
      const section = [child("c1", `${heard} Mehta`, "1"), child("c3", `${school} Mehta`, "3")];
      expect(bar(heard, heard, section, "c1", "typed"), `${heard} and ${school}`).toBe(T);
    }
  });

  // Both children of a pair a letter apart in one Section. Spoken, the bar does as the marks sheet does: two spellings
  // of one sound could be either child, so both ask, because the speech service chose the spelling, not the teacher
  // (Mohammed and Mohammad; and, the coordinator, 22 December 2026, Sweta and Shweta, Ria and Riya, Jay and Jai, and
  // the ways of writing one name kept together in ./different-names.ts). A name said another way (Deva for Dev,
  // Ayesha for Aisha) is the teacher's own word, so the child whose name was said is taken, as today. Typed in the
  // bar, the spelling typed counts (the coordinator, 22 December 2026, for #1550).
  const BOTH_IN_THE_SECTION: [heard: string, other: string, spoken: Outcome, typed: Outcome][] = [
    ["Mohammad", "Mohammed", A, T],
    ["Ahmad", "Ahmed", A, T],
    ["Sweta", "Shweta", A, T],
    ["Shweta", "Sweta", A, T],
    ["Ria", "Riya", A, T],
    ["Riya", "Ria", A, T],
    ["Jay", "Jai", A, T],
    ["Jai", "Jay", A, T],
    ["Sonya", "Sonia", A, T],
    ["Shourya", "Shaurya", A, T],
    ["Atharv", "Atharva", A, T],
    ["Aadya", "Aadhya", A, T],
    ["Muhammad", "Mohammed", A, T],
    // Found in the review of #1636: the speech service picks between these spellings by chance too.
    ["Mohammed", "Muhammed", A, T],
    ["Muhammed", "Mohammed", A, T],
    ["Siddharth", "Siddarth", A, T],
    ["Siddarth", "Siddharth", A, T],
    ["Vikram", "Vickram", A, T],
    ["Vickram", "Vikram", A, T],
    ["Divya", "Dhivya", A, T],
    ["Dhivya", "Divya", A, T],
    ["Shreya", "Sreya", A, T],
    ["Sreya", "Shreya", A, T],
    ["Sonia", "Soniya", A, T],
    ["Soniya", "Sonia", A, T],
    ["Kavya", "Kaviya", A, T],
    ["Kaviya", "Kavya", A, T],
    ["Deva", "Dev", T, T],
    ["Ayesha", "Aisha", T, T],
  ];

  it.each(BOTH_IN_THE_SECTION)("judges \"%s\" with a child called %s in the Section too: the same in both places when spoken, as typed in the bar", (heard, other, spoken, typed) => {
    const section = [child("c1", `${heard} Mehta`, "1"), child("c3", `${other} Mehta`, "3")];
    expect([bar(heard, heard, section, "c1"), marks(heard, section, "c1"), bar(heard, heard, section, "c1", "typed")]).toEqual([spoken, spoken, typed]);
  });

  it("asks about the one child whose name is a slip from the word heard, offering that child, when the word is another name (Vijay forty with only a Vinay), in both places", () => {
    const section = sectionWith("Vinay");
    const sheet: SheetChild[] = section.map((c) => ({ studentId: c.id, name: c.name, rollNo: c.rollNo }));
    expect(barMatch(section, "Vijay")).toEqual({ several: [section[0]] });
    expect(marksMatch({ words: ["Vijay"], rollNo: null }, sheet)).toEqual({ kind: "several", studentIds: ["c1"] });
  });

  it("takes the child whose name was said when the other of two different children is in the Section too, in both places", () => {
    for (const [heard, school] of TWO_CHILDREN) {
      const section = [child("c1", `${heard} Mehta`, "1"), child("c3", `${school} Mehta`, "3")];
      expect([bar(heard, heard, section, "c1"), marks(heard, section, "c1")], `${heard} and ${school}`).toEqual([T, T]);
    }
  });
});
