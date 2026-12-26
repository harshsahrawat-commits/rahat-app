/**
 * The school's report card layouts, read for School set-up › Documents (the
 * documents' core, pull request 7, part 2): for each of the four stages, the
 * version in use, a draft of changes not yet in use, and every version the
 * school has had (document_layouts, one row per version; decision 7). The
 * school's other documents ("Show Rahat your document") are read the same
 * way, each one a kind and a name with its versions, and those in use are
 * offered to everyone on staff by New document in the Workspace
 * (readSchoolFormats, the owner's answer 2a of 3 November 2026).
 *
 * Read through the person's own client: the database shows the admin every
 * version and other staff only the ones in use.
 */

import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database, Json } from "@/lib/supabase/database.types";
import { readData } from "@/lib/supabase/read-guard";
import { readUnplaced, type Unplaced } from "./example-layout";
import { asksAboutDues, layoutNeeds } from "./fields";
import { HPC_STAGE_INFO, HPC_STAGES, stageNamed, type HpcStage } from "./hpc";
import { isSchoolDocumentKind, SCHOOL_DOCUMENT_KINDS, type SchoolDocumentKind } from "./school-documents";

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

/** One of the school's other documents: its kind and name, and its versions as a stage's card has them. */
export type SchoolDocumentLayouts = {
  kind: SchoolDocumentKind;
  name: string;
  /** The newest version's id, which the document's page opens at. */
  id: string;
  active: LayoutVersion | null;
  draft: LayoutVersion | null;
  versions: LayoutVersion[];
};

/** The school's other documents, by name. A failed read throws. */
export async function readSchoolDocuments(db: Db, schoolId: string): Promise<SchoolDocumentLayouts[]> {
  const rows =
    readData(
      await db
        .from("document_layouts")
        .select(`${COLUMNS}, kind`)
        .eq("school_id", schoolId)
        .in("kind", [...SCHOOL_DOCUMENT_KINDS])
        .order("made_at", { ascending: false }),
    ) ?? [];
  const found = new Map<string, SchoolDocumentLayouts>();
  for (const r of rows) {
    if (!isSchoolDocumentKind(r.kind)) continue;
    const key = `${r.kind}\n${r.name}`;
    const doc = found.get(key) ?? { kind: r.kind, name: r.name, id: r.id, active: null, draft: null, versions: [] };
    const version = versionOf(r);
    doc.versions.push(version);
    if (version.status === "active" && !doc.active) doc.active = version;
    if (version.status === "draft" && !doc.draft) doc.draft = version;
    found.set(key, doc);
  }
  return [...found.values()].sort((a, b) => a.name.localeCompare(b.name, "en") || a.kind.localeCompare(b.kind));
}

/**
 * One of the school's documents in use, as New document in the Workspace
 * offers it to everyone on staff (the owner's answer 2a of 3 November 2026):
 * its kind and name, and what its page needs before Rahat can fill it, a
 * child, a term, or neither.
 */
export type SchoolFormat = {
  id: string;
  kind: SchoolDocumentKind;
  name: string;
  needs: { child: boolean; term: boolean };
  /** Whether it asks about fees owed or paid (asksAboutDues()), so a transfer certificate made from it carries a note: never the family's arrears. */
  asksDues?: boolean;
};

/** The school's documents in use, by name, read as the person (staff read only the versions in use). A failed read throws. */
export async function readSchoolFormats(db: Db, schoolId: string): Promise<SchoolFormat[]> {
  const rows =
    readData(
      await db
        .from("document_layouts")
        .select("id, kind, name, body")
        .eq("school_id", schoolId)
        .in("kind", [...SCHOOL_DOCUMENT_KINDS])
        .eq("status", "active"),
    ) ?? [];
  return rows
    .filter((r) => isSchoolDocumentKind(r.kind))
    .map((r) => ({ id: r.id, kind: r.kind as SchoolDocumentKind, name: r.name, needs: layoutNeeds(r.body), ...(asksAboutDues(r.body) ? { asksDues: true } : {}) }))
    .sort((a, b) => a.name.localeCompare(b.name, "en") || a.kind.localeCompare(b.kind));
}

export type DocumentOpened = LayoutVersion & {
  kind: SchoolDocumentKind;
  name: string;
  body: Json;
  exampleFileId: string | null;
  unplaced: Unplaced[];
};

/** One version of one of the school's other documents, with its body, if the person may read it; null otherwise. */
export async function readDocumentLayout(db: Db, schoolId: string, layoutId: string): Promise<DocumentOpened | null> {
  const row = readData(
    await db
      .from("document_layouts")
      .select(`${COLUMNS}, kind, body, example_file_id, unplaced`)
      .eq("school_id", schoolId)
      .in("kind", [...SCHOOL_DOCUMENT_KINDS])
      .eq("id", layoutId)
      .maybeSingle(),
  );
  if (!row || !isSchoolDocumentKind(row.kind)) return null;
  return { ...versionOf(row), kind: row.kind, name: row.name, body: row.body, exampleFileId: row.example_file_id, unplaced: readUnplaced(row.unplaced) };
}

const DAY = new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Kolkata", day: "numeric", month: "long", year: "numeric" });

/** "2 November 2026", in India's time, for when a version was made or put in use. */
export function dayInWords(iso: string): string {
  const at = new Date(iso);
  return Number.isNaN(at.getTime()) ? "" : DAY.format(at);
}
