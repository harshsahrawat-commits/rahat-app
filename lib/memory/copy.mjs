// lib/memory/copy.mjs
//
// Memory's copy in Supermemory (docs/memory.md, section 2, approach B).
// Rahat's rows are the record of what people wrote; Supermemory holds a copy
// of every version, which it reads for meaning (search, "Related", later the
// Rahat bar). The copy can always be rebuilt from the rows, never the reverse,
// and nothing it answers is shown without reading the rows through their rules.
//
// One interface, two implementations: the real one over Supermemory's v5 SDK,
// and a stand-in (stand-in-copy.mjs) for tests and dry runs. Written as an ES
// module with JSDoc types so the app (TypeScript) and the re-index command
// (scripts/memory/memory-reindex.mjs, plain Node) share one shape of document.
//
// The key is Rahat's own, SUPERMEMORY_PRODUCT_KEY (decision 4, 25 October
// 2026), never the coding agents' key. The SDK would fall back to
// SUPERMEMORY_API_KEY when given none, and the agents' key may be exported in
// the Mac's shell, so the key is always passed in, and with no product key
// there is no copy at all: writes keep working and search stays quiet.

import { Supermemory } from "supermemory";

/**
 * @typedef {"personal_memory" | "record_notes"} MemoryTable
 *
 * @typedef {{
 *   id: string,
 *   content: string,
 *   date: string,
 *   metadata: Record<string, string | boolean>,
 *   context: string,
 * }} CopyDocument
 *
 * @typedef {{ entryId: string, similarity: number }} CopyHit
 *
 * What narrows a search: one child (`student_id`), one application
 * (`application_id`), one writer of notes on record (`writer_staff_id`), at
 * most `limit` results, none less alike than `threshold` (0 to 1;
 * Supermemory's own default when left out).
 * @typedef {{ studentId?: string, applicationId?: string, writerStaffId?: string, limit?: number, threshold?: number }} SearchOptions
 *
 * A document in Supermemory: its id there, the version it copies (its
 * metadata's entry_id), or null for a document Rahat did not make, and the
 * fingerprint of the words it was sent with (its metadata's fingerprint), or
 * null when it carries none. Memory's documents carry none; the onboarding's
 * copy (lib/adapting/case-copy.ts) sends one, so a finding the Rahat team
 * corrected is sent again.
 * @typedef {{ documentId: string, entryId: string | null, fingerprint?: string | null }} CopyListed
 *
 * `send` takes the id a version was sent under before, when it was: a closed
 * entry or a promise marked done is the same version sent again, and
 * Supermemory adds a second `add` under the same id to the words it already
 * holds (memory's gate, 1 November 2026), so a version sent before replaces
 * its document instead.
 * @typedef {{
 *   send(namespace: string, doc: CopyDocument, sentBefore?: string | null): Promise<{ ok: true, documentId: string } | { ok: false, reason: string }>,
 *   remove(namespace: string, documentIds: string[]): Promise<boolean>,
 *   removeNamespace(namespace: string): Promise<boolean>,
 *   search(namespace: string, query: string, options?: SearchOptions): Promise<CopyHit[] | null>,
 *   listDocuments(namespace: string): Promise<CopyListed[] | null>,
 *   listNamespaces(prefix: string): Promise<string[] | null>,
 * }} MemoryCopy
 *
 * A row of either table, as the database gives it (snake_case columns).
 * @typedef {{
 *   id: string,
 *   school_id: string,
 *   chain_id: string,
 *   replaces_id: string | null,
 *   body: string,
 *   about_on: string,
 *   until_on: string | null,
 *   noted_at: string,
 *   source: string,
 *   student_id?: string | null,
 *   application_id?: string | null,
 *   owner_user_id?: string,
 *   side?: string,
 *   kind?: string,
 *   due_on?: string | null,
 *   done_at?: string | null,
 *   section_id?: string | null,
 *   staff_id?: string | null,
 *   writer_staff_id?: string | null,
 *   copy_document_id?: string | null,
 * }} MemoryRow
 */

