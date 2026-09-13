"use client";

import { signOut } from "@/app/actions/auth";
import { deniedScreen } from "./parent-view";

/**
 * Where a "no" ends.
 *
 * The message is the deny endpoint's own and is shown unchanged — it is quiet
 * by design, and identical whether links were stamped or there were none,
 * because a distinguishable "nothing to deny" would let any signed-in account
 * ask whether a family exists at a school.
 *
 * ONE WAY OFF THIS SCREEN, AND IT IS OUT. The parent has told the school the
 * invitation reached the wrong address; there is nothing on this surface for
 * them now, and the session ends here.
 *
 * Sign-out is a button rather than something that fires on its own, and that is
 * a deliberate reading of "show the message, then end the session": `signOut`
 * redirects to /sign-in, so calling it automatically would replace this screen
 * before the parent had read the sentence they are meant to read. The
 * acknowledgement is what makes both halves true.
 */
export default function DeniedScreen({ message }: { message: string }) {
  const screen = deniedScreen(message);

  return (
    <div role="status" aria-live="polite">
      <h1 className="font-heading font-semibold text-text text-[26px] sm:text-[32px] leading-[1.2] tracking-tight max-w-[26ch]">
        {screen.message}
      </h1>

      <form action={signOut} className="mt-9">
        <button
          type="submit"
          className="inline-flex items-center justify-center bg-primary text-white font-medium rounded-md transition-colors duration-150 hover:bg-primary-hover cursor-pointer min-h-[44px] px-6 text-[16px]"
        >
          {screen.action.label}
        </button>
      </form>
    </div>
  );
}
