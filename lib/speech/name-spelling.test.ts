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

  it("writes a name heard as one word as the school writes it in two, and each word of a two-word name as the school does", () => {
    expect(spell("Shri Harsha is a quiet listener.")).toBe("Sri Harsha is a quiet listener.");
    expect(spell("Sriharsha is a quiet listener.")).toBe("Sri Harsha is a quiet listener.");
    // The coordinator, 22 December 2026 (review of #1586): two heard words are never joined into one name, so a name
    // the school writes as one word but the speech service heard as two stays as heard (#1607 brings joining back).
    expect(spell("Lal Remruata spoke clearly.")).toBe("Lal Remruata spoke clearly.");
  });

  // The review of #1586: the "A" of "8-A" was swallowed by the name after it.
  it("keeps the Section's letter before a child's name, and writes only the name as the school does", () => {
    expect(spell("In 8-A Aadya leads the team.")).toBe("In 8-A Aadhya leads the team.");
    expect(spell("In Section A Aadya leads.")).toBe("In Section A Aadhya leads.");
    expect(spell("In 8-A Siddarth led the team.")).toBe("In 8-A Siddharth led the team.");
  });

  // The coordinator, 22 December 2026 (review of #1586): a wrong child in a remark is worse than a name left as heard.
  it("leaves a name heard as two words as heard when one half alone is another child's name: Subha Shree, Shri Harsha, Om Prakaash", () => {
    expect(spell("Subha Shree sang.")).toBe("Subha Shree sang.");
    expect(spell("Shri Harsha led the team.", ["Sriharsha Reddy", "Harsh Verma"])).toBe("Shri Harsha led the team.");
    expect(spell("Om Prakaash led.", ["Omprakash Rao", "Prakash Jha"])).toBe("Om Prakaash led.");
    // The first half is asked about too: alone, "Raama" would be Rama (review of #1586, round 6).
    expect(spell("Raama Krishna led.", ["Ramakrishna Rao", "Rama Das"])).toBe("Raama Krishna led.");
  });

  it("leaves both words as heard also beside an everyday word, a third child's name, two children who fit, or a hyphen", () => {
    // Each of these wrote the other child's name in round 6 of the review of #1586: San Gita, Om Prakash, Shri Harsh.
    expect(spell("San Geeta sang.", ["Sangeeta Rao", "Gita Sen"])).toBe("San Geeta sang.");
    expect(spell("San Deep sang.", ["Sandeep Rao", "Dip Sen"])).toBe("San Deep sang.");
    expect(spell("Om Prakaash led.", ["Omprakash Rao", "Prakash Jha", "Om Patil"])).toBe("Om Prakaash led.");
    expect(spell("Shri Harsha led.", ["Sriharsha Reddy", "Sreeharsha Rao", "Harsh Verma"])).toBe("Shri Harsha led.");
    expect(spell("Shri-Harsha led.", ["Sriharsha Reddy", "Harsh Verma"])).toBe("Shri-Harsha led.");
  });

  it("leaves both words as heard also when the school writes that child with an initial, or the two are a letter or two from the name: Sriharsha R, Vijayalakshmi K, Jai Laxmi, Jay Deep", () => {
    // Each of these wrote the other child's name after the review of #1586 (part 45, 22 December 2026): Shri Harsh,
    // Vijay Lakshmi, Jai Lakshmi, Jay Dip, Raama Krishna as Rama. Some schools write every child with an initial.
    expect(spell("Shri Harsha led.", ["Sriharsha R", "Harsh Verma"])).toBe("Shri Harsha led.");
    expect(spell("Vijay Laxmi led.", ["Vijayalakshmi K", "Lakshmi Rao"])).toBe("Vijay Laxmi led.");
    expect(spell("Jai Laxmi sang.", ["Jayalakshmi Rao", "Lakshmi Sen"])).toBe("Jai Laxmi sang.");
    expect(spell("Jay Deep sang.", ["Jaideep Rao", "Dip Sen"])).toBe("Jay Deep sang.");
    expect(spell("Raama Krishna led.", ["Ramakrishnan Rao", "Rama Das"])).toBe("Raama Krishna led.");
  });

  it("writes a name as the school does also when the school writes that child with an initial: Kabeer for Kabir R", () => {
    expect(spell("Kabeer read well.", ["Kabir R"])).toBe("Kabir read well.");
    expect(spell("Kabeer read well.", ["R Kabir"])).toBe("Kabir read well.");
  });

  it("never joins two heard words into one name, so no word is dropped: 'In Class VI Raaj', 'Hi Maani', 'In Class II Shaan'", () => {
    // Joined, these named the other child and lost the teacher's word: Viraj, Himani, Ishaan (review of #1586, round 5).
    expect(spell("In Class VI Raaj led the team.", ["Kavin Raj", "Viraj Singh"])).toBe("In Class VI Raaj led the team.");
    expect(spell("Hi Maani, well done.", ["Himani Rao", "Mani Das"])).toBe("Hi Maani, well done.");
    expect(spell("In Class II Shaan leads.", ["Shan Rao", "Ishaan Das"])).toBe("In Class II Shaan leads.");
    expect(spell("No Meeta did not", ["Nomita Rao", "Mita Das"])).toBe("No Meeta did not");
    expect(spell("Hi Siddarth, well done.", ["Siddharth Rao", "Siddhartha Sen"])).toBe("Hi Siddarth, well done.");
  });

  it("never swallows the teacher's word beside a name into it: 'In Nikil's', 'As Siddarth', 'Class II', a grade, 'I' or 'As Meeta'", () => {
    expect(spell("In Nikil's notebook the work is neat.")).toBe("In Nikhil's notebook the work is neat.");
    expect(spell("As Siddarth said")).toBe("As Siddharth said");
    expect(spell("In Class II Aadya leads")).toBe("In Class II Aadhya leads");
    expect(spell("Gave Siddarth A in English.")).toBe("Gave Siddharth A in English.");
    expect(spell("Dear Laxmi I am proud of you.")).toBe("Dear Lakshmi I am proud of you.");
    expect(spell("As Meeta said", ["Asmita Rao", "Mita Sen"])).toBe("As Mita said");
    // A grade after a name the speech service did not fit by itself is kept too: "Raaj A" is no Raja.
    expect(spell("Gave Raaj A in Hindi.", ["Raja Ram"])).toBe("Gave Raaj A in Hindi.");
  });

  it("never makes the word after a first name into that child's surname: 'Viraaj Sang', 'Siddart Three'", () => {
    // Viraj Singh and Siddharth Rao are in the Section: "Sang" and "Three" are the teacher's words.
    expect(spell("Viraaj Sang a song.")).toBe("Viraj Sang a song.");
    expect(spell("Gave Siddart Three marks.")).toBe("Gave Siddharth Three marks.");
  });

  it("keeps every ordinary word a sweep of 68,600 sentences found swallowed beside a misheard name (#1586)", () => {
    // The words that were lost before or after a misheard first name of the trial's Section; each heard name is
    // respelt alone, so the word beside it is the only thing that could go wrong.
    const words = [
      "II", "III", "IV", "V", "VI", "VII", "VIII", "I", "A", "Hi", "He", "Oh", "No", "As", "Is", "Us", "His", "Has",
      "How", "The", "Too", "Ok", "To", "Up", "All", "At", "It", "Out", "So", "We", "Him", "Do", "Had", "Who", "Via",
      "In", "On", "An", "Per", "Her", "She", "See", "Our", "Your",
    ];
    const heard: [string, string][] = [["Nikil", "Nikhil"], ["Aadya", "Aadhya"], ["Laxmi", "Lakshmi"]];
    for (const [name, written] of heard) {
      expect(spell(`${name} spoke.`)).toBe(`${written} spoke.`);
      for (const word of words) {
        expect(spell(`${word} ${name} spoke well.`)).toBe(`${word} ${written} spoke well.`);
        expect(spell(`Gave ${name} ${word} today.`)).toBe(`Gave ${written} ${word} today.`);
      }
    }
    // A word after a first name that sounds like that child's surname stays the teacher's word.
    const surnames: [string, string][] = [
      ["Anjalee Near", "Anjali Near"], ["Dhroov She", "Dhruv She"], ["Dhroov See", "Dhruv See"],
      ["Haarjot Sang", "Harjot Sang"], ["Laalremruata More", "Lalremruata More"], ["Sakshee Your", "Sakshi Your"],
      ["Sakshee Year", "Sakshi Year"], ["Siddhaarth Our", "Siddharth Our"], ["Siddhaarth Their", "Siddharth Their"],
      ["Siddhaarth There", "Siddharth There"], ["Siddhaarth Here", "Siddharth Here"], ["Zoyaa Keen", "Zoya Keen"],
    ];
    for (const [said, written] of surnames) expect(spell(`Gave ${said} today.`)).toBe(`Gave ${written} today.`);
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
