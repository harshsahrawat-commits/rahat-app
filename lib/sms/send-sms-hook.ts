/**
 * What Supabase Auth's "Send SMS" hook posts: the person the code is for, and
 * the code. Only the two fields that are needed are read; the rest of `user`
 * (metadata, identities) is none of this endpoint's business.
 */
export type SmsToSend = { phoneE164: string; code: string };

export function parseSendSmsPayload(body: unknown): SmsToSend | null {
  if (typeof body !== "object" || body === null) return null;
  const { user, sms } = body as { user?: unknown; sms?: unknown };
  if (typeof user !== "object" || user === null || typeof sms !== "object" || sms === null) return null;
  const phone = (user as { phone?: unknown }).phone;
  const otp = (sms as { otp?: unknown }).otp;
  if (typeof phone !== "string" || typeof otp !== "string") return null;
  // Auth stores and sends a number without its "+".
  const digits = phone.replace(/^\+/, "");
  if (!/^[1-9]\d{7,14}$/.test(digits) || !/^\d{6}$/.test(otp)) return null;
  return { phoneE164: `+${digits}`, code: otp };
}
