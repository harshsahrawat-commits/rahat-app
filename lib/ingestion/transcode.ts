import convert from "heic-convert";

/**
 * Convert HEIC/HEIF bytes to JPEG.
 *
 * Document OCR doesn't accept HEIC, but iPhones save photos as HEIC by default —
 * so a teacher photographing a form on an iPhone would otherwise capture fine but
 * never get OCR. We transcode server-side (in the OCR extract step) before
 * sending to Document AI. heic-convert is pure JS/wasm (libheif), so it runs on
 * Vercel's Node runtime with no native binary.
 */
export async function heicToJpeg(input: Buffer): Promise<Buffer> {
  const output = await convert({ buffer: input, format: "JPEG", quality: 0.92 });
  return Buffer.from(output);
}
