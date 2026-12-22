import { describe, expect, it } from "vitest";
import { soundPattern, soundsLike, soundWords } from "./heard-names";

describe("a child's name as the speech service may spell it (#1536)", () => {
  it("takes Kabeer as Kabir, as marks dictation does, the name's words in any order", () => {
    expect(soundsLike("Kabeer", "Kabir Test")).toBe(true);
    expect(soundsLike("Kabeer Test", "Kabir Test")).toBe(true);
    expect(soundsLike("Test Kabeer", "Kabir Test")).toBe(true);
    expect(soundsLike("Pooja", "Puja Rao")).toBe(true);
    expect(soundsLike("Laxmi", "Lakshmi Venkataraman")).toBe(true);
    expect(soundsLike("Kabeer", "Kabīr Test")).toBe(true);
    expect(soundsLike("Krishna", "Kṛiṣhṇa Rao")).toBe(true);
    expect(soundsLike("Vithal", "Viṭhal Rao")).toBe(true);
    expect(soundsLike("Vitthal", "Viṭṭhal Rao")).toBe(true);
    expect(soundsLike("Nilkanth", "Nīlkaṇṭh Rao")).toBe(true);
    expect(soundsLike("Lakshmi", "Lakṣhmi Rao")).toBe(true);
  });

  it("takes no other name, no part of a word, and no word twice", () => {
    expect(soundsLike("Kabul", "Kabir Test")).toBe(false);
    expect(soundsLike("Kabeer", "Kabirdas Test")).toBe(false);
    expect(soundsLike("Riyaan", "Riya Kapoor")).toBe(false);
    expect(soundsLike("Kabeer Kabeer", "Kabir Test")).toBe(false);
  });

  it("leaves a name in Devanagari, or an admission number, to be compared as written", () => {
    expect(soundWords("कबीर")).toBeNull();
    expect(soundWords("DEV-003")).toBeNull();
    expect(soundWords("DEV003")).toBeNull();
    expect(soundsLike("DEV003", "Dev Shah")).toBe(false);
    expect(soundsLike("कबीर", "कबीर")).toBe(false);
  });

  it("reads every spelling that sounds the same from the database, as a whole word, and no other", () => {
    const finds = (said: string, name: string) => soundWords(said)!.every((key) => new RegExp(soundPattern(key), "i").test(name));
    for (const [said, name] of [
      ["Kabeer", "Kabir Test"],
      ["Kabir", "Kabeer Shah"],
      ["Pooja", "Puja Rao"],
      ["Lakshmi", "Laxmi Iyer"],
      ["Laxmi", "Lakshmi Venkataraman"],
      ["Smita", "Smitha Nair"],
      ["Arav", "Aarav Mehta"],
      ["Wasim", "Vasim Khan"],
      ["Farhan", "Pharhan Ali"],
      ["Siddharth", "Sidharth Rao"],
      ["Dsouza", "Joel D'Souza"],
      ["Dsouza", "Joel D’Souza"],
      ["Dsouza", "Joel D`Souza"],
      ["Kabeer", "Kabīr Test"],
      ["Kabeer", "Kabīr Test"],
      ["Rene", "René Pinto"],
      ["Krishna", "Kṛiṣhṇa Rao"],
      ["Krishna", "Kr\u0323is\u0323hn\u0323a Rao"],
      ["Vithal", "Viṭhal Rao"],
      ["Vitthal", "Viṭṭhal Rao"],
      ["Nilkanth", "Nīlkaṇṭh Rao"],
      ["Nilkanth", "Ni\u0304lkan\u0323t\u0323h Rao"],
      ["Lakshmi", "Lakṣhmi Rao"],
      ["Farhan", "P̣harhan Ali"],
    ]) {
      expect(finds(said!, name!), `${said} in ${name}`).toBe(true);
    }
    expect(finds("Kabeer", "Kabirdas Test")).toBe(false);
    expect(finds("Kabir", "Akabir Test")).toBe(false);
  });
});
