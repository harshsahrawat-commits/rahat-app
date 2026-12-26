/**
 * A child's gender and category, as every page offers and shows them.
 *
 * CBSE's registration and the government's yearly UDISE+ form ask for both
 * (Harsh, 22 December 2026), so the family picks them from these lists and
 * never types them. The code is what the database keeps; its checks on
 * `students` (20261225070000) take the same values, and
 * supabase/rls.integration.test.ts compares the two, so a new value needs a
 * migration and one line here.
 *
 * "Category" is the social category of the official forms, never anything
 * Rahat works out. The five are CBSE's own ("General/SC/ST/OBC/EWS", its
 * notice of 7 December 2026, CBSE/Registration-Prior Information/IX-XI/
 * 2026-27/16192). UDISE+ has the first four and asks about EWS apart, so its
 * form can't be filled from this list alone.
 */

export const GENDERS = ["girl", "boy", "transgender"] as const;
export type Gender = (typeof GENDERS)[number];
export const GENDER_WORDS: Record<Gender, string> = { girl: "Girl", boy: "Boy", transgender: "Transgender" };

export const CATEGORIES = ["general", "sc", "st", "obc", "ews"] as const;
export type Category = (typeof CATEGORIES)[number];
export const CATEGORY_WORDS: Record<Category, string> = { general: "General", sc: "SC", st: "ST", obc: "OBC", ews: "EWS" };

/** A kept gender or category in words; one that is on no list here is shown as it stands, never hidden. */
export function genderShown(value: string): string {
  return (GENDERS as readonly string[]).includes(value) ? GENDER_WORDS[value as Gender] : value;
}
export function categoryShown(value: string): string {
  return (CATEGORIES as readonly string[]).includes(value) ? CATEGORY_WORDS[value as Category] : value;
}
