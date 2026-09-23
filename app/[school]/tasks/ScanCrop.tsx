"use client";

import { useEffect, useRef, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { DOCUMENTS_BUCKET } from "@/lib/ingestion/documents";
import type { SourceRegion } from "@/lib/ingestion/source-region";

/**
 * The scan-crop beside a doubted value: the exact region of the original
 * photograph the value was read from (the stored `source_region`, a normalized
 * box unioned from the OCR word geometry). The blob is fetched with a signed
 * URL under the clerk's own session — the storage wall applies as everywhere.
 *
 * PDFs can't be cropped client-side; they get an "open the original" link on
 * the right page instead. Images render an exact pixel crop, slightly padded
 * so the handwriting keeps its context.
 *
 * `rotate` is the page's measured rotation (`OcrPage.rotate`, Phase D): the box
 * is normalized in Google's UPRIGHT space, so a sideways photo must be rotated
 * to match before the box math applies. At the common `rotate === 0` the crop
 * renders through the exact pre-Phase-D `<img>` path (a strict visual no-op for
 * portrait docs); a non-zero rotation draws the region uprighted onto a canvas.
 */
export default function ScanCrop({
  storagePath,
  mime,
  region,
  rotate = 0,
}: {
  storagePath: string;
  mime: string | null;
  region: SourceRegion | null;
  rotate?: 0 | 90 | 180 | 270;
}) {
  const [url, setUrl] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);

  const isPdf = mime === "application/pdf";

  useEffect(() => {
    let cancelled = false;
    createClient()
      .storage.from(DOCUMENTS_BUCKET)
      .createSignedUrl(storagePath, 600)
      .then(({ data, error }) => {
        if (cancelled) return;
        if (error || !data?.signedUrl) setFailed(true);
        else setUrl(data.signedUrl);
      });
    return () => {
      cancelled = true;
    };
  }, [storagePath]);

  if (failed) return null;

  if (isPdf || !region) {
    return url ? (
      <a
        href={url}
        target="_blank"
        rel="noreferrer"
        className="inline-block text-[14px] text-primary-hover underline underline-offset-2 min-h-[44px] leading-[44px]"
      >
        Open the original{region && isPdf ? ` (page ${region.page})` : ""}
      </a>
    ) : null;
  }

  return rotate === 0 ? (
    <UprightCrop url={url} region={region} />
  ) : (
    <RotatedCrop url={url} region={region} rotate={rotate} />
  );
}

/** The pre-Phase-D crop: a padded pixel crop shown via CSS margins on a scaled
 * `<img>`. Kept byte-for-byte identical so a portrait doc (rotate 0) renders
 * exactly as before. */
function UprightCrop({ url, region }: { url: string | null; region: SourceRegion }) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [style, setStyle] = useState<{
    img: React.CSSProperties;
    height: number;
  } | null>(null);

  // Pad the tight OCR union box so the handwriting keeps a little context.
  const x0 = Math.max(0, region.box.x - 0.02);
  const y0 = Math.max(0, region.box.y - 0.012);
  const x1 = Math.min(1, region.box.x + region.box.w + 0.02);
  const y1 = Math.min(1, region.box.y + region.box.h + 0.012);

  function onLoad(e: React.SyntheticEvent<HTMLImageElement>) {
    const img = e.currentTarget;
    const containerW = containerRef.current?.clientWidth ?? 260;
    const scale = containerW / ((x1 - x0) * img.naturalWidth);
    setStyle({
      img: {
        width: img.naturalWidth * scale,
        maxWidth: "none",
        height: "auto",
        marginLeft: -x0 * img.naturalWidth * scale,
        marginTop: -y0 * img.naturalHeight * scale,
      },
      height: (y1 - y0) * img.naturalHeight * scale,
    });
  }

  return (
    <div
      ref={containerRef}
      className="w-full max-w-[280px] overflow-hidden rounded-md border border-border bg-surface"
      style={{ height: style?.height ?? 56 }}
      aria-label="From the scan"
    >
      {url ? (
        // eslint-disable-next-line @next/next/no-img-element -- signed URL crop; next/image can't do pixel crops of private blobs
        <img
          src={url}
          alt="The region of the form this value was read from"
          onLoad={onLoad}
          style={style?.img ?? { opacity: 0 }}
          draggable={false}
        />
      ) : null}
    </div>
  );
}

/** A sideways/upside-down page (rotate 90/180/270): the box is in Google's
 * upright space, so the original photo must be uprighted first. We draw the
 * whole photo rotated into a canvas whose window is exactly the padded region —
 * the same rotation the server applies — so the displayed crop matches the
 * server crop. Canvas display of a cross-origin signed URL is fine (only pixel
 * READBACK would taint; we never read back). */
function RotatedCrop({
  url,
  region,
  rotate,
}: {
  url: string | null;
  region: SourceRegion;
  rotate: 90 | 180 | 270;
}) {
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [height, setHeight] = useState(56);

  // Padded box, in Google's UPRIGHT space (same padding as UprightCrop).
  const x0 = Math.max(0, region.box.x - 0.02);
  const y0 = Math.max(0, region.box.y - 0.012);
  const x1 = Math.min(1, region.box.x + region.box.w + 0.02);
  const y1 = Math.min(1, region.box.y + region.box.h + 0.012);

  useEffect(() => {
    if (!url) return;
    let cancelled = false;
    const img = new Image();
    img.onload = () => {
      if (cancelled) return;
      const canvas = canvasRef.current;
      if (!canvas) return;

      const nW = img.naturalWidth;
      const nH = img.naturalHeight;
      // Upright-space dimensions: a quarter-turn swaps width/height; 180 keeps it.
      const swap = rotate === 90 || rotate === 270;
      const upW = swap ? nH : nW;
      const upH = swap ? nW : nH;

      const cropX = x0 * upW;
      const cropY = y0 * upH;
      const cropW = Math.max(1, (x1 - x0) * upW);
      const cropH = Math.max(1, (y1 - y0) * upH);

      const dpr = window.devicePixelRatio || 1;
      canvas.width = Math.round(cropW * dpr);
      canvas.height = Math.round(cropH * dpr);
      const ctx = canvas.getContext("2d");
      if (!ctx) return;

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      // Shift so the region's top-left sits at the canvas origin, then draw the
      // photo rotated into upright space. The canvas bounds clip to the region.
      ctx.translate(-cropX, -cropY);
      switch (rotate) {
        case 90:
          ctx.translate(upW, 0);
          ctx.rotate(Math.PI / 2);
          break;
        case 180:
          ctx.translate(upW, upH);
          ctx.rotate(Math.PI);
          break;
        case 270:
          ctx.translate(0, upH);
          ctx.rotate(-Math.PI / 2);
          break;
      }
      ctx.drawImage(img, 0, 0);

      const containerW = containerRef.current?.clientWidth ?? 260;
      setHeight((cropH / cropW) * containerW);
    };
    img.src = url;
    return () => {
      cancelled = true;
    };
  }, [url, rotate, x0, y0, x1, y1]);

  return (
    <div
      ref={containerRef}
      className="w-full max-w-[280px] overflow-hidden rounded-md border border-border bg-surface"
      style={{ height }}
      aria-label="From the scan"
    >
      <canvas
        ref={canvasRef}
        className="block w-full h-auto"
        aria-label="The region of the form this value was read from"
      />
    </div>
  );
}
