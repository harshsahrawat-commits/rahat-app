/**
 * The server's half of a document Rahat makes (./documents.ts holds the
 * card's pure half): making exactly the document on the card, and Undo.
 *
 * Rahat's words are made into the editor's blocks (lib/documents/editor/
 * markdown.ts) and the document is made by the Workspace's own action,
 * makeWorkspaceDocument() in app/actions/documents.ts, under the person's
 * own sign-in: it checks the words by the editor's schema, reads the
 * template as the person, and puts the document in their own Workspace,
 * shared with nobody. What the model is told of it carries the new
 * document's id and name, and the answer a button to open it.
 *
 * Undo, for 30 minutes, puts the document in the Deleted list, where it
 * waits 30 days and can be put back, while nobody touched it since: saved
 * again (by the person in the editor, or by Rahat), open for editing now,
 * shared, renamed, or already deleted, it is left as it is, and the person
 * is told so.
 *
 * The actions are handed in, so the tests run without a database.
 */

import type { deleteWorkspaceDocument, makeWorkspaceDocument } from "@/app/actions/documents";
import { documentFromMarkdown } from "@/lib/documents/editor/markdown";
import { cleanText, TITLE_MAX } from "@/lib/documents/rules";
import { readData } from "@/lib/supabase/read-guard";
import type { ServerSupabase } from "../tools/context";
import type { ChangeRuntime } from "./carry-out";
import { CreateFile, createSummary } from "./documents";

export type CreateFileActions = {
  make: typeof makeWorkspaceDocument;
  remove: typeof deleteWorkspaceDocument;
  /** The document as it is now, under the person's own sign-in, or null when they can no longer see it. */
  read(db: ServerSupabase, documentId: string): Promise<{ title: string; versionNo: number; deletedAt: string | null; editing: boolean; shared: boolean } | null>;
};

// The Workspace's actions are loaded only when a card is carried out, so
// everything that reaches the change runtimes (and its tests) does not load
// the documents actions' server-only modules with them.
const REAL: CreateFileActions = {
  make: async (...a) => (await import("@/app/actions/documents")).makeWorkspaceDocument(...a),
  remove: async (...a) => (await import("@/app/actions/documents")).deleteWorkspaceDocument(...a),
  async read(db, documentId) {
    const [doc, shares] = await Promise.all([
      db.from("workspace_documents").select("title, version_no, deleted_at, locked_until").eq("id", documentId).maybeSingle(),
      db.from("document_shares").select("user_id").eq("document_id", documentId).limit(1),
    ]);
    const row = readData(doc);
    if (!row) return null;
    return {
      title: row.title,
      versionNo: row.version_no,
      deletedAt: row.deleted_at,
      // Someone pressed Edit and holds its lock now (lock_document()).
      editing: row.locked_until !== null && new Date(row.locked_until).getTime() > Date.now(),
      shared: (readData(shares) ?? []).length > 0,
    };
  },
};

const str = (v: unknown) => (typeof v === "string" ? v : null);

export function createFileRuntime(actions: CreateFileActions = REAL): ChangeRuntime {
  return {
    async carryOut(final, ctx) {
      const p = CreateFile.safeParse(final);
      if (!p.success) return { ok: false, reason: "not_valid", words: "The document's name or words were not right." };
      let body: Record<string, unknown> | null = null;
      if (p.data.words && p.data.words.trim()) {
        const made = documentFromMarkdown(p.data.words);
        if (!made.ok) return { ok: false, reason: "not_valid", words: "Rahat couldn't make a document of those words." };
        body = made.body;
      }
      // The name as the Workspace keeps it (spaces run together), so Undo can tell a rename.
      const title = cleanText(p.data.title, TITLE_MAX) ?? p.data.title;
      const done = await actions.make(ctx.slug, { title, templateId: p.data.templateId, body });
      if (!done.ok) return { ok: false, reason: "refused", words: done.error };
      const documentId = done.value;
      return {
        ok: true,
        summary: createSummary({ title }),
        before: null,
        // A new document's first version is 1 (create_document()).
        after: { documentId, title, versionNo: 1 },
        undoWith: { documentId },
        told: { documentId, title, where: "In the person's My documents, shared with nobody." },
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
