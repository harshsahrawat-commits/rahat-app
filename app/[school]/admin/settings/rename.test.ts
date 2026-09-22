import { describe, expect, it } from "vitest";
import { FIELD_LIMITS } from "@/lib/text-input";
import { classRenames, renameProblem } from "./rename";

/**
 * Which Classes are renamed when the word for Class changes, and the clashes
 * that stop a rename before anything is written. The action that uses these
 * is tested in app/actions/setup-settings.test.ts.
 */

const USUAL = [
  { id: "n", name: "Nursery" },
  { id: "l", name: "LKG" },
  { id: "c1", name: "Class I" },
  { id: "c2", name: "Class II" },
  { id: "c12", name: "Class XII" },
];

describe("classRenames", () => {
  it("renames only names that are the old word, a space and the rest, keeping the rest", () => {
    expect(classRenames(USUAL, "Class", "Grade")).toEqual([
      { id: "c1", from: "Class I", to: "Grade I" },
      { id: "c2", from: "Class II", to: "Grade II" },
      { id: "c12", from: "Class XII", to: "Grade XII" },
    ]);
  });

  it("leaves alone a name that only starts with the same letters, or is the word alone", () => {
    const classes = [
      { id: "a", name: "Classic Montessori" },
      { id: "b", name: "Class" },
      { id: "c", name: "class IV" },
      { id: "d", name: "Class 4 Science" },
    ];
    expect(classRenames(classes, "Class", "Standard")).toEqual([
      { id: "d", from: "Class 4 Science", to: "Standard 4 Science" },
    ]);
  });

  it("renames nothing when the word does not change", () => {
    expect(classRenames(USUAL, "Class", "Class")).toEqual([]);
  });

  it("works from any word to any other", () => {
    expect(classRenames([{ id: "g", name: "Grade 8" }], "Grade", "Class")).toEqual([
      { id: "g", from: "Grade 8", to: "Class 8" },
    ]);
  });
});

describe("renameProblem", () => {
  it("finds nothing wrong with the usual list", () => {
    const renames = classRenames(USUAL, "Class", "Grade");
    expect(renameProblem(USUAL, renames, FIELD_LIMITS.classLevelName)).toBeNull();
  });

  it("finds a new name another Class already has, whatever its case", () => {
    const classes = [...USUAL, { id: "g2", name: "grade II" }];
    const renames = classRenames(classes, "Class", "Grade");
    expect(renameProblem(classes, renames, FIELD_LIMITS.classLevelName)).toEqual({
      kind: "taken",
      rename: { id: "c2", from: "Class II", to: "Grade II" },
    });
  });

  it("finds a new name too long for a Class, as a longer word can make it", () => {
    const long = { id: "x", name: `Class ${"A".repeat(34)}` };
    expect(long.name.length).toBe(FIELD_LIMITS.classLevelName);
    const renames = classRenames([long], "Class", "Standard");
    expect(renameProblem([long], renames, FIELD_LIMITS.classLevelName)).toEqual({
      kind: "too_long",
      rename: renames[0],
    });
  });

  it("does not count a Class against its own new name", () => {
    const classes = [{ id: "c1", name: "Class I" }];
    expect(renameProblem(classes, classRenames(classes, "Class", "Grade"), 40)).toBeNull();
  });
});
