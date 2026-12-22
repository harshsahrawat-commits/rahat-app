/**
 * Which pieces of feedback a list shows a picture on: the ones the reader may
 * open today, asked through their own sign-in, so a link shown is a link that
 * opens (feedback_pictures_to_open(), migration 20261225050000). Used by both
 * sides' "What you have sent" and by the Rahat team's pages.
 */

import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/database.types";
import { readData } from "@/lib/supabase/read-guard";
import { picturesByPiece, type SentPicture } from "./picture";

/** Throws when the read fails, as readData() does: a picture that could not be asked about never reads as "none". */
export async function readFeedbackPictures(supabase: SupabaseClient<Database>, pieces: readonly string[]): Promise<Map<string, SentPicture>> {
  if (pieces.length === 0) return new Map();
  return picturesByPiece(readData(await supabase.rpc("feedback_pictures_to_open", { p_pieces: [...pieces] })) ?? []);
}

/** The rows with each one's picture beside it, where the reader may open one. */
export function withPictures<R extends { id: string }>(rows: readonly R[], pictures: ReadonlyMap<string, SentPicture>): (R & { picture?: SentPicture })[] {
  return rows.map((r) => {
    const picture = pictures.get(r.id);
    return picture ? { ...r, picture } : r;
  });
}
