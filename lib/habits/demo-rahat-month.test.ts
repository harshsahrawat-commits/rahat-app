import { describe, expect, it } from "vitest";
import { registerSummary } from "@/lib/agent/changes/register";
import { rahatDays, rahatRegisterJob, QUESTION_MAX, type RegisterChild } from "./demo-rahat-month";

const CHILDREN: RegisterChild[] = [
  { studentId: "child-aarav", name: "Aarav Mehta", status: "present" },
  { studentId: "child-riya", name: "Riya Kapoor", status: "absent" },
  { studentId: "child-dev", name: "Dev Sharma", status: "medical_leave" },
];

describe("the 4-B Class teacher's month of Rahat jobs", () => {
  it("marks the register with Rahat on the school and exam days, but every sixth, and never on a closed day or holiday", () => {
    const days = [
      ...["2026-10-05", "2026-10-06", "2026-10-07", "2026-10-08", "2026-10-09"].map((date) => ({ date, kind: "school" as const })),
      { date: "2026-10-12", kind: "exam" as const },
      { date: "2026-10-13", kind: "holiday" as const },
      { date: "2026-10-14", kind: "closed" as const },
      ...["2026-10-15", "2026-10-16", "2026-10-19", "2026-10-20", "2026-10-21", "2026-10-22"].map((date) => ({ date, kind: "school" as const })),
    ];
    // The sixth (2026-10-12) and twelfth (2026-10-22) days the teacher opens are on the register's page.
    expect(rahatDays(days)).toEqual(["2026-10-05", "2026-10-06", "2026-10-07", "2026-10-08", "2026-10-09", "2026-10-15", "2026-10-16", "2026-10-19", "2026-10-20", "2026-10-21"]);
  });

  it("asks at 8:10 in India, naming each child, and Rahat reads the register, drafts the card and carries it out on the teacher's Approve", () => {
    const job = rahatRegisterJob("2026-10-28", "4-B", CHILDREN);
    expect(job.title).toBe("Mark 4-B's register");
    expect(job.askedAt).toBe("2026-10-28T02:40:00.000Z");
    expect(job.question).toBe("Mark 4-B's register: Aarav Mehta present, Riya Kapoor absent, Dev Sharma on medical leave");
    expect(job.steps.map((s) => [s.n, s.tool, s.does])).toEqual([
      [1, "section_attendance", "read"],
      [2, "mark_register", "draft"],
      // After the places the answer's own steps can take (STEP_STOP), as an Approve is recorded.
      [26, "mark_register", "change"],
    ]);
    expect(job.steps[1]!.input).toEqual({
      section: "4-B",
      day: "2026-10-28",
      children: [
        { child: "Aarav Mehta", status: "present" },
        { child: "Riya Kapoor", status: "absent" },
        { child: "Dev Sharma", status: "medical_leave" },
      ],
    });
    // The line "What Rahat did for you" keeps.
    expect(job.steps[2]!.summary).toBe(registerSummary("4-B", "2026-10-28", CHILDREN));
    expect(job.endedAt > job.answeredAt && job.answeredAt > job.askedAt).toBe(true);
  });

  it("keeps the teacher's words within a person's 4,000 characters, by first names when whole names are too long", () => {
    const many = Array.from({ length: 80 }, (_, i): RegisterChild => ({ studentId: `child-${i}`, name: `Child${i} Withaverylongfamilynamethatgoesonandon`, status: "present" }));
    const job = rahatRegisterJob("2026-10-28", "4-B", many);
    expect(job.question.length).toBeLessThanOrEqual(QUESTION_MAX);
    expect(job.question).toContain("Child0 present, Child1 present");
    expect(job.question).toBe(job.question.trim());
  });

  it("refuses a day with nobody on the register", () => {
    expect(() => rahatRegisterJob("2026-10-28", "4-B", [])).toThrow(/no child/);
  });
});
