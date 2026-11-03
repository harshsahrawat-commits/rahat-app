/**
 * "Show Rahat your card" (the documents' core, pull request 8): the admin
 * uploads the school's own report card as an example, and Rahat rebuilds it
 * as a draft layout (lib/documents/example-reader.ts, example-layout.ts).
 * The rules here are plain enough for the stage page in the browser and the
 * server alike: the kinds of file an example may be, its size, and where it
 * is stored.
 *
 * An example is one file: a PDF of the card, a photo of its page, or a Word
 * file. It goes straight from the browser to the private workspace-files
 * bucket, at <school>/examples/<file>.<ending>, through a one-time link the
 * server makes after checking the admin; the bucket refuses any other kind
 * or a file over 25 MB, and this rule keeps an example to 10 MB, well inside
 * what one model call takes. Nothing in the examples folder is ever erased
 * (the files table's own rule): the draft names its example, and the
 * admin's review (pull request 9) shows the two side by side.
 *
 * The letterhead is read from the school's own paper the same way ("Read it
 * from your paper", pull request 8, part 2), from a picture only: a photo,
 * or a PDF's first page drawn by the browser, because the logo is cut out of
 * the very picture Rahat reads.
 */

import { WORD_TYPE } from "./reading/kinds";
import { UPLOAD_TYPES } from "./rules";

export { WORD_TYPE };

/** The kinds an example may be, with the ending each is stored under. */
export const EXAMPLE_TYPES = {
  "application/pdf": UPLOAD_TYPES["application/pdf"],
  "image/jpeg": UPLOAD_TYPES["image/jpeg"],
  "image/png": UPLOAD_TYPES["image/png"],
  "image/webp": UPLOAD_TYPES["image/webp"],
  [WORD_TYPE]: UPLOAD_TYPES[WORD_TYPE],
} as const;

export type ExampleType = keyof typeof EXAMPLE_TYPES;

/** The largest example: 10 MB, a long PDF or a phone's photo with room to spare. */
export const EXAMPLE_MAX_BYTES = 10 * 1024 * 1024;

/** For the file picker's accept attribute. */
export const EXAMPLE_ACCEPT = [...Object.keys(EXAMPLE_TYPES), ...Object.values(EXAMPLE_TYPES).map((e) => `.${e}`), ".jpeg"].join(",");

export function isExampleType(type: unknown): type is ExampleType {
  return typeof type === "string" && Object.prototype.hasOwnProperty.call(EXAMPLE_TYPES, type);
}

/**
 * The kind a chosen file is read as: the browser's own word when Rahat takes
 * it and it agrees with the file's ending, otherwise the ending, because
 * browsers differ (some send a Word file with no type at all). Null when
 * neither is a kind an example may be.
 */
export function exampleTypeOf(file: { name: string; type: string }): ExampleType | null {
  const ending = file.name.match(/\.([A-Za-z0-9]{1,5})$/)?.[1]?.toLowerCase() ?? "";
  const byEnding = (Object.keys(EXAMPLE_TYPES) as ExampleType[]).find((t) => EXAMPLE_TYPES[t] === (ending === "jpeg" ? "jpg" : ending)) ?? null;
  if (isExampleType(file.type) && (byEnding === null || byEnding === file.type)) return file.type;
  return byEnding;
}

/** The kinds a page read for its letterhead may be when it reaches the server: a picture. */
export const LETTERHEAD_PICTURE_TYPES = ["image/jpeg", "image/png", "image/webp"] as const;
export type LetterheadPictureType = (typeof LETTERHEAD_PICTURE_TYPES)[number];

export function isLetterheadPictureType(type: unknown): type is LetterheadPictureType {
  return typeof type === "string" && (LETTERHEAD_PICTURE_TYPES as readonly string[]).includes(type);
}

/** For the letterhead's file picker: a PDF, which the browser draws, or a picture. */
export const LETTERHEAD_ACCEPT = ["application/pdf", ...LETTERHEAD_PICTURE_TYPES, ".pdf", ".jpg", ".jpeg", ".png", ".webp"].join(",");

export type ExampleProblem = "type" | "size" | "empty";

/** What is wrong with a file chosen as an example, or null. */
export function exampleProblem(file: { type: string; size: number }): ExampleProblem | null {
  if (!isExampleType(file.type)) return "type";
  if (!Number.isFinite(file.size) || file.size <= 0) return "empty";
  if (file.size > EXAMPLE_MAX_BYTES) return "size";
  return null;
}

/** Where an example is stored: <school>/examples/<file>.<ending>. */
export function examplePath(schoolId: string, fileId: string, type: ExampleType): string {
  return `${schoolId}/examples/${fileId}.${EXAMPLE_TYPES[type]}`;
}

/**
 * Whether the bytes that arrived are the kind the browser said, by the first
 * bytes every such file starts with: a PDF "%PDF-", a JPEG FF D8 FF, a PNG
 * its eight-byte signature, a WebP "RIFF" then "WEBP", a Word file a zip's
 * "PK". The bucket checks only the type the browser named, so the server
 * looks before it reads the file.
 */
export function bytesAreType(bytes: Uint8Array, type: ExampleType): boolean {
  const starts = (sig: number[], at = 0) => sig.every((b, i) => bytes[at + i] === b);
  switch (type) {
    case "application/pdf":
      return starts([0x25, 0x50, 0x44, 0x46, 0x2d]);
    case "image/jpeg":
      return starts([0xff, 0xd8, 0xff]);
    case "image/png":
      return starts([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    case "image/webp":
      return starts([0x52, 0x49, 0x46, 0x46]) && starts([0x57, 0x45, 0x42, 0x50], 8);
    case WORD_TYPE:
      return starts([0x50, 0x4b, 0x03, 0x04]);
  }
}
