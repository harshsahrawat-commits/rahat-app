/**
 * The words of handing homework in through Rahat (docs/homework.md): the
 * family's button and form on the child's page (app/parent/HandIn.tsx), and
 * the refusals its endpoints answer with (./hand-in.ts), in one place so the
 * phone apps read the same ones.
 */

import { HOMEWORK_FILES_MAX } from "./rules";

export const HAND_IN_WORDS = {
  open: "Hand in",
  change: "Change",
  openAria: (piece: string) => `Hand in ${piece}`,
  changeAria: (piece: string) => `Change what you handed in: ${piece}`,
  files: "Photos",
  hint: `Photograph the finished work, or add a PDF: up to ${HOMEWORK_FILES_MAX}, each up to 10 MB. Handing it in on paper in class is fine too.`,
  add: "Add",
  addAria: "Add a photo or PDF",
  adding: "Adding…",
  remove: "Remove",
  removeAria: (name: string) => `Remove ${name}`,
  send: "Hand in",
  sending: "Handing in…",
  cancel: "Cancel",
  done: "Handed in.",
  errors: {
    type: "Choose a photo (JPEG or PNG) or a PDF.",
    size: "That file is larger than 10 MB. Choose a smaller one, or take the photo again.",
    empty: "That file is empty. Choose it again.",
    notThat: "That file isn't the photo or PDF it says it is. Choose it again.",
    none: "Add a photo or PDF first.",
    tooMany: `Hand in up to ${HOMEWORK_FILES_MAX} photos or PDFs.`,
    notHere: "That homework isn't on your child's page now.",
    onPaper: "This homework can't be handed in through Rahat now. Hand it in on paper.",
    files: "One of the files is no longer there. Remove it, then add it again.",
    moved: "What is handed in was changed on another phone while you had this open. The list now holds that and what you added. Check it, then press Hand in again.",
  },
} as const;
