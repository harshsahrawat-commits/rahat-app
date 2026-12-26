/**
 * The welcome guide's rules (docs/admissions.md, step 10), plain enough for
 * the admin's page in the browser and for the server alike: the bucket, the
 * four parts of text and their limit, a book list's pages and where each is
 * stored. The file rules are the admission form's (lib/admissions/documents.ts):
 * JPEG, PNG or PDF, up to 10 MB each, as the bucket itself enforces.
 */

import { ACCEPT, FILE_TYPES, MAX_BYTES, asTaken, fileProblem } from "@/lib/admissions/documents";

export { ACCEPT, FILE_TYPES, MAX_BYTES, asTaken, fileProblem };

export const GUIDE_BUCKET = "school-guides";
export const GUIDE_PARTS = ["timings", "first_day", "uniform", "contacts"] as const;
export type GuidePart = (typeof GUIDE_PARTS)[number];
export type GuideText = Record<GuidePart, string>;
/** Each part's limit, as the table's CHECK holds it. */
export const PART_LIMIT = 2000;
/** A book list's pages: up to three photos of a printed list, or one PDF. */
export const MAX_PAGES = 3;

export const EMPTY_GUIDE: GuideText = { timings: "", first_day: "", uniform: "", contacts: "" };

/** Where a page of a book list lives in the bucket. */
export function bookListPath(schoolId: string, classLevelId: string, listId: string, n: number, type: keyof typeof FILE_TYPES): string {
  return `${schoolId}/book-lists/${classLevelId}/${listId}-${n}.${FILE_TYPES[type]}`;
}

/** What is wrong with the files chosen as one book list, or null. */
export function pagesProblem(files: readonly { type: string; size: number }[]): "none" | "many" | "pdf" | "type" | "size" | "empty" | null {
  if (files.length === 0) return "none";
  if (files.length > MAX_PAGES) return "many";
  if (files.length > 1 && files.some((f) => f.type === "application/pdf")) return "pdf";
  for (const f of files) {
    const problem = fileProblem(f);
    if (problem) return problem;
  }
  return null;
}

/** Whether a guide part has something written in it. */
export const isWritten = (text: string) => text.trim().length > 0;
