import { describe, expect, it } from "vitest";
import { spellNamesAsTheSchoolDoes } from "./name-spelling";

// The 40 children of the voice trial's sheet (8-B, 22 December 2026).
const SECTION = [
  "Aadhya Menon", "Aarav Sharma", "Aarav Gupta", "Aditya Deshpande", "Ananya Chatterjee", "Anjali Nair",
  "Bikash Gogoi", "Dhruv Shah", "Diya Mukherjee", "Gurpreet Kaur", "Harjot Singh", "Harsh Verma", "Hetvi Patel",
  "Ishaan Malhotra", "Ishita Bose", "Joel D'Souza", "Karthikeyan Subramanian", "Kavin Raj", "Khushi Agarwal",
  "Lakshmi Venkataraman", "Lalremruata Hmar", "Mohammed Faiz", "Neel Joshi", "Nikhil Kumar", "Prajwal Gowda",
  "Priya Sharma", "Riya Kaur", "Sai Kulkarni", "Sakshi Iyer", "Siddharth Rao", "Souvik Banerjee", "Sri Harsha Reddy",
  "Subhashree Mohanty", "Tanvi Pillai", "Tenzin Dolma", "Vaishnavi Krishnan", "Varun Thakur", "Viraj Singh",
  "Yash Bhatia", "Zoya Khan",
];

const spell = (words: string, names: readonly string[] = SECTION) => spellNamesAsTheSchoolDoes(words, names).text;

