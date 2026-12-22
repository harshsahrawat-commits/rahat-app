/**
 * What follows a colleague picked with "@" in a document (audit F-272,
 * decided by Harsh on 5 December 2026, option a): "@ picks the person, then
 * a share step confirms: Ritu cannot open the plan until Mrs Sharma confirms
 * 'Share with Ritu'." Picking shares nothing by itself.
 *
 * - "ask": the owner picked a colleague the document is not shared with, so
 *   the page asks "Share with Ritu Sharma?" and shares only on Share.
 * - "owner_only": a colleague who may edit it picked someone it is not
 *   shared with; only the owner shares (docs/documents.md, section 2), so the
 *   page says who can.
 * - "none": the person picked is its owner or already has it shared.
 *
 * "Shared with" is the list the Share box shows (the document's shares), so
 * the question follows exactly what that box would offer; the database
 * checks again when the share is made (share_document()). It is not who may
 * open the document, which the database alone decides (document_access()):
 * whoever may issue a document sent to be issued views it with no share of
 * their own, and is still asked, because Share would add one. So the card
 * says only that the document is not shared with them yet, which the rows
 * show, never that they cannot open it.
 */

export type AfterMention = "ask" | "owner_only" | "none";

export function afterMention(m: { personId: string; ownerId: string; isOwner: boolean; sharedWith: readonly string[] }): AfterMention {
  if (m.personId === m.ownerId || m.sharedWith.includes(m.personId)) return "none";
  return m.isOwner ? "ask" : "owner_only";
}
