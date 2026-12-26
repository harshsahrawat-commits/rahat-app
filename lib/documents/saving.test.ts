import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { COULDNT_REACH as SERVER_COULDNT_REACH } from "@/lib/supabase/access";
import { DocumentSaver, IDLE_LET_GO_MS, RETRY_AFTER_MS, SAVE_AFTER_PAUSE_MS, SAVE_AT_LEAST_EVERY_MS, type SavingState } from "./saving";
import { BODY_MAX_BYTES, LOCK_RENEW_SECONDS } from "./rules";
import { COULDNT_REACH, DOCUMENTS_WORDS, savedAtWords } from "./words";

/**
 * Saving as you type: when a save goes, what it builds on, and what each
 * refusal does to the person's words.
 */

type Answer<T> = { ok: true; value: T } | { ok: false; error: string; reason?: string };

function setUp(start = 4) {
  let body: unknown = { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "Dear parents" }] }] };
  let version = start;
  const states: SavingState[] = [];
  const save = vi.fn(async (input: { seenVersion: number; body: unknown; name: string | null }): Promise<Answer<number>> => {
    void input;
    version += 1;
    return { ok: true, value: version };
  });
  const lock = vi.fn(async (): Promise<Answer<string>> => ({ ok: true, value: "2026-11-02T05:14:00Z" }));
  const unlock = vi.fn(async () => undefined);
  const saver = new DocumentSaver(
    {
      body: () => body,
      save: save as never,
      lock: lock as never,
      unlock,
      onState: (s) => states.push(s),
    },
    { versionNo: start, savedAt: null },
  );
  return { saver, save, lock, unlock, states, setBody: (b: unknown) => (body = b), last: () => states[states.length - 1] };
}

// Lets the awaited saves finish under the fake clock.
const settle = () => vi.advanceTimersByTimeAsync(0);

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-11-02T05:12:00Z"));
});
afterEach(() => vi.useRealTimers());

