import { DocumentProcessorServiceClient } from "@google-cloud/documentai";
import { ExternalAccountClient } from "google-auth-library";
import { documentAiToPayload, type OcrPayload } from "@/lib/ingestion/ocr";
import { detectPageRotation } from "@/lib/ingestion/page-rotation";

/** Thrown when Document OCR config is missing. The caller treats this as "not
 * wired up yet" — the document stays safely captured, re-runnable. */
export class OcrUnavailableError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "OcrUnavailableError";
  }
}

type DocAiConfig = {
  projectId: string; // GOOGLE_DOCAI_PROJECT — the project ID string (for processorPath)
  projectNumber: string; // GOOGLE_DOCAI_PROJECT_NUMBER — used in the WIF audience
  location: string; // GOOGLE_DOCAI_LOCATION = asia-south1
  processorId: string; // GOOGLE_DOCAI_PROCESSOR_ID
  // WIF config — only needed on Vercel; the local ADC path ignores these.
  poolId?: string;
  providerId?: string;
  serviceAccountEmail?: string;
};

function readConfig(): DocAiConfig | null {
  const projectId = process.env.GOOGLE_DOCAI_PROJECT;
  const projectNumber = process.env.GOOGLE_DOCAI_PROJECT_NUMBER;
  const location = process.env.GOOGLE_DOCAI_LOCATION;
  const processorId = process.env.GOOGLE_DOCAI_PROCESSOR_ID;
  if (!projectId || !projectNumber || !location || !processorId) return null;
  return {
    projectId,
    projectNumber,
    location,
    processorId,
    poolId: process.env.GOOGLE_DOCAI_WIF_POOL_ID,
    providerId: process.env.GOOGLE_DOCAI_WIF_PROVIDER_ID,
    serviceAccountEmail: process.env.GOOGLE_DOCAI_SA_EMAIL,
  };
}

/**
 * The auth client for the Document AI gRPC client.
 *
 * On Vercel: Workload Identity Federation — an ExternalAccountClient whose
 * subject token is the per-request Vercel OIDC token (read from the
 * x-vercel-oidc-token request header), exchanged via STS for a short-lived token
 * impersonating `rahat-docai`. NO long-lived secret is ever stored.
 *
 * Locally / CI (not on Vercel): return undefined, so the client uses Application
 * Default Credentials (`gcloud auth application-default login`).
 */
function buildAuthClient(config: DocAiConfig) {
  if (process.env.VERCEL !== "1") return undefined; // not on Vercel → ADC

  if (!config.poolId || !config.providerId || !config.serviceAccountEmail) {
    throw new OcrUnavailableError(
      "Document OCR WIF config is incomplete (pool/provider/service-account).",
    );
  }

  const audience =
    `//iam.googleapis.com/projects/${config.projectNumber}` +
    `/locations/global/workloadIdentityPools/${config.poolId}` +
    `/providers/${config.providerId}`;

  const authClient = ExternalAccountClient.fromJSON({
    type: "external_account",
    audience,
    subject_token_type: "urn:ietf:params:oauth:token-type:jwt",
    token_url: "https://sts.googleapis.com/v1/token",
    service_account_impersonation_url:
      `https://iamcredentials.googleapis.com/v1/projects/-/serviceAccounts/` +
      `${config.serviceAccountEmail}:generateAccessToken`,
    subject_token_supplier: {
      // Read lazily, per token exchange (inside the request). In a deployed Vercel
      // FUNCTION the OIDC token is delivered as the `x-vercel-oidc-token` request
      // header — NOT process.env (which holds it only at build/local). We read the
      // header via next/headers (dynamically, so it never loads off-request or in
      // tests). This is also why we avoid @vercel/oidc, whose local-dev path
      // bundles CLI tooling that won't build under Next; our local path is ADC.
      getSubjectToken: async () => {
        const { headers } = await import("next/headers");
        const token = (await headers()).get("x-vercel-oidc-token");
        return token ?? process.env.VERCEL_OIDC_TOKEN ?? "";
      },
    },
  });
  if (!authClient) {
    throw new OcrUnavailableError("Failed to build the external account client.");
  }
  // Required for gax clients — scopes aren't inferred. cloud-platform covers Document AI.
  authClient.scopes = ["https://www.googleapis.com/auth/cloud-platform"];
  return authClient;
}

// One client per warm instance; the key includes the auth mode so a warm
// instance never reuses the wrong credentials.
let cachedClient: DocumentProcessorServiceClient | null = null;
let cachedKey: string | null = null;

