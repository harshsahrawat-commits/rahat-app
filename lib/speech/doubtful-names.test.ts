import { describe, expect, it } from "vitest";
import { doubtfulNames, nameChange, nameHeard, putName } from "./doubtful-names";
import { spellNamesAsTheSchoolDoes } from "./name-spelling";
import { trialNames } from "./trial";

const CLASS_8B = trialNames();

describe("which words of a spoken remark may be a child's name heard wrongly", () => {
  it("is Prabhbar in \"Prabhbar's attention drifts after lunch\", and only that sentence is sent", () => {
    expect(doubtfulNames("Prabhbar's attention drifts after lunch. Sitting in the front row has helped.", CLASS_8B)).toEqual({
      said: "Prabhbar's attention drifts after lunch.",
      words: ["Prabhbar"],
    });
  });

  it("is Faz in \"Mohammad Faz scored 18\", once Mohammad is written as the school writes it", () => {
    const { text } = spellNamesAsTheSchoolDoes("Mohammad Faz scored 18 out of 25 in the second unit test.", CLASS_8B);
    expect(doubtfulNames(text, CLASS_8B)).toEqual({ said: "Mohammed Faz scored 18 out of 25 in the second unit test.", words: ["Faz"] });
  });

  // The other remarks of the owner's own recordings (22 December 2026), as the speech service wrote them.
  it.each([
    "Aarav led his group's science model this week and explained it clearly to the visitors.",
    "Ananya finds fractions difficult. Practice at home with simple word problems will help.",
    "Subhashree's English composition shows real imagination and careful spelling.",
    "Neel was absent on Monday and Tuesday and has 2 worksheets to complete.",
    "Riya and Diya worked together on the Hindi play and both spoke clearly.",
    "Siddharth needs to bring his geometry box every day. He has forgotten it 3 times.",
    "Gurpreet has shown steady progress from UT1 to UT2 in science.",
    "Joel was not in class for the PTM rehearsal and missed the instructions.",
    "Vaishnavi represented A to B in the inter-house quizzes and came back with good ideas.",
    "In Class VI she reads well. Homework is late.",
  ])("is no word of \"%s\", so nothing is asked", (remark) => {
    expect(doubtfulNames(remark, CLASS_8B)).toBeNull();
  });

  it("is none when the page knows no names", () => {
    expect(doubtfulNames("Prabhbar reads.", [])).toBeNull();
  });
});

describe("whether a mark that fits no child was said with a name", () => {
  it.each([
    ["swavik thirty six", "swavik"],
    ["bhiksha absent", "bhiksha"],
    ["subhashree for forty three", "subhashree for"],
    ["swavik got forty two", "swavik"],
    ["swavik absentee", "swavik"],
    ["abby now forty six", "abby now"],
    ["om prakaash 38", "om prakaash"],
    ["roll seventeen swavik forty and a half", "swavik"],
  ])("is in \"%s\": %s, without the mark or the roll number", (heard, name) => expect(nameHeard(heard)).toBe(name));
  it.each(["roll 62 40", "roll number sixty two forty", "roll 9 absent", "roll 62 got 40", "roll 62 scored 40 marks", "roll 9 absentee", "roll 62 okay 40"])("is not in \"%s\", so nothing is asked", (heard) => expect(nameHeard(heard)).toBeNull());
});