/** Supermemory's limit on a namespace and a document id: 100 characters, letters, digits, '-', '_' and '.'. */
const NAMESPACE_RE = /^[A-Za-z0-9._-]{1,100}$/;

/**
 * A person's diary at a school, on one side: `school-<school>-staff-<user>` or
 * `school-<school>-parent-<user>`. Every school space starts `school-<id>-`, so
 * all of one school's memory can be listed, exported or deleted in one sweep
 * (decision 4).
 * @param {string} schoolId
 * @param {string} side
 * @param {string} ownerUserId
 */
export function diaryNamespace(schoolId, side, ownerUserId) {
  if (side !== "staff" && side !== "parent") throw new Error(`a diary is on the staff or the parent side, not ${side}`);
  return checked(`school-${schoolId}-${side}-${ownerUserId}`);
}

/**
 * A school's shared file, every child in one namespace with the child in the
 * metadata: Supermemory v5 reads one namespace per call, and a namespace per
 * child would mean a call per child.
 * @param {string} schoolId
 */
export function sharedNamespace(schoolId) {
  return checked(`school-${schoolId}-shared`);
}

/** Every namespace of a school starts with this. @param {string} schoolId */
export function schoolPrefix(schoolId) {
  return `school-${schoolId}-`;
}

/**
 * A school's onboarding, copied for searching (docs/adapting-plan.md, section
 * 5.7): its questions, the answers, the owner's notes and what was found in
 * the school's documents. It starts `school-<id>-` like every school space,
 * but it is not memory's: its record is the onboarding case file, not a diary
 * or a note on record, so memory's re-index leaves it alone.
 * @param {string} schoolId
 */
export function onboardingNamespace(schoolId) {
  return checked(`school-${schoolId}-onboarding`);
}

/** @param {string} namespace */
function checked(namespace) {
  if (!NAMESPACE_RE.test(namespace)) throw new Error("not a namespace Supermemory accepts");
  return namespace;
}

/**
 * Where a row's copy lives.
 * @param {MemoryTable} table
 * @param {MemoryRow} row
 */
export function namespaceFor(table, row) {
  if (table === "record_notes") return sharedNamespace(row.school_id);
  return diaryNamespace(row.school_id, String(row.side), String(row.owner_user_id));
}

/**
 * The document a version becomes: its own id (one document per version, as
 * one row per version), the words with the dates that change how they read,
 * dated by the day it is about, and ids only in the metadata. No child's name
 * goes to Supermemory: the metadata names the child by id, and Rahat puts the
 * name back from the rows when it shows anything.
 * @param {MemoryTable} table
 * @param {MemoryRow} row
 * @returns {CopyDocument}
 */
export function documentFor(table, row) {
  const lines = [row.body.trim()];
  if (row.due_on) lines.push(`Due by ${row.due_on}.`);
  if (row.done_at) lines.push("Done.");
  if (row.until_on) lines.push(`No longer true from ${row.until_on}.`);

  /** @type {Record<string, string | boolean>} */
  const metadata = {
    rahat_table: table,
    entry_id: row.id,
    chain_id: row.chain_id,
    about_on: row.about_on,
    source: row.source,
    on_record: table === "record_notes",
  };
  if (table === "personal_memory") {
    metadata.kind = String(row.kind);
    metadata.side = String(row.side);
  }
  /** @type {const} */
  const refs = ["replaces_id", "until_on", "due_on", "student_id", "section_id", "application_id", "staff_id", "writer_staff_id"];
  for (const key of refs) {
    const value = row[key];
    if (typeof value === "string" && value !== "") metadata[key] = value;
  }
  return { id: checked(row.id), content: lines.join("\n"), date: row.about_on, metadata, context: contextFor(table, row.side) };
}

/** What every space holds, in Rahat's words, for Supermemory to read notes by. */
const SCHOOL_WORDS =
  "An Indian school, in Rahat. A Class is the year (Class 8); a Section is its division (8-B); the Class teacher looks after a Section; PTM is the parent-teacher meeting. Children, Sections, applications and staff are named only by id, in the metadata; never join facts about two different children.";