describe("saving as you type", () => {
  it("waits for a save already on its way before letting go of the document, so the two never cross", async () => {
    const t = setUp();
    let finish = () => {};
    t.save.mockImplementationOnce(() => new Promise((done) => (finish = () => done({ ok: true, value: 5 }))));
    t.saver.changed();
    await vi.advanceTimersByTimeAsync(SAVE_AFTER_PAUSE_MS);
    const left = t.saver.leave();
    await settle();
    expect(t.unlock).not.toHaveBeenCalled();
    finish();
    await left;
    expect(t.unlock).toHaveBeenCalledTimes(1);
  });

  it("waits for a renewal of the lock already on its way, so it cannot take the document back after letting go", async () => {
    const t = setUp();
    let finish = () => {};
    t.lock.mockImplementationOnce(() => new Promise((done) => (finish = () => done({ ok: true, value: "2026-11-02T05:14:00Z" }))));
    void t.saver.renewLock();
    const left = t.saver.leave();
    await settle();
    expect(t.unlock).not.toHaveBeenCalled();
    finish();
    await left;
    expect(t.unlock).toHaveBeenCalledTimes(1);
  });

  it("saves a few seconds after the last change, on top of the version the person saw", async () => {
    const t = setUp();
    t.saver.changed();
    expect(t.last()).toEqual({ kind: "unsaved" });
    await vi.advanceTimersByTimeAsync(SAVE_AFTER_PAUSE_MS - 1);
    expect(t.save).not.toHaveBeenCalled();
    t.saver.changed(); // still typing: the pause starts again
    await vi.advanceTimersByTimeAsync(SAVE_AFTER_PAUSE_MS - 1);
    expect(t.save).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(t.save).toHaveBeenCalledTimes(1);
    expect(t.save.mock.calls[0]![0]).toMatchObject({ seenVersion: 4, name: null });
    expect(t.last()).toEqual({ kind: "saved", at: new Date("2026-11-02T05:12:05.999Z") });
    expect(t.saver.seenVersion).toBe(5);

    t.saver.changed();
    await vi.advanceTimersByTimeAsync(SAVE_AFTER_PAUSE_MS);
    expect(t.save.mock.calls[1]![0]).toMatchObject({ seenVersion: 5 });
  });

  it("saves at least every half minute while typing goes on", async () => {
    const t = setUp();
    for (let ms = 0; ms < SAVE_AT_LEAST_EVERY_MS; ms += 1_000) {
      t.saver.changed();
      await vi.advanceTimersByTimeAsync(1_000);
    }
    expect(t.save).toHaveBeenCalledTimes(1);
  });

  it("does nothing when nothing changed, and saves a named version even then", async () => {
    const t = setUp();
    expect(await t.saver.saveNow()).toBe(true);
    expect(t.save).not.toHaveBeenCalled();
    expect(await t.saver.saveNow("Sent to the principal")).toBe(true);
    expect(t.save.mock.calls[0]![0]).toMatchObject({ seenVersion: 4, name: "Sent to the principal" });
  });

  it("never sends two saves at once: a change during a save is saved after it", async () => {
    const t = setUp();
    let release!: () => void;
    t.save.mockImplementationOnce(
      (input) =>
        new Promise((resolve) => {
          release = () => resolve({ ok: true, value: input.seenVersion + 1 });
        }),
    );
    t.saver.changed();
    await vi.advanceTimersByTimeAsync(SAVE_AFTER_PAUSE_MS);
    expect(t.last()).toEqual({ kind: "saving" });
    t.saver.changed();
    const named = t.saver.saveNow("Final");
    await settle();
    expect(t.save).toHaveBeenCalledTimes(1);
    release();
    expect(await named).toBe(true);
    expect(t.save.mock.calls.map((c) => [c[0].seenVersion, c[0].name])).toEqual([
      [4, null],
      [5, "Final"],
    ]);
    await vi.advanceTimersByTimeAsync(SAVE_AFTER_PAUSE_MS);
    expect(t.save).toHaveBeenCalledTimes(2);
    expect(t.last()).toMatchObject({ kind: "saved" });
  });

  it("keeps the lock while the document is open, and lets go of it on leaving after saving what is left", async () => {
    const t = setUp();
    t.saver.keepLock();
    await vi.advanceTimersByTimeAsync(LOCK_RENEW_SECONDS * 1000 * 2);
    expect(t.lock).toHaveBeenCalledTimes(2);
    t.saver.changed();
    await t.saver.leave();
    expect(t.save).toHaveBeenCalledTimes(1);
    expect(t.unlock).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(LOCK_RENEW_SECONDS * 1000 * 2);
    expect(t.lock).toHaveBeenCalledTimes(2);
  });

  it("answers the same leaving when asked twice, so the last words are saved and the lock let go once", async () => {
    const t = setUp();
    t.saver.changed();
    const first = t.saver.leave();
    const second = t.saver.leave();
    expect(second).toBe(first);
    await first;
    expect(t.save).toHaveBeenCalledTimes(1);
    expect(t.unlock).toHaveBeenCalledTimes(1);
  });
});

describe("a version Rahat saved", () => {
  it("is built on by the next save, when nothing was typed or saved since", async () => {
    const t = setUp();
    expect(t.saver.adopt(4, 5, new Date("2026-11-02T05:12:30Z"))).toBe(true);
    expect(t.saver.seenVersion).toBe(5);
    expect(t.last()).toEqual({ kind: "saved", at: new Date("2026-11-02T05:12:30Z") });
    t.saver.changed();
    await vi.advanceTimersByTimeAsync(SAVE_AFTER_PAUSE_MS);
    expect(t.save.mock.calls[0]![0]).toMatchObject({ seenVersion: 5 });
  });

  it("is not built on once the line moved on: words unsaved, saved since, or another version", async () => {
    const typed = setUp();
    typed.saver.changed();
    expect(typed.saver.adopt(4, 5, new Date())).toBe(false);
    expect(typed.saver.seenVersion).toBe(4);
    const other = setUp();
    expect(other.saver.adopt(3, 5, new Date())).toBe(false);
    expect(other.saver.adopt(4, 4, new Date())).toBe(false);
    other.saver.close();
    expect(other.saver.adopt(4, 5, new Date())).toBe(false);
  });
});

