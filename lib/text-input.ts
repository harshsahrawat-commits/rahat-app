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
 * The schema columns are plain `text` (no DB-level limit), so this is the
 * primary defense. A future hardening pass could add `CHECK (length(...) < N)`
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
