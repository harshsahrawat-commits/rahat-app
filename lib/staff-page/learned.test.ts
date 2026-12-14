import { describe, expect, it } from "vitest";
import { findStaffLines, type LearnedRegister, type LearnedReply, type LearnedSubstitution } from "./learned";

// The nightly checks behind Part B of Mrs Sharma's page (teacher; Class
// teacher of 8-B): fixed code that finds how she works from her work records,
// never a line that counts lateness (Harsh, 14 December 2026, answer 3b (a)).

const sub = (id: string, on: string, groupId = "maths-8b"): LearnedSubstitution => ({ id, on, groupId });
/** Her first mark of 8-B's attendance register that day, at an India time "HH:MM". */
const reg = (n: number, time: string, sectionId = "8-b"): LearnedRegister => {
  const day = `2026-11-${String(n).padStart(2, "0")}`;
  return { attendanceId: `a${n}`, sectionId, day, at: new Date(`${day}T${time}:00+05:30`).toISOString() };
};
const reply = (n: number, sent: string, answered: string): LearnedReply => ({
  requestId: `r${n}`,
  sentAt: new Date(`${sent}+05:30`).toISOString(),
  answeredAt: new Date(`${answered}+05:30`).toISOString(),
});
const none = { substitutions: [], registers: [], replies: [] };

describe("the nightly checks for Part B of a staff member's page", () => {
  it("Mrs Sharma took three substitutions for 8-B Maths, so her page says she is usually its substitute, proved by those three", () => {
    const found = findStaffLines({ ...none, substitutions: [sub("s3", "2026-11-20"), sub("s1", "2026-10-02"), sub("s2", "2026-11-03"), sub("s9", "2026-11-04", "english-7a")] });
    expect(found).toEqual([
      {
        kind: "usual_substitution",
        key: "usual_substitution:maths-8b",
        facts: { groupId: "maths-8b", times: 3, firstOn: "2026-10-02", latestOn: "2026-11-20" },
        substitution_ids: ["s1", "s2", "s3"],
        attendance_ids: [],
        request_ids: [],
      },
    ]);
  });

  it("Two substitutions for one group are not yet a pattern", () => {
    expect(findStaffLines({ ...none, substitutions: [sub("s1", "2026-10-02"), sub("s2", "2026-11-03")] })).toEqual([]);
  });

  it("Mrs Sharma takes 8-B's attendance register around 8:10 am on most of 12 days, so the line gives that time of day and the days that show it", () => {
    const times = ["08:05", "08:10", "08:12", "08:09", "08:15", "08:08", "08:11", "08:07", "08:10", "08:14", "10:40", "08:06"];
    const found = findStaffLines({ ...none, registers: times.map((t, i) => reg(i + 2, t)) });
    expect(found).toHaveLength(1);
    expect(found[0]).toMatchObject({ kind: "register_time", key: "register_time:8-b", facts: { sectionId: "8-b", minutes: 8 * 60 + 10, days: 11, firstOn: "2026-11-02", latestOn: "2026-11-13" } });
    // The day she took it at 10:40 is not part of "usually", so it is not its proof.
    expect(found[0].attendance_ids).not.toContain("a12");
    expect(found[0].attendance_ids).toHaveLength(11);
  });

  it("A register taken at no usual time makes no line, and nine days are too few", () => {
    const scattered = ["07:50", "09:10", "11:30", "08:10", "12:40", "10:05", "08:45", "13:10", "09:55", "07:30"];
    expect(findStaffLines({ ...none, registers: scattered.map((t, i) => reg(i + 2, t)) })).toEqual([]);
    expect(findStaffLines({ ...none, registers: Array.from({ length: 9 }, (_, i) => reg(i + 2, "08:10")) })).toEqual([]);
  });

  it("Mrs Sharma answered five of six parents' messages the same day, so her page says she usually does, proved by those five only", () => {
    const replies = [
      reply(1, "2026-11-02T09:00:00", "2026-11-02T15:00:00"),
      reply(2, "2026-11-04T18:30:00", "2026-11-04T21:00:00"),
      reply(3, "2026-11-06T08:00:00", "2026-11-06T08:20:00"),
      reply(4, "2026-11-09T12:00:00", "2026-11-09T13:00:00"),
      reply(5, "2026-11-11T07:00:00", "2026-11-11T19:00:00"),
      reply(6, "2026-11-12T22:00:00", "2026-11-13T09:00:00"),
    ];
    expect(findStaffLines({ ...none, replies })).toEqual([
      {
        kind: "parent_replies",
        key: "parent_replies",
        facts: { sameDay: 5, firstOn: "2026-11-02", latestOn: "2026-11-11" },
        substitution_ids: [],
        attendance_ids: [],
        request_ids: ["r1", "r2", "r3", "r4", "r5"],
      },
    ]);
  });

  it("A teacher who answers parents on the next day gets no line at all: Part B never says she was slow", () => {
    const replies = Array.from({ length: 6 }, (_, i) => reply(i + 1, `2026-11-0${i + 2}T16:00:00`, `2026-11-0${i + 3}T09:00:00`));
    expect(findStaffLines({ ...none, replies })).toEqual([]);
  });

  it("Answers are judged by the day in India: a message at 4 am answered at 6 am the same morning counts", () => {
    // 4 am India is the evening before in UTC (22:30), 6 am is the same day (00:30): a UTC day would split them.
    const replies = Array.from({ length: 5 }, (_, i) => reply(i + 1, `2026-11-1${i}T04:00:00`, `2026-11-1${i}T06:00:00`));
    expect(findStaffLines({ ...none, replies })[0]?.request_ids).toHaveLength(5);
  });

  it("Answers are judged by the day in India: a message at 11 pm answered at 12:30 am, after midnight, is the next day", () => {
    // Both moments fall on the same UTC day (17:30 and 19:00), so a UTC day would wrongly count them.
    const replies = Array.from({ length: 5 }, (_, i) => reply(i + 1, `2026-11-1${i}T23:00:00`, `2026-11-1${i + 1}T00:30:00`));
    expect(findStaffLines({ ...none, replies })).toEqual([]);
  });

  it("No work records, no lines: a new teacher's Part B stays empty", () => {
    expect(findStaffLines(none)).toEqual([]);
  });
});
