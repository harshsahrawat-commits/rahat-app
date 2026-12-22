/**
 * Saving as you type (the documents' core brief, pull request 3): while a
 * person edits, a new version is saved a few seconds after they stop typing,
 * and at least every half minute while they keep typing, and their
 * two-minute lock is renewed while the document is open. "Save now" (and a
 * named version) goes through the same line, so two saves never cross.
 *
 * A refusal stops the saving and says why, keeping the person's words on
 * screen: someone saved first or took over (the page offers "Save as a
 * copy"), or the document is gone. A lapsed lock, after a laptop slept, is
 * taken again if no one else has it. A failed connection is tried again,
 * and nothing is lost while the page stays open. After ten minutes without
 * typing, the lock is let go, so a forgotten tab never keeps a colleague out
 * (the owner's answer 4a, 2 November 2026); the page then offers Edit again.
 *
 * It holds no React and no editor: the page hands it the body, the save and
 * the lock as functions (useDocumentSaving.ts), so the tests run it with a
 * fake clock.
 */

import type { DocumentsRefusal } from "./operations";
import { BODY_MAX_BYTES, LOCK_RENEW_SECONDS } from "./rules";
import { DOCUMENTS_WORDS } from "./words";

/** Save this long after the last change. */
export const SAVE_AFTER_PAUSE_MS = 3_000;
/** While typing goes on, save at least this often. */
export const SAVE_AT_LEAST_EVERY_MS = 30_000;
/** After a failed connection, try again after these waits (the last repeats). */
export const RETRY_AFTER_MS = [5_000, 15_000, 30_000] as const;
/** Without typing for this long, the lock is let go. */
export const IDLE_LET_GO_MS = 10 * 60_000;

type Failure = { ok: false; error: string; reason?: DocumentsRefusal };
type Answer<T> = { ok: true; value: T } | Failure;

/** Why saving stopped for good on this page. */
export type StopReason = "stale" | "taken_over" | "gone" | "idle" | "waiting" | "signing";

export type SavingState =
  | { kind: "saved"; at: Date | null }
  | { kind: "unsaved" }
  | { kind: "saving" }
  /** The connection failed; trying again on its own. */
  | { kind: "retrying"; error: string }
  /** This save was refused (too large, a picture, the sign-in ended); the next change or "Save now" tries again. */
  | { kind: "refused"; error: string }
  /** Saving has stopped; the person's words are still on screen, to keep as a copy. */
  | { kind: "stopped"; reason: StopReason; error: string };

export type SaverHooks = {
  /** The editor's body as it is now. */
  body: () => unknown;
  save: (input: { seenVersion: number; body: unknown; name: string | null }) => Promise<Answer<number>>;
  /** Takes or renews the lock (never takes over). */
  lock: () => Promise<Answer<string>>;
  unlock?: () => Promise<unknown>;
  onState: (state: SavingState) => void;
};

const GONE: ReadonlySet<DocumentsRefusal | undefined> = new Set(["not_found", "deleted", "no_access", "not_staff", "kind"]);

const bytes = (body: unknown) => new TextEncoder().encode(JSON.stringify(body) ?? "").length;

export class DocumentSaver {
  private versionNo: number;
  private savedAt: Date | null;
  private dirty = false;
  private firstChangeAt: number | null = null;
  private lastTypedAt = Date.now();
  private failures = 0;
  private stopped: StopReason | null = null;
  private closed = false;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private renewer: ReturnType<typeof setInterval> | null = null;
  private line: Promise<unknown> = Promise.resolve();
  private leaving: Promise<void> | null = null;
  private renewing: Promise<void> = Promise.resolve();
  private current: SavingState;

  constructor(
    private readonly hooks: SaverHooks,
    start: { versionNo: number; savedAt: Date | null },
  ) {
    this.versionNo = start.versionNo;
    this.savedAt = start.savedAt;
    this.current = { kind: "saved", at: start.savedAt };
  }

  /** The version the next save builds on. */
  get seenVersion(): number {
    return this.versionNo;
  }

  get state(): SavingState {
    return this.current;
  }

  /** Whether the person has changes that are not saved. */
  get hasUnsaved(): boolean {
    return this.dirty;
  }

  /** The person changed something. */
  changed(): void {
    if (this.closed || this.stopped) {
      if (this.stopped) this.dirty = true;
      return;
    }
    this.dirty = true;
    this.lastTypedAt = Date.now();
    this.firstChangeAt ??= Date.now();
    if (this.current.kind === "saved" || this.current.kind === "refused") this.set({ kind: "unsaved" });
    this.schedule(Math.min(SAVE_AFTER_PAUSE_MS, Math.max(0, this.firstChangeAt + SAVE_AT_LEAST_EVERY_MS - Date.now())));
  }

  /**
   * Saves now, after any save already on its way: "Save now", or a named
   * version (saved even when nothing changed). Answers whether it is saved.
   */
  saveNow(name: string | null = null): Promise<boolean> {
    this.clearTimer();
    const run = this.line.then(() => this.saveOnce(name));
    this.line = run.catch(() => undefined);
    return run;
  }

  /**
   * Rahat saved the next version under this person's lock (edit_text, while
   * the page held its words still): the next save builds on Rahat's. Answers
   * false, changing nothing, when this line has moved on from `from` (it
   * saved since, has words unsaved, is saving now) or has stopped.
   */
  adopt(from: number, to: number, at: Date): boolean {
    if (this.closed || this.stopped || this.dirty || this.current.kind === "saving" || this.versionNo !== from || to <= from) return false;
    this.versionNo = to;
    this.savedAt = at;
    this.set({ kind: "saved", at });
    return true;
  }