describe("a forgotten tab", () => {
  it("lets go of the lock after ten minutes without typing, so a colleague can edit", async () => {
    const t = setUp();
    t.saver.keepLock();
    t.saver.changed();
    await vi.advanceTimersByTimeAsync(IDLE_LET_GO_MS - 60_000);
    expect(t.unlock).not.toHaveBeenCalled();
    expect(t.save).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(60_000 + LOCK_RENEW_SECONDS * 1000);
    expect(t.unlock).toHaveBeenCalledTimes(1);
    expect(t.last()).toEqual({ kind: "stopped", reason: "idle", error: DOCUMENTS_WORDS.saving.idle });
    const renewals = t.lock.mock.calls.length;
    await vi.advanceTimersByTimeAsync(LOCK_RENEW_SECONDS * 1000 * 3);
    expect(t.lock.mock.calls.length).toBe(renewals);
  });

  it("keeps the lock while typing goes on", async () => {
    const t = setUp();
    t.saver.keepLock();
    for (let i = 0; i < 15; i++) {
      t.saver.changed();
      await vi.advanceTimersByTimeAsync(60_000);
    }
    expect(t.unlock).not.toHaveBeenCalled();
    expect(t.last()).toMatchObject({ kind: "saved" });
  });
});

describe("when a save is refused", () => {
  it("stops when someone saved first, keeping the words to save as a copy", async () => {
    const t = setUp();
    t.save.mockResolvedValueOnce({ ok: false, error: "x", reason: "stale" });
    t.saver.changed();
    await vi.advanceTimersByTimeAsync(SAVE_AFTER_PAUSE_MS);
    expect(t.last()).toEqual({ kind: "stopped", reason: "stale", error: DOCUMENTS_WORDS.saving.stale });
    expect(t.saver.hasUnsaved).toBe(true);
    t.saver.changed();
    await vi.advanceTimersByTimeAsync(SAVE_AT_LEAST_EVERY_MS);
    expect(t.save).toHaveBeenCalledTimes(1);
  });

  it("takes a lapsed lock again and saves, unless someone else has taken over", async () => {
    const t = setUp();
    t.save.mockResolvedValueOnce({ ok: false, error: "x", reason: "not_locked" });
    t.saver.changed();
    await vi.advanceTimersByTimeAsync(SAVE_AFTER_PAUSE_MS);
    expect(t.lock).toHaveBeenCalledTimes(1);
    expect(t.save).toHaveBeenCalledTimes(2);
    expect(t.last()).toMatchObject({ kind: "saved" });

    t.save.mockResolvedValueOnce({ ok: false, error: "x", reason: "not_locked" });
    t.lock.mockResolvedValueOnce({ ok: false, error: "x", reason: "locked" });
    t.saver.changed();
    await vi.advanceTimersByTimeAsync(SAVE_AFTER_PAUSE_MS);
    expect(t.last()).toEqual({ kind: "stopped", reason: "taken_over", error: DOCUMENTS_WORDS.saving.taken_over });
  });

  it("stops when the lock's renewal finds someone else took over", async () => {
    const t = setUp();
    t.saver.keepLock();
    t.lock.mockResolvedValueOnce({ ok: false, error: "x", reason: "locked" });
    await vi.advanceTimersByTimeAsync(LOCK_RENEW_SECONDS * 1000);
    expect(t.last()).toMatchObject({ kind: "stopped", reason: "taken_over" });
    await vi.advanceTimersByTimeAsync(LOCK_RENEW_SECONDS * 1000 * 3);
    expect(t.lock).toHaveBeenCalledTimes(1);
  });

  it("stops when the document was sent to be issued, keeping the words to save as a copy", async () => {
    const t = setUp();
    t.save.mockResolvedValueOnce({ ok: false, error: "x", reason: "waiting" });
    t.saver.changed();
    await vi.advanceTimersByTimeAsync(SAVE_AFTER_PAUSE_MS);
    expect(t.last()).toEqual({ kind: "stopped", reason: "waiting", error: DOCUMENTS_WORDS.saving.waiting });
    expect(t.saver.hasUnsaved).toBe(true);
    const u = setUp();
    u.saver.keepLock();
    u.lock.mockResolvedValueOnce({ ok: false, error: "x", reason: "waiting" });
    await vi.advanceTimersByTimeAsync(LOCK_RENEW_SECONDS * 1000);
    expect(u.last()).toMatchObject({ kind: "stopped", reason: "waiting" });
  });

  it("stops when the document was sent for signing, keeping the words to save as a copy", async () => {
    const t = setUp();
    t.save.mockResolvedValueOnce({ ok: false, error: "x", reason: "signing" });
    t.saver.changed();
    await vi.advanceTimersByTimeAsync(SAVE_AFTER_PAUSE_MS);
    expect(t.last()).toEqual({ kind: "stopped", reason: "signing", error: DOCUMENTS_WORDS.saving.signing });
    expect(t.saver.hasUnsaved).toBe(true);
    const u = setUp();
    u.saver.keepLock();
    u.lock.mockResolvedValueOnce({ ok: false, error: "x", reason: "signing" });
    await vi.advanceTimersByTimeAsync(LOCK_RENEW_SECONDS * 1000);
    expect(u.last()).toMatchObject({ kind: "stopped", reason: "signing" });
  });

  it("stops when the document is deleted or no longer shared", async () => {
    const t = setUp();
    t.save.mockResolvedValueOnce({ ok: false, error: "x", reason: "deleted" });
    t.saver.changed();
    await vi.advanceTimersByTimeAsync(SAVE_AFTER_PAUSE_MS);
    expect(t.last()).toMatchObject({ kind: "stopped", reason: "gone" });
  });

  it("tries again on its own after a failed connection, waiting longer each time", async () => {
    const t = setUp();
    t.save.mockResolvedValueOnce({ ok: false, error: "x", reason: "try_again" }).mockRejectedValueOnce(new Error("fetch failed"));
    t.saver.changed();
    await vi.advanceTimersByTimeAsync(SAVE_AFTER_PAUSE_MS);
    expect(t.last()).toEqual({ kind: "retrying", error: DOCUMENTS_WORDS.saving.retrying });
    await vi.advanceTimersByTimeAsync(RETRY_AFTER_MS[0]);
    expect(t.save).toHaveBeenCalledTimes(2);
    expect(t.last()).toMatchObject({ kind: "retrying" });
    await vi.advanceTimersByTimeAsync(RETRY_AFTER_MS[1] - 1);
    expect(t.save).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(1);
    expect(t.save).toHaveBeenCalledTimes(3);
    expect(t.last()).toMatchObject({ kind: "saved" });
    expect(t.save.mock.calls.map((c) => c[0].seenVersion)).toEqual([4, 4, 4]);
  });

  it("says why a save of this body was refused, and tries again on the next change", async () => {
    const t = setUp();
    t.save.mockResolvedValueOnce({ ok: false, error: DOCUMENTS_WORDS.picture });
    t.saver.changed();
    await vi.advanceTimersByTimeAsync(SAVE_AFTER_PAUSE_MS);
    expect(t.last()).toEqual({ kind: "refused", error: DOCUMENTS_WORDS.picture });
    t.saver.changed();
    await vi.advanceTimersByTimeAsync(SAVE_AFTER_PAUSE_MS);
    expect(t.last()).toMatchObject({ kind: "saved" });
  });

  it("never sends a body the database counts as too large, though its JSON alone is not (#1590)", async () => {
    const t = setUp();
    t.setBody({ type: "doc", content: Array.from({ length: 32_000 }, () => ({ type: "paragraph", content: [{ type: "text", text: "a" }] })) });
    t.saver.changed();
    await vi.advanceTimersByTimeAsync(SAVE_AFTER_PAUSE_MS);
    expect(t.save).not.toHaveBeenCalled();
    expect(t.last()).toEqual({ kind: "refused", error: DOCUMENTS_WORDS.refusals.body });
  });

  it("never sends a body larger than the database takes", async () => {
    const t = setUp();
    t.setBody({ type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "क".repeat(BODY_MAX_BYTES / 3 + 1) }] }] });
    t.saver.changed();
    await vi.advanceTimersByTimeAsync(SAVE_AFTER_PAUSE_MS);
    expect(t.save).not.toHaveBeenCalled();
    expect(t.last()).toEqual({ kind: "refused", error: DOCUMENTS_WORDS.refusals.body });
  });
});

