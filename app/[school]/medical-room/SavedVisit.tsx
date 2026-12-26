/**
 * In place of a form that is saved, until the page is loaded again. The nurse
 * sees it for a moment, or for longer when another child's words are half
 * written and she tells the browser to stay on the page (./hold-page.ts).
 */

import { MEDICAL_ROOM_COPY } from "./copy";

export default function SavedVisit() {
  return (
    <p role="status" className="text-[16px] text-text">
      {MEDICAL_ROOM_COPY.form.saved}
    </p>
  );
}
