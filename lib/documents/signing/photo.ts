/**
 * A photo of a person's handwritten signature (the signing tail's S2;
 * docs/documents.md, section 4, "Your signature"): kept under My details, and placed on
 * a document they sign in Rahat when they choose it, with the time printed
 * under it. A PNG or JPEG of up to 5 MB, as save_signature_image() takes it
 * (migration 20261111060000). Shared by the screen, which says what is wrong
 * before anything is sent, and the server, which checks again.
 */

export const SIGNATURE_PHOTO_TYPES = ["image/png", "image/jpeg"] as const;
export type SignaturePhotoType = (typeof SIGNATURE_PHOTO_TYPES)[number];

/** The largest signature photo: 5 MB. */
export const SIGNATURE_PHOTO_MAX_BYTES = 5_242_880;

/** For the file picker's accept attribute. */
export const SIGNATURE_PHOTO_ACCEPT = "image/png,image/jpeg,.png,.jpg,.jpeg";

export function isSignaturePhotoType(type: unknown): type is SignaturePhotoType {
  return typeof type === "string" && (SIGNATURE_PHOTO_TYPES as readonly string[]).includes(type);
}

/** What is wrong with a chosen photo, or null. */
export function signaturePhotoProblem(type: unknown, size: unknown): "type" | "size" | "empty" | null {
  if (!isSignaturePhotoType(type)) return "type";
  if (size === 0) return "empty";
  if (typeof size !== "number" || !Number.isFinite(size) || size <= 0 || size > SIGNATURE_PHOTO_MAX_BYTES) return "size";
  return null;
}
