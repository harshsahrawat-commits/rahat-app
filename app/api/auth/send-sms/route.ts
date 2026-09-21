import { NextResponse } from "next/server";
import { resolveSmsProvider } from "@/lib/sms/providers";
import { parseSendSmsPayload } from "@/lib/sms/send-sms-hook";
import { parseHookSecrets, verifyStandardWebhook } from "@/lib/sms/webhook-signature";

/**
 * Supabase Auth's "Send SMS" hook lands here: when a parent asks for a sign-in
 * code by phone, Auth makes the code and posts it to this address, and this
 * route passes it to whichever provider is configured (lib/sms/providers.ts).
 *
 * Nothing calls it until the hook is switched on in Supabase, and on production
 * it is not: no provider has been chosen (issue #60). It is public, because Auth
 * calls it from outside, so the signature check below is its whole protection.
 * Without it anyone could make Rahat send text messages and pay for them.
 *
 * Replies use the shape Auth expects from a hook: `{}` for done, otherwise
 * `{ error: { http_code, message } }`, which Auth logs and turns into a failed
 * "send" for the person waiting.
 */

// The signature is an HMAC from node:crypto.
export const runtime = "nodejs";

function refuse(status: number, message: string) {
  return NextResponse.json(
    { error: { http_code: status, message } },
    { status, headers: { "Cache-Control": "no-store" } },
  );
}

export async function POST(request: Request) {
  const secrets = parseHookSecrets(process.env.SEND_SMS_HOOK_SECRET);
  if (secrets.length === 0) return refuse(503, "Text message sign-in is not configured.");

  // The signature is over the exact bytes sent, so read the text, not the JSON.
  const body = await request.text();
  const check = verifyStandardWebhook({
    secrets,
    id: request.headers.get("webhook-id"),
    timestamp: request.headers.get("webhook-timestamp"),
    signatureHeader: request.headers.get("webhook-signature"),
    body,
    nowSeconds: Math.floor(Date.now() / 1000),
  });
  if (check !== "ok") return refuse(401, "This request is not from Supabase Auth.");

  let parsed: unknown;
  try {
    parsed = JSON.parse(body);
  } catch {
    parsed = null;
  }
  const message = parseSendSmsPayload(parsed);
  if (!message) return refuse(400, "Unexpected request.");

  const provider = resolveSmsProvider();
  if (!provider) return refuse(503, "No text message provider is configured.");

  try {
    await provider.send(message);
  } catch (err) {
    // Never the number or the code: the provider's name and its error only.
    console.error(`[sms] ${provider.name} could not send a sign-in code:`, err);
    return refuse(502, "The text message could not be sent.");
  }
  return NextResponse.json({}, { headers: { "Cache-Control": "no-store" } });
}
