/**
 * Pure status/microcopy derivation for the multi-file capture screen — kept out
 * of the client component so the exact wording (brand: sentence case, calm, no
 * exclamation marks) is pinned by tests.
 */

/** A background step's lifecycle: OCR ("reading the document") and typed
 * extraction ("reading the details") both move idle → reading → ready | later.
 * "later" is a soft landing, never an error — the file is already saved. */
export type BackgroundPhase = "idle" | "reading" | "ready" | "later";

/** The self-verifying step's lifecycle (resolve → triage, ADR 0012): an
 * identity form ends committed (a new record), attached (matched an existing
 * student), or queued (a doubt routed to the office). "later" is the honest
 * landing when the check didn't conclude (a hiccup — the document stays safe
 * and re-runnable, and the office's queue lists it as unfinished); "silent"
 * is for outcomes with nothing to say (already handled previously). */
export type RegisterPhase =
  | "idle"
  | "checking"
  | "committed"
  | "attached"
  | "queued"
  | "later"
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

/** The one line shown under a file's name. For a stored file the line walks the
 * background progress: the register outcome beats details beats OCR (each is
 * the more specific news), mirroring the single-file screen this replaces. */
export function fileStatusLine(f: FileStatus): string {
  if (f.phase === "waiting") return "Waiting.";
  if (f.phase === "working") return "Saving…";
  if (f.phase === "deduped") return "Already on file.";
  if (f.phase === "error") return f.error ?? "Something interrupted that. Try again.";

  if (f.register === "checking") return "Saved. Checking the register…";
  if (f.register === "committed") return "Saved. Added to the register.";
  if (f.register === "attached") return "Saved. Matched to a student already on the register.";
  if (f.register === "queued") return "Saved. Needs a look — sent to the office.";
  if (f.register === "later") return "Saved. We'll finish checking it shortly.";

  if (f.details === "reading") return "Saved. Reading the details…";
  if (f.details === "ready") return "Saved. Details ready to check.";
  if (f.details === "later") return "Saved. We'll pull the details shortly.";
  if (f.ocr === "reading") return "Saved. Reading the document…";
  if (f.ocr === "ready") return "Saved. Ready to search.";
  if (f.ocr === "later") return "Saved. We'll make its contents searchable shortly.";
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