describe("savedAtWords", () => {
  it("says the time in India", () => {
    expect(savedAtWords(new Date("2026-11-02T05:12:00Z"))).toBe("Saved at 10:42 am");
    expect(savedAtWords(null)).toBe("Saved");
  });
});

describe("in the browser", () => {
  // The saving line, its words and the Workspace's pages run in the browser, so nothing they
  // import may reach the server's cookies, the PDF printer or the file readers; the server
  // actions they call stay on the server. The browser's own Supabase client (lib/supabase/client.ts,
  // for sending an upload straight to storage) is the one part of lib/supabase they may use.
  const files = (start: string, seen = new Set<string>()): Set<string> => {
    if (seen.has(start)) return seen;
    seen.add(start);
    const text = readFileSync(start, "utf8");
    // A server action file reaches the browser only as a reference to call.
    if (/^\s*["']use server["']/.test(text)) return seen;
    for (const m of text.matchAll(/^import\s+(?!type\b)[^"']*["']([^"']+)["']/gm)) {
      const spec = m[1]!;
      if (spec === "next/headers") seen.add("next/headers");
      const base = spec.startsWith("@/") ? spec.slice(2) : spec.startsWith(".") ? join(dirname(start), spec) : null;
      if (!base) continue;
      const file = [`${base}.ts`, `${base}.tsx`, join(base, "index.ts")].find((f) => existsSync(f));
      if (file) files(file, seen);
    }
    return seen;
  };

  it("imports nothing that reads the server's cookies, and says the same as the server when Rahat can't be reached", () => {
    for (const start of [
      "lib/documents/saving.ts",
      "lib/documents/words.ts",
      "lib/documents/workspace-view.ts",
      "components/documents/editor/useDocumentSaving.ts",
      "app/[school]/workspace/WorkspaceList.tsx",
      "app/[school]/workspace/[documentId]/DocumentPage.tsx",
      "app/[school]/workspace/[documentId]/FileView.tsx",
      "app/[school]/workspace/[documentId]/PdfView.tsx",
      "app/[school]/workspace/useUploads.ts",
    ]) {
      const reached = [...files(start)];
      const browserSupabase = new Set(["lib/supabase/client.ts", "lib/supabase/session-cookies.ts", "lib/supabase/database.types.ts"]);
      expect(reached.filter((f) => f === "next/headers" || (f.startsWith("lib/supabase/") && !browserSupabase.has(f)))).toEqual([]);
      // Nor the file readers, which unpack files on the server: only what each kind is shown as.
      expect(reached.filter((f) => (f.startsWith("lib/documents/reading/") && f !== "lib/documents/reading/kinds.ts") || f === "lib/documents/editor/import-html.ts")).toEqual([]);
      // Nor the printer, which reads the font files and starts Chromium: only the download kinds' names.
      expect(reached.filter((f) => f.startsWith("lib/documents/print/") && f !== "lib/documents/print/downloads.ts")).toEqual([]);
    }
    expect(COULDNT_REACH).toBe(SERVER_COULDNT_REACH);
  });
});
