/**
 * Length caps for free-text fields stored in the database.
 *
 * Why these limits exist
 * ----------------------
 * The TS types and our action-layer trim-or-null pattern catch most malformed
 * input, but neither bounds size. Until this file existed, a signed-in caller
 * (devtools, stolen session, runaway client retry) could write multi-megabyte
 * strings into `students.full_name`, `marks.notes`, etc. — RLS doesn't help
 * because it's the teacher's own row. A single oversize row degrades reads
 * for the whole tenant and balloons backups / exports.
 *
 * Most schema columns are plain `text` (no DB-level limit), so this is the
 * primary defense; the School set-up fields below are also capped in SQL. A future hardening pass could add `CHECK (length(...) < N)`
 * at the DB level.
 *
 * How the limits were picked
 * --------------------------
 * Each cap is "comfortably above the longest realistic value, well below
 * abuse." Indian school data we've seen so far:
 *
 *   - Full names with honorifics + multiple given names: 30–55 chars typical,
 *     occasionally 70 chars. 80 leaves headroom.
 *   - Roll numbers: usually 1–5 chars ("01" / "4A-12"); 16 covers any school's
 *     compound format.
 *   - Admission numbers: NCS Delhi uses 6 digits; some schools use longer
 *     formats with hyphens or year prefixes. 32 is generous.
 *   - Class names ("Class 4-A", "Hindi Section 2"): rarely above 30 chars.
 *   - Subjects ("Mathematics", "Social Studies", "Hindi"): rarely above 25.
 *   - Assessment names ("PT1", "Half-yearly", "Monthly Test 4"): rarely
 *     above 40. The existing code already capped this at 80; we keep it.
 *   - Notes (marks + attendance): meant for short context like "missed due
 *     to fever" — 500 chars is roughly two paragraphs, plenty.
 *
 * Microcopy convention
 * --------------------
 * Callers handle their own error messages. The brand bible's calm-voice
 * pattern is: short statement, no exclamation, no "error:" prefix. The
 * existing assessments.ts uses "That name is too long." — match that.
 */
export const FIELD_LIMITS = {
  // students
  fullName: 80,
  rollNo: 16,
  admissionNo: 32,
  fatherName: 80,
  motherName: 80,
  // parent mobiles (extraction P1.4): 10 digits normalized; 16 tolerates a
  // stray prefix/separator the model failed to strip without admitting junk
  parentMobile: 16,
  // classes
  className: 60,
  classSubject: 40,
  classSection: 16,
  // assessments
  assessmentName: 80,
  // marks + attendance
  notes: 500,
  // the admin's School set-up (step 3). These match CHECK constraints in
  // migration 20260922180000, so for these fields the database refuses an
  // over-long value too: "2026-27" or "Term I" (40), a Class's name ("Class
  // VIII", "Pre-Nursery", 40) and its short name for Section labels ("VIII",
  // 12), a Section's name ("A", "Rose", 20), a subject ("Environmental
  // Studies", 60; short "EVS", 12), and a named choice ("Second language", 40).
  sessionName: 40,
  termName: 40,
  classLevelName: 40,
  classShortName: 12,
  sectionName: 20,
  subjectName: 60,
  subjectShortName: 12,
  choiceName: 40,
  // The school's details in Settings. No CHECK in the database: "Delhi Public
  // School, Sector 45, Gurugram" fits in 100; a board such as "Board of
  // Secondary Education, Rajasthan" fits in 60.
  schoolName: 100,
  board: 60,
  // Staff (step 4a, migration 20260929120000): a designation ("Laboratory
  // Assistant", 40), a kind of account ("Bus conductor", 40) and its
  // description (600), each matching the database's CHECK.
  designationName: 40,
  kindName: 40,
  kindDescription: 600,
  // Who teaches what (step 4b, migration 20260930120000): a teaching group's
  // name ("Physics practical, batch 2", 60), a responsibility's label ("Head
  // of department", 40, the vocab label) and its code (40), and a note on an
  // assignment (200), each matching the database's CHECK.
  groupName: 60,
  responsibilityLabel: 40,
  responsibilityCode: 40,
  assignmentNote: 200,
  // The timetable (migration 20261115060000): a period's name ("Zero
  // period", 30) and a room's ("Chemistry lab, first floor", 40), each
  // matching the database's CHECK.
  periodName: 30,
  roomName: 40,
  // Staff leave (migration 20261117060000): a kind of leave's name ("Casual
  // leave", 40), matching the database's CHECK.
  leaveTypeName: 40,
  // staff leave (apply_leave(), decide_leave(): 300 characters each)
  leaveNote: 300,
  leaveDeclineReason: 300,
  // Same-day emergency leave (report_absence(), migration 20261121090000):
  // her words on what happened, 300 characters.
  emergencyNote: 300,
} as const;

/**
 * True when `value` exceeds `max` by character count.
 *
 * Callers should `.trim()` first so leading/trailing whitespace doesn't count
 * toward the limit (a name with 10 padding spaces shouldn't fail validation
 * when its trimmed form fits comfortably). This mirrors the trim-then-check
 * pattern already used everywhere in the actions layer.
 */
export function tooLong(value: string, max: number): boolean {
  return value.length > max;
}