function getClient(config: DocAiConfig): DocumentProcessorServiceClient {
  const mode = process.env.VERCEL === "1" ? "wif" : "adc";
  const key = `${mode}:${config.processorId}:${config.location}`;
  if (!cachedClient || cachedKey !== key) {
    const authClient = buildAuthClient(config); // undefined locally → ADC
    cachedClient = new DocumentProcessorServiceClient({
      ...(authClient ? { authClient } : {}),
      projectId: config.projectId,
      // Required regional endpoint; the default (us) 404s an asia-south1 processor.
      apiEndpoint: `${config.location}-documentai.googleapis.com`,
    });
    cachedKey = key;
  }
  return cachedClient;
}

/**
 * Run Google's Document OCR on a base64 blob and return normalized text + boxes.
 * Throws `OcrUnavailableError` when unconfigured, or a plain error on an API
 * failure — the caller maps both to "leave the document at pending, retry later".
 */
export async function runDocumentAiOcr(
  base64: string,
  mimeType: string,
): Promise<{ fullText: string; payload: OcrPayload }> {
  const config = readConfig();
  if (!config) {
    throw new OcrUnavailableError("Document OCR configuration is not set.");
  }

  const client = getClient(config);
  const name = client.processorPath(
    config.projectId,
    config.location,
    config.processorId,
  );

  const [result] = await client.processDocument({
    name,
    rawDocument: { content: base64, mimeType },
  });
  if (!result.document) {
    throw new Error("Document OCR returned no document.");
  }

  const mapped = documentAiToPayload(result.document, {
    engine: "google-docai-ocr",
    processor: config.processorId,
    extractedAt: new Date().toISOString(),
  });

  // Measure the rotation Google applied when it uprighted the page, from the
  // pixels, and stamp it on each page so every downstream crop maps boxes back
  // onto the original photo correctly (the sideways-photo bug, Phase D). Images
  // only — a PDF has no single raster to measure and sharp can't rasterize it.
  if (mimeType.startsWith("image/")) {
    await stampPageRotations(Buffer.from(base64, "base64"), mapped.payload);
  }
  return mapped;
}

/** PAGE_UP (1) / ORIENTATION_UNSPECIFIED (0) — or an absent value — are upright.
 * Handles both the string enum name and the numeric form the client may return. */
function isUprightDocaiOrientation(orientation: string | undefined): boolean {
  if (orientation == null) return true;
  const s = orientation.toUpperCase();
  return s === "PAGE_UP" || s === "ORIENTATION_UNSPECIFIED" || s === "1" || s === "0";
}

/**
 * Set `pages[i].rotate` from the pixel measurement, but only where it might be
 * non-zero: skip (leave the mapper's `rotate:0`) on the overwhelming common
 * portrait-upright path — the oriented raster aspect already matches the page
 * aspect AND Google reports the page upright — so no pixel work runs there.
 * Wrapped whole in try/catch: OCR must NEVER fail over rotation detection, so
 * any error just leaves rotate at 0 and is logged.
 */
async function stampPageRotations(imageBytes: Buffer, payload: OcrPayload): Promise<void> {
  try {
    const sharp = (await import("sharp")).default;
    // Oriented dimensions from the HEADER only — metadata() reads the container,
    // it does NOT decode the pixels. sharp's EXIF auto-orient swaps width/height
    // for orientation values 5–8 (a quarter-turn/transpose), so we mirror that to
    // get the post-orient aspect. The common portrait-upright page is then decided
    // and skipped below with zero pixel work; the expensive decode+rotate happens
    // only inside detectPageRotation, and only when the skip check says it's needed.
    const meta = await sharp(imageBytes, { failOn: "none" }).metadata();
    const swapped = meta.orientation != null && meta.orientation >= 5;
    const rasterW = (swapped ? meta.height : meta.width) ?? 0;
    const rasterH = (swapped ? meta.width : meta.height) ?? 0;

    for (const page of payload.pages) {
      if (!page.width || !page.height || !rasterW || !rasterH) continue;
      const transposed = rasterW > rasterH !== page.width > page.height;
      if (!transposed && isUprightDocaiOrientation(page.docaiOrientation)) continue;

      const boxes = payload.words
        .filter((word) => word.page === page.page)
        .sort((a, b) => b.confidence - a.confidence)
        .slice(0, 60)
        .map((word) => word.box);
      page.rotate = await detectPageRotation(imageBytes, boxes, {
        width: page.width,
        height: page.height,
      });
    }
  } catch (e) {
    console.error("[document-ai] page-rotation detection failed (soft):", e);
  }
}
