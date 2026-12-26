"use client";

/**
 * A quiet note beside Change or New remark on a child's remark page when that
 * remark's box holds words the teacher typed and has not saved (./draft.ts),
 * so after pressing Change she can see where the words she left are waiting.
 * It reads the page's memory once it is on screen, never on the server, which
 * holds none.
 */

import { useEffect, useState } from "react";
import { REMARKS_COPY } from "./copy";
import { hasDraft, remarkDrafts, type DraftBox } from "./draft";

export default function WaitingWords({ box }: { box: DraftBox }) {
  const [waiting, setWaiting] = useState(false);
  const { staffId, studentId, subjectId, remarkId } = box;
  useEffect(() => {
    setWaiting(hasDraft(remarkDrafts(), { staffId, studentId, subjectId, remarkId }));
  }, [staffId, studentId, subjectId, remarkId]);
  if (!waiting) return null;
  return (
    <span className="text-[15px] text-text">
      {" · "}
      {REMARKS_COPY.writer.waiting}
    </span>
  );
}