describe("what one tap on the child changes in the remark", () => {
  it.each([
    ["Prabhbar's attention drifts after lunch.", "Prabhbar", "Prajwal Gowda", "Prajwal's attention drifts after lunch."],
    ["Mohammed Faz scored 18.", "Faz", "Mohammed Faiz", "Mohammed Faiz scored 18."],
    ["Subha Shree sang.", "Subha", "Subhashree Mohanty", "Subhashree sang."],
    ["Subha Shree sang.", "Shree", "Subhashree Mohanty", "Subhashree sang."],
    ["Lal Remruata's kite flew.", "Remruata", "Lalremruata Hmar", "Lalremruata's kite flew."],
    ["Om Prakaash led.", "Prakaash", "Omprakash Jha", "Omprakash led."],
    // Every part of a name written in pieces goes, however the speech service cut it.
    ["Subha-Shree sang.", "Subha", "Subhashree Mohanty", "Subhashree sang."],
    ["Subha-shree's song was lovely.", "Subha", "Subhashree Mohanty", "Subhashree's song was lovely."],
    ["Meena akshi helped with the chart.", "Meena", "Meenakshi Sundaram", "Meenakshi helped with the chart."],
    ["Lal Rin Pui sang.", "Lal", "Lalrinpuii Sailo", "Lalrinpuii sang."],
    ["Lal Rin Pui sang.", "Rin", "Lalrinpuii Sailo", "Lalrinpuii sang."],
    ["Lal Rin Pui sang.", "Pui", "Lalrinpuii Sailo", "Lalrinpuii sang."],
    // A verb after a misheard name stays.
    ["Prabhbar drifts off after lunch.", "Prabhbar", "Prajwal Gowda", "Prajwal drifts off after lunch."],
    ["Prabhbar-led teams win.", "Prabhbar", "Prajwal Gowda", "Prajwal-led teams win."],
    // #1607: no word beside a name is lost.
    ["In Class VI Raaj led the team.", "Raaj", "Viraj Singh", "In Class VI Viraj led the team."],
    ["In Class VI Raaj led the team.", "Raaj", "Kavin Raj", "In Class VI Raj led the team."],
    ["Hi Maani, well done.", "Maani", "Mani Das", "Hi Mani, well done."],
    ["As Meeta said, it rained.", "Meeta", "Mita Roy", "As Mita said, it rained."],
    // Nor an everyday word people are called too (the third review of #1634).
    ["We will meet Ali tomorrow.", "Ali", "Mitali Roy", "We will meet Mitali tomorrow."],
    ["She reads better than Vee.", "Vee", "Thanvi Iyer", "She reads better than Thanvi."],
    // An everyday word goes when it is the first or last part of the name itself.
    ["Tree Bhuvan sang.", "Bhuvan", "Tribhuvan Negi", "Tribhuvan sang."],
    ["Today Party Ban sang.", "Ban", "Parthiban Selvam", "Today Parthiban sang."],
    ["Zoo Bead sang.", "Bead", "Zubeida Khatoon", "Zubeida sang."],
    ["Today Add Wait sang.", "Add", "Advait Kulkarni", "Today Advait sang."],
    ["Add wait sang.", "Add", "Advait Kulkarni", "Advait sang."],
    ["Today tree Bhuvan sang.", "Bhuvan", "Tribhuvan Negi", "Today Tribhuvan sang."],
    ["Sat Vik sang.", "Vik", "Satvik Rao", "Satvik sang."],
    ["Hi Tesh sang.", "Tesh", "Hitesh Shah", "Hitesh sang."],
    ["Today Day Anand sang.", "Anand", "Dayanand Rao", "Today Dayanand sang."],
    ["On Sports Day Anand sang.", "Anand", "Dayanand Rao", "On Sports Day Dayanand sang."],
    ["In Class VI Raj led.", "Raj", "Viraj Shah", "In Class VI Viraj led."],
    ["In Group A Shok danced.", "Shok", "Ashok Rao", "In Group A Ashok danced."],
    ["Har meet sang.", "Har", "Harmeet Kaur", "Harmeet sang."],
    ["Gur Meet sang.", "Gur", "Gurmeet Singh", "Gurmeet sang."],
    ["San Jay sang.", "Jay", "Sanjay Rao", "Sanjay sang."],
    ["Nil Esh sang.", "Esh", "Nilesh Patil", "Nilesh sang."],
    // A word of the sentence that only sounds like a part of the name stays (#1666).
    ["We met Ali today.", "Ali", "Mitali Roy", "We met Mitali today."],
    ["Jas met his mother.", "Jas", "Jasmeet Kaur", "Jasmeet met his mother."],
    ["We saw Rabh today.", "Rabh", "Saurabh Jain", "We saw Saurabh today."],
    ["On Sports Day Ananth sang.", "Ananth", "Dayanand Rao", "On Sports Day Dayanand sang."],
    ["Hi Raaj, well done.", "Raaj", "Viraj Shah", "Hi Viraj, well done."],
    ["At the party Ban sang.", "Ban", "Parthiban Selvam", "At the party Parthiban sang."],
    ["In Section B Haskar danced.", "Haskar", "Bhaskar Rao", "In Section B Bhaskar danced."],
    ["We will meet Ali tomorrow.", "Ali", "Meetali Roy", "We will meet Meetali tomorrow."],
  ])("\"%s\" with %s meant for %s", (box, word, child, after) => {
    expect(putName(box, nameChange(box, word, child)!)).toBe(after);
  });

  it("changes the words wherever they stand, and never part of another word", () => {
    const box = "Faz ran. Fazil helped Faz. Faz's kite flew.";
    expect(putName(box, nameChange(box, "Faz", "Mohammed Faiz")!)).toBe("Faiz ran. Fazil helped Faiz. Faiz's kite flew.");
  });

  // The word can stand in one box as the whole name and as half of one (review of #1634).
  it.each([
    ["Subha sang. Subha Shree danced.", "Subhashree Mohanty", "Subhashree sang. Subha Shree danced.", "Subhashree sang. Subhashree danced."],
    ["Subha Shree danced. Subha sang.", "Subhashree Mohanty", "Subhashree danced. Subha sang.", "Subhashree danced. Subhashree sang."],
    ["Subha sang. Subha-Shree danced.", "Subhashree Mohanty", "Subhashree sang. Subha-Shree danced.", "Subhashree sang. Subhashree danced."],
    ["Subha sang. Subha shree danced.", "Subhashree Mohanty", "Subhashree sang. Subha shree danced.", "Subhashree sang. Subhashree danced."],
  ])("\"%s\": the first tap leaves no half of a name, and a second question settles the rest", (box, child, once, twice) => {
    const first = putName(box, nameChange(box, "Subha", child)!);
    expect(first).toBe(once);
    expect(putName(first, nameChange(first, "Subha", child)!)).toBe(twice);
  });

  it("leaves \"Raj Kumar\" alone when Raj is meant for Rajan Verma: a surname that is not his would be left standing", () => {
    const box = "Raj helped Raj Kumar.";
    const once = putName(box, nameChange(box, "Raj", "Rajan Verma")!);
    expect(once).toBe("Rajan helped Raj Kumar.");
    expect(nameChange(once, "Raj", "Rajan Verma")).toBeNull();
    expect(nameChange("Raj Kumar sang.", "Raj", "Rajan Verma")).toBeNull();
  });

  it.each([
    ["Watching Swavik dance was a joy.", "Swavik", "Souvik Das", "Watching Souvik dance was a joy."],
    ["Swavik Das led.", "Swavik", "Souvik Das", "Souvik Das led."],
    ["Our House Captain Swavik led.", "Swavik", "Souvik Das", "Our House Captain Souvik led."],
    ["Swavik Das led.", "Swavik", "Souvik Kumar Das", "Souvik Das led."],
  ])("\"%s\": an everyday word, also first in a sentence, and the child's own surname are no half of a wrong name", (box, word, child, after) => {
    expect(putName(box, nameChange(box, word, child)!)).toBe(after);
  });

  it.each([
    "Raj Kumar sang.", "Today Raj Kumar sang.", "On Annual Day Raj Kumar sang.", "Strengths:\nRaj Kumar sings well.",
    "S Kumar sang.", "S. Kumar sang.", "Today S Kumar sang.", "Raj K. Kumar sang.", "Kumar B sang.", "Kumar B. Rao sang.", "S-Kumar sang.",
    "Bharat Kumar sang.", "Meet Kumar sang.", "Kumar Dash sang.",
  ])("\"%s\" is somebody else's name, so no \"Kunal\" is offered for its \"Kumar\" when Kunal Verma was meant", (box) => {
    expect(nameChange(box, "Kumar", "Kunal Verma")).toBeNull();
  });

  it.each([
    ["And Rosh sang.", "Rosh", "Anand Rakesh", "And Rakesh sang."],
    ["She Laa sang.", "Laa", "Sheela Nair", "She Sheela sang."],
  ])("\"%s\": an everyday word beside the name stays, even where the two together sound like it", (box, word, child, after) => {
    expect(putName(box, nameChange(box, word, child)!)).toBe(after);
  });

  it("is nothing rather than half a name: \"Subha-Zqxtr\" is never made \"Subhashree-Zqxtr\"", () => {
    expect(nameChange("Subha-Zqxtr sang.", "Subha", "Subhashree Mohanty")).toBeNull();
  });

  it("is nothing when the word is not there, or is the child's name already", () => {
    expect(nameChange("He reads well.", "Prabhbar", "Prajwal Gowda")).toBeNull();
    expect(nameChange("Prajwal reads well.", "Prajwal", "Prajwal Gowda")).toBeNull();
  });
});
