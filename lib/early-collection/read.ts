/**
 * The reads behind early collection on a child's record and the family's
 * page (docs/early-collection.md): the school's rule for the child and what
 * the person may do (child_collect_rule()), his list of people, his recent
 * collections, and, for whoever may record one, his parents
 * (child_collect_parents()).
 *
 * Row-level security decides who reads the list and the collections (the
 * admin, staff whose reach gives them the child's family or admission, his
 * family, and his Class teacher); child_collect_rule() answers no row for
 * anyone else, and then nothing is shown.
 *
 * Server-only.
 */

import type { ServerSupabase } from "@/lib/agent/tools/context";
import { EARLY_COLLECTION, type EarlyCollection } from "@/lib/settings/registry";
import type { CollectionNews } from "@/lib/waiting/early-collection-item";
import { isIdCheck, type Collection, type CollectParent, type CollectPerson, type CollectRule } from "./collect";

type Read<T> = { data: T; error: null } | { data: null; error: unknown };

/** How many of a child's collections the record shows, the newest first. */
export const COLLECTIONS_SHOWN = 20;

/** What a child's record or the family's page shows: null when the person reads none of it. "parents" is empty unless the person may record a collection. */
export type ChildCollect = CollectRule & { people: CollectPerson[]; collections: Collection[]; parents: CollectParent[] };

function ruleOf(value: unknown): EarlyCollection | null {
  return (EARLY_COLLECTION as readonly unknown[]).includes(value) ? (value as EarlyCollection) : null;
}

/** The child's rule, list and collections as the person may read them; null data when the rule answers no row. */
export async function readChildCollect(db: ServerSupabase, at: { schoolId: string; studentId: string }): Promise<Read<ChildCollect | null>> {
  const rule = await db.rpc("child_collect_rule", { p_student: at.studentId });
  if (rule.error) return { data: null, error: rule.error };
  const row = (rule.data ?? [])[0];
  if (!row) return { data: null, error: null };

  const [people, collections, parents] = await Promise.all([
    db
      .from("early_collection_people")
      .select("id, full_name, relation, phone, added_by_name, added_by_relation, added_at, removed_at, removed_by_name")
      .eq("school_id", at.schoolId)
      .eq("student_id", at.studentId)
      .order("added_at", { ascending: true }),
    db
      .from("early_collections")
      .select("id, collected_on, collected_at, collector_name, collector_relation, id_checked, recorded_by_name, in_error_at, in_error_by_name")
      .eq("school_id", at.schoolId)
      .eq("student_id", at.studentId)
      .order("collected_at", { ascending: false })
      .limit(COLLECTIONS_SHOWN),
    // "Collected by": the parents the database lets this person record, who need not read the family's contacts.
    row.may_record === true ? db.rpc("child_collect_parents", { p_student: at.studentId }) : Promise.resolve({ data: [], error: null }),
  ]);
  if (people.error) return { data: null, error: people.error };
  if (collections.error) return { data: null, error: collections.error };
  if (parents.error) return { data: null, error: parents.error };

  const keepsList = row.keeps_list === "family" || row.keeps_list === "office" ? row.keeps_list : null;
  return {
    data: {
      rule: ruleOf(row.rule),
      keepsList,
      mayAdd: row.may_add === true,
      mayRecord: row.may_record === true,
      mayMarkWrong: row.may_mark_wrong === true,
      parents: (parents.data ?? []).map((p) => ({ id: p.guardian_id, name: p.full_name, relation: p.relation ?? null })),
      people: (people.data ?? []).map((p) => ({
        id: p.id,
        name: p.full_name,
        relation: p.relation,
        phone: p.phone,
        addedBy: p.added_by_name,
        addedByRelation: p.added_by_relation,
        addedAt: p.added_at,
        removedAt: p.removed_at,
        removedBy: p.removed_by_name,
      })),
      collections: (collections.data ?? []).flatMap((c) =>
        isIdCheck(c.id_checked)
          ? [
              {
                id: c.id,
                collectedOn: c.collected_on,
                collectedAt: c.collected_at,
                collectorName: c.collector_name,
                collectorRelation: c.collector_relation,
                idChecked: c.id_checked,
                recordedBy: c.recorded_by_name,
                inErrorAt: c.in_error_at,
                inErrorBy: c.in_error_by_name,
              },
            ]
          : [],
      ),
    },
    error: null,
  };
}

/**
 * The collections the signed-in member of staff is told of since a time, at
 * the school in the address: her own Sections' children, as their Class
 * teacher (early_collections_to_tell_me(), which answers every school she
 * teaches at).
 */
export async function readCollectionsToTellMe(db: ServerSupabase, schoolId: string, since: string): Promise<Read<CollectionNews[]>> {
  const { data, error } = await db.rpc("early_collections_to_tell_me", { p_since: since });
  if (error) return { data: null, error };
  return {
    data: (data ?? []).filter((r) => r.school_id === schoolId).map((r) => ({
      id: r.id,
      studentId: r.student_id,
      studentName: r.student_name,
      collectedAt: r.collected_at,
      collectorName: r.collector_name,
      collectorRelation: r.collector_relation,
      inErrorAt: r.in_error_at,
    })),
    error: null,
  };
}
