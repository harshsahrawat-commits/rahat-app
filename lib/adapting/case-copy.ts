/**
 * The onboarding case's copy in Supermemory (docs/adapting-plan.md, section
 * 5.7; capability 6, A7). The case file in the database is the record; this
 * copy is only for searching by meaning, so that the nightly run can put "the
 * handbook says" next to "Mrs Sharma says" across a week of answers.
 *
 * One namespace per school, `school-<id>-onboarding` (onboardingNamespace()
 * in lib/memory/copy.mjs), reached by Rahat's server alone with Rahat's
 * product key: it is never one of the namespaces the Rahat bar searches for a
 * person, and memory's re-index leaves it alone (N4).
 *
 * What goes in: each answer and each owner's note (its words), each finding
 * (its sentence) and each question (its words), one document apiece, under
 * the row's own id, dated by the day it came in, with the kind of source, the
 * role of whoever said it and ids only in the metadata. No person's name goes
 * in the metadata; the words go as the school wrote them.
 *
 * syncCaseCopy() makes the namespace hold exactly the case as the night reads
 * it: a row not yet there is sent, a row whose words changed (a finding the
 * Rahat team corrected) is sent again in place, and a document whose row is
 * gone (a source removed, a finding struck, a person taken off the case) is
 * removed. It runs before every night reads the case (night-run.ts), the
 * copy's one reader, so the night always searches what the case holds that
 * evening; and it is the rebuild: an emptied namespace is filled again from
 * the rows the next night. The team's own screens do not send anything: the
 * secret key stays out of their actions, which touch storage alone.
 *
 * relatedFor() is the night's search: for each new source, the rows of other
 * sources that are close to it in meaning, given to the night as a hint of
 * where to look (night.ts, NightSource.related). A hit is kept only when it
 * names a row of this case, so nothing a search returns can bring in words
 * from anywhere else, and the night still reads the rows themselves.
 *
 * Nothing here throws, and nothing here stops a save or a night: with no
 * product key, or when Supermemory fails, the copy simply waits for the next
 * call and the night runs without hints.
 */

import { createHash } from "node:crypto";
import { createSupermemoryCopy, onboardingNamespace, productKey, type CopyDocument, type MemoryCopy } from "@/lib/memory/copy.mjs";
import type { NightCase } from "./night";

/** What Supermemory reads when it forms facts from a document in this space (at most 1500 characters). */
export const ONBOARDING_CONTEXT =
  "An Indian school's onboarding to Rahat, its school software. A Class is the year (Class 8); a Section is its division (8-B); the Class teacher looks after a Section. This space holds what the school's chosen staff answered to Rahat's questions, the owner of Rahat's notes from his visits, the findings read from the school's own documents (handbooks, circulars, lists), and the questions Rahat asked. Different people and documents may disagree: keep each statement as its source made it, and never merge two sources into one fact.";

/** Documents sent or replaced in one call at most; what is left goes with the next call. */
export const MAX_SENDS = 150;
/** Sends in flight at once. */
const IN_FLIGHT = 5;
/** New sources searched for in one night at most. */
export const MAX_SEARCHES = 30;
/** Hints kept for one new source at most. */
export const MAX_RELATED = 5;
/** The longest query sent to a search, in characters. */
const QUERY_CHARS = 1000;

export type CaseTable = "case_sources" | "case_findings" | "case_questions";

/**
 * A short fingerprint of what a document says and what its metadata holds,
 * so a document whose row was corrected (its words, its kind, the person's
 * role) is sent again. Not of its date: a question waiting to be sent is
 * dated by the night that first copied it, which would otherwise change
 * every evening and send it again every night.
 */
export function fingerprint(content: string, metadata: Record<string, string>): string {
  const keys = Object.keys(metadata).filter((k) => k !== "fingerprint").sort();
  return createHash("sha256")
    .update(JSON.stringify([content, keys.map((k) => [k, metadata[k]])]))
    .digest("hex")
    .slice(0, 16);
}

/**
 * The documents a case becomes, oldest first, from the case as the night
 * reads it (nightCaseFrom(): removed people, removed sources and struck
 * findings already left out). A document or a photo has no words of its own
 * here; its findings carry what it says.
 */
export function caseDocuments(night: NightCase, caseId: string): CopyDocument[] {
  const role = new Map(night.people.map((p) => [p.id, p.role.trim()]));
  const sourceOf = new Map(night.sources.map((s) => [s.id, s]));
  const docs: { doc: CopyDocument; at: string }[] = [];

  const add = (table: CaseTable, id: string, content: string, date: string, extra: Record<string, string>) => {
    const words = content.trim();
    if (words === "") return;
    const metadata: Record<string, string> = { rahat_table: table, entry_id: id, case_id: caseId, ...extra };
    for (const [k, v] of Object.entries(metadata)) if (v === "") delete metadata[k];
    metadata.fingerprint = fingerprint(words, metadata);
    docs.push({ doc: { id, content: words, date, metadata, context: ONBOARDING_CONTEXT }, at: date });
  };

  for (const s of night.sources) {
    if (s.text === null) continue;
    add("case_sources", s.id, s.text, s.receivedAt.slice(0, 10), {
      source_kind: s.kind,
      person_id: s.personId ?? "",
      role: s.personId ? (role.get(s.personId) ?? "") : "",
    });
  }
  for (const f of night.findings) {
    const s = sourceOf.get(f.sourceId);
    if (!s) continue;
    add("case_findings", f.id, f.sentence, s.receivedAt.slice(0, 10), {
      source_id: f.sourceId,
      source_kind: s.kind,
      finding_kind: f.kind,
      person_id: s.personId ?? "",
      role: s.personId ? (role.get(s.personId) ?? "") : "",
    });
  }
  for (const q of night.questions) {
    add("case_questions", q.id, q.text, q.askedOn ?? night.nightOf, {
      person_id: q.personId,
      role: role.get(q.personId) ?? "",
    });
  }
  // Sent in time order, as memory's copy is, so Supermemory reads a later answer after the earlier one it may update.
  return docs.sort((a, b) => (a.at < b.at ? -1 : a.at > b.at ? 1 : 0)).map((d) => d.doc);
}

