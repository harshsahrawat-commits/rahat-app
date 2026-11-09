/**
 * The server's half of the admin changing a layout in words (./layouts.ts
 * holds the card's pure half): making exactly the change on the card to the
 * layout's draft, and Undo of it.
 *
 * The draft is found, or made from the version in use, by the page's own
 * Make changes (startReportCardChanges() or startSchoolDocumentChanges()),
 * read again as the admin when the card is carried out, changed as edit_text
 * changes a document (lib/documents/editor/edits.ts), and saved by the
 * page's own save, saveReportCardDraft(), which checks the page by the
 * editor's schema and Rahat's records and keeps every place still to settle.
 * The database lets only the school's admin change a draft, and only while
 * it is a draft. Rahat never puts a version in use.
 *
 * A draft keeps no versions of its own, so Undo, for 30 minutes, puts back
 * what the change took out and takes out what it added, while the draft is
 * still exactly as Rahat left it (bodyFingerprint) and still a draft; changed
 * since, or put in use, it is left as it is and the admin is told so.
 *
 * The actions are handed in, so the tests run without a database.
 */

import type { saveReportCardDraft } from "@/app/actions/setup-layouts";
import { blockRef, bodyFingerprint, topBlocks } from "@/lib/documents/editor/blocks";
import { applyEdit } from "@/lib/documents/editor/edits";
import { layoutBlocks, recordPlace, touchesPlace } from "@/lib/documents/editor/layout-edits";
import { unknownRecordNames } from "@/lib/documents/editor/markdown";
import { checkDocumentBody } from "@/lib/documents/editor/schema";
import { readUnplaced, type Unplaced } from "@/lib/documents/example-layout";
import { unknownFields } from "@/lib/documents/fields";
import { readData } from "@/lib/supabase/read-guard";
import type { ServerSupabase } from "../tools/context";
import type { ChangeRuntime } from "./carry-out";
import { EDIT_REFUSED } from "./documents-run";
import { ChangeLayout, layoutSummary, type LayoutOnScreen } from "./layouts";

type Json = Record<string, unknown>;

/** Why a change to a layout could not be made, beyond an edit's own refusals. */
export const LAYOUT_REFUSED = {
  record: (keys: string[]) => `Rahat doesn't keep ${keys.map((k) => `{{${k}}}`).join(", ")}, so the draft was left as it is.`,
  place: "That part still has a place for you to settle, so Rahat left it as it is. Settle it on the page first.",
  gone: "Rahat can't open that draft any more. Reload the page.",
  body: "Rahat couldn't make a page of that, so the draft was left as it is.",
} as const;

export type LayoutActions = {
  /** The layout's draft, found or made from the version in use as Make changes does it. */
  draft(slug: string, layout: LayoutOnScreen): Promise<{ ok: true; layoutId: string } | { ok: false; error: string }>;
  /** A version as the admin may read it now; null when it is not there. */
  open(db: ServerSupabase, layoutId: string): Promise<{ status: string; body: unknown; unplaced: Unplaced[] } | null>;
  save: typeof saveReportCardDraft;
};

const REAL: LayoutActions = {
  async draft(slug, layout) {
    if (layout.type === "stage") return (await import("@/app/actions/setup-layouts")).startReportCardChanges(slug, { stage: layout.stage });
    return (await import("@/app/actions/setup-school-documents")).startSchoolDocumentChanges(slug, { layoutId: layout.layoutId });
  },
  async open(db, layoutId) {
    const row = readData(await db.from("document_layouts").select("status, body, unplaced").eq("id", layoutId).maybeSingle());
    return row ? { status: row.status, body: row.body, unplaced: readUnplaced(row.unplaced) } : null;
  },
  save: async (...a) => (await import("@/app/actions/setup-layouts")).saveReportCardDraft(...a),
};

const str = (v: unknown) => (typeof v === "string" ? v : null);

export function changeLayoutRuntime(actions: LayoutActions = REAL): ChangeRuntime {
  return {
    async carryOut(final, ctx) {
      const p = ChangeLayout.safeParse(final);
      if (!p.success) return { ok: false, reason: "not_valid", words: "The change was not right." };
      const e = p.data;
      const unknown = unknownRecordNames(e.words, recordPlace);
      if (unknown.length > 0) return { ok: false, reason: "not_valid", words: LAYOUT_REFUSED.record(unknown) };
      const draft = await actions.draft(ctx.slug, e.layout);
      if (!draft.ok) return { ok: false, reason: "refused", words: draft.error };
      const now = await actions.open(ctx.db, draft.layoutId);
      if (!now || now.status !== "draft") return { ok: false, reason: "gone", words: LAYOUT_REFUSED.gone };
      if (touchesPlace(now.body, now.unplaced, e.operation, e.target)) return { ok: false, reason: "place", words: LAYOUT_REFUSED.place };

      const before = topBlocks(now.body);
      const applied = applyEdit(now.body, { target: e.target, operation: e.operation, blocks: layoutBlocks(e.words), fingerprint: e.fingerprint });
      if (!applied.ok) return { ok: false, reason: applied.why, words: EDIT_REFUSED[applied.why].replace("the document", "the page") };
      const checked = checkDocumentBody(applied.body);
      if (!checked.ok || unknownFields(checked.body).length > 0) return { ok: false, reason: "not_valid", words: LAYOUT_REFUSED.body };

      // Where the change sits, for Undo: what it took out, and how many blocks it put in, from where.
      const index = applied.target === null ? -1 : before.findIndex((b, i) => blockRef(b, i) === applied.target);
      const at = e.operation === "append" ? before.length : e.operation === "insert_after" ? index + 1 : index;
      const removed = e.operation === "replace" ? [before[index]!] : [];

      const saved = await actions.save(ctx.slug, { layoutId: draft.layoutId, body: checked.body });
      if (!saved.ok) return { ok: false, reason: "refused", words: saved.error };
      return {
        ok: true,
        summary: layoutSummary(e),
        before: { layoutId: draft.layoutId },
        after: { layoutId: draft.layoutId },
        undoWith: { layoutId: draft.layoutId, at, removed, added: applied.made.length, left: bodyFingerprint(checked.body) },
        // The new blocks' references and fingerprints, so Rahat can read or change them next.
        told: { changed: applied.target, made: applied.made, where: "In the draft on the admin's page now. It is used only once they put it in use." },
      };
    },

    async undo(change, ctx) {
      const u = change.undoWith ?? {};
      const layoutId = str(u.layoutId);
      const left = str(u.left);
      const { at, added } = u;
      const removed = Array.isArray(u.removed) ? (u.removed as Json[]) : null;
      if (!layoutId || !left || typeof at !== "number" || typeof added !== "number" || !removed) return { ok: false, words: "Rahat can't find the change it made." };
      const now = await actions.open(ctx.db, layoutId);
      // Changed since (by the admin on the page, or another change), put in use, or gone: left as it is.
      if (!now || now.status !== "draft" || bodyFingerprint(now.body) !== left) return { ok: true, outcome: "changed_since" };
      const blocks = topBlocks(now.body);
      const body = { type: "doc", content: [...blocks.slice(0, at), ...removed, ...blocks.slice(at + added)] };
      const saved = await actions.save(ctx.slug, { layoutId, body });
      return saved.ok ? { ok: true, outcome: "undone" } : { ok: false, words: saved.error };
    },
  };
}
