import "server-only";
import { createClient } from "@supabase/supabase-js";
import type { Database } from "./database.types";

/**
 * A Supabase client that speaks as one person through one-minute passes, for Rahat's
 * clock while they are away ("Let Rahat work while I'm gone"; the Rahat bar,
 * step 17b). Every request carries a one-minute pass in the person's name
 * (lib/agent/away-pass.ts), asked of `pass` just before it is sent (so a
 * pass near its end is renewed), as its bearer token, so Row Level Security
 * answers exactly as for that person's own screens; the project's
 * publishable key goes in the apikey header, as Supabase's Data API asks
 * (its signing-keys guide, read through Context7 on 5 November 2026).
 *
 * With supabase-js's accessToken option, `client.auth` throws on any use:
 * nothing reached through this client may ask Supabase Auth who is signed
 * in. Who it is comes from the caller (lib/school/staff-actor.ts,
 * staffActorAt; the tools' context).
 */
export function createAwayClient(pass: () => Promise<string>) {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key) throw new Error("NEXT_PUBLIC_SUPABASE_URL or NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY is not set.");
  return createClient<Database>(url, key, { accessToken: pass });
}
