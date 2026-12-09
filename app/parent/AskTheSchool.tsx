"use client";

import { useEffect, useState } from "react";
import { askLinks, FAMILY_MESSAGES_WORDS, newMessageHref, type AskLink } from "@/lib/requests/family-messages";
import { fetchRequestPeople } from "./parent-api";

const BUTTON =
  "inline-flex items-center justify-center min-h-[44px] rounded-md border border-edge bg-bg px-4 py-2 text-[15px] font-medium text-text transition-colors duration-150 hover:border-muted hover:bg-text/[0.06] focus:outline-none focus-visible:outline-2 focus-visible:outline-primary focus-visible:outline-offset-2";

/**
 * "Ask Ritu Sharma" and "Ask the office" on a child's page (requests,
 * capability 3, R5; the plan's picture of Aarav's mother): each opens New
 * message about this child with that person already chosen. The Class
 * teacher's name comes from the child's address book (GET
 * /api/parent/requests/people), the same one New message offers, so a button
 * never names someone the parent may not write to.
 *
 * Nothing shows while the address book is read. If it cannot be read, or the
 * school has neither a Class teacher for the child nor anyone admitting
 * children, one "Message school" opens New message for the child,
 * so the page never leaves a parent without a way to write.
 */
export default function AskTheSchool({ studentId, childName }: { studentId: string; childName: string }) {
  const [links, setLinks] = useState<AskLink[] | null>(null);

  useEffect(() => {
    let live = true;
    setLinks(null);
    void fetchRequestPeople(studentId).then((read) => {
      if (live) setLinks(read.ok ? askLinks(read.value) : []);
    });
    return () => {
      live = false;
    };
  }, [studentId]);

  if (links === null) return null;
  return (
    <div className="mt-5 flex flex-wrap gap-3">
      {links.length > 0 ? (
        links.map((link) => (
          <a key={link.to} href={newMessageHref(studentId, link.to)} className={BUTTON}>
            {link.label}
          </a>
        ))
      ) : (
        <a href={newMessageHref(studentId)} aria-label={FAMILY_MESSAGES_WORDS.ask.labelAria(childName)} className={BUTTON}>
          {FAMILY_MESSAGES_WORDS.ask.label}
        </a>
      )}
    </div>
  );
}
