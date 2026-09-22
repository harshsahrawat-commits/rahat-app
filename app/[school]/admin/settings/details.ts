/**
 * The school's details in Settings: its name, its board and its UDISE code,
 * the three columns `schools` has held since June (migration
 * 20260627120001). The checks here are shared by the form and by
 * saveSchoolDetails (app/actions/setup-settings.ts). Pure, so details.test.ts
 * tests them directly.
 *
 * The board is the school's own words. Rahat offers a few one-tap
 * suggestions, and the school can always type something else: nothing
 * national is built in (docs/school-architecture.md, part 11), and nothing in
 * Rahat reads the board or the UDISE code yet. The name is what parents see
 * beside their child.
 *
 * The database does not check these columns, so these checks are the only
 * ones; the limits are generous.
 */

import { cleanName } from "@/lib/school/validate";
import { FIELD_LIMITS, tooLong } from "@/lib/text-input";

/** One tap fills the box with one of these; any other board is typed. Suggestions only, never a list to choose from. */
export const BOARD_SUGGESTIONS = ["CBSE", "CISCE", "State board", "IB", "Cambridge", "NIOS"] as const;

/** A UDISE code as it is written in the government's records: 11 digits. */
export const UDISE_DIGITS = 11;

export type DetailsInput = { name: string; board: string; udise: string };

export type DetailsCheck =
  | { ok: true; name: string; board: string | null; udise: string | null }
  | { ok: false; field: "name" | "board" | "udise"; reason: "missing" | "too_long" | "not_udise" };

/**
 * The details as they are stored: the name and board trimmed, with runs of
 * spaces folded; an empty board or UDISE code is none (null); a UDISE code
 * typed with spaces or dashes ("0914 0100 105") keeps only its digits.
 */
export function checkSchoolDetails(input: Partial<DetailsInput> | null | undefined): DetailsCheck {
  const name = cleanName(input?.name);
  if (name === "") return { ok: false, field: "name", reason: "missing" };
  if (tooLong(name, FIELD_LIMITS.schoolName)) return { ok: false, field: "name", reason: "too_long" };

  const board = cleanName(input?.board);
  if (tooLong(board, FIELD_LIMITS.board)) return { ok: false, field: "board", reason: "too_long" };

  const udise = String(input?.udise ?? "").replace(/[\s-]/g, "");
  if (udise !== "" && !new RegExp(`^[0-9]{${UDISE_DIGITS}}$`).test(udise)) {
    return { ok: false, field: "udise", reason: "not_udise" };
  }

  return { ok: true, name, board: board === "" ? null : board, udise: udise === "" ? null : udise };
}
