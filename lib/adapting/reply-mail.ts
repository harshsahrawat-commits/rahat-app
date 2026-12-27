/**
 * Receiving a reply to an email of questions (docs/adapting-plan.md, section
 * 5.4; capability 6, A10). Resend receives mail sent to any address at
 * Rahat's receiving domain and calls POST /api/mail/received with a signed
 * `email.received` event: who wrote, to which addresses, the subject, never
 * the words. This file checks the signature, finds the email of questions by
 * the token in the reply address, keeps the received email once, fetches its
 * words and attachments from Resend's API, reads the words (readReply, N10)
 * and saves them into the case through the reply reader's functions
 * (migration 20261128010000), each for the service role alone.
 *
 * WHICH CASE. Only the token says which email a reply answers, and only a
 * reply from the address that email went to is matched: anything else (a
 * stranger, a colleague forwarding it, an address that names no email Rahat
 * sent) is kept apart as unknown, with no words, and never enters a case by
 * itself. A reply from someone taken off the case is kept but not saved.
 *
 * ONCE. Resend may deliver an event more than once, and a call that fails is
 * tried again: the received email is kept once by Resend's id, its words are
 * saved once, and each attachment's file id is made from Resend's ids, so a
 * second delivery adds nothing.
 *
 * Nothing here logs a person's words or address.
 */

import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import { caseBytesAreType, caseFilePath } from "./case-entry";
import { readReply } from "./reply-reader";
import { UPLOAD_MAX_BYTES, cleanFileName, isUploadType } from "@/lib/documents/rules";
import { photoKind, withoutHiddenData } from "@/lib/documents/hidden-data";

/** How far a signed call's moment may be from now, as Svix's own libraries allow. */
export const SIGNATURE_TOLERANCE_S = 5 * 60;
/** Attachments kept with one reply at most. */
export const MAX_ATTACHMENTS = 10;

/**
 * Whether a call carries a valid Svix signature for this body (Svix,
 * "Verifying webhooks manually"): an HMAC-SHA256 of "<id>.<timestamp>.<body>"
 * with the secret after "whsec_", base64, matching one of the v1 signatures
 * in svix-signature, at a moment within five minutes of now.
 */
export function signatureIsValid(input: { secret: string; id: string | null; timestamp: string | null; signature: string | null; body: string; nowS: number }): boolean {
  const { id, timestamp, signature } = input;
  if (!id || !timestamp || !signature || !/^\d{1,12}$/.test(timestamp)) return false;
  if (Math.abs(input.nowS - Number(timestamp)) > SIGNATURE_TOLERANCE_S) return false;
  const key = Buffer.from(input.secret.startsWith("whsec_") ? input.secret.slice(6) : input.secret, "base64");
  if (key.length === 0) return false;
  const expected = createHmac("sha256", key).update(`${id}.${timestamp}.${input.body}`).digest();
  return signature.split(" ").some((part) => {
    const [version, value] = part.split(",", 2);
    if (version !== "v1" || !value) return false;
    const given = Buffer.from(value, "base64");
    return given.length === expected.length && timingSafeEqual(given, expected);
  });
}

/** The bare address, lower case: "Anita <A@B.in>" and " a@b.in " are both "a@b.in". */
export function bareAddress(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const inAngles = /<([^<>]+)>\s*$/.exec(raw);
  const address = (inAngles ? inAngles[1]! : raw).trim().toLowerCase();
  return /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(address) && address.length <= 320 ? address : null;
}

/** The token of the first address that is one of Rahat's reply addresses at this domain, with that address. */
export function replyTokenIn(to: readonly unknown[], domain: string): { token: string; address: string } | null {
  for (const raw of to) {
    const address = bareAddress(raw);
    const m = address ? /^reply\+([0-9a-f]{32})@(.+)$/.exec(address) : null;
    if (m && m[2] === domain) return { token: m[1]!, address: address! };
  }
  return null;
}