  /** Renews the lock every 45 seconds while the document is open. */
  keepLock(): void {
    if (this.renewer || this.closed) return;
    this.renewer = setInterval(() => void this.renewLock(), LOCK_RENEW_SECONDS * 1000);
  }

  renewLock(): Promise<void> {
    this.renewing = this.renewOnce();
    return this.renewing;
  }

  private async renewOnce(): Promise<void> {
    if (this.closed || this.stopped) return;
    if (Date.now() - this.lastTypedAt >= IDLE_LET_GO_MS) return this.letGo();
    let answer: Answer<string>;
    try {
      answer = await this.hooks.lock();
    } catch {
      return; // the lock lasts two minutes; the next renewal tries again
    }
    if (answer.ok || this.closed || this.stopped) return;
    if (answer.reason === "locked") this.stop("taken_over");
    else if (answer.reason === "waiting" || answer.reason === "signing") this.stop(answer.reason);
    else if (GONE.has(answer.reason)) this.stop("gone");
  }

  /**
   * Leaving the document: saves what is left, then lets go of the lock.
   * Asked twice (the page ends the turn itself before sending a document to
   * be issued, then turns editing off), it answers the same leaving.
   */
  leave(): Promise<void> {
    this.leaving ??= this.leaveOnce();
    return this.leaving;
  }

  private async leaveOnce(): Promise<void> {
    if (this.closed) return;
    // No more renewals from a page being left.
    if (this.renewer) clearInterval(this.renewer);
    this.renewer = null;
    // A save already on its way goes first: letting go must not overtake it, and if it fails its words are sent again.
    await this.line;
    if (this.dirty && !this.stopped) await this.saveNow();
    this.close();
    // Nor may a renewal still on its way take the document back after it is let go.
    await this.renewing;
    if (!this.stopped) await this.hooks.unlock?.().catch(() => undefined);
  }

  /** Ten minutes without typing: saves what is left, lets go of the lock, and says so. */
  private async letGo(): Promise<void> {
    if (this.dirty && !(await this.saveNow())) return; // keep the lock until the words are saved
    if (this.closed || this.stopped) return;
    this.stop("idle");
    await this.hooks.unlock?.().catch(() => undefined);
  }

  /** Stops every timer; nothing more is saved. */
  close(): void {
    this.closed = true;
    this.clearTimer();
    if (this.renewer) clearInterval(this.renewer);
    this.renewer = null;
  }

  private async saveOnce(name: string | null): Promise<boolean> {
    if (this.closed || this.stopped) return false;
    if (!this.dirty && name === null) return true;
    const body = this.hooks.body();
    if (bytes(body) > BODY_MAX_BYTES) {
      this.set({ kind: "refused", error: DOCUMENTS_WORDS.refusals.body });
      return false;
    }
    const changedAt = this.firstChangeAt;
    this.dirty = false;
    this.firstChangeAt = null;
    this.set({ kind: "saving" });

    let answer = await this.attempt(body, name);
    if (!answer.ok && answer.reason === "not_locked" && !this.closed) {
      // The lock lapsed (the laptop slept, say): take it again unless
      // someone else has it, and save once more.
      const lock = await this.hooks.lock().catch(() => ({ ok: false, error: DOCUMENTS_WORDS.refusals.try_again, reason: "try_again" }) as Failure);
      answer = lock.ok ? await this.attempt(body, name) : lock;
    }

    if (answer.ok) {
      this.versionNo = answer.value;
      this.savedAt = new Date();
      this.failures = 0;
      if (this.dirty) {
        // Typed while it saved: the next save is already due.
        this.set({ kind: "unsaved" });
        this.schedule(SAVE_AFTER_PAUSE_MS);
      } else {
        this.set({ kind: "saved", at: this.savedAt });
      }
      return true;
    }

    // Refused: the words are still unsaved.
    this.dirty = true;
    this.firstChangeAt = changedAt ?? this.firstChangeAt ?? Date.now();
    if (this.closed) return false;
    if (answer.reason === "stale") this.stop("stale");
    else if (answer.reason === "locked" || answer.reason === "not_locked") this.stop("taken_over");
    else if (answer.reason === "waiting" || answer.reason === "signing") this.stop(answer.reason);
    else if (GONE.has(answer.reason)) this.stop("gone");
    else if (answer.reason === "try_again") {
      this.failures += 1;
      this.set({ kind: "retrying", error: DOCUMENTS_WORDS.saving.retrying });
      this.schedule(RETRY_AFTER_MS[Math.min(this.failures, RETRY_AFTER_MS.length) - 1]!);
    } else {
      this.set({ kind: "refused", error: answer.error });
    }
    return false;
  }

  private async attempt(body: unknown, name: string | null): Promise<Answer<number>> {
    try {
      return await this.hooks.save({ seenVersion: this.versionNo, body, name });
    } catch {
      return { ok: false, error: DOCUMENTS_WORDS.refusals.try_again, reason: "try_again" };
    }
  }

  private stop(reason: StopReason): void {
    this.stopped = reason;
    this.clearTimer();
    if (this.renewer) clearInterval(this.renewer);
    this.renewer = null;
    this.set({ kind: "stopped", reason, error: DOCUMENTS_WORDS.saving[reason] });
  }

  private schedule(ms: number): void {
    this.clearTimer();
    this.timer = setTimeout(() => {
      this.timer = null;
      void this.saveNow();
    }, ms);
  }

  private clearTimer(): void {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
  }

  private set(state: SavingState): void {
    this.current = state;
    this.hooks.onState(state);
  }
}
