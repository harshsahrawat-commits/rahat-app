/**
 * Whether the signed-in person is a parent on Rahat: a child's family pages
 * are open to them (`parent_children_display()`), or their consent page still
 * names a child of theirs (`parent_consents()`, docs/parents-consent.md). The
 * second counts because a "Don't agree", or no answer yet, closes the family
 * pages: a teacher who is also a parent must still find the way to the parent
 * side, where the answer is changed. Server-only, with the person's own
 * session. A failed read counts as no child, so a caller never uses this to
 * tell someone they are not a parent.
 */
import type { createClient } from "@/lib/supabase/server";

type ServerSupabase = Awaited<ReturnType<typeof createClient>>;

export async function isParent(supabase: ServerSupabase): Promise<boolean> {
  const [open, consents] = await Promise.all([supabase.rpc("parent_children_display"), supabase.rpc("parent_consents")]);
  for (const { error } of [open, consents]) if (error) console.error("[is-parent] read failed:", error.message);
  return (open.data ?? []).length > 0 || (consents.data ?? []).length > 0;
}
