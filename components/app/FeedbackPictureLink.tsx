import type { SentPicture } from "@/lib/feedback/picture";
import { FEEDBACK_PICTURE_WORDS as WORDS } from "@/lib/feedback/words";

/**
 * The line under a piece of feedback that carries a picture of the screen
 * (docs/adapting-plan.md, section 5.8, row F1b): a link that opens it in a new
 * tab, and the last day it opens. The same line under "What you have sent" on
 * both sides and on the Rahat team's pages; it is drawn only for a reader who
 * may open the picture today (lib/feedback/pictures-read.ts).
 */
export default function FeedbackPictureLink({ picture }: { picture: SentPicture }) {
  return (
    <p className="mt-3 text-[15px] text-muted">
      <a href={picture.href} target="_blank" rel="noopener noreferrer" className="text-primary underline underline-offset-4 hover:text-primary-hover">
        {WORDS.open}
      </a>
      {` · ${picture.until}`}
    </p>
  );
}
