"use client";

/**
 * The Ask Rahat box on the parent side (the owner's answer 7 b: "Parents get
 * it too"), the same box and bar as on the staff side
 * (components/app/AskRahat.tsx), asking the parent endpoint
 * (/api/parent/rahat), with a parent's words: "Ask Rahat about your children
 * or the school", since a parent has no classes.
 *
 * A parent has no school in the address, and a family's children can be at
 * more than one school, so the box asks at the school of the child whose
 * page it is on, and elsewhere at the first child's, in the family list's
 * order. The children come from the read the side menu already makes
 * (GET /api/parent/children, announced as FAMILY_READ), so nothing is asked
 * twice. Until that read answers, the band keeps its place, so the page does
 * not jump when the box appears; a person with no confirmed child gets no
 * box, as they get no pages.
 *
 * `voiceOn`, from the layout, says the server can hear (Sarvam's key is set):
 * then a parent may speak to the box as staff do, at the same school the box
 * asks at (docs/voice.md, "Speak in the bar").
 */

import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import AskRahat from "@/components/app/AskRahat";
import { BAR_WORDS } from "@/lib/agent/bar-words";
import { FAMILY_READ, type FamilyRead } from "./parent-api";
import { CHATS_PATH, schoolForBar, type ChildRow } from "./parent-view";

export default function ParentAskRahat({ voiceOn }: { voiceOn: boolean }) {
  const pathname = usePathname() ?? "";
  const [children, setChildren] = useState<ChildRow[] | null>(null);

  useEffect(() => {
    // A failed read keeps what the box already knows; a first read that
    // failed leaves no box, since there is no school to ask at.
    function onRead(e: Event) {
      const read = (e as CustomEvent<FamilyRead>).detail;
      setChildren((known) => (read.ok ? read.value : (known ?? [])));
    }
    window.addEventListener(FAMILY_READ, onRead);
    return () => window.removeEventListener(FAMILY_READ, onRead);
  }, []);

  if (children === null) return <div className="h-20 border-b border-border print:hidden" aria-hidden />;
  const schoolId = schoolForBar(children, pathname);
  if (!schoolId) return null;
  return (
    <AskRahat
      ask={{ endpoint: "/api/parent/rahat", body: { schoolId } }}
      chats={CHATS_PATH}
      box={BAR_WORDS.parentBox}
      voice={voiceOn ? { schoolId, side: "parent" } : null}
    />
  );
}
