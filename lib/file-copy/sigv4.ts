/**
 * Signing a request for an S3-compatible store (AWS Signature Version 4), the
 * one thing the second copy of uploaded files needs from Amazon's protocol
 * (docs/second-copy-of-files-plan.md). Written on Node's own crypto so Rahat
 * takes on no new dependency for three calls (list, read, write). Checked
 * against the worked example in Amazon's own documentation.
 */

import { createHash, createHmac } from "node:crypto";

export type SignInput = {
  method: string;
  url: URL;
  /** Headers to send besides the ones signed here; every one is signed. Names in any case. */
  headers?: Record<string, string>;
  /** The body's bytes, or nothing. */
  body?: Uint8Array;
  region: string;
  accessKeyId: string;
  secretAccessKey: string;
  /** The moment of the request; tests fix it. */
  now?: Date;
};

export function sha256Hex(data: Uint8Array | string): string {
  return createHash("sha256").update(data).digest("hex");
}

function hmac(key: Buffer | string, data: string): Buffer {
  return createHmac("sha256", key).update(data).digest();
}

/** One path segment as S3 wants it signed: every byte but A-Z a-z 0-9 - _ . ~ percent-encoded. */
export function encodeSegment(segment: string): string {
  return encodeURIComponent(segment).replace(/[!'()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);
}

/** The headers to send: the given ones plus host, x-amz-content-sha256, x-amz-date and authorization. */
export function signRequest(input: SignInput): Record<string, string> {
  const moment = (input.now ?? new Date()).toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
  const day = moment.slice(0, 8);
  const payload = sha256Hex(input.body ?? "");
  const headers: Record<string, string> = {};
  for (const [name, value] of Object.entries(input.headers ?? {})) headers[name.toLowerCase()] = value.trim();
  headers.host = input.url.host;
  headers["x-amz-content-sha256"] = payload;
  headers["x-amz-date"] = moment;

  const names = Object.keys(headers).sort();
  const canonicalHeaders = names.map((n) => `${n}:${headers[n]}\n`).join("");
  const signedHeaders = names.join(";");
  const query = [...input.url.searchParams.entries()]
    .map(([k, v]) => [encodeSegment(k), encodeSegment(v)] as const)
    .sort((a, b) => (a[0] === b[0] ? (a[1] < b[1] ? -1 : 1) : a[0] < b[0] ? -1 : 1))
    .map(([k, v]) => `${k}=${v}`)
    .join("&");
  const canonicalRequest = [input.method, input.url.pathname, query, canonicalHeaders, signedHeaders, payload].join("\n");

  const scope = `${day}/${input.region}/s3/aws4_request`;
  const toSign = ["AWS4-HMAC-SHA256", moment, scope, sha256Hex(canonicalRequest)].join("\n");
  const signingKey = hmac(hmac(hmac(hmac(`AWS4${input.secretAccessKey}`, day), input.region), "s3"), "aws4_request");
  const signature = createHmac("sha256", signingKey).update(toSign).digest("hex");
  headers.authorization = `AWS4-HMAC-SHA256 Credential=${input.accessKeyId}/${scope}, SignedHeaders=${signedHeaders}, Signature=${signature}`;
  return headers;
}
