/**
 * The school's details in Settings: its name, its board and its UDISE code,
 * the three columns `schools` has held since June (migration
 * 20260627120001), and the board's affiliation number (migration
 * 20261202120000), which the cover page of a leaving child's school transfer
 * package prints. The checks here are shared by the form and by
 * saveSchoolDetails (app/actions/setup-settings.ts). Pure, so details.test.ts
 * tests them directly.
 *
 * The board is the school's own words. Rahat offers a few one-tap
 * suggestions, and the school can always type something else: nothing
 * national is built in (docs/school-architecture.md, part 11), and the cover
 * page of a leaving child's transfer package prints the board, the UDISE
 * code and the affiliation number. The name is what parents see
 * beside their child.
 *
 * The database does not check the first three columns, so these checks are
 * the only ones there; the limits are generous. The affiliation number's
 * limit matches the database's own check.
 */

import { cleanName } from "@/lib/school/validate";
import { FIELD_LIMITS, tooLong } from "@/lib/text-input";

/** One tap fills the box with one of these; any other board is typed. Suggestions only, never a list to choose from. */
export const BOARD_SUGGESTIONS = ["CBSE", "CISCE", "State board", "IB", "Cambridge", "NIOS"] as const;

/** A UDISE code as it is written in the government's records: 11 digits. */
export const UDISE_DIGITS = 11;

/** The board's affiliation number, as the cover page of a leaving child's transfer package prints it (L8c): at most this long. */
export const AFFILIATION_MAX = 40;

/**
 * What the form sends. `affiliation` is left out by callers that do not show
 * it (Rahat's own changes to the name or board), and then stays as it is.
 */
export type DetailsInput = { name: string; board: string; udise: string; affiliation?: string };

export type DetailsCheck =
  | { ok: true; name: string; board: string | null; udise: string | null; affiliation?: string | null }
  | { ok: false; field: "name" | "board" | "udise" | "affiliation"; reason: "missing" | "too_long" | "not_udise" };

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

  const checked = { ok: true as const, name, board: board === "" ? null : board, udise: udise === "" ? null : udise };
  if (input?.affiliation === undefined) return checked;
  // The affiliation number is the board's own, such as "2130456" or "KA-123/2019": kept as typed, trimmed (schools_affiliation_no_check).
  const affiliation = cleanName(input.affiliation);
  if (affiliation.length > AFFILIATION_MAX) return { ok: false, field: "affiliation", reason: "too_long" };
  return { ...checked, affiliation: affiliation === "" ? null : affiliation };
}
