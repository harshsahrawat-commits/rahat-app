import Link from "next/link";
import { signOut } from "@/app/actions/auth";
import type { RefusalWords } from "@/lib/school/refusal";

/**
 * The honest refusal (#228): a page that exists but isn't for the person
 * says who it is for and who they are signed in as, with a button to their
 * own home. It sits where NotFoundView would, under whatever header fits;
 * NotFoundView stays for an address that names nothing.
 *
 * The button goes to /app, which sends staff to their school and a parent to
 * /parent. `prefetch` is off because /app is a redirect that costs a lookup.
 * Someone whose time at the school has ended has no home there to go to, so
 * they are offered Sign out instead (`signOutInstead`).
 */
export default function RefusalView({ words, signOutInstead = false }: { words: RefusalWords; signOutInstead?: boolean }) {
  const button =
    "mt-8 inline-flex items-center justify-center bg-primary text-on-primary font-medium rounded-md transition-colors duration-150 hover:bg-primary-hover min-h-[44px] px-6 py-3 text-[16px] cursor-pointer";
  return (
    <section className="px-6 md:px-10 py-16 md:py-24">
      <div className="max-w-[600px] mx-auto text-center">
        <h1 className="font-heading font-semibold text-text text-[26px] md:text-[30px] leading-[1.2]">{words.title}</h1>
        {words.body ? <p className="mt-3 text-muted text-[16px] leading-[1.55]">{words.body}</p> : null}
        {signOutInstead ? (
          <form action={signOut}>
            <button type="submit" className={button}>
              Sign out
            </button>
          </form>
        ) : (
          <Link href="/app" prefetch={false} className={button}>
            Go to your home
          </Link>
        )}
      </div>
    </section>
  );
}
