import { NextResponse } from "next/server";

/**
 * An API address that matches no route handler answers 404, as JSON.
 *
 * It needs saying because app/[school]/[...rest] exists: [school] matches any
 * first segment, so without this file `/api/typo/x` would fall through to that
 * page catch-all and come back as an HTML page (a redirect to sign-in for a
 * signed-out caller, a 200 not-found view for a signed-in one). A caller of an
 * API must get a status it can act on. Real handlers are more specific than a
 * catch-all and still win.
 */
function notFound() {
  return NextResponse.json({ ok: false, error: "not_found" }, { status: 404 });
}

export {
  notFound as GET,
  notFound as HEAD,
  notFound as POST,
  notFound as PUT,
  notFound as PATCH,
  notFound as DELETE,
  notFound as OPTIONS,
};
