import { describe, expect, it } from "vitest";
import { TEACHER_TOLD_WORDS, teacherToldFrom } from "./teacher-told";

/** How the new-child email to the Class teacher went, as the page says it after admitting (#324). */

describe("the Class teacher's email after admitting", () => {
  it("reads back only the three words admitting puts in the address", () => {
    expect(teacherToldFrom("sent")).toBe("sent");
    expect(teacherToldFrom("no_class_teacher")).toBe("no_class_teacher");
    expect(teacherToldFrom("not_sent")).toBe("not_sent");
    expect(teacherToldFrom("maybe")).toBeNull();
    expect(teacherToldFrom(["sent", "sent"])).toBeNull();
    expect(teacherToldFrom(undefined)).toBeNull();
  });

  it("asks the office to tell the Class teacher another way when the email failed", () => {
    expect(TEACHER_TOLD_WORDS.not_sent).toBe("Couldn't email their Class teacher about the new child. Tell them another way.");
  });
});
