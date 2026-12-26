/**
 * Documents on the public admission form, the pure part (docs/admissions.md,
 * step 4): the four kinds the owner chose, and the proofs for an entry-level
 * form's claims (step 14, ./entry-claims.ts), how many files each may have, the
 * types and size the private bucket admission-documents accepts, the files a
 * parent has chosen, and where each is stored. The bucket and the database
 * (migration 20261005180000) hold the same rules and have the last word.
 */

import { fileAs, uploadTypeOf } from "@/lib/documents/rules";
import { PROOF_KINDS, type ProofKind } from "./entry-claims";

export const DOCUMENTS_BUCKET = "admission-documents";

export const DOCUMENT_KINDS = ["photo", "birth_certificate", "report_card", "transfer_certificate", ...PROOF_KINDS] as const;
export type DocumentKind = (typeof DOCUMENT_KINDS)[number];

/** A photo once; a report card in up to three pages; anything else in up to two. */
export const MAX_FILES: Record<DocumentKind, number> = {
  photo: 1,
  birth_certificate: 2,
  report_card: 3,
  transfer_certificate: 2,
  address_proof: 2,
  alumni_proof: 2,
  birth_order_proof: 2,
  single_parent_proof: 2,
  community_proof: 2,
};

/** 10 MB, the bucket's own limit. */
export const MAX_BYTES = 10 * 1024 * 1024;

/**
 * The types the bucket accepts, and the name each is stored under. HEIC is
 * left out on purpose: most browsers cannot show it to the office, and a
 * phone turns its photos into JPEG for a form that asks for JPEG.
 */
export const FILE_TYPES = { "image/jpeg": "jpg", "image/png": "png", "application/pdf": "pdf" } as const;
export type FileType = keyof typeof FILE_TYPES;

/** For the file picker's accept attribute. */
export const ACCEPT = Object.keys(FILE_TYPES).join(",");

const isFileType = (type: string) => Object.prototype.hasOwnProperty.call(FILE_TYPES, type);

/**
 * A chosen file as it is checked and sent. Some computers give a PDF or a
 * photo no type, or "application/x-pdf", so for a type Rahat does not take
 * the file's ending decides, and the file is retyped for the storage (#1739).
 */
export function asTaken(file: File): File {
  if (isFileType(file.type)) return file;
  const kind = uploadTypeOf(file);
  return kind && isFileType(kind) ? fileAs(file, kind) : file;
}

/**
 * The documents a form asks for: no report card or Transfer Certificate for a
 * child starting school, and the proof for each entry-level claim made.
 */
export function kindsFor(firstTimeInSchool: boolean, proofs: readonly ProofKind[] = []): DocumentKind[] {
  const base: DocumentKind[] = firstTimeInSchool ? ["photo", "birth_certificate"] : ["photo", "birth_certificate", "report_card", "transfer_certificate"];
  return [...base, ...PROOF_KINDS.filter((k) => proofs.includes(k))];
}

/** Documents in the order the form asks for them (the photo first), each kind's pages in turn. */
export function inFormOrder<T extends { kind: string; n: number }>(docs: readonly T[]): T[] {
  const place = (kind: string) => {
    const i = (DOCUMENT_KINDS as readonly string[]).indexOf(kind);
    return i === -1 ? DOCUMENT_KINDS.length : i;
  };
  return [...docs].sort((a, b) => place(a.kind) - place(b.kind) || a.n - b.n);
}

/** Why a file can't be taken, or null when it can. */
export function fileProblem(file: { type: string; size: number }): "type" | "size" | "empty" | null {
  if (!(file.type in FILE_TYPES)) return "type";
  if (file.size <= 0) return "empty";
  if (file.size > MAX_BYTES) return "size";
  return null;
}

/** One file the parent has chosen, as the form sends it before uploading. */
export type ChosenDocument = { kind: DocumentKind; n: number; type: FileType; size: number };

/**
 * What the server accepts as the list of files to come: each kind the form
 * asks for (the proofs only for the claims the application makes), numbered from 1 without gaps up to its limit, with a type and
 * size the bucket takes. Returns the list, or null.
 */
export function checkDocuments(input: unknown, firstTimeInSchool: boolean, proofs: readonly ProofKind[] = []): ChosenDocument[] | null {
  if (input === undefined || input === null) return [];
  if (!Array.isArray(input) || input.length > 20) return null;
  const allowed = kindsFor(firstTimeInSchool, proofs);
  const seen = new Map<DocumentKind, number[]>();
  for (const raw of input) {
    if (!raw || typeof raw !== "object") return null;
    const d = raw as Record<string, unknown>;
    if (typeof d.kind !== "string" || !(allowed as string[]).includes(d.kind)) return null;
    const kind = d.kind as DocumentKind;
    if (typeof d.n !== "number" || !Number.isInteger(d.n) || d.n < 1 || d.n > MAX_FILES[kind]) return null;
    if (typeof d.type !== "string" || typeof d.size !== "number" || fileProblem({ type: d.type, size: d.size })) return null;
    seen.set(kind, [...(seen.get(kind) ?? []), d.n]);
  }
  for (const ns of seen.values()) {
    const sorted = [...ns].sort((a, b) => a - b);
    if (sorted.some((n, i) => n !== i + 1)) return null;
  }
  return input as ChosenDocument[];
}

/** Where a file is stored: <school_id>/<application_id>/<kind>-<n>.<jpg|png|pdf>. */
export function documentPath(schoolId: string, applicationId: string, doc: Pick<ChosenDocument, "kind" | "n" | "type">): string {
  return `${schoolId}/${applicationId}/${doc.kind}-${doc.n}.${FILE_TYPES[doc.type]}`;
}

/**
 * The files whose upload links were used but that Rahat did not record: left
 * out as unreadable, not put away, or the record never answered. The family is
 * told about each and offered Retry.
 */
export function notRecorded<T extends { kind: DocumentKind; n: number }>(links: readonly T[], received: readonly { kind: DocumentKind; n: number }[] | null): T[] {
  return links.filter((l) => !received?.some((r) => r.kind === l.kind && r.n === l.n));
}
