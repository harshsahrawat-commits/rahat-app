/**
 * Reading the small public requests of an application's own page
 * (docs/admissions.md, step 18): /api/apply/<school>/status, its new-code
 * request and its questions. Each is a few hundred bytes of JSON from a page
 * anyone can open, so the size is checked before parsing, as the form's route
 * does, and the reference and code are read the way they are kept.
 */

import type { NextRequest } from "next/server";
import { readAccessCode, readReference } from "./access-code";

export type StatusRequest = { reference: string; code: string | null; question: string | null };

/** The body as the routes take it, or why not: not JSON, too large, or no reference that can be one. */
export async function readStatusRequest(req: NextRequest, maxBytes = 4_096): Promise<StatusRequest | "invalid_request" | "too_large" | "invalid"> {
  if (!(req.headers.get("content-type") ?? "").toLowerCase().includes("application/json")) return "invalid_request";
  const declared = Number(req.headers.get("content-length") ?? 0);
  if (Number.isFinite(declared) && declared > maxBytes) return "too_large";
  const raw = await req.text();
  if (Buffer.byteLength(raw, "utf8") > maxBytes) return "too_large";
  let body: unknown;
  try {
    body = JSON.parse(raw);
  } catch {
    return "invalid_request";
  }
  if (!body || typeof body !== "object") return "invalid_request";
  const { reference, code, question } = body as Record<string, unknown>;
  const ref = typeof reference === "string" ? readReference(reference) : null;
  if (!ref) return "invalid";
  return {
    reference: ref,
    code: typeof code === "string" ? readAccessCode(code) : null,
    question: typeof question === "string" ? question.trim() : null,
  };
}