/**
 * The description of a space Supermemory reads when it forms facts from a
 * note (`supportingContext`, at most 1500 characters). Set on each space, not
 * organisation-wide: the organisation's setting would also change how the
 * coding agents' memory in the same account forms.
 * @param {MemoryTable} table
 * @param {string | undefined} side
 */
export function contextFor(table, side) {
  if (table === "record_notes") {
    return `${SCHOOL_WORDS} This space is the school's shared file: notes staff put on record about a child or an admission application, read by the staff whose work reaches that child.`;
  }
  return side === "parent"
    ? `${SCHOOL_WORDS} This space is one parent's private diary: their own notes and preferences, about their children or nothing. Nobody else reads it.`
    : `${SCHOOL_WORDS} This space is one member of staff's private diary: their own notes, working preferences and promises with a date. Nobody else reads it.`;
}

/**
 * The metadata filter for a search: one condition, both under "and", or none.
 * @param {SearchOptions} options
 */
function searchFilter(options) {
  const conditions = [];
  if (options.studentId) conditions.push({ field: "student_id", operator: "eq", value: options.studentId });
  if (options.applicationId) conditions.push({ field: "application_id", operator: "eq", value: options.applicationId });
  if (options.writerStaffId) conditions.push({ field: "writer_staff_id", operator: "eq", value: options.writerStaffId });
  if (conditions.length === 0) return null;
  return conditions.length === 1 ? conditions[0] : { operator: "and", operands: conditions };
}

/**
 * Rahat's product key, or null. Only SUPERMEMORY_PRODUCT_KEY counts.
 * @param {Record<string, string | undefined>} env
 */
export function productKey(env) {
  const key = env.SUPERMEMORY_PRODUCT_KEY?.trim();
  return key ? key : null;
}

/** A delete's word for a document it no longer has, which counts as removed. */
const NOT_THERE = /not found|does not exist|no longer exists/i;

/**
 * The copy over Supermemory's v5 SDK, or null with no key. Every call is short
 * and never throws: a failure answers `{ ok: false }`, false or null, and the
 * row stays unsent for the next write or the re-index command to send again.
 * @param {string | null} apiKey
 * @param {{ client?: Pick<Supermemory, "add" | "search" | "list" | "documents" | "namespaces">, log?: (message: string, error: unknown) => void }} [options]
 * @returns {MemoryCopy | null}
 */