export type CopySync = {
  /** False when there is no copy, or the namespace could not be listed: nothing was done. */
  ok: boolean;
  sent: number;
  replaced: number;
  removed: number;
  /** Sends that failed, or were left for the next call by MAX_SENDS or the deadline. */
  left: number;
};

/**
 * Makes the school's onboarding namespace hold exactly these documents.
 * Stops starting sends at `deadline` (a Date.now() moment), so a clock call
 * keeps its time for the night itself; what is left goes with the next call.
 */
export async function syncCaseCopy(copy: MemoryCopy | null, schoolId: string, docs: readonly CopyDocument[], deadline: number = Number.POSITIVE_INFINITY): Promise<CopySync> {
  const out: CopySync = { ok: false, sent: 0, replaced: 0, removed: 0, left: 0 };
  if (!copy) return out;
  let namespace: string;
  try {
    namespace = onboardingNamespace(schoolId);
  } catch {
    return out;
  }
  const listed = await copy.listDocuments(namespace);
  if (listed === null) return out;
  out.ok = true;

  const wanted = new Map(docs.map((d) => [d.id, d]));
  const held = new Map<string, { documentId: string; fingerprint: string | null }>();
  const gone: string[] = [];
  for (const l of listed) {
    if (l.entryId !== null && wanted.has(l.entryId) && !held.has(l.entryId)) held.set(l.entryId, { documentId: l.documentId, fingerprint: l.fingerprint ?? null });
    else gone.push(l.documentId);
  }

  const work = docs.filter((d) => held.get(d.id)?.fingerprint !== d.metadata.fingerprint);
  out.left = Math.max(0, work.length - MAX_SENDS);
  const queue = work.slice(0, MAX_SENDS);
  const worker = async () => {
    for (let doc = queue.shift(); doc !== undefined; doc = queue.shift()) {
      if (Date.now() >= deadline) {
        out.left += 1 + queue.length;
        queue.length = 0;
        return;
      }
      const before = held.get(doc.id)?.documentId ?? null;
      const sent = await copy.send(namespace, doc, before);
      if (!sent.ok) out.left++;
      else if (before) out.replaced++;
      else out.sent++;
    }
  };
  await Promise.all(Array.from({ length: IN_FLIGHT }, worker));

  if (gone.length > 0 && (await copy.remove(namespace, gone))) out.removed = gone.length;
  return out;
}

/**
 * The night's hints: for each new source, at most MAX_RELATED rows of the
 * case from other sources (findings, sources or questions) that a search
 * found close to it in meaning. A new answer or note is searched by its
 * words; a new document or photo by the sentences of its findings. Hits that
 * name no row of this case, or a row of the same source, are dropped.
 * Returns the night with `related` set where anything was found.
 */
export async function relatedFor(copy: MemoryCopy | null, schoolId: string, night: NightCase, deadline: number = Number.POSITIVE_INFINITY): Promise<NightCase> {
  if (!copy) return night;
  let namespace: string;
  try {
    namespace = onboardingNamespace(schoolId);
  } catch {
    return night;
  }
  const findingSource = new Map(night.findings.map((f) => [f.id, f.sourceId]));
  const known = new Set<string>([...night.sources.map((s) => s.id), ...findingSource.keys(), ...night.questions.map((q) => q.id)]);
  const answeredBy = new Map<string, string>();
  for (const s of night.sources) for (const q of s.repliesTo) answeredBy.set(q, s.id);

  const asks: { sourceId: string; query: string; own: (id: string) => boolean }[] = [];
  for (const s of night.sources) {
    if (!s.isNew || asks.length >= MAX_SEARCHES) continue;
    const words = s.text ?? night.findings.filter((f) => f.sourceId === s.id).map((f) => f.sentence).join("\n");
    const query = Array.from(words.trim()).slice(0, QUERY_CHARS).join("");
    if (query === "") continue;
    const own = (id: string) => id === s.id || findingSource.get(id) === s.id || s.repliesTo.includes(id) || answeredBy.get(id) === s.id;
    asks.push({ sourceId: s.id, query, own });
  }

  const found = new Map<string, string[]>();
  const queue = [...asks];
  const worker = async () => {
    for (let ask = queue.shift(); ask !== undefined; ask = queue.shift()) {
      if (Date.now() >= deadline) return;
      const hits = await copy.search(namespace, ask.query, { limit: MAX_RELATED * 3 });
      if (!hits) continue;
      const keep: string[] = [];
      for (const h of hits) {
        if (keep.length >= MAX_RELATED) break;
        if (!known.has(h.entryId) || ask.own(h.entryId) || keep.includes(h.entryId)) continue;
        keep.push(h.entryId);
      }
      if (keep.length > 0) found.set(ask.sourceId, keep);
    }
  };
  await Promise.all(Array.from({ length: IN_FLIGHT }, worker));
  if (found.size === 0) return night;
  return { ...night, sources: night.sources.map((s) => (found.has(s.id) ? { ...s, related: found.get(s.id)! } : s)) };
}

let made: { copy: MemoryCopy | null } | null = null;

/** The onboarding's copy over Supermemory with Rahat's product key, or null with none (one per process). */
export function onboardingCopy(): MemoryCopy | null {
  if (!made) made = { copy: createSupermemoryCopy(productKey(process.env)) };
  return made.copy;
}
