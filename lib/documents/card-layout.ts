/**
 * The report card a Class prints (the documents' core, pull request 11):
 * the version in use of its stage's card (the four NCERT stages,
 * stageForLevel() from class_levels.standard_level), or Rahat's own card
 * while the admin has chosen none. The Class teacher's page, the issuer's
 * page and issuing all ask here, so a card never prints on one layout and
 * shows on another.
 *
 * Read through the caller's own sign-in; staff read the versions in use. A
 * failed read throws (readData). Server-only.
 */

import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/database.types";
import { hpcLayoutBody, stageForLevel, type HpcStage } from "./hpc";
import { readLayoutBodies, readReportCardLayouts } from "./layouts";

type Db = SupabaseClient<Database>;

export type CardLayout = {
  stage: HpcStage;
  /** The version in use, or null for Rahat's own card. */
  layoutId: string | null;
  body: unknown;
};

/** The card a Class at this standard level prints; null when its Class is off the usual list. */
export async function readCardLayout(db: Db, schoolId: string, standardLevel: number | null): Promise<CardLayout | null> {
  const stage = stageForLevel(standardLevel);
  if (!stage) return null;
  const layouts = await readReportCardLayouts(db, schoolId);
  const active = layouts.find((l) => l.stage === stage)?.active ?? null;
  if (!active) return { stage, layoutId: null, body: hpcLayoutBody(stage) };
  const body = (await readLayoutBodies(db, schoolId, [active.id])).get(active.id);
  // A version in use whose page can't be read is Rahat's card, as if none were chosen.
  return body ? { stage, layoutId: active.id, body } : { stage, layoutId: null, body: hpcLayoutBody(stage) };
}
