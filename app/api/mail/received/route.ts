import { receiveReply, signatureIsValid } from "@/lib/adapting/reply-mail";
import { replyDomain } from "@/lib/adapting/case-email";
import { WORKSPACE_BUCKET } from "@/lib/documents/rules";
import { createAdminClient } from "@/lib/supabase/admin";

/**
 * POST /api/mail/received: Resend's `email.received` webhook, the way a reply
 * to an email of questions comes back into its case (docs/adapting-plan.md,
 * section 5.4; capability 6, A10; lib/adapting/reply-mail.ts).
 *
 * 503 until RESEND_WEBHOOK_SECRET, RESEND_API_KEY and RAHAT_REPLY_DOMAIN are
 * set; 401 to a call whose Svix signature does not check out, so nobody but
 * Resend can put words into a case. 500 when something failed that a later
 * delivery may get past, which Resend tries again; everything is kept once,
 * so a second delivery adds nothing. The answer and the log carry what
 * happened, never a person's words or address.
 */

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const RESEND_API = "https://api.resend.com";
const answer = (body: Record<string, unknown>, status = 200) => Response.json(body, { status });

export async function POST(request: Request) {
  const secret = process.env.RESEND_WEBHOOK_SECRET;
  const key = process.env.RESEND_API_KEY;
  const domain = replyDomain(process.env);
  if (!secret || !key || !domain) return answer({ ok: false, error: "unconfigured" }, 503);

  const body = await request.text();
  const valid = signatureIsValid({
    secret,
    id: request.headers.get("svix-id"),
    timestamp: request.headers.get("svix-timestamp"),
    signature: request.headers.get("svix-signature"),
    body,
    nowS: Math.floor(Date.now() / 1000),
  });
  if (!valid) return answer({ ok: false, error: "unsigned" }, 401);

  let event: unknown;
  try {
    event = JSON.parse(body);
  } catch {
    return answer({ ok: false, error: "invalid_request" }, 400);
  }

  let admin: ReturnType<typeof createAdminClient>;
  try {
    admin = createAdminClient();
  } catch {
    return answer({ ok: false, error: "unconfigured" }, 503);
  }

  const outcome = await receiveReply(event, domain, {
    rpc: async (fn, args) => {
      const got = await admin.rpc(fn as never, args as never);
      return { data: got.data as unknown, error: got.error };
    },
    resend: (path) => fetch(`${RESEND_API}${path}`, { headers: { Authorization: `Bearer ${key}` } }),
    download: async (url) => {
      // Only Resend's own links, never an address an email could name.
      if (!/^https:\/\/[a-z0-9.-]+\.resend\.(com|app)\//.test(url)) return new Uint8Array(0);
      const res = await fetch(url).catch(() => null);
      return res?.ok ? new Uint8Array(await res.arrayBuffer()) : null;
    },
    store: async (path, bytes, contentType) => {
      const put = await admin.storage.from(WORKSPACE_BUCKET).upload(path, bytes, { contentType, upsert: false });
      // Already there from an earlier delivery of the same email.
      return !put.error || /exists|duplicate/i.test(put.error.message);
    },
  });
  console.info("[mail/received]", JSON.stringify(outcome));
  return outcome.kept === "retry" ? answer({ ok: false, outcome }, 500) : answer({ ok: true, outcome });
}
