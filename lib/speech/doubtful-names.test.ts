import { describe, expect, it } from "vitest";
import { doubtfulNames, nameChange, nameHeard, putName, stillSays } from "./doubtful-names";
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
  ])("\"%s\" with %s meant for %s", (box, word, child, after) => {
    expect(putName(box, nameChange(box, word, child)!)).toBe(after);
  });

  it("changes the words wherever they stand, and never part of another word", () => {
    const change = { heard: "Faz", written: "Faiz" };
    expect(putName("Faz ran. Fazil helped Faz.", change)).toBe("Faiz ran. Fazil helped Faiz.");
  });

  it("goes away once the teacher has changed the word herself", () => {
    expect(stillSays("Prabhbar's attention drifts.", "Prabhbar")).toBe(true);
    expect(stillSays("Prajwal's attention drifts.", "Prabhbar")).toBe(false);
  });

  it("is nothing rather than half a name: \"Subha-Zqxtr\" is never made \"Subhashree-Zqxtr\"", () => {
    expect(nameChange("Subha-Zqxtr sang.", "Subha", "Subhashree Mohanty")).toBeNull();
  });

  it("is nothing when the word is not there, or is the child's name already", () => {
    expect(nameChange("He reads well.", "Prabhbar", "Prajwal Gowda")).toBeNull();
    expect(nameChange("Prajwal reads well.", "Prajwal", "Prajwal Gowda")).toBeNull();
  });
});
