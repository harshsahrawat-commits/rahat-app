/**
 * The server's half of the admin's cards for kinds of account and one
 * person's abilities (./setup-kinds.ts holds the pure half): each carried out
 * by the Staff page's own action, under the admin's own sign-in in the school
 * of the address, so the database decides exactly as for the page.
 *
 * - A kind added by a card is undone by the page's own Retire, since a kind
 *   is never deleted; one someone was put on since, or one changed since, is
 *   left as it is.
 * - A kind changed or put back to Rahat's default is put back to its name,
 *   description, ticks and reach as the card found them, unless it changed
 *   since; one retired or used again is turned back the same way.
 * - Giving, taking away and ending an ability cannot be undone (the pure
 *   half says why).
 * - A card is carried out only on what it showed: a change, a reset, a
 *   retire or a use again whose kind changed since the card was made is
 *   refused, so a card never writes over an edit it did not show. The page's
 *   own actions refuse the rest (the Admin kind, a kind with no sign-in given
 *   ticks, an ability for the admin or for someone who never signs in, one
 *   ended already).
 *
 * The actions and the reads are handed in, so the tests run without a database.
 */

import type { approveKind, resetKindToDefault, restoreKind, retireKind, updateKind } from "@/app/actions/setup-kinds";
import type { endAbility, recordAbility } from "@/app/actions/setup-abilities";
import { readCount, readData } from "@/lib/supabase/read-guard";
import type { ServerSupabase } from "../tools/context";
import type { ChangeRuntime } from "./carry-out";
import { runtime, SETUP_WORDS, str } from "./setup-run";
import { AbilityEnd, AbilityGive, inOrder, KindChange, KindInUse, KindMake, KindReset, sameBundle, SETUP_KIND_SUMMARIES, ticked, type KindBundle } from "./setup-kinds";

export type SetupKindActions = {
  approveKind: typeof approveKind;
  updateKind: typeof updateKind;
  resetKindToDefault: typeof resetKindToDefault;
  retireKind: typeof retireKind;
  restoreKind: typeof restoreKind;
  recordAbility: typeof recordAbility;
  endAbility: typeof endAbility;
};

/** A kind as it stands now, read under the admin's sign-in; null when gone. */
export type KindNow = KindBundle & { retired: boolean; holders: number };

export type SetupKindNow = {
  kind(db: ServerSupabase, kindId: string): Promise<KindNow | null>;
};

// Loaded when a card is carried out, as every page action is.
const kinds = () => import("@/app/actions/setup-kinds");
const abilities = () => import("@/app/actions/setup-abilities");
const REAL: SetupKindActions = {
  approveKind: async (...a) => (await kinds()).approveKind(...a),
  updateKind: async (...a) => (await kinds()).updateKind(...a),
  resetKindToDefault: async (...a) => (await kinds()).resetKindToDefault(...a),
  retireKind: async (...a) => (await kinds()).retireKind(...a),
  restoreKind: async (...a) => (await kinds()).restoreKind(...a),
  recordAbility: async (...a) => (await abilities()).recordAbility(...a),
  endAbility: async (...a) => (await abilities()).endAbility(...a),
};

export const REAL_KIND_NOW: SetupKindNow = {
  async kind(db, kindId) {
    const [k, holders] = await Promise.all([
      db.from("staff_kinds").select("name, description, codes, reach, status").eq("id", kindId).maybeSingle(),
      // Everyone ever put on it, those who have left included: a kind someone was given is theirs to keep.
      db.from("staff").select("id", { count: "exact", head: true }).eq("kind_id", kindId),
    ]);
    const row = readData(k);
    if (!row) return null;
    return { name: row.name, description: row.description ?? "", codes: row.codes ?? [], reach: row.reach === "own" ? "own" : "school", retired: row.status === "retired", holders: readCount(holders) };
  },
};

/** The cards with no Undo: refused before this is reached (the card says so), kept as a guard. */
const noUndo: ChangeRuntime["undo"] = async () => ({ ok: false, words: "This can't be undone from here." });

const bundleOf = (k: KindNow): KindBundle => ({ name: k.name, description: k.description, reach: k.reach, codes: inOrder(k.codes) });
const asBundle = (v: unknown): KindBundle | null => {
  const b = v as Partial<KindBundle> | null | undefined;
  return b && typeof b.name === "string" && typeof b.description === "string" && (b.reach === "school" || b.reach === "own") && Array.isArray(b.codes) ? (b as KindBundle) : null;
};

