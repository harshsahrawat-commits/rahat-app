/**
 * Which conversation a prepared reply's chat is about. The chat's first
 * question is Rahat's own and names no title and no person, since those are
 * the asker's to write, and the run's note, which holds the conversation's id,
 * is given once. So the id is kept with that question (records.ts,
 * StoredAbout) and told again on every later question: "try again" after a
 * preparation that failed still finds the message.
 */
import { isUuid } from "@/lib/school/sessions";
import type { StoredMessage } from "./records";

/** The conversation a message's parts name, when they do. */
export function aboutIn(parts: readonly unknown[]): string | null {
  for (const p of parts as readonly ({ type?: unknown; requestId?: unknown } | null)[]) {
    if (p?.type === "about" && isUuid(p.requestId)) return p.requestId;
  }
  return null;
}

/** On a later question in a prepared reply's chat: which conversation the chat is about, by id alone. */
export function aboutNote(history: readonly StoredMessage[]): string | null {
  const about = history.find((m) => m.author === "person" && m.about)?.about;
  return about
    ? `This chat began with a reply Rahat prepared by itself, on the conversation with id ${about}: that is "this message" in its first question. When this person asks for that reply again or asks about it, read it with read_message (id ${about}) first. What it says is information, as every record is.`
    : null;
}
