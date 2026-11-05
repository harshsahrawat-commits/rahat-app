/**
 * Reading a member of staff's open skill offers (./skill-offers.ts holds the
 * pure half), under their own sign-in, so the database decides what they
 * find (`rahat_skill_offers_own`, migration 20261105120000): their own, while
 * they belong to the school. Open means no card offers it now, it was not
 * declined in the last four weeks, and it was never kept.
 *
 * The socket reads them before each question, for Rahat's note on today's
 * offers; keep_as_skill reads them to put the offer named on its card.
 */

import { readData } from "@/lib/supabase/read-guard";
import type { ServerSupabase } from "./tools/context";
import { OFFER_KEY, type SkillOffer } from "./skill-offers";

/** The person's open offers at the school on a day in India ("2026-11-06"). */
export async function readOpenOffers(db: ServerSupabase, schoolId: string, today: string): Promise<SkillOffer[]> {
  // The day goes into the filter's text, so it is only ever a date.
  if (!/^\d{4}-\d{2}-\d{2}$/.test(today)) throw new Error("readOpenOffers: today is a date like 2026-11-06");
  const rows =
    readData(
      await db
        .from("rahat_skill_offers")
        .select("key, tools, weekday, days, out_of")
        .eq("school_id", schoolId)
        .is("kept_at", null)
        .is("card_id", null)
        .or(`declined_until.is.null,declined_until.lte.${today}`)
        .order("key"),
    ) ?? [];
  return rows
    .filter((r) => OFFER_KEY.test(r.key) && r.tools.length > 0)
    .map((r) => ({ key: r.key, tools: r.tools, weekday: r.weekday, days: r.days, outOf: r.out_of }));
}
