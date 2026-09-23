/**
 * Pure status/microcopy derivation for the multi-file capture screen — kept out
 * of the client component so the exact wording (brand: sentence case, calm, no
 * exclamation marks) is pinned by tests.
 */

/** A background step's lifecycle: OCR ("reading the document") and typed
 * extraction ("reading the details") both move idle → reading → ready | later.
 * "later" means the step failed this time. It is never an error on the save —
 * the file is already stored — but nothing retries it by itself: the office
 * does, with "Try again" in Tasks (issue #107). */
export type BackgroundPhase = "idle" | "reading" | "ready" | "later";

/** The self-verifying step's lifecycle (resolve → triage, ADR 0012): an
 * identity form ends committed (a new record), attached (matched an existing
 * student), or queued (a doubt routed to the office). "later" is the honest
 * landing when the check didn't conclude (the document stays safe, and the
 * office's queue lists it under "Unfinished checks"); "not-a-form" is a
 * document the reader judged not to be an admission or ID-card form, which
 * Tasks lists for the office (issue #107); "silent" is for outcomes with
 * nothing to say (already handled previously). */
export type RegisterPhase =
  | "idle"
  | "checking"
  | "committed"
  | "attached"
  | "queued"
  | "later"
  | "not-a-form"
  | "silent";

export type FilePhase = "waiting" | "working" | "stored" | "deduped" | "error";

export type FileStatus = {
  name: string;
  phase: FilePhase;
  error: string | null;
  ocr: BackgroundPhase;
  details: BackgroundPhase;
  register: RegisterPhase;
};

/** Said when a reading step fails. Nothing retries by itself, so the line says
 * who can, and where (issue #107). */
export const COULDNT_READ =
  "Saved. We couldn't read it this time; the office can try again from Tasks.";

/** The one line shown under a file's name. For a stored file the line walks the
 * background progress: the register outcome beats details beats OCR (each is
 * the more specific news), mirroring the single-file screen this replaces.
 * Every line says only what has happened: nothing here promises a search, or a
 * follow-up that no one will do. */
export function fileStatusLine(f: FileStatus): string {
  if (f.phase === "waiting") return "Waiting.";
  if (f.phase === "working") return "Saving…";
  if (f.phase === "deduped") return "Already on file.";
  if (f.phase === "error") return f.error ?? "Something interrupted that. Try again.";

  if (f.register === "checking") return "Saved. Checking the register…";
  if (f.register === "committed") return "Saved. Added to the register.";
  if (f.register === "attached") return "Saved. Matched to a student already on the register.";
  if (f.register === "queued") return "Saved. Needs a look — sent to the office.";
  if (f.register === "later") {
    return "Saved. We couldn't finish checking it this time; the office can try again from Tasks.";
  }
  if (f.register === "not-a-form") {
    return "Saved. It doesn't look like an admission or ID-card form, so it wasn't added to the register. The office can see it in Tasks.";
  }

  if (f.details === "reading") return "Saved. Reading the details…";
  if (f.details === "later") return COULDNT_READ;
  if (f.ocr === "reading") return "Saved. Reading the document…";
  if (f.ocr === "later") return COULDNT_READ;
  return "Saved.";
}

/** The line above the list: progress while the batch runs, then a calm tally.
 * Failures are named plainly ("didn't save") with a nudge, never an alarm. */
export function batchSummary(files: FileStatus[]): string {
  const remaining = files.filter(
    (f) => f.phase === "waiting" || f.phase === "working",
  ).length;
  if (remaining > 0) {
    const position = files.length - remaining + 1;
    return `Saving ${position} of ${files.length}…`;
  }

  const saved = files.filter((f) => f.phase === "stored").length;
  const onFile = files.filter((f) => f.phase === "deduped").length;
  const failed = files.filter((f) => f.phase === "error").length;

  const parts = [`${saved} saved`];
  if (onFile > 0) parts.push(`${onFile} already on file`);
  if (failed > 0) {
    return `${parts.join(", ")}, ${failed} didn't save — try those again.`;
  }
  return `${parts.join(", ")}.`;
}
