/**
 * For the tests that a photo loses the place it was taken on its way into
 * Rahat (#1916): a photo with that place in it, and a stand-in store that
 * keeps what was put at each address, as the real one does.
 */

import sharp from "sharp";

export async function placedPhoto(format: "jpeg" | "png" | "webp" = "jpeg"): Promise<Uint8Array<ArrayBuffer>> {
  const made = await sharp({ create: { width: 40, height: 30, channels: 3, background: "#f4f1e8" } })
    .withExif({ IFD3: { GPSLatitudeRef: "N", GPSLatitude: "28/1 36/1 50/1" } })
    .toFormat(format)
    .toBuffer();
  return new Uint8Array(made);
}

/** Whether another program still finds camera notes in the photo. */
export const hasPlace = async (bytes: Uint8Array) => (await sharp(bytes).metadata()).exif !== undefined;

export function photoStore() {
  const files = new Map<string, Uint8Array>();
  /** The kind each overwrite was stored as. */
  const types = new Map<string, string>();
  const from = (bucket: string) => ({
    download: async (path: string) => {
      const found = files.get(`${bucket}/${path}`);
      const ending = path.slice(path.lastIndexOf(".") + 1);
      return found ? { data: new Blob([new Uint8Array(found)], { type: ending === "pdf" ? "application/pdf" : `image/${ending === "jpg" ? "jpeg" : ending}` }), error: null } : { data: null, error: { message: "not there" } };
    },
    upload: async (path: string, bytes: Uint8Array, options?: { contentType?: string }) => {
      if (files.has(`${bucket}/${path}`)) return { data: null, error: { message: "already there" } };
      types.set(`${bucket}/${path}`, options?.contentType ?? "");
      files.set(`${bucket}/${path}`, bytes);
      return { data: { path }, error: null };
    },
    list: async (folder: string, options?: { search?: string }) => ({
      data: [...files.keys()]
        .filter((key) => key.startsWith(`${bucket}/${folder}/`))
        .map((key) => ({ name: key.slice(`${bucket}/${folder}/`.length) }))
        .filter((f) => !f.name.includes("/") && f.name.includes(options?.search ?? "")),
      error: null,
    }),
    createSignedUrl: async (path: string) => ({ data: { signedUrl: `https://store.example/${path}` }, error: null }),
    remove: async (paths: string[]) => {
      for (const path of paths) files.delete(`${bucket}/${path}`);
      return { data: [], error: null };
    },
  });
  return { files, types, from };
}

/** Where a photo sent for this `<bucket>/<path>` address comes up first. */
export const arriving = (address: string) => address.replace("/", "/arriving/");
