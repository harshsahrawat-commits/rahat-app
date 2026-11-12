/**
 * What the slide editor asks of the school's store for pictures (the slides
 * plan, section 9 of docs/documents-plan.md, pull request 3), for the
 * document page to hand it: links to show a deck's pictures, a picture sent
 * from this computer, and the pictures already in the person's Workspace.
 *
 * A picture from this computer goes as a Workspace upload does
 * (app/[school]/workspace/useUploads.ts): from the browser straight to the
 * private bucket with a one-time link, then recorded by Rahat's server, but
 * kept out of the person's My documents, since it is the deck's.
 */

import { recordSlidePicture, slidePictureLinks, workspacePictures, workspaceUploadLinks } from "@/app/actions/documents";
import type { SlidePicturesApi } from "@/components/documents/slides/SlidesEditor";
import { WORKSPACE_BUCKET } from "@/lib/documents/rules";
import { DOCUMENTS_WORDS } from "@/lib/documents/words";
import { createClient } from "@/lib/supabase/client";

/** The picture's file name as sent: the original's, with the type it now has. */
function sentName(name: string, type: "image/png" | "image/jpeg") {
  const base = name.replace(/\.[^./\\]*$/, "").trim() || "Picture";
  return `${base}.${type === "image/png" ? "png" : "jpg"}`;
}

export function slidePicturesFor(school: string): SlidePicturesApi {
  return {
    links: async (fileIds) => {
      const got = await slidePictureLinks(school, { fileIds });
      if (!got.ok) throw new Error(got.error);
      return got.value;
    },
    add: async ({ blob, type, name }) => {
      const start = await workspaceUploadLinks(school, { files: [{ type, size: blob.size }] });
      if (!start.ok) return start;
      const link = start.value[0];
      if (!link) return { ok: false, error: DOCUMENTS_WORDS.uploadStart };
      try {
        const { error } = await createClient().storage.from(WORKSPACE_BUCKET).uploadToSignedUrl(link.path, link.token, blob, { contentType: type });
        if (error) throw error;
      } catch {
        return { ok: false, error: DOCUMENTS_WORDS.uploadArrived };
      }
      const recorded = await recordSlidePicture(school, { fileId: link.fileId, type, name: sentName(name, type) });
      if (!recorded.ok) return recorded;
      return { ok: true, fileId: recorded.value.fileId, url: recorded.value.url };
    },
    workspace: () => workspacePictures(school),
  };
}
