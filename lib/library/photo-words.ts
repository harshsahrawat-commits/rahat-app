/** The words of Photo on the Library page (docs/library.md, part 11). */
export const PHOTO_WORDS = {
  photo: "Photo",
  hint: "Take a photo of the book and Rahat fills in its title and author.",
  heading: "Photo of the book",
  hold: "Hold the front of the book up to the camera, with the title in full view.",
  opening: "Opening the camera.",
  noCamera: "Rahat can't use a camera here. Allow it in the browser, or choose a photo.",
  take: "Take",
  choose: "Choose photo",
  close: "Close",
  reading: "Reading the title and author.",
  read: "Check the title and the author before you give the book.",
  noAuthor: "No author could be read. Check the title, and type the author if you know it.",
  notKept: "The photo is not kept.",

  errors: {
    signIn: "You're signed out. Sign in and try again.",
    notYours: "Only someone who keeps the library can do that.",
    couldnt: "That didn't work. Try again, or type the title.",
    unavailable: "Rahat can't read photos at the moment. Type the title.",
    notAPhoto: "Choose a photo: a JPEG, PNG or WebP file.",
    noBook: "Rahat could not read a book's title in this photo. Take it again with the whole title in view, or type the title.",
    tooMany: "That is a lot of photos in a few minutes. Type the title, or wait a little.",
  },
} as const;

/**
 * The Author box after a photo was read. When the photo shows no author, the
 * box is emptied if what stands there belongs to another book: an earlier photo
 * filled it in, or the photo's title is not the one already in the Title box (a
 * refused Give opens the page again with the first book in both boxes, and by
 * then nothing says who filled them). What was typed for this book stays.
 */
export function authorAfterPhoto(inBox: string, lastRead: string, read: string, titleInBox = "", titleRead = ""): string {
  if (read) return read;
  const plain = (title: string) => title.trim().replace(/\s+/g, " ").toLowerCase();
  const another = plain(titleInBox) !== "" && plain(titleInBox) !== plain(titleRead);
  return inBox === lastRead || another ? "" : inBox;
}
