/**
 * The office's list of applications (docs/admissions.md, step 6): reading
 * every application and waiting-list entry of a school, the statuses and how
 * many of each, the filters, likely duplicates, and the time an application
 * came in, said in India's time.
 *
 * Reads go through the person's own Supabase client: row-level security lets
 * only the school's admin and whoever holds "admit children" see them
 * (migration 20261005160000).
 */

import type { createClient } from "@/lib/supabase/server";
import { readData } from "@/lib/supabase/read-guard";

type ServerSupabase = Awaited<ReturnType<typeof createClient>>;

/** Every status, in the order the office meets them (step 7 moves applications between them). */
export const STATUSES = ["submitted", "under_review", "waiting_list", "offered", "accepted", "declined", "withdrawn"] as const;
export type Status = (typeof STATUSES)[number];

/** The statuses the list always offers as filters; the others appear once an application has one. */
export const ALWAYS_SHOWN: readonly Status[] = ["submitted", "waiting_list"];

export type ApplicationRow = {
  id: string;
  reference: string;
  status: Status;
  kind: "application" | "waiting_list";
  first_name: string;
  last_name: string | null;
  date_of_birth: string;
  session_id: string;
  class_level_id: string;
  submitted_at: string;
  age_outside_rule: boolean;
  /** The main contact. */
  contact: { name: string; phone: string | null } | null;
  documents: number;
};

const PAGE_SIZE = 1000;

type Raw = Omit<ApplicationRow, "contact" | "documents"> & {
  admission_application_people: { full_name: string; phone: string | null; is_primary: boolean }[] | null;
  admission_application_documents: { count: number }[] | null;
};

/**
 * Every application of the school, newest first, read in pages (an unpaged
 * read stops silently at PostgREST's row cap), each with its main contact and
 * how many documents arrived. A failed read throws (readData).
 */
export async function readApplications(supabase: ServerSupabase, schoolId: string): Promise<ApplicationRow[]> {
  const rows: ApplicationRow[] = [];
  for (let from = 0; ; ) {
    const page = (readData(
      await supabase
        .from("admission_applications")
        .select(
          "id, reference, status, kind, first_name, last_name, date_of_birth, session_id, class_level_id, submitted_at, age_outside_rule, admission_application_people(full_name, phone, is_primary), admission_application_documents(count)",
        )
        .eq("school_id", schoolId)
        .order("submitted_at", { ascending: false })
        .order("id", { ascending: true })
        .range(from, from + PAGE_SIZE - 1),
    ) ?? []) as unknown as Raw[];
    if (page.length === 0) break;
    for (const r of page) {
      const { admission_application_people: people, admission_application_documents: docs, ...rest } = r;
      const main = (people ?? []).find((p) => p.is_primary) ?? null;
      rows.push({
        ...rest,
        contact: main ? { name: main.full_name, phone: main.phone } : null,
        documents: docs?.[0]?.count ?? 0,
      });
    }
    from += page.length;
  }
  return rows;
}

/** The child's name as the office reads it. */
export function childName(row: Pick<ApplicationRow, "first_name" | "last_name">): string {
  return [row.first_name, row.last_name].filter(Boolean).join(" ");
}

/**
 * The applications that look like the same child as another: the same name
 * (ignoring case and spacing) and date of birth, such as a family that applied
 * for two Classes, or applied again days later. Returns their ids.
 */
export function likelyDuplicates(rows: readonly Pick<ApplicationRow, "id" | "first_name" | "last_name" | "date_of_birth">[]): Set<string> {
  const key = (r: (typeof rows)[number]) =>
    `${childName(r).toLowerCase().replace(/\s+/g, " ").trim()}|${r.date_of_birth}`;
  const byKey = new Map<string, string[]>();
  for (const r of rows) byKey.set(key(r), [...(byKey.get(key(r)) ?? []), r.id]);
  return new Set([...byKey.values()].filter((ids) => ids.length > 1).flat());
}

export type Filters = { session: string | null; klass: string | null; status: Status | null };

/** Reads the filters from the address, ignoring anything that isn't one. */
export function filtersFrom(params: { session?: string | string[]; class?: string | string[]; status?: string | string[] }): Filters {
  const one = (v: string | string[] | undefined) => (typeof v === "string" && v ? v : null);
  const status = one(params.status);
  return {
    session: one(params.session),
    klass: one(params.class),
    status: status && (STATUSES as readonly string[]).includes(status) ? (status as Status) : null,
  };
}

/** The applications in the chosen session and Class, before the status filter. */
export function inScope(rows: readonly ApplicationRow[], f: Filters): ApplicationRow[] {
  return rows.filter((r) => (!f.session || r.session_id === f.session) && (!f.klass || r.class_level_id === f.klass));
}

/** How many applications have each status. */
export function statusCounts(rows: readonly Pick<ApplicationRow, "status">[]): Record<Status, number> {
  const counts = Object.fromEntries(STATUSES.map((s) => [s, 0])) as Record<Status, number>;
  for (const r of rows) counts[r.status] += 1;
  return counts;
}

/** The statuses to offer as filters: the two every school meets first, and any other that applications have. */
export function shownStatuses(counts: Record<Status, number>): Status[] {
  return STATUSES.filter((s) => ALWAYS_SHOWN.includes(s) || counts[s] > 0);
}

/** "5 Oct, 10:42 am", in India's time; with the year when it isn't this year's. */
export function receivedAt(iso: string, now: Date = new Date()): string {
  const when = new Date(iso);
  const year = (d: Date) => new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", year: "numeric" }).format(d);
  return new Intl.DateTimeFormat("en-IN", {
    timeZone: "Asia/Kolkata",
    day: "numeric",
    month: "short",
    ...(year(when) === year(now) ? {} : { year: "numeric" }),
    hour: "numeric",
    minute: "2-digit",
  }).format(when);
}

/**
 * Where the office can move an application from each status, the same steps
 * as decide_admission_application (migration 20261005200000), which has the
 * last word. Accepting is step 8.
 */
export const NEXT_STEPS: Record<Status, readonly Status[]> = {
  submitted: ["under_review", "waiting_list", "declined", "withdrawn"],
  under_review: ["waiting_list", "declined", "withdrawn"],
  waiting_list: ["offered", "under_review", "declined", "withdrawn"],
  offered: ["waiting_list", "withdrawn"],
  declined: ["under_review"],
  withdrawn: ["under_review"],
  accepted: [],
};

/**
 * The statuses an application is accepted from (step 8): new, under review,
 * on the waiting list, or offered a seat. A declined or withdrawn one is
 * reopened first. The same list as accept_admission_application
 * (migration 20261005220000), which has the last word.
 */
export const ACCEPTS_FROM: readonly Status[] = ["submitted", "under_review", "waiting_list", "offered"];

/** The Classes that may hold an admission test: IX and XI. */
export function hasAdmissionTest(standardLevel: number | null): boolean {
  return standardLevel === 9 || standardLevel === 11;
}

/** An Aadhaar number as the office sees it: only its last four digits. */
export function maskedAadhaar(aadhaar: string): string {
  return `•••• •••• ${aadhaar.slice(-4)}`;
}