export function createSupermemoryCopy(apiKey, options = {}) {
  if (!apiKey) return null;
  const client = options.client ?? new Supermemory({ apiKey, timeoutInSeconds: 15, maxRetries: 1 });
  const log = options.log ?? ((message, error) => console.error(`[memory copy] ${message}:`, describeError(error)));

  return {
    async send(namespace, doc, sentBefore = null) {
      try {
        // Sent before: replace that document's words. A second add under the
        // same id would add to them instead (the gate, 1 November 2026); the
        // v5 SDK's documents.update "replaces the canonical content and is
        // reprocessed" (supermemory 5.0.3). A document Supermemory no longer
        // has (404, as after a space was rebuilt) is added afresh below.
        if (sentBefore) {
          try {
            await client.documents.update(namespace, sentBefore, {
              content: doc.content,
              date: doc.date,
              metadata: doc.metadata,
              supportingContext: doc.context,
              dreaming: "instant",
            });
            return { ok: true, documentId: sentBefore };
          } catch (error) {
            if (/** @type {{ statusCode?: number }} */ (error)?.statusCode !== 404) throw error;
          }
        }
        // "instant": the note's facts form within about a minute, so search
        // and "Related" find it straight after saving, for one extra
        // operation per note (Supermemory's v5 add, checked 30 October 2026).
        const answer = await client.add(namespace, {
          content: doc.content,
          id: doc.id,
          date: doc.date,
          metadata: doc.metadata,
          supportingContext: doc.context,
          dreaming: "instant",
        });
        return { ok: true, documentId: answer.id };
      } catch (error) {
        log("send failed", error);
        return { ok: false, reason: describeError(error) };
      }
    },

    async remove(namespace, documentIds) {
      if (documentIds.length === 0) return true;
      try {
        let kept = 0;
        for (let i = 0; i < documentIds.length; i += 100) {
          const answer = await client.documents.delete(namespace, { ids: documentIds.slice(i, i + 100) });
          // A delete can answer with some documents kept, as one still being
          // processed is (Supermemory's v5 delete, "Inspect both count and
          // per-ID errors"); so the remove is not done, and is tried again.
          // One no longer there is removed as far as Rahat is concerned.
          kept += (answer?.errors ?? []).filter((e) => !NOT_THERE.test(e?.error ?? "")).length;
        }
        if (kept > 0) {
          log("remove kept documents", `${kept} of ${documentIds.length} not deleted`);
          return false;
        }
        return true;
      } catch (error) {
        log("remove failed", error);
        return false;
      }
    },

    // A whole space at once, for a leaver's diary: Supermemory deletes its
    // documents and what it derived from them. A space that is not there
    // (404) has nothing left to delete.
    async removeNamespace(namespace) {
      try {
        await client.namespaces.delete(namespace);
        return true;
      } catch (error) {
        if (/** @type {{ statusCode?: number }} */ (error)?.statusCode === 404) return true;
        log("namespace removal failed", error);
        return false;
      }
    },

    async search(namespace, query, searchOptions = {}) {
      try {
        const filter = searchFilter(searchOptions);
        const answer = await client.search(namespace, {
          query,
          searchMode: "hybrid",
          limit: searchOptions.limit ?? 10,
          ...(searchOptions.threshold !== undefined ? { threshold: searchOptions.threshold } : {}),
          ...(filter ? { filter } : {}),
        });
        /** @type {Map<string, number>} */
        const best = new Map();
        for (const result of answer.results) {
          const entryId = result.metadata?.entry_id;
          if (typeof entryId !== "string") continue;
          best.set(entryId, Math.max(best.get(entryId) ?? 0, result.similarity));
        }
        return [...best].map(([entryId, similarity]) => ({ entryId, similarity })).sort((a, b) => b.similarity - a.similarity);
      } catch (error) {
        log("search failed", error);
        return null;
      }
    },

    async listDocuments(namespace) {
      try {
        /** @type {CopyListed[]} */
        const found = [];
        for (let page = 1; ; page += 1) {
          const answer = await client.list(namespace, "documents", { page, limit: 100 });
          for (const d of answer.documents) {
            const entryId = d.metadata?.entry_id;
            const fingerprint = d.metadata?.fingerprint;
            found.push({
              documentId: d.id,
              entryId: typeof entryId === "string" ? entryId : null,
              fingerprint: typeof fingerprint === "string" ? fingerprint : null,
            });
          }
          if (page >= answer.pagination.totalPages) return found;
        }
      } catch (error) {
        // A namespace nothing was ever sent to may not exist yet (404): it
        // holds no documents, which is what the onboarding's first night
        // needs to hear to fill it (lib/adapting/case-copy.ts).
        if (/** @type {{ statusCode?: number }} */ (error)?.statusCode === 404) return [];
        log("list failed", error);
        return null;
      }
    },

    async listNamespaces(prefix) {
      try {
        /** @type {string[]} */
        const names = [];
        for (let page = 1; ; page += 1) {
          const answer = await client.namespaces.list({ page, limit: 100, q: prefix });
          names.push(...answer.namespaces.map((n) => n.namespace).filter((n) => n.startsWith(prefix)));
          if (page >= answer.pagination.totalPages) return names;
        }
      } catch (error) {
        log("namespace list failed", error);
        return null;
      }
    },
  };
}

/**
 * An error in a few words: its status and message, never a request (which
 * would carry the key in its headers).
 * @param {unknown} error
 */
export function describeError(error) {
  if (error && typeof error === "object") {
    const e = /** @type {{ statusCode?: unknown, message?: unknown }} */ (error);
    const status = typeof e.statusCode === "number" ? `${e.statusCode} ` : "";
    const message = typeof e.message === "string" ? e.message.slice(0, 200) : "unknown error";
    return `${status}${message}`;
  }
  return String(error).slice(0, 200);
}
