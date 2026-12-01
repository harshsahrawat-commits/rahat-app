/**
 * The server's half of a document Rahat makes or changes (./documents.ts
 * holds the cards' pure half): making exactly the document on the card, or
 * making exactly the change on it, and Undo of each.
 *
 * Rahat's words are made into the editor's blocks (lib/documents/editor/
 * markdown.ts) and the document is made by the Workspace's own action,
 * makeWorkspaceDocument() in app/actions/documents.ts, under the person's
 * own sign-in: it checks the words by the editor's schema, reads the
 * template as the person, and puts the document in their own Workspace,
 * shared with nobody. What the model is told of it carries the new
 * document's id and name, and the answer a button to open it.
 *
 * A sheet Rahat wrote is made the same way, by makeWorkspaceSheet(), with
 * the tabs, cells and charts the card holds, checked again by the sheet's
 * own shape; and a presentation by makeWorkspaceDeck(), with the slides the
 * card holds, checked again by the deck's.
 *
 * Undo, for 30 minutes, puts the document in the Deleted list, where it
 * waits 30 days and can be put back, while nobody touched it since: saved
 * again (by the person in the editor, or by Rahat), open for editing now,
 * shared, renamed, or already deleted, it is left as it is, and the person
 * is told so.
 *
 * A change to the document the person is editing (edit_text) is made to
 * its newest saved version, read again as the person when the card is
 * carried out, and saved as the next version by the Workspace's own save,
 * saveWorkspaceDocument(), which the database lets through only under the
 * lock the person holds and only on the version it was made to. The page
 * shows the new version as one step Ctrl+Z takes back (components/app/
 * rahat-chat.tsx tells it). Undo, for 30 minutes, saves the words as they
 * were as a newer version again, while that version is still the newest and
 * the person is still editing.
 *
 * The actions are handed in, so the tests run without a database.
 */

import type { deleteWorkspaceDocument, makeWorkspaceDeck, makeWorkspaceDocument, makeWorkspaceSheet, saveWorkspaceDocument } from "@/app/actions/documents";
import { applyEdit, type EditRefusal } from "@/lib/documents/editor/edits";
import { blocksFromMarkdown, documentFromMarkdown } from "@/lib/documents/editor/markdown";
import { readVersion } from "@/lib/documents/reads";
import { cleanText, TITLE_MAX } from "@/lib/documents/rules";
import { readData } from "@/lib/supabase/read-guard";
import type { ServerSupabase } from "../tools/context";
import type { ChangeRuntime } from "./carry-out";
import { CreateFile, createSummary, EditText, editSummary } from "./documents";

export type CreateFileActions = {
  make: typeof makeWorkspaceDocument;
  makeSheet: typeof makeWorkspaceSheet;
  makeDeck: typeof makeWorkspaceDeck;
  remove: typeof deleteWorkspaceDocument;
  /** The document as it is now, under the person's own sign-in, or null when they can no longer see it. */
  read(db: ServerSupabase, documentId: string): Promise<{ title: string; versionNo: number; deletedAt: string | null; editing: boolean; shared: boolean } | null>;
};

// The Workspace's actions are loaded only when a card is carried out, so
// everything that reaches the change runtimes (and its tests) does not load
// the documents actions' server-only modules with them.
export const REAL: CreateFileActions = {
  make: async (...a) => (await import("@/app/actions/documents")).makeWorkspaceDocument(...a),
  makeSheet: async (...a) => (await import("@/app/actions/documents")).makeWorkspaceSheet(...a),
  makeDeck: async (...a) => (await import("@/app/actions/documents")).makeWorkspaceDeck(...a),
  remove: async (...a) => (await import("@/app/actions/documents")).deleteWorkspaceDocument(...a),
  async read(db, documentId) {
    const [doc, shares] = await Promise.all([
      db.from("workspace_documents").select("title, owner_id, version_no, deleted_at, locked_until").eq("id", documentId).maybeSingle(),
      db.from("document_shares").select("user_id").eq("document_id", documentId).limit(2),
    ]);
    const row = readData(doc);
    if (!row) return null;
    return {
      title: row.title,
      versionNo: row.version_no,
      deletedAt: row.deleted_at,
      // Someone pressed Edit and holds its lock now (lock_document()).
      editing: row.locked_until !== null && new Date(row.locked_until).getTime() > Date.now(),
      // Its owner's own share row (a leaver's file that passed to someone it was shared with, L7a) is not a share.
      shared: (readData(shares) ?? []).some((s) => s.user_id !== row.owner_id),
    };
  },
};

