import { ADMIN_COPY } from "./copy";

// Shown in place of a set-up page while it loads, inside the admin layout, so
// the menu stays where it is.
export default function AdminLoading() {
  return (
    <p className="text-muted text-[15px]" role="status">
      {ADMIN_COPY.loading}
    </p>
  );
}