describe("a child's name spoken into a box is spelt as the school spells it (#1550)", () => {
  it("writes a name the speech service spelt a little differently as the school does, when only one child fits", () => {
    expect(spell("Aadya is confident in class discussions.")).toBe("Aadhya is confident in class discussions.");
    expect(spell("Savik helped two classmates catch up.")).toBe("Souvik helped two classmates catch up.");
    expect(spell("Lalremurata spoke clearly.")).toBe("Lalremruata spoke clearly.");
    expect(spell("Mohammad Faiz scored eighteen.")).toBe("Mohammed Faiz scored eighteen.");
    expect(spell("Kabeer reads well.", ["Kabir Test"])).toBe("Kabir reads well.");
  });

  it("says which names it wrote differently, so the screen can show it", () => {
    expect(spellNamesAsTheSchoolDoes("Aadya and Savik worked together.", SECTION).changed).toEqual([
      { heard: "Aadya", written: "Aadhya" },
      { heard: "Savik", written: "Souvik" },
    ]);
    expect(spellNamesAsTheSchoolDoes("Aadhya worked well.", SECTION).changed).toEqual([]);
  });

  it("keeps a possessive and the punctuation around the name", () => {
    expect(spell("Aadya's English composition shows real imagination.")).toBe("Aadhya's English composition shows real imagination.");
    expect(spell("Well done, Savik!")).toBe("Well done, Souvik!");
    expect(spell("(Aadya)")).toBe("(Aadhya)");
  });

  it("writes a name heard as two words, or two words heard as one, as the school does", () => {
    expect(spell("Shri Harsha is a quiet listener.")).toBe("Sri Harsha is a quiet listener.");
    expect(spell("Sriharsha is a quiet listener.")).toBe("Sri Harsha is a quiet listener.");
    expect(spell("Lal Remruata spoke clearly.")).toBe("Lalremruata spoke clearly.");
  });

  // The review of #1586: the "A" of "8-A" was swallowed by the name after it.
  it("keeps the Section's letter before a child's name, and writes only the name as the school does", () => {
    expect(spell("In 8-A Aadya leads the team.")).toBe("In 8-A Aadhya leads the team.");
    expect(spell("In Section A Aadya leads.")).toBe("In Section A Aadhya leads.");
    expect(spell("In 8-A Siddarth led the team.")).toBe("In 8-A Siddharth led the team.");
  });

  it("joins a name heard as two words even when one half is another child's name: Subha Shree, Shri Harsha, Om Prakaash", () => {
    expect(spell("Subha Shree sang.")).toBe("Subhashree sang.");
    expect(spell("Shri Harsha led the team.", ["Sriharsha Reddy", "Harsh Verma"])).toBe("Sriharsha led the team.");
    expect(spell("Om Prakaash led.", ["Omprakash Rao", "Prakash Jha"])).toBe("Omprakash led.");
  });

  it("never mixes up Aadhya and Aditya", () => {
    for (const heard of ["Aadhya", "Aadya", "Adhya", "Adya"]) expect(spell(`${heard} spoke well.`)).toBe("Aadhya spoke well.");
    for (const heard of ["Aditya", "Adithya", "Aaditya", "Adittya"]) expect(spell(`${heard} spoke well.`)).toBe("Aditya spoke well.");
  });

  it("leaves a name that could be two children as it was heard, for the teacher to fix", () => {
    // Adiya is as near to Aadhya as to Aditya.
    expect(spell("Adiya spoke well.")).toBe("Adiya spoke well.");
    // Sauvik and Souvik are both near "Savik" when both are in the Section.
    expect(spell("Savik spoke well.", [...SECTION, "Sauvik Das"])).toBe("Savik spoke well.");
  });

  it("leaves a name that is another child's name as it is, however close", () => {
    expect(spell("Riya and Diya worked together on the Hindi play.")).toBe("Riya and Diya worked together on the Hindi play.");
    expect(spell("Tanya helped Tanvi.", [...SECTION, "Tanya Roy"])).toBe("Tanya helped Tanvi.");
    // Divya is no child of the Section, and too short to be taken for Diya.
    expect(spell("Divya helped.")).toBe("Divya helped.");
  });

  it("leaves a heard name that is itself another name as it was heard, though only one child is a slip from it (Tarun with only a Varun)", () => {
    expect(spell("Tarun spoke well.")).toBe("Tarun spoke well.");
    expect(spell("Vijay helped.", [...SECTION, "Vinay Kumar"])).toBe("Vijay helped.");
    // Round 2 of the review of #1586, and a comparison of about 400 common names: each is a name of its own.
    expect(spell("Deepak from 8-A helped her.", ["Deepika Rao"])).toBe("Deepak from 8-A helped her.");
    expect(spell("Harsha helped her.", ["Harsh Verma"])).toBe("Harsha helped her.");
    expect(spell("She read about Indira Gandhi.", ["Indra Sen"])).toBe("She read about Indira Gandhi.");
    expect(spell("Rehan helped her.", ["Rohan Das"])).toBe("Rehan helped her.");
    expect(spell("Rekha Ma'am praised her.", ["Rakhi Jain"])).toBe("Rekha Ma'am praised her.");
  });

  it("leaves ordinary words alone, also at the start of a sentence", () => {
    const remark = "She has not handed in her Mathematics homework four times this month. Please encourage her. Science on Monday.";
    expect(spell(remark)).toBe(remark);
    expect(spell("he sings well and is never harsh.")).toBe("he sings well and is never harsh.");
  });

  it("never writes a day, a place, a language or another everyday word as a child's name (the review of #1586)", () => {
    expect(spell("He sings on Sunday.", ["Sundar Rao"])).toBe("He sings on Sunday.");
    expect(spell("She read about India.", ["Indra Sen"])).toBe("She read about India.");
    expect(spell("Marathi is her best subject.", ["Maruti Patil"])).toBe("Marathi is her best subject.");
    expect(spell("She recited the Tamil poem.", ["Kamil Khan"])).toBe("She recited the Tamil poem.");
    expect(spell("Rather than play, she reads.", ["Neha Rathore"])).toBe("Rather than play, she reads.");
    expect(spell("Summit day went well.", ["Sumit Rao"])).toBe("Summit day went well.");
    // The app's own name, which a teacher may say in a remark (round 2 of the review of #1586).
    expect(spell("Rahat reminded her of the test.", ["Rohit Sharma"])).toBe("Rahat reminded her of the test.");
  });

  it("never writes another child's name, heard with a different letter, as a child of the Section", () => {
    // Rohit is in 8-A, Mohit in this Section: one letter apart, but another name.
    expect(spell("Rohit from 8-A helped him.", ["Mohit Verma"])).toBe("Rohit from 8-A helped him.");
  });

  it("cuts the school's names into words as it cuts the spoken words, so a dotted name or an initial stays as the school writes it", () => {
    expect(spell("Mohd. Faiz reads well.", ["Mohd. Faiz"])).toBe("Mohd. Faiz reads well.");
    expect(spell("Priya spoke well.", ["S.Priya"])).toBe("Priya spoke well.");
    expect(spell("S.Priya spoke well.", ["S.Priya"])).toBe("S.Priya spoke well.");
    expect(spell("Karthik spoke well.", ["Karthik.R"])).toBe("Karthik spoke well.");
    // Still written as the school writes it when heard a little differently.
    expect(spell("Savik spoke well.", ["Souvik.B"])).toBe("Souvik spoke well.");
  });

  it("changes nothing when the page knows no names", () => {
    expect(spellNamesAsTheSchoolDoes("Aadya spoke well.", [])).toEqual({ text: "Aadya spoke well.", changed: [] });
  });
});
