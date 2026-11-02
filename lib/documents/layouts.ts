/**
 * The school's report card layouts, read for School set-up › Documents (the
 * documents' core, pull request 7, part 2): for each of the four stages, the
 * version in use, a draft of changes not yet in use, and every version the
 * school has had (document_layouts, one row per version; decision 7).
 *
 * Read through the person's own client: the database shows the admin every
 * version and other staff only the ones in use.
 */

import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database, Json } from "@/lib/supabase/database.types";
import { readData } from "@/lib/supabase/read-guard";
import { readUnplaced, type Unplaced } from "./example-layout";
import { HPC_STAGE_INFO, HPC_STAGES, stageNamed, type HpcStage } from "./hpc";

type Db = SupabaseClient<Database>;

/** The kind every report card layout has (start_issue() numbers it RC). */
export const REPORT_CARD_KIND = "report_card";

export type LayoutStatus = "draft" | "active" | "retired";
export type LayoutSource = "cbse_hpc" | "example" | "blank";

export type LayoutVersion = {
  id: string;
  status: LayoutStatus;
  source: LayoutSource;
  madeAt: string;
  activatedAt: string | null;
  retiredAt: string | null;
};

export type StageLayouts = {
  stage: HpcStage;
  name: string;
  classes: string;
  /** The version report cards are made from now, or null until the admin chooses one. */
  active: LayoutVersion | null;
  /** The newest draft: changes the admin has not yet put in use. */
  draft: LayoutVersion | null;
  /** Every version, newest first. */
  versions: LayoutVersion[];
};

const COLUMNS = "id, name, status, source, made_at, activated_at, retired_at";

function versionOf(r: { id: string; status: string; source: string; made_at: string; activated_at: string | null; retired_at: string | null }): LayoutVersion {
  return {
    id: r.id,
    status: r.status as LayoutStatus,
    source: r.source as LayoutSource,
    madeAt: r.made_at,
    activatedAt: r.activated_at,
    retiredAt: r.retired_at,
  };
}

/** The four stages' layouts, in the stages' order. A failed read throws. */
export async function readReportCardLayouts(db: Db, schoolId: string): Promise<StageLayouts[]> {
  const rows = readData(
    await db
      .from("document_layouts")
      .select(COLUMNS)
      .eq("school_id", schoolId)
      .eq("kind", REPORT_CARD_KIND)
      .in(
        "name",
        HPC_STAGES.map((s) => HPC_STAGE_INFO[s].name),
      )
      .order("made_at", { ascending: false }),
  ) ?? [];
  return HPC_STAGES.map((stage) => {
    const info = HPC_STAGE_INFO[stage];
    const versions = rows.filter((r) => r.name === info.name).map(versionOf);
    return {
      stage,
      name: info.name,
      classes: info.classes,
      active: versions.find((v) => v.status === "active") ?? null,
      draft: versions.find((v) => v.status === "draft") ?? null,
      versions,
    };
  });
}

export type LayoutOpened = LayoutVersion & {
  stage: HpcStage;
  body: Json;
  exampleFileId: string | null;
  /** What Rahat could not place on the school's own card, still for the admin to settle (pull request 8). */
  unplaced: Unplaced[];
};

/** One version with its body, if it is one of the school's report card layouts the person may read; null otherwise. */
export async function readLayout(db: Db, schoolId: string, layoutId: string): Promise<LayoutOpened | null> {
  const row = readData(
    await db
      .from("document_layouts")
      .select(`${COLUMNS}, body, example_file_id, unplaced`)
      .eq("school_id", schoolId)
      .eq("kind", REPORT_CARD_KIND)
      .eq("id", layoutId)
      .maybeSingle(),
  );
  const stage = row ? stageNamed(row.name) : null;
  if (!row || !stage) return null;
  return { ...versionOf(row), stage, body: row.body, exampleFileId: row.example_file_id, unplaced: readUnplaced(row.unplaced) };
}

/** The bodies of some of the school's report card versions, by id, so the page can say which carry the school's changes. A failed read throws. */
export async function readLayoutBodies(db: Db, schoolId: string, layoutIds: string[]): Promise<Map<string, Json>> {
  if (layoutIds.length === 0) return new Map();
  const rows =
    readData(
      await db.from("document_layouts").select("id, body").eq("school_id", schoolId).eq("kind", REPORT_CARD_KIND).in("id", layoutIds),
    ) ?? [];
  return new Map(rows.map((r) => [r.id, r.body]));
}

const DAY = new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Kolkata", day: "numeric", month: "long", year: "numeric" });

/** "2 November 2026", in India's time, for when a version was made or put in use. */
export function dayInWords(iso: string): string {
  const at = new Date(iso);
  return Number.isNaN(at.getTime()) ? "" : DAY.format(at);
}
