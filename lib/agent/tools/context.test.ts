// Whether the person's own words name a Section, so a child's name is judged over that Section's children alone and not
// over every child they could mean (#1550). Found in the review of #1636: "roll 4 a medical leave" was read as naming
// 4-A, while "four A", "class 4 section A", "IV A", and "8-A" for a school that writes VIII-A were not read at all.
import { describe, expect, it } from "vitest";
import { onPageOf, sectionNamedIn } from "./context";

describe("whether the person's words name a Section", () => {
  it.each([
    ["Mark Sweta absent in 4-A today", "4-A"],
    ["Mark Sweta absent in 4A today", "4-A"],
    ["Mark Sweta absent in 4 - A today", "4-A"],
    ["Mark Sweta absent in 4 a", "4-A"],
    ["Mark Sweta absent in 4 A.", "4-A"],
    ["4 A, Sweta absent", "4-A"],
    ["Open 4-A's register", "4-A"],
    ["Mark Sweta absent in four A", "4-A"],
    ["Mark Sweta absent in class 4 section A today", "4-A"],
    ["Mark Sweta absent in class four a today", "4-A"],
    ["Mark Sweta absent in section 4 a today", "4-A"],
    ["Mark Sweta absent in IV A", "4-A"],
    ["Mark Sweta absent in IV-A today", "4-A"],
    ["Mark Sweta absent in 8-A today", "VIII-A"],
    ["Mark Sweta absent in eight A", "VIII-A"],
    ["Mark Sweta absent in 4 B today", "4-B"],
    ["Mark Sweta absent in Class 4, Section A today", "4-A"],
    ["Mark Sweta absent in 4 a\nand Kabir in 4-B", "4-A"],
    ["Mark Sweta absent in Nursery today", "Nursery"],
    ["4-अ में स्वेता अनुपस्थित", "4-अ"],
    ["Mark Sweta absent in 4 A today", "4-A"],
    ["4 A Sweta absent", "4-A"],
    ["४-A में स्वेता अनुपस्थित", "4-A"],
  ])("reads \"%s\" as naming %s", (words, label) => {
    expect(sectionNamedIn(words, label)).toBe(true);
  });

  it.each([
    ["Give roll 4 a medical leave today", "4-A"],
    ["roll 4 a 15", "4-A"],
    ["Roll no. 4 a medical leave", "4-A"],
    ["Roll number 4 a 15", "4-A"],
    ["Give Riya of 4 a medical leave", "4-A"],
    ["Sweta came at 4 a.m. today", "4-A"],
    ["Mark Sweta absent in 4-A1 today", "4-A"],
    ["Mark Sweta absent in 14-A today", "4-A"],
    ["Mark Sweta absent in B4-A today", "4-A"],
    ["Mark Sweta absent in 4-AB today", "4-A"],
    ["Mark Sweta absent in 4-A today", "14-A"],
    ["Mark Sweta absent in 4-B today", "4-A"],
    ["Mark Sweta absent in 5-A today", "VIII-A"],
    ["4-ब में स्वेता अनुपस्थित", "4-अ"],
    ["Mark roll 4 a", "4-A"],
    ["can i a", "I-A"],
    ["Preparing for Unit Test 2", "Prep"],
    ["Mark Sweta absent in LKG today", "KG"],
  ])("does not read \"%s\" as naming %s", (words, label) => {
    expect(sectionNamedIn(words, label)).toBe(false);
  });
});

describe("whether the person asked from a page of a Section, a group or a test", () => {
  it("reads the Section's id from the page's address, also after a \"?\", as the Your Class page names its Section", () => {
    expect(onPageOf({ place: "/dev-school/your-class?section=sec-4a" }, ["sec-4a"])).toBe(true);
    expect(onPageOf({ place: "/dev-school/sections/sec-4a/attendance" }, ["sec-4a"])).toBe(true);
    expect(onPageOf({ place: "/dev-school/your-class" }, ["sec-4a"])).toBe(false);
  });
});
