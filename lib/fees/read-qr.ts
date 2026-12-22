/**
 * Reads the school's UPI QR from a photo or screenshot, in the browser
 * (docs/fees.md, part 7): Accounts picks the picture on Online payments, and
 * the page fills the UPI ID, name and merchant code from it
 * (upiPayeeFrom()). The picture never leaves the browser, so nothing is
 * uploaded or kept. jsQR finds the code; a large photo is tried at a few
 * sizes, because a code that fills only part of a big picture is found more
 * often once it is drawn smaller.
 */

import jsQR from "jsqr";

const SIZES = [1600, 1000, 600];

/** The text a picture's QR holds; null when no QR is found in it. */
export async function readQrPicture(file: Blob): Promise<string | null> {
  const bitmap = await createImageBitmap(file);
  try {
    for (const size of SIZES) {
      const scale = Math.min(1, size / Math.max(bitmap.width, bitmap.height));
      const width = Math.max(1, Math.round(bitmap.width * scale));
      const height = Math.max(1, Math.round(bitmap.height * scale));
      const canvas = document.createElement("canvas");
      canvas.width = width;
      canvas.height = height;
      const context = canvas.getContext("2d", { willReadFrequently: true });
      if (!context) return null;
      context.drawImage(bitmap, 0, 0, width, height);
      const found = jsQR(context.getImageData(0, 0, width, height).data, width, height, { inversionAttempts: "attemptBoth" });
      if (found?.data) return found.data;
      if (scale === 1) break;
    }
    return null;
  } finally {
    bitmap.close();
  }
}
