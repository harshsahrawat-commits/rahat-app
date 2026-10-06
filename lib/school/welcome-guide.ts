/**
 * The school's welcome guide (docs/admissions.md, step 10): what a new family
 * reads after their first sign-in. The admin writes four parts of plain text
 * (timings, the first day, the uniform, whom to contact) and uploads each
 * Class's book list as the school's own file: up to three pages, photos or
 * one PDF, in the private bucket school-guides (migration 20261006140000).
 * The newest list of a Class is its book list; the earlier ones stay as its
 * records. Nothing is retyped.
 *
 * The rules shared with the browser are ./welcome-guide-rules.ts. Reads go
 * through the person's own client (the school's staff read both
 * tables); a failed read throws (readData), so a page says "couldn't load"
 * rather than showing an empty guide. Files come out only through
 * short-lived links made on the server after that read has found them.
 */

import type { createClient } from "@/lib/supabase/server";
import { readData } from "@/lib/supabase/read-guard";
import { EMPTY_GUIDE, type GuideText } from "./welcome-guide-rules";

type ServerSupabase = Awaited<ReturnType<typeof createClient>>;

/** How long a link to a book list's page works. */
export const LINK_SECONDS = 600;

/** The guide's text, with when it was saved last; every part empty before the first save. */
export async function readGuide(supabase: ServerSupabase, schoolId: string): Promise<GuideText & { updatedAt: string | null }> {
  const row = readData(
    await supabase
      .from("school_welcome_guides")
      .select("timings, first_day, uniform, contacts, updated_at")
      .eq("school_id", schoolId)
      .maybeSingle(),
  );
  return row
    ? { timings: row.timings, first_day: row.first_day, uniform: row.uniform, contacts: row.contacts, updatedAt: row.updated_at }
    : { ...EMPTY_GUIDE, updatedAt: null };
}

export type BookListPage = { n: number; path: string; type: string; size: number };
export type BookList = { listId: string; uploadedAt: string; pages: BookListPage[] };
/** A Class's book list now, and the earlier ones, newest first. */
export type ClassLists = { current: BookList | null; earlier: BookList[] };

/** Every Class's book lists, by Class id: the newest is current, the rest are records. */
export async function readBookLists(supabase: ServerSupabase, schoolId: string): Promise<Map<string, ClassLists>> {
  const rows =
    readData(
      await supabase
        .from("class_book_lists")
        .select("class_level_id, list_id, n, storage_path, content_type, size_bytes, uploaded_at")
        .eq("school_id", schoolId)
        .order("uploaded_at", { ascending: false }),
    ) ?? [];
  const lists = new Map<string, { classLevelId: string; list: BookList }>();
  for (const r of rows) {
    const entry = lists.get(r.list_id) ?? { classLevelId: r.class_level_id, list: { listId: r.list_id, uploadedAt: r.uploaded_at, pages: [] } };
    if (r.uploaded_at > entry.list.uploadedAt) entry.list.uploadedAt = r.uploaded_at;
    entry.list.pages.push({ n: r.n, path: r.storage_path, type: r.content_type, size: r.size_bytes });
    lists.set(r.list_id, entry);
  }
  const byClass = new Map<string, ClassLists>();
  const ordered = [...lists.values()].sort((a, b) => b.list.uploadedAt.localeCompare(a.list.uploadedAt));
  for (const { classLevelId, list } of ordered) {
    list.pages.sort((a, b) => a.n - b.n);
    const entry = byClass.get(classLevelId) ?? { current: null, earlier: [] };
    if (!entry.current) entry.current = list;
    else entry.earlier.push(list);
    byClass.set(classLevelId, entry);
  }
  return byClass;
}
