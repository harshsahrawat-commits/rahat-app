// lib/memory/stand-in-copy.mjs
//
// A stand-in for memory's copy in Supermemory (copy.mjs), kept in this
// process: for tests, and for a dry run of the re-index command without a
// product key. It keeps documents by namespace exactly as they were sent,
// answers a search by the words a document shares with the question, and can
// be told to fail, so the tests can show a failed send left for later.

/**
 * @typedef {import("./copy.mjs").CopyDocument} CopyDocument
 * @typedef {import("./copy.mjs").MemoryCopy} MemoryCopy
 */

/**
 * @returns {MemoryCopy & {
 *   namespaces: Map<string, Map<string, CopyDocument>>,
 *   failing: boolean,
 *   sent: Array<{ namespace: string, id: string }>,
 * }}
 */
export function createStandInCopy() {
  /** @type {Map<string, Map<string, CopyDocument>>} */
  const namespaces = new Map();
  /** @param {string} namespace */
  const space = (namespace) => {
    let docs = namespaces.get(namespace);
    if (!docs) {
      docs = new Map();
      namespaces.set(namespace, docs);
    }
    return docs;
  };

  const copy = {
    namespaces,
    failing: false,
    /** @type {Array<{ namespace: string, id: string }>} */
    sent: [],

    /** @param {string} namespace @param {CopyDocument} doc @param {string | null} [sentBefore] */
    async send(namespace, doc, sentBefore = null) {
      if (copy.failing) return /** @type {const} */ ({ ok: false, reason: "stand-in told to fail" });
      const docs = space(namespace);
      const held = docs.get(doc.id);
      // As Supermemory does (memory's gate, 1 November 2026): sent again under
      // its id without the id it was sent under before, a version's words are
      // added to the old ones; with it, they replace them.
      docs.set(doc.id, held && !sentBefore ? { ...doc, content: `${held.content}\n${doc.content}` } : doc);
      copy.sent.push({ namespace, id: doc.id });
      return /** @type {const} */ ({ ok: true, documentId: doc.id });
    },

    /** @param {string} namespace @param {string[]} documentIds */
    async remove(namespace, documentIds) {
      if (copy.failing) return false;
      const docs = namespaces.get(namespace);
      for (const id of documentIds) docs?.delete(id);
      return true;
    },

    /** @param {string} namespace */
    async removeNamespace(namespace) {
      if (copy.failing) return false;
      namespaces.delete(namespace);
      return true;
    },

    /** @param {string} namespace @param {string} query @param {{ studentId?: string, limit?: number }} [options] */
    async search(namespace, query, options = {}) {
      if (copy.failing) return null;
      const words = new Set(query.toLowerCase().split(/\W+/).filter((w) => w.length > 2));
      const hits = [];
      for (const doc of namespaces.get(namespace)?.values() ?? []) {
        if (options.studentId && doc.metadata.student_id !== options.studentId) continue;
        if (options.applicationId && doc.metadata.application_id !== options.applicationId) continue;
        if (options.writerStaffId && doc.metadata.writer_staff_id !== options.writerStaffId) continue;
        const docWords = doc.content.toLowerCase().split(/\W+/);
        const shared = docWords.filter((w) => words.has(w)).length;
        const similarity = Math.min(1, shared / words.size);
        if (shared > 0 && similarity >= (options.threshold ?? 0)) hits.push({ entryId: String(doc.metadata.entry_id), similarity });
      }
      return hits.sort((a, b) => b.similarity - a.similarity).slice(0, options.limit ?? 10);
    },

    /** @param {string} namespace */
    async listDocuments(namespace) {
      if (copy.failing) return null;
      return [...(namespaces.get(namespace)?.values() ?? [])].map((doc) => ({
        documentId: doc.id,
        entryId: typeof doc.metadata.entry_id === "string" ? doc.metadata.entry_id : null,
        fingerprint: typeof doc.metadata.fingerprint === "string" ? doc.metadata.fingerprint : null,
      }));
    },

    /** @param {string} prefix */
    async listNamespaces(prefix) {
      if (copy.failing) return null;
      return [...namespaces.keys()].filter((n) => n.startsWith(prefix) && (namespaces.get(n)?.size ?? 0) > 0);
    },
  };
  return copy;
}
