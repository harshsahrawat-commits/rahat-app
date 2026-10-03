import Link from "next/link";
import { PROSE } from "@/lib/page-frame";
import { ADMIN_COPY } from "./copy";

// A wrong address inside School set-up, for the school's admin: a mistyped
// area, or a Class that has since been removed. It renders inside the set-up
// area's layout, so the menu stays, and it offers the way back to School
// set-up rather than the staff view's "Back to your home page". Anyone who is
// not the admin never reaches it: the layout's own guard sends them to the
// school's not-found view first, which reveals nothing about this area.
export default function AdminNotFound() {
  return (
    <div>
      <h1 className="font-heading font-semibold text-text text-[26px] sm:text-[30px] leading-[1.2] tracking-tight">
        {ADMIN_COPY.notFound.title}
      </h1>
      <p className={`mt-3 text-muted text-[16px] leading-[1.55] ${PROSE}`}>
        {ADMIN_COPY.notFound.body}
      </p>
      <Link
        href="/app"
        prefetch={false}
        className="mt-8 inline-flex items-center justify-center bg-primary text-on-primary font-medium rounded-md transition-colors duration-150 hover:bg-primary-hover min-h-[44px] px-6 py-3 text-[16px]"
      >
        {ADMIN_COPY.notFound.action}
      </Link>
    </div>
  );
}
