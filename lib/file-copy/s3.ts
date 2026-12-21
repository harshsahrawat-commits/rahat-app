/**
 * A small S3-compatible client for the second copy of uploaded files
 * (docs/second-copy-of-files-plan.md): list a bucket, read a file, write a
 * new file. It cannot delete or overwrite: no such call exists here, and a
 * write names a file that must not exist yet (If-None-Match: *). Used for both
 * ends: Supabase Storage's S3 address as the source and the second company's
 * as the copy. Never logs a key, an address or a file name.
 */

import { createHash } from "node:crypto";
import { encodeSegment, signRequest } from "./sigv4";

export type S3Settings = { endpoint: string; region: string; accessKeyId: string; secretAccessKey: string };
export type S3Object = { key: string; size: number; modified: number };
export type S3Fetch = (url: string, init: { method: string; headers: Record<string, string>; body?: Uint8Array }) => Promise<Response>;

const PAGE = 1000;

function unescapeXml(text: string): string {
  return text
    .replace(/&#x([0-9a-fA-F]+);/g, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, "&");
}

function tag(block: string, name: string): string | undefined {
  const m = new RegExp(`<${name}>([\\s\\S]*?)</${name}>`).exec(block);
  return m ? unescapeXml(m[1]) : undefined;
}

export class S3Failed extends Error {
  constructor(readonly status: number) {
    super(`the store answered ${status}`);
  }
}

/** No call waits longer than this: a stalled connection must not hold the clock past its limit. */
export const S3_CALL_TIMEOUT_MS = 20_000;

export function s3Client(
  settings: S3Settings,
  fetchImpl: S3Fetch = (url, init) => fetch(url, { method: init.method, headers: init.headers, body: init.body as BodyInit | undefined, signal: AbortSignal.timeout(S3_CALL_TIMEOUT_MS) }),
) {
  const base = settings.endpoint.replace(/\/+$/, "");

  async function send(method: string, bucket: string, key: string, query: Record<string, string>, headers: Record<string, string> = {}, body?: Uint8Array): Promise<Response> {
    const path = [bucket, ...(key ? key.split("/") : [])].map(encodeSegment).join("/");
    const url = new URL(`${base}/${path}`);
    for (const [k, v] of Object.entries(query)) url.searchParams.set(k, v);
    const signed = signRequest({ method, url, headers, body, region: settings.region, accessKeyId: settings.accessKeyId, secretAccessKey: settings.secretAccessKey });
    const response = await fetchImpl(url.toString(), { method, headers: signed, body });
    if (!response.ok) throw new S3Failed(response.status);
    return response;
  }

  return {
    /** Every file in a bucket, whole listing, page by page. */
    async list(bucket: string): Promise<S3Object[]> {
      const found: S3Object[] = [];
      let token: string | undefined;
      do {
        const query: Record<string, string> = { "list-type": "2", "max-keys": String(PAGE) };
        if (token) query["continuation-token"] = token;
        const xml = await (await send("GET", bucket, "", query)).text();
        for (const m of xml.matchAll(/<Contents>([\s\S]*?)<\/Contents>/g)) {
          const key = tag(m[1], "Key");
          if (key === undefined) continue;
          found.push({ key, size: Number(tag(m[1], "Size") ?? 0), modified: Date.parse(tag(m[1], "LastModified") ?? "") || 0 });
        }
        token = tag(xml, "IsTruncated") === "true" ? tag(xml, "NextContinuationToken") : undefined;
      } while (token);
      return found;
    },
    async read(bucket: string, key: string): Promise<{ bytes: Uint8Array; contentType: string }> {
      const response = await send("GET", bucket, key, {});
      return { bytes: new Uint8Array(await response.arrayBuffer()), contentType: response.headers.get("content-type") ?? "application/octet-stream" };
    },
    /** Writes a file that is not there yet; a store that already has the name answers 412, which counts as done. */
    async writeNew(bucket: string, key: string, bytes: Uint8Array, contentType: string): Promise<"written" | "already-there"> {
      try {
        // A bucket with Object Lock wants a checksum of what is written.
        const checksum = createHash("sha256").update(bytes).digest("base64");
        await send("PUT", bucket, key, {}, { "content-type": contentType, "if-none-match": "*", "x-amz-checksum-sha256": checksum }, bytes);
        return "written";
      } catch (e) {
        if (e instanceof S3Failed && e.status === 412) return "already-there";
        throw e;
      }
    },
  };
}

export type S3Client = ReturnType<typeof s3Client>;
