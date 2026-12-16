import { describe, expect, it } from "vitest";
import { createMockSupabase } from "@/lib/test-utils/supabase-mock";
import { toldItems } from "@/lib/waiting/told-items";
import { patternToldLine, patternWrongLine, readChildPageLines, RAHAT_LINES_COPY } from "./child-page-lines";

// What a child's memory page shows from Rahat: lines repeating notes, each
// naming its note's writer, and pattern lines worded from their numbers.
// Who reads which row is the database's rule (supabase/rls.integration.test.ts);
// this reads what the database hands the reader.

const SCHOOL = "school-1";
const AARAV = "aarav";

describe("Rahat's lines on Aarav's memory page", () => {
  it("shows Mr Rao's note as 'Mother prefers calls after 6 pm', from Mr Rao's note, and Maths falling worded from its marks", async () => {
    const supabase = createMockSupabase({
      responses: {
        "child_note_lines.select": { data: [{ id: "l1", body: "Mother prefers calls after 6 pm.", note_id: "n1", record_notes: { writer_name: "Mr Rao", about_on: "2026-12-14" } }] },
        "child_patterns.select": {
          data: [
            {
              id: "p1",
              kind: "marks_falling",
              facts: { subject: "Maths", scores: [52, 44, 38], max: 100, dates: ["2026-11-02", "2026-11-16", "2026-12-01"] },
              found_on: "2026-12-14",
            },
          ],
        },
      },
    });

    const shown = await readChildPageLines(supabase as never, SCHOOL, AARAV, "Aarav", "nextgen");

    expect(shown.lines).toEqual([{ id: "l1", text: "Mother prefers calls after 6 pm.", from: "From Mr Rao's note of 14 Dec" }]);
    expect(shown.patterns).toEqual([{ id: "p1", text: "Maths fell in each of Aarav's last three tests: 52, 44, 38", proof: "Tests on 2 Nov, 16 Nov, 1 Dec", href: "#child-marks" }]);
    expect(supabase.callsFor("child_note_lines")).toContainEqual(expect.objectContaining({ method: "eq", args: ["student_id", AARAV] }));
    expect(supabase.callsFor("child_patterns")).toContainEqual(expect.objectContaining({ method: "eq", args: ["student_id", AARAV] }));
  });

  it("Plan check 8: 'Absent on 4 of the last 6 Mondays' says Rahat told Aarav's family, for 3-A's school team, and Mrs Sharma's marks line says she told them", async () => {
    const MONDAYS = { id: "p2", kind: "weekday_absence", facts: { weekday: 1, absent: 4, of: 6, dates: ["2026-11-02", "2026-12-07"] }, found_on: "2026-12-14" };
    const ENGLISH = { id: "p3", kind: "marks_falling", facts: { subject: "English", scores: [52, 44, 38], max: 100, dates: ["2026-11-02", "2026-11-16", "2026-12-01"] }, found_on: "2026-12-13" };
    const supabase = createMockSupabase({
      responses: {
        "child_note_lines.select": { data: [] },
        "child_patterns.select": { data: [MONDAYS, ENGLISH] },
        "pattern_tellings.select": {
          data: [
            { id: "t1", pattern_id: "p2", words: "Absent on 4 of the last 6 Mondays", sent_as: "rahat", sent_by_name: null, section_label: "3-A", sent_at: "2026-12-14T04:00:00Z", wrong_at: null },
            { id: "t2", pattern_id: "p3", words: "English fell", sent_as: "class_teacher", sent_by_name: "Mrs Sharma", section_label: "3-A", sent_at: "2026-12-13T10:00:00Z", wrong_at: null },
            // A line told before it ended and was found again: not this line.
            { id: "t0", pattern_id: "p-old", words: "Absent for 5 days", sent_as: "rahat", sent_by_name: null, section_label: "3-A", sent_at: "2026-11-01T04:00:00Z", wrong_at: null },
          ],
        },
      },
    });
    const shown = await readChildPageLines(supabase as never, SCHOOL, AARAV, "Aarav", "nextgen", new Date("2026-12-15T06:00:00Z"));
    const [mondays, english] = shown.patterns;
    expect(mondays!.told).toEqual({ tellingId: "t1", byRahat: true, sentByName: null, sectionLabel: "3-A", sentAt: "2026-12-14T04:00:00Z", wrongAt: null });
    expect(patternToldLine(mondays!.told!)).toBe("Rahat told the family on Monday, 14 December 2026, for 3-A's school team.");
    expect(patternToldLine(english!.told!)).toBe("Mrs Sharma told the family on Sunday, 13 December 2026.");
    expect(patternWrongLine(mondays!.told!)).toBeNull();
    // Once marked, a note goes to its writer and a pattern line to the Class
    // teacher (tell_parent_direct_open(), 20261111040000 and 20261214070000),
    // so the words promise only that a teacher is asked first.
    expect(patternWrongLine({ ...mondays!.told!, wrongAt: "2026-12-15T06:00:00Z" })).toBe(
      `Marked "shouldn't have gone" on Tuesday, 15 December 2026. Rahat no longer tells families at this school on its own; a teacher is asked first.`,
    );
    // Both lines are shown above, and the old one is past the family's 30 days: nothing told stands alone.
    expect(shown.told).toEqual([]);
    expect(supabase.callsFor("pattern_tellings")).toContainEqual(expect.objectContaining({ method: "eq", args: ["state", "sent"] }));
    expect(supabase.callsFor("pattern_tellings")).toContainEqual(expect.objectContaining({ method: "eq", args: ["student_id", AARAV] }));
  });

  it("What Rahat told Aarav's family stays on his page with 'Shouldn't have gone' after the Mondays line ends or Mrs Sharma hides it, for the family's 30 days", async () => {
    const supabase = createMockSupabase({
      responses: {
        "child_note_lines.select": { data: [] },
        // The Mondays line ended (or she pressed Not useful), so the database no longer hands it to her.
        "child_patterns.select": { data: [] },
        "pattern_tellings.select": {
          data: [
            { id: "t1", pattern_id: "p2", words: "Absent on 4 of the last 6 Mondays", sent_as: "rahat", sent_by_name: null, section_label: "3-A", sent_at: "2026-12-14T04:00:00Z", wrong_at: null },
            { id: "t0", pattern_id: "p-old", words: "Absent for 5 days", sent_as: "rahat", sent_by_name: null, section_label: "3-A", sent_at: "2026-11-01T04:00:00Z", wrong_at: null },
          ],
        },
      },
    });
    const shown = await readChildPageLines(supabase as never, SCHOOL, AARAV, "Aarav", "nextgen", new Date("2026-12-21T06:00:00Z"));
    expect(shown.patterns).toEqual([]);
    expect(shown.told).toEqual([
      {
        words: "Absent on 4 of the last 6 Mondays",
        told: { tellingId: "t1", byRahat: true, sentByName: null, sectionLabel: "3-A", sentAt: "2026-12-14T04:00:00Z", wrongAt: null },
      },
    ]);
    expect(RAHAT_LINES_COPY.toldHeading).toBe("Told the family");
  });

  it("keeps what the family was told on Aarav's page exactly as long as the family's own list keeps it, by days in India", async () => {
    // At 11:30 am on 21 December in India the family keeps what came from 22 November on:
    // a line sent at 10:30 pm on 21 November has just left their list, one sent at 1:30 am on 22 November has not.
    const rows = [
      { id: "t-gone", pattern_id: "p-a", words: "Absent for 5 days", sent_as: "rahat", sent_by_name: null, section_label: "3-A", sent_at: "2026-11-21T17:00:00Z", wrong_at: null },
      { id: "t-kept", pattern_id: "p-b", words: "Absent on 4 of the last 6 Mondays", sent_as: "rahat", sent_by_name: null, section_label: "3-A", sent_at: "2026-11-21T20:00:00Z", wrong_at: null },
    ];
    const now = new Date("2026-12-21T06:00:00Z");
    const supabase = createMockSupabase({
      responses: { "child_note_lines.select": { data: [] }, "child_patterns.select": { data: [] }, "pattern_tellings.select": { data: rows } },
    });
    const staff = await readChildPageLines(supabase as never, SCHOOL, AARAV, "Aarav", "nextgen", now);
    const family = toldItems(
      { id: AARAV, fullName: "Aarav Mehta" },
      rows.map((r) => ({ id: r.id, studentId: AARAV, about: "pattern" as const, words: r.words, fromRahat: true, sentByName: null, sectionLabel: r.section_label, sentAt: r.sent_at })),
      "2026-12-21",
    );
    expect(staff.told.map((t) => t.told.tellingId)).toEqual(["t-kept"]);
    expect(family.map((f) => f.detail)).toEqual(staff.told.map((t) => t.words));
  });

  it("an attendance pattern names the days behind it", async () => {
    const supabase = createMockSupabase({
      responses: {
        "child_note_lines.select": { data: [] },
        "child_patterns.select": {
          data: [
            {
              id: "p2",
              kind: "weekday_absence",
              facts: { weekday: 1, absent: 4, of: 6, dates: ["2026-11-02", "2026-11-09", "2026-11-16", "2026-11-23", "2026-11-30", "2026-12-07"] },
              found_on: "2026-12-14",
            },
          ],
        },
      },
    });
    const shown = await readChildPageLines(supabase as never, SCHOOL, AARAV, "Aarav", "nextgen");
    expect(shown.patterns).toEqual([{ id: "p2", text: "Absent on 4 of the last 6 Mondays", proof: "Mondays from 2 Nov to 7 Dec", href: "/nextgen/students/aarav/attendance?line=p2" }]);
  });

  it("a long absence names the first and last school day behind it, in that order", async () => {
    const supabase = createMockSupabase({
      responses: {
        "child_note_lines.select": { data: [] },
        "child_patterns.select": {
          data: [{ id: "p3", kind: "long_absence", facts: { days: 6, from: "2026-12-02", to: "2026-12-09" }, found_on: "2026-12-14" }],
        },
      },
    });
    const shown = await readChildPageLines(supabase as never, SCHOOL, AARAV, "Aarav", "nextgen");
    expect(shown.patterns).toHaveLength(1);
    expect(shown.patterns[0].proof).toBe("School days from 2 Dec to 9 Dec");
  });

  it("Aarav's attendance under his Class's rule shows, naming the marked days it counts", async () => {
    const supabase = createMockSupabase({
      responses: {
        "child_note_lines.select": { data: [] },
        "child_patterns.select": {
          data: [
            {
              id: "p4",
              kind: "attendance_below_rule",
              facts: { rule_id: "r1", min_percent: 75, percent: 70.4, present: 57, marked: 81, until: "2027-01-01" },
              found_on: "2026-12-14",
            },
          ],
        },
      },
    });
    const shown = await readChildPageLines(supabase as never, SCHOOL, AARAV, "Aarav", "nextgen");
    expect(shown.patterns).toEqual([
      { id: "p4", text: "Present on 70.4% of school days to 1 Jan; the Class's rule is 75%", proof: "81 school days marked to 1 Jan", href: "/nextgen/students/aarav/attendance?line=p4" },
    ]);
  });

  it("Check 3 (Harsh, 16 December 2026): each attendance line opens Aarav's attendance with that line named, and the Maths line keeps opening his marks", async () => {
    const supabase = createMockSupabase({
      responses: {
        "child_note_lines.select": { data: [] },
        "child_patterns.select": {
          data: [
            { id: "p1", kind: "marks_falling", facts: { subject: "Maths", scores: [52, 44, 38], max: 100, dates: ["2026-11-02", "2026-11-16", "2026-12-01"] }, found_on: "2026-12-14" },
            { id: "p2", kind: "weekday_absence", facts: { weekday: 1, absent: 4, of: 6, dates: ["2026-11-09", "2026-12-14"] }, found_on: "2026-12-14" },
            { id: "p3", kind: "long_absence", facts: { days: 6, from: "2026-12-02", to: "2026-12-09" }, found_on: "2026-12-14" },
            { id: "p4", kind: "attendance_below_rule", facts: { rule_id: "r1", min_percent: 75, percent: 70.4, present: 57, marked: 81, until: "2027-01-01" }, found_on: "2026-12-14" },
          ],
        },
      },
    });
    const shown = await readChildPageLines(supabase as never, SCHOOL, AARAV, "Aarav", "nextgen", new Date());
    expect(shown.patterns.map((p) => p.href)).toEqual([
      "#child-marks",
      "/nextgen/students/aarav/attendance?line=p2",
      "/nextgen/students/aarav/attendance?line=p3",
      "/nextgen/students/aarav/attendance?line=p4",
    ]);
  });

  it("a failed read is an error, never an empty page", async () => {
    const supabase = createMockSupabase({ responses: { "child_note_lines.select": { error: { message: "denied", code: "42501" } }, "child_patterns.select": { data: [] } } });
    await expect(readChildPageLines(supabase as never, SCHOOL, AARAV, "Aarav", "nextgen")).rejects.toThrow();
  });

  it("buttons are one word or two: Wrong and Not useful", () => {
    expect(RAHAT_LINES_COPY.wrong).toBe("Wrong");
    expect(RAHAT_LINES_COPY.notUseful).toBe("Not useful");
  });
});