const str = (v: unknown) => (typeof v === "string" ? v : null);

export function createFileRuntime(actions: CreateFileActions = REAL): ChangeRuntime {
  return {
    async carryOut(final, ctx) {
      const p = CreateFile.safeParse(final);
      if (!p.success) return { ok: false, reason: "not_valid", words: "The document's name or words were not right." };
      const sheet = p.data.kind === "sheet";
      const slides = p.data.kind === "slides";
      // The name as the Workspace keeps it (spaces run together), so Undo can tell a rename.
      const title = cleanText(p.data.title, TITLE_MAX) ?? p.data.title;
      let done;
      if (sheet) {
        done = await actions.makeSheet(ctx.slug, { title, body: p.data.sheet });
      } else if (slides) {
        done = await actions.makeDeck(ctx.slug, { title, body: p.data.deck });
      } else {
        let body: Record<string, unknown> | null = null;
        if (p.data.words && p.data.words.trim()) {
          const made = documentFromMarkdown(p.data.words);
          if (!made.ok) return { ok: false, reason: "not_valid", words: "Rahat couldn't make a document of those words." };
          body = made.body;
        }
        done = await actions.make(ctx.slug, { title, templateId: p.data.templateId, body });
      }
      if (!done.ok) return { ok: false, reason: "refused", words: done.error };
      const documentId = done.value;
      return {
        ok: true,
        summary: createSummary({ title, kind: p.data.kind }),
        before: null,
        // A new document's first version is 1 (create_document()).
        after: { documentId, title, versionNo: 1 },
        undoWith: { documentId },
        told: { documentId, title, ...(sheet ? { kind: "Rahat sheet" } : slides ? { kind: "Rahat presentation" } : {}), where: "In the person's My documents, shared with nobody." },
        link: { href: `/${ctx.slug}/workspace/${documentId}`, title: `Open ${title}`.slice(0, 80) },
      };
    },

    async undo(change, ctx) {
      const documentId = str(change.undoWith?.documentId);
      if (!documentId || !change.after) return { ok: false, words: "Rahat can't find the document it made." };
      const now = await actions.read(ctx.db, documentId);
      // Saved again, open for editing, shared, renamed or deleted since: left as it is.
      if (!now || now.deletedAt !== null || now.editing || now.shared || now.versionNo !== 1 || now.title !== str(change.after.title)) {
        return { ok: true, outcome: "changed_since" };
      }
      const gone = await actions.remove(ctx.slug, { documentId });
      return gone.ok ? { ok: true, outcome: "undone" } : { ok: false, words: gone.error };
    },
  };
}

// ─── A change to the document the person is editing ─────────────────────────

export type EditTextActions = {
  /** The document's newest saved version as the person may open it, and whether they hold its lock now; null when they cannot open it. */
  open(db: ServerSupabase, documentId: string): Promise<{ versionNo: number; body: unknown; kind: string; deletedAt: string | null; editing: boolean } | null>;
  /** One saved version's words, as the person may read them. */
  version(db: ServerSupabase, documentId: string, versionNo: number): Promise<unknown | null>;
  save: typeof saveWorkspaceDocument;
};

export const REAL_EDIT: EditTextActions = {
  async open(db, documentId) {
    const [{ data: who }, doc] = await Promise.all([
      db.auth.getUser(),
      db.from("workspace_documents").select("kind, version_no, locked_by, locked_until, deleted_at").eq("id", documentId).maybeSingle(),
    ]);
    const row = readData(doc);
    const me = who.user?.id ?? null;
    if (!row || !me) return null;
    const body = row.version_no > 0 ? await readVersion(db, documentId, row.version_no) : null;
    return {
      versionNo: row.version_no,
      body,
      kind: row.kind,
      deletedAt: row.deleted_at,
      // The person's own lock, still live (lock_document()).
      editing: row.locked_by === me && row.locked_until !== null && new Date(row.locked_until).getTime() > Date.now(),
    };
  },
  version: (db, documentId, versionNo) => readVersion(db, documentId, versionNo),
  save: async (...a) => (await import("@/app/actions/documents")).saveWorkspaceDocument(...a),
};