export function setupKindRuntimes(actions: SetupKindActions = REAL, now: SetupKindNow = REAL_KIND_NOW): Record<string, ChangeRuntime> {
  /** Writes a kind back to a bundle the card kept, unless it no longer stands as the card left it. */
  async function putBack(slug: string, db: ServerSupabase, kindId: string | null, left: KindBundle | null, back: KindBundle | null) {
    if (!kindId || !left || !back) return { ok: false as const, words: SETUP_WORDS.lost };
    const k = await now.kind(db, kindId);
    if (!k || !sameBundle(bundleOf(k), left)) return { ok: true as const, outcome: "changed_since" as const };
    const done = await actions.updateKind(slug, kindId, { name: back.name, description: back.description, codes: back.codes, reach: back.reach });
    return done.ok ? { ok: true as const, outcome: "undone" as const } : { ok: false as const, words: done.error };
  }

  return {
    make_kind: runtime(
      KindMake,
      "That kind's name, description or ticks are not right.",
      async (k, ctx) => {
        const codes = ticked(k.ticks);
        return {
          done: await actions.approveKind(ctx.slug, { proposalId: null, name: k.name, description: k.description, codes, reach: k.reach }),
          before: null,
          after: (id) => ({ kindId: id ?? null, made: { name: k.name, description: k.description, reach: k.reach, codes } }),
        };
      },
      SETUP_KIND_SUMMARIES.make,
      async (c, ctx) => {
        const id = str(c.undoWith?.kindId);
        const made = asBundle(c.undoWith?.made);
        if (!id || !made) return { ok: false, words: SETUP_WORDS.lost };
        // Retired, not deleted: a kind is never deleted. Left alone once someone is on it or it changed.
        const k = await now.kind(ctx.db, id);
        if (!k || k.retired || k.holders > 0 || !sameBundle(bundleOf(k), made)) return { ok: true, outcome: "changed_since" };
        const back = await actions.retireKind(ctx.slug, id);
        return back.ok ? { ok: true, outcome: "undone" } : { ok: false, words: back.error };
      },
    ),

    change_kind: runtime(
      KindChange,
      "That kind's name, description or ticks are not right.",
      async (k, ctx) => {
        const to: KindBundle = { name: k.name, description: k.description, reach: k.reach, codes: ticked(k.ticks) };
        return {
          done: await actions.updateKind(ctx.slug, k.kindId, to),
          before: k.before,
          after: () => ({ kindId: k.kindId, now: to, before: k.before }),
        };
      },
      SETUP_KIND_SUMMARIES.change,
      async (c, ctx) => putBack(ctx.slug, ctx.db, str(c.undoWith?.kindId), asBundle(c.undoWith?.now), asBundle(c.undoWith?.before)),
      // Still as the card found it.
      async (k, ctx) => {
        const found = await now.kind(ctx.db, k.kindId);
        return found !== null && sameBundle(bundleOf(found), k.before);
      },
    ),

    reset_kind: runtime(
      KindReset,
      "That kind is not one of Rahat's defaults.",
      async (k, ctx) => {
        const found = await now.kind(ctx.db, k.kindId);
        const done = await actions.resetKindToDefault(ctx.slug, k.kindId);
        const kept = found ? { name: found.name, description: found.description } : null;
        return {
          done,
          before: k.before,
          after: () => ({
            kindId: k.kindId,
            now: kept ? { ...kept, reach: k.reach, codes: inOrder(k.codes) } : null,
            before: kept ? { ...kept, reach: k.before.reach, codes: inOrder(k.before.codes) } : null,
          }),
        };
      },
      SETUP_KIND_SUMMARIES.reset,
      async (c, ctx) => putBack(ctx.slug, ctx.db, str(c.undoWith?.kindId), asBundle(c.undoWith?.now), asBundle(c.undoWith?.before)),
      // Its ticks and reach are still as the card found them.
      async (k, ctx) => {
        const found = await now.kind(ctx.db, k.kindId);
        return found !== null && found.reach === k.before.reach && inOrder(found.codes).join() === inOrder(k.before.codes).join();
      },
    ),

    kind_in_use: runtime(
      KindInUse,
      "That is not one of the school's kinds of account.",
      async (k, ctx) => ({
        done: k.inUse ? await actions.restoreKind(ctx.slug, k.kindId) : await actions.retireKind(ctx.slug, k.kindId),
        before: { inUse: !k.inUse },
        after: () => ({ kindId: k.kindId, inUse: k.inUse }),
      }),
      SETUP_KIND_SUMMARIES.inUse,
      async (c, ctx) => {
        const id = str(c.undoWith?.kindId);
        const inUse = c.undoWith?.inUse;
        if (!id || typeof inUse !== "boolean") return { ok: false, words: SETUP_WORDS.lost };
        const k = await now.kind(ctx.db, id);
        if (!k || k.retired === inUse) return { ok: true, outcome: "changed_since" };
        const back = inUse ? await actions.retireKind(ctx.slug, id) : await actions.restoreKind(ctx.slug, id);
        return back.ok ? { ok: true, outcome: "undone" } : { ok: false, words: back.error };
      },
      // Still the other way round, as the card found it.
      async (k, ctx) => (await now.kind(ctx.db, k.kindId))?.retired === k.inUse,
    ),

    give_ability: runtime(
      AbilityGive,
      "That person, ability, place or day is not right.",
      async (a, ctx) => ({
        done: await actions.recordAbility(ctx.slug, {
          staffId: a.staffId,
          code: a.code,
          given: a.given,
          scope: a.scope,
          classLevelIds: a.scope === "classes" ? a.classIds : null,
          sectionId: a.scope === "section" ? a.sectionId : null,
          from: a.from,
        }),
        before: null,
        after: (id) => ({ abilityId: id ?? null, staffId: a.staffId, code: a.code, given: a.given, from: a.from }),
      }),
      SETUP_KIND_SUMMARIES.give,
      noUndo,
    ),

    end_ability: runtime(
      AbilityEnd,
      "That ability or day is not right.",
      async (a, ctx) => ({ done: await actions.endAbility(ctx.slug, a.abilityId, a.on, { onlyIfNoLastDay: true }), before: { validTo: null }, after: () => ({ abilityId: a.abilityId, validTo: a.on }) }),
      SETUP_KIND_SUMMARIES.end,
      noUndo,
    ),
  };
}
