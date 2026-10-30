// The place-in-class check (issue #96), with the cases the retired drafter's
// tests held: the words that rank a child are caught, and the class average,
// scores and ordinary ordinals are left alone.
import { describe, it, expect } from "vitest";
import { findRankPhrase } from "./place-in-class";

describe("findRankPhrase — a child's place in the class never reaches a parent", () => {
  it("catches the word itself", () => {
    for (const remark of [
      "Rohan ranked third in PT2.",
      "His rank this term was good.",
      "Her position in the class improved.",
    ]) {
      expect(findRankPhrase(remark), remark).not.toBeNull();
    }
  });

  it("catches a place in the class or Section", () => {
    for (const remark of [
      "Rohan was first in the class in PT2.",
      "Aanya scored the highest marks in the whole class.",
      "He is among the best of his Section.",
      "She was at the top of her class this term.",
      "Rohan was the only one in the class to score full marks.",
    ]) {
      expect(findRankPhrase(remark), remark).not.toBeNull();
    }
  });

  it("catches a place within a group", () => {
    for (const remark of [
      "Rohan is in the top five this term.",
      "Aanya finished among the top ten.",
      "Her result puts her in the bottom half.",
      "Rohan topped the class in Hindi.",
    ]) {
      expect(findRankPhrase(remark), remark).not.toBeNull();
    }
  });

  it("catches a place given as a finishing position", () => {
    for (const remark of [
      "Rohan came third in PT2.",
      "Aanya stood first this term.",
      "Rohan was 30th in PT2.",
      "He placed thirty-third this term.",
      "She finished last in the half-yearly.",
    ]) {
      expect(findRankPhrase(remark), remark).not.toBeNull();
    }
  });

  it("catches a head count of the class and a standing against most of it", () => {
    for (const remark of [
      "Rohan scored higher than 30 out of 36 students.",
      "He was 5th of the 36 children in Class 8.",
      "Aanya is ahead of most of her classmates.",
      "Rohan did better than most children in the class.",
    ]) {
      expect(findRankPhrase(remark), remark).not.toBeNull();
    }
  });

  it("leaves the class average, scores and ordinary ordinals alone", () => {
    for (const remark of [
      "Rohan scored 78 in PT2, above the class average of 71.",
      "Aanya scored 41 out of 50 in the class test.",
      "Rohan's marks eased in the second half of the term.",
      "This was the second term in which her attendance held at 95 percent.",
      "Rohan was both punctual and attentive, and scored 40.",
      "The class teacher noted steady work in the first unit test.",
      "Aanya has had only two graded assessments so far this term.",
      "Rohan is often the first to answer questions.",
    ]) {
      expect(findRankPhrase(remark), remark).toBeNull();
    }
  });
});