/** A stable uuid from Resend's ids, so an attachment delivered twice is one file. */
export function attachmentFileId(emailId: string, attachmentId: string): string {
  const h = createHash("sha256").update(`${emailId}\u0000${attachmentId}`).digest("hex");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-${((parseInt(h[16]!, 16) & 3) | 8).toString(16)}${h.slice(17, 20)}-${h.slice(20, 32)}`;
}

/** A received email's plain words: its text part, or its HTML part with the tags taken out. */
export function plainWords(email: { text?: unknown; html?: unknown }): string {
  if (typeof email.text === "string" && email.text.trim() !== "") return email.text;
  if (typeof email.html !== "string") return "";
  return email.html
    .replace(/<(script|style)[\s\S]*?<\/\1>/gi, "")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(p|div|li|tr|h[1-6]|blockquote)>/gi, "\n")
    .replace(/<blockquote[^>]*>/gi, "\n> ")
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/g, " ")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, "&");
}

type DbError = { message: string; code?: string; hint?: string | null };
type Rpc = (fn: string, args: Record<string, unknown>) => Promise<{ data: unknown; error: DbError | null }>;

export type ReplyDeps = {
  rpc: Rpc;
  /** Resend's API, with Rahat's key: a GET of a path under https://api.resend.com. */
  resend: (path: string) => Promise<{ ok: boolean; status: number; json: () => Promise<unknown> }>;
  /** Downloads an attachment from its short-lived link. */
  download: (url: string) => Promise<Uint8Array | null>;
  /** Stores a file's bytes in the documents bucket at this place; true once they are there. */
  store: (path: string, bytes: Uint8Array, contentType: string) => Promise<boolean>;
};

export type ReplyOutcome =
  | { kept: "ignored" }
  | { kept: "unknown" }
  | { kept: "saved"; files: number; filesLeft: number }
  | { kept: "not_saved"; why: "person_removed" }
  /** Something failed that a later delivery may get past: the caller answers 500 so Resend tries again. */
  | { kept: "retry"; where: string };

type Target = { email_id: string; case_id: string; school_id: string; to_address: string };

/** Handles one verified event. */
export async function receiveReply(event: unknown, domain: string, deps: ReplyDeps): Promise<ReplyOutcome> {
  const e = event as { type?: unknown; created_at?: unknown; data?: Record<string, unknown> };
  if (e?.type !== "email.received" || typeof e.data !== "object" || e.data === null) return { kept: "ignored" };
  const d = e.data;
  const providerId = typeof d.email_id === "string" && /^[A-Za-z0-9_.:-]{1,200}$/.test(d.email_id) ? d.email_id : null;
  const from = bareAddress(d.from);
  const toList = Array.isArray(d.to) ? d.to : [];
  if (!providerId || !from) return { kept: "ignored" };
  const subject = typeof d.subject === "string" && d.subject.trim() !== "" ? d.subject.trim().slice(0, 1000) : null;
  const at = typeof d.created_at === "string" && !Number.isNaN(Date.parse(d.created_at)) ? d.created_at : typeof e.created_at === "string" && !Number.isNaN(Date.parse(e.created_at)) ? e.created_at : new Date().toISOString();

  // Which email it answers: the token of the address it came to, from the address that email went to.
  const reply = replyTokenIn(toList, domain);
  let target: Target | null = null;
  if (reply) {
    const found = await deps.rpc("case_mail_reply_to", { p_token: reply.token });
    if (found.error) return { kept: "retry", where: "finding the email" };
    const t = found.data as Target | null;
    if (t && t.to_address === from) target = t;
  }
  const toAddress = reply?.address ?? bareAddress(toList[0]) ?? `unknown@${domain}`;
  const taken = await deps.rpc("case_mail_take", {
    p_provider_email_id: providerId,
    p_from: from,
    p_to: toAddress,
    p_subject: subject,
    p_received_at: at,
    p_email: target?.email_id ?? null,
  });
  if (taken.error) return { kept: "retry", where: "keeping the email" };
  const row = taken.data as { id: string; state: string; email_id: string | null; source_id: string | null };
  // Kept once: a later delivery answers what the first one kept.
  if (row.state !== "matched" || target === null || row.email_id !== target.email_id) return { kept: "unknown" };

  let source = row.source_id;
  if (source === null) {
    const got = await deps.resend(`/emails/receiving/${encodeURIComponent(providerId)}`);
    if (!got.ok) return { kept: "retry", where: `reading the email (${got.status})` };
    const words = readReply(plainWords((await got.json()) as { text?: unknown; html?: unknown }), subject ?? "");
    const saved = await deps.rpc("case_mail_answer", { p_received: row.id, p_body: words.text, p_stop: words.stop });
    if (saved.error) {
      if (saved.error.hint === "case_mail_person_removed") return { kept: "not_saved", why: "person_removed" };
      return { kept: "retry", where: "saving the reply" };
    }
    source = saved.data as string;
  }

  // Attachments: copied into the case's own folder at once, since Resend's link lasts an hour.
  const list = await deps.resend(`/emails/receiving/${encodeURIComponent(providerId)}/attachments?limit=100`);
  if (!list.ok) return { kept: "retry", where: `listing attachments (${list.status})` };
  type Item = { id?: unknown; filename?: unknown; size?: unknown; content_type?: unknown; download_url?: unknown };
  // In the order the email holds them, as the signed event lists them, so photos of one paper keep their
  // page order; the event is the same on every delivery, so a second delivery gives each the same page.
  // One the event does not name goes last, by id.
  const order = (Array.isArray(d.attachments) ? d.attachments : []).map((x) => String((x as { id?: unknown } | null)?.id));
  const place = (x: Item) => {
    const n = order.indexOf(String(x.id));
    return n < 0 ? order.length : n;
  };
  const items = ((((await list.json()) as { data?: unknown[] })?.data ?? []) as Item[]).sort((a, b) => place(a) - place(b) || String(a.id).localeCompare(String(b.id)));
  let files = 0;
  let filesLeft = 0;
  for (const [i, a] of items.slice(0, MAX_ATTACHMENTS).entries()) {
    const type = typeof a.content_type === "string" ? a.content_type.split(";")[0]!.trim().toLowerCase() : "";
    if (typeof a.id !== "string" || typeof a.download_url !== "string" || !isUploadType(type) || (typeof a.size === "number" && a.size > UPLOAD_MAX_BYTES)) {
      filesLeft++;
      continue;
    }
    const sent = await deps.download(a.download_url);
    if (sent === null) return { kept: "retry", where: "downloading an attachment" };
    // A photo loses the place it was taken before it is kept (#1916).
    const kind = photoKind(sent);
    const bytes = kind ? withoutHiddenData(sent, kind) : sent;
    if (!bytes || bytes.byteLength === 0 || sent.byteLength > UPLOAD_MAX_BYTES || !caseBytesAreType(bytes, type)) {
      filesLeft++;
      continue;
    }
    const fileId = attachmentFileId(providerId, a.id);
    const path = caseFilePath(target.school_id, target.case_id, fileId, type);
    if (!(await deps.store(path, bytes, type))) return { kept: "retry", where: "storing an attachment" };
    const filed = await deps.rpc("case_mail_file", {
      p_source: source,
      p_file_id: fileId,
      p_part: i + 1,
      p_storage_path: path,
      p_content_type: type,
      p_size: bytes.byteLength,
      p_sha256: createHash("sha256").update(bytes).digest("hex"),
      p_name: cleanFileName(typeof a.filename === "string" ? a.filename : "attachment"),
    });
    if (filed.error) return { kept: "retry", where: "keeping an attachment" };
    files++;
  }
  filesLeft += Math.max(0, items.length - MAX_ATTACHMENTS);
  return { kept: "saved", files, filesLeft };
}
