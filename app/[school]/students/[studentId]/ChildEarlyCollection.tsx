"use client";

/**
 * "Early collection" on a child's record (docs/early-collection.md): binds
 * the office's server actions to this school and child for CollectPanel,
 * which shows the school's rule, the list of people who may collect him and
 * his recent collections. What the person may do comes from the database
 * (child_collect_rule()), so this file holds no rule of its own.
 */

import {
  addCollectPersonAsOffice,
  markCollectionWrong,
  recordEarlyCollection,
  removeCollectPersonAsOffice,
} from "@/app/actions/early-collection";
import CollectPanel from "@/components/early-collection/CollectPanel";
import type { ChildCollect } from "@/lib/early-collection/read";

export default function ChildEarlyCollection({
  school,
  studentId,
  first,
  today,
  collect,
}: {
  school: string;
  studentId: string;
  first: string;
  today: string;
  collect: ChildCollect;
}) {
  const officeKeeps = collect.keepsList === "office";
  return (
    <CollectPanel
      child={first}
      today={today}
      collect={collect}
      onRecord={collect.mayRecord ? (input) => recordEarlyCollection(school, { studentId, ...input }) : undefined}
      onWrong={collect.mayMarkWrong ? (collectionId) => markCollectionWrong(school, { studentId, collectionId }) : undefined}
      onAdd={officeKeeps && collect.mayAdd ? (input) => addCollectPersonAsOffice(school, { studentId, ...input }) : undefined}
      // delete-confirm-allow: CollectPanel calls this only from the box (ConfirmDelete), which asks first.
      onRemove={officeKeeps && collect.mayAdd ? (personId) => removeCollectPersonAsOffice(school, { studentId, personId }) : undefined}
    />
  );
}
