/**
 * The server's half of a change Rahat makes to the presentation the person
 * is editing (./slides.ts holds the card's pure half): slides added,
 * changed, deleted, moved, hidden or shown (edit_slides), and Undo.
 *
 * The change is made to the presentation's newest saved version, read again
 * as the person when the card is carried out, and saved as the next one by
 * the Workspace's own save, saveWorkspaceDocument(), which the database lets
 * through only under the lock the person holds and only on the version it
 * was made to, exactly as edit_cells' change to a sheet is (./sheets-run.ts).
 * A slide is changed or deleted only while it still holds what Rahat read,
 * by its fingerprint (lib/slides/rahat.ts, changeDeck), so the person's own
 * typing since is never written over. The page shows the new version as one
 * step Ctrl+Z takes back (lib/documents/rahat-writes.ts). Undo, for 30
 * minutes, saves the slides as they were as a newer version again, while
 * Rahat's is still the newest and the person still editing.
 *
 * The actions are handed in, so the tests run without a database.
 */

import { checkDeck } from "@/lib/slides/model";
import { changeDeck, readSlide, type ChangeRefusal } from "@/lib/slides/rahat";
import type { ChangeRuntime } from "./carry-out";
import { REAL_EDIT, undoPageSave, type EditTextActions } from "./documents-run";
import { EditSlides, slidesSummary } from "./slides";

/** What the person reads on the card when the change could not be made. */
export const SLIDES_REFUSED: Record<ChangeRefusal | "not_editing" | "gone", string> = {
  not_editing: "You are not editing this presentation now. Press Edit on its page, then ask Rahat again.",
  gone: "Rahat can't open this presentation any more.",
  changed: "A slide changed after Rahat read it, so Rahat left the presentation as it is.",
  no_fingerprint: "A slide changed after Rahat read it, so Rahat left the presentation as it is.",
  not_found: "A slide Rahat meant to change is not in the presentation any more.",
  no_slide: "Rahat couldn't tell which slide to change.",
  no_layout: "Rahat couldn't tell which layout the new slide takes.",
  last_slide: "A presentation keeps at least one slide.",
  too_many: "Rahat makes up to ten changes at a time.",
  too_many_slides: "A presentation holds up to 100 slides.",
  box_words: "Those words are longer than a box on a slide holds.",
  table: "That table is larger than a slide's table holds.",
  chart: "Rahat couldn't draw a chart of those numbers.",
  notes: "Those speaker notes are longer than a slide holds.",
  shape: "Rahat couldn't make those changes to the slides.",
};

export function editSlidesRuntime(actions: EditTextActions = REAL_EDIT): ChangeRuntime {
  return {
    async carryOut(final, ctx) {
      const p = EditSlides.safeParse(final);
      if (!p.success) return { ok: false, reason: "not_valid", words: "The change was not right." };
      const e = p.data;
      const now = await actions.open(ctx.db, e.documentId);
      if (!now || now.deletedAt !== null || now.kind !== "slides") return { ok: false, reason: "gone", words: SLIDES_REFUSED.gone };
      if (!now.editing) return { ok: false, reason: "not_editing", words: SLIDES_REFUSED.not_editing };
      const checked = checkDeck(now.body);
      if (!checked.ok) return { ok: false, reason: "gone", words: SLIDES_REFUSED.gone };
      const changed = changeDeck(checked.deck, e.changes);
      if (!changed.ok) return { ok: false, reason: changed.why, words: SLIDES_REFUSED[changed.why] };
      const saved = await actions.save(ctx.slug, { documentId: e.documentId, seenVersion: now.versionNo, body: changed.deck, name: null });
      if (!saved.ok) return { ok: false, reason: saved.reason ?? "refused", words: saved.error };
      // The slides added or changed, as read_file would read them now: their places, ids and fingerprints, for another change.
      const touched = new Set(changed.done.filter((d) => d.action === "add" || d.action === "change").map((d) => d.slideId));
      const slidesNow = changed.deck.slides.flatMap((s, i) => {
        if (!touched.has(s.id)) return [];
        const r = readSlide(s, i + 1);
        return [{ slide: r.slide, id: r.id, layout: r.layout, fingerprint: r.fingerprint, ...(r.hidden ? { hidden: true } : {}) }];
      });
      return {
        ok: true,
        summary: slidesSummary(e),
        before: { versionNo: now.versionNo },
        after: { documentId: e.documentId, versionNo: saved.value },
        undoWith: { documentId: e.documentId, restore: now.versionNo, made: saved.value },
        told: {
          documentId: e.documentId,
          versionNo: saved.value,
          done: changed.done.map((d) => ({ action: d.action, slide: d.slideId, title: d.title })),
          slides: slidesNow,
          count: changed.deck.slides.length,
          where: "On the person's page now.",
        },
      };
    },
    undo: (change, ctx) => undoPageSave(actions, change, ctx, "presentation"),
  };
}