/** What the person reads on the card when the change could not be made. */
export const EDIT_REFUSED: Record<EditRefusal | "not_editing" | "gone", string> = {
  not_editing: "You are not editing this document now. Press Edit on its page, then ask Rahat again.",
  gone: "Rahat can't open this document any more.",
  changed: "That part of the document changed after Rahat read it, so Rahat left it as it is.",
  not_found: "Rahat couldn't find that part of the document any more.",
  several: "Rahat couldn't tell which part of the document to change.",
  no_target: "Rahat couldn't tell which part of the document to change.",
  no_fingerprint: "Rahat couldn't tell which part of the document to change.",
  empty: "Rahat had no words to add.",
};

export function editTextRuntime(actions: EditTextActions = REAL_EDIT): ChangeRuntime {
  return {
    async carryOut(final, ctx) {
      const p = EditText.safeParse(final);
      if (!p.success) return { ok: false, reason: "not_valid", words: "The change was not right." };
      const e = p.data;
      if (e.words.trim() && !documentFromMarkdown(e.words).ok) return { ok: false, reason: "not_valid", words: "Rahat couldn't make document words of that." };
      const now = await actions.open(ctx.db, e.documentId);
      if (!now || now.deletedAt !== null || now.kind !== "document") return { ok: false, reason: "gone", words: EDIT_REFUSED.gone };
      if (!now.editing) return { ok: false, reason: "not_editing", words: EDIT_REFUSED.not_editing };
      const applied = applyEdit(now.body, { target: e.target, operation: e.operation, blocks: blocksFromMarkdown(e.words), fingerprint: e.fingerprint });
      if (!applied.ok) return { ok: false, reason: applied.why, words: EDIT_REFUSED[applied.why] };
      const saved = await actions.save(ctx.slug, { documentId: e.documentId, seenVersion: now.versionNo, body: applied.body, name: null });
      if (!saved.ok) return { ok: false, reason: saved.reason ?? "refused", words: saved.error };
      return {
        ok: true,
        summary: editSummary(e),
        before: { versionNo: now.versionNo },
        after: { documentId: e.documentId, versionNo: saved.value },
        undoWith: { documentId: e.documentId, restore: now.versionNo, made: saved.value },
        // The new blocks' references and fingerprints, so Rahat can read or change them next.
        told: { documentId: e.documentId, versionNo: saved.value, changed: applied.target, made: applied.made, where: "On the person's page now." },
      };
    },

    undo: (change, ctx) => undoPageSave(actions, change, ctx, "document"),
  };
}

/**
 * Undo of a change Rahat saved as the next version of the document, sheet
 * or presentation the person is editing (edit_text here; edit_cells and
 * add_chart in ./sheets-run.ts; edit_slides in ./slides-run.ts): the version
 * before it saved as a newer one again, while
 * Rahat's is still the newest and the person still holds the lock.
 */
export async function undoPageSave(
  actions: EditTextActions,
  change: Parameters<ChangeRuntime["undo"]>[0],
  ctx: Parameters<ChangeRuntime["undo"]>[1],
  what: "document" | "sheet" | "presentation",
): ReturnType<ChangeRuntime["undo"]> {
  const documentId = str(change.undoWith?.documentId);
  const restore = change.undoWith?.restore;
  const made = change.undoWith?.made;
  if (!documentId || typeof restore !== "number" || typeof made !== "number") return { ok: false, words: "Rahat can't find the change it made." };
  const now = await actions.open(ctx.db, documentId);
  // Saved again since (by the person, or another change), or gone: left as it is.
  if (!now || now.deletedAt !== null || now.versionNo !== made) return { ok: true, outcome: "changed_since" };
  if (!now.editing) return { ok: false, words: `Press Edit on the ${what}'s page first, then Undo again.` };
  const body = await actions.version(ctx.db, documentId, restore);
  if (!body) return { ok: false, words: what === "sheet" ? "Rahat can't find the cells as they were." : what === "presentation" ? "Rahat can't find the slides as they were." : "Rahat can't find the words as they were." };
  const saved = await actions.save(ctx.slug, { documentId, seenVersion: made, body, name: null });
  if (saved.ok) return { ok: true, outcome: "undone" };
  return saved.reason === "stale" ? { ok: true, outcome: "changed_since" } : { ok: false, words: saved.error };
}
