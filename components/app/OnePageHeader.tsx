import Link from "next/link";
import { signOut } from "@/app/actions/auth";
import { SIGN_OUT_COPY } from "@/components/app/sign-out-copy";

/**
 * The header above someone with one page at the school and so no side menu: a
 * member of staff in the days after their last day (Your time at the school),
 * and a driver or a marshal (Your bus). The parent side only for a driver or
 * a marshal whose own child is at a school in Rahat.
 */
export default function OnePageHeader({ parentSide = false }: { parentSide?: boolean }) {
  const button = "inline-flex min-h-[44px] items-center px-3 text-[15px] font-medium text-muted hover:text-text cursor-pointer";
  return (
    <header className="sticky top-0 z-50 bg-bg/95 backdrop-blur-sm border-b border-border">
      <div className="px-5 sm:px-8 lg:px-12 2xl:px-16 h-16 flex items-center justify-between">
        <span className="font-wordmark font-semibold text-[24px] text-text leading-none tracking-tight">Rahat</span>
        <div className="flex items-center">
          {parentSide ? (
            <Link href="/parent" className={button}>
              {SIGN_OUT_COPY.toParent}
            </Link>
          ) : null}
          <form action={signOut}>
            <button type="submit" className={button}>
              {SIGN_OUT_COPY.open}
            </button>
          </form>
        </div>
      </div>
    </header>
  );
}
