import type { NextConfig } from "next";

// The browser's protective headers, sent with every response (#351, step 1).
// Config headers are applied before config redirects and before middleware
// (Next.js, "Execution order"), so they also reach middleware's own redirects
// and refusals, API routes and static files.
// - nosniff: a file is only ever read as the type the server says it is.
// - Referrer-Policy: another site learns only that a visitor came from Rahat,
//   never the page address (which can hold a school's name or a child's id).
// - Permissions-Policy: no page uses the location, so a script that got in cannot
//   ask for it either. The microphone is allowed for Rahat's own pages only,
//   for the Speak control (docs/voice.md), and so is the camera, for the photo
//   of a library book (docs/library.md, part 11): the browser still asks the
//   person first, and no other site framed in a page may ask.
// - X-Frame-Options: no other site may show Rahat inside a frame and trick a
//   click. SAMEORIGIN, not DENY: it keeps out every other site just the same,
//   and leaves Rahat free to frame its own pages (printing a document from a
//   hidden frame, say). It controls who may frame Rahat, not what Rahat frames:
//   Turnstile's box on /sign-in and a claim's PDF from Supabase storage are
//   untouched.
// No Content-Security-Policy here while the script rule is on trial in
// report-only mode (middleware.ts, lib/content-security-policy.ts, #351 step 2;
// the owner, 25 October 2026). Next.js reads a page's stamp (nonce) from the
// request's Content-Security-Policy before its report-only copy, and on Vercel
// this header, which has no stamp, reached the page in its place, so no script
// was stamped. The framing rule, frame-ancestors 'self', is in the trial policy
// and blocks again when that policy is made to block.
const SECURITY_HEADERS = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(self), microphone=(self), geolocation=()" },
  { key: "X-Frame-Options", value: "SAMEORIGIN" },
];

const nextConfig: NextConfig = {
  reactStrictMode: true,
  // No "X-Powered-By: Next.js": it tells a stranger what to try first.
  poweredByHeader: false,
  // A production build type-checks the app without its tests: npm run typecheck
  // and the Typecheck check already read every file, and both together no
  // longer fit in the 4 GB the checks give the build.
  typescript: {
    tsconfigPath: process.env.NODE_ENV === "production" ? "tsconfig.build.json" : "tsconfig.json",
  },
  // A Workspace document's words also travel through server actions (Save
  // copy, say; saving as the person types has a route of its own), and the database
  // takes a body of up to 2 MB (BODY_MAX_BYTES, lib/documents/rules.ts), with
  // its pictures inside it. Next.js refuses an action's request above 1 MB
  // unless told otherwise; 3 MB leaves room for the request's own wrapping
  // and stays under Vercel's 4.5 MB limit on a function's request.
  experimental: {
    serverActions: { bodySizeLimit: "3mb" },
  },
  // A Workspace document's PDF is printed by headless Chromium on a Vercel
  // Function (lib/documents/print/pdf.ts). @sparticuz/chromium finds its
  // packed browser by its own folder, so it and puppeteer-core stay out of
  // the server bundle, and the download route's function is given the packed
  // browser and the document fonts, which no import names, so the build's
  // file tracing would leave them behind. So is a Workspace document's page,
  // whose Issue (a server action, which runs as a request to the page that
  // calls it) prints the issued PDF once (pull request 10), and so is a
  // payslip's PDF route (docs/pay.md, pull request 2). So is every other page
  // whose server actions print: a month's Salaries page, where saving pay
  // prints a leaver's payslip to email it (docs/leaving.md, L13); the
  // signing page, where a completed signing prints the signed PDF; a
  // notice's page, where a copy given in answer is printed; and a Section's
  // report cards page, where Issue prints each card. So is Rahat's clock,
  // which prints a leaving child's progress record and cover page, and so is a
  // parent's signing of the form a notice carries, which prints each stamp
  // and the certificate of completion onto the family's copy (its key also
  // matches the route's /finish, which prints the certificate). So are a
  // child's fees page and the Payments to confirm page, which print fee
  // receipts, and the family's yearly fee certificate for income tax. The key
  // is a picomatch pattern of the route's path, so its brackets are escaped
  // (Next.js, "output").
  // An uploaded Word file is read by mammoth into HTML and that HTML by
  // Tiptap's server reader on happy-dom (lib/documents/reading/word.ts); both
  // are kept out of the bundle too and loaded from node_modules as they ship,
  // as the tests run them, rather than rewritten by the bundler.
  // unzipper (under exceljs, for a stream reader Rahat does not use) asks for
  // Amazon's S3 client inside a function Rahat never calls. The bundler stops
  // on that missing package, so unzipper is loaded from node_modules instead.
  serverExternalPackages: ["@sparticuz/chromium", "puppeteer-core", "mammoth", "happy-dom", "unzipper"],
  outputFileTracingIncludes: {
    "/api/documents/\\[documentId\\]/download": ["./node_modules/@sparticuz/chromium/bin/**", "./fonts/documents/**"],
    "/\\[school\\]/workspace/\\[documentId\\]": ["./node_modules/@sparticuz/chromium/bin/**", "./fonts/documents/**"],
    "/api/pay/\\[payslipId\\]/pdf": ["./node_modules/@sparticuz/chromium/bin/**", "./fonts/documents/**"],
    "/api/handover/\\[staffId\\]/pdf": ["./node_modules/@sparticuz/chromium/bin/**", "./fonts/documents/**"],
    "/api/sections/\\[sectionId\\]/attendance-register": ["./node_modules/@sparticuz/chromium/bin/**", "./fonts/documents/**"],
    "/api/team/plans/\\[planId\\]/pdf": ["./node_modules/@sparticuz/chromium/bin/**", "./fonts/documents/**"],
    "/\\[school\\]/salaries/\\[month\\]": ["./node_modules/@sparticuz/chromium/bin/**", "./fonts/documents/**"],
    "/\\[school\\]/signing/\\[signingId\\]": ["./node_modules/@sparticuz/chromium/bin/**", "./fonts/documents/**"],
    "/\\[school\\]/notices/\\[noticeId\\]": ["./node_modules/@sparticuz/chromium/bin/**", "./fonts/documents/**"],
    "/\\[school\\]/report-cards/\\[sectionId\\]": ["./node_modules/@sparticuz/chromium/bin/**", "./fonts/documents/**"],
    "/api/clock": ["./node_modules/@sparticuz/chromium/bin/**", "./fonts/documents/**"],
    "/api/parent/notices/\\[noticeId\\]/sign": ["./node_modules/@sparticuz/chromium/bin/**", "./fonts/documents/**"],
    "/\\[school\\]/fees/children/\\[studentId\\]": ["./node_modules/@sparticuz/chromium/bin/**", "./fonts/documents/**"],
    "/\\[school\\]/fees/to-confirm": ["./node_modules/@sparticuz/chromium/bin/**", "./fonts/documents/**"],
    "/api/parent/children/\\[studentId\\]/fees/tax": ["./node_modules/@sparticuz/chromium/bin/**", "./fonts/documents/**"],
  },
  // Addresses people type out of habit. There is one sign-in page, /sign-in,
  // and these forward to it (the address bar changes) rather than answering as
  // pages of their own. Config redirects run before middleware, so a signed-out
  // visitor arrives at a clean /sign-in with nothing "remembered". Without them
  // every one of these words is read as a school's name (app/[school]). Not
  // permanent: browsers cache a 308 for good, and a school may one day want the
  // word back. Matching ignores case.
  async redirects() {
    return [
      { source: "/home.html", destination: "/", permanent: true },
      { source: "/meet-rahat.html", destination: "/meet-rahat", permanent: true },
      { source: "/our-journey.html", destination: "/our-journey", permanent: true },
      { source: "/trust.html", destination: "/trust", permanent: true },
      { source: "/privacy.html", destination: "/privacy", permanent: true },
      { source: "/terms.html", destination: "/terms", permanent: true },
      { source: "/example.html", destination: "/meet-rahat", permanent: true },
      { source: "/login", destination: "/sign-in", permanent: false },
      { source: "/signin", destination: "/sign-in", permanent: false },
      { source: "/log-in", destination: "/sign-in", permanent: false },
      { source: "/signup", destination: "/sign-up", permanent: false },
      { source: "/register", destination: "/sign-up", permanent: false },
    ];
  },
  // Every response gets SECURITY_HEADERS (above); entries that match the same
  // address add their headers together.
  // The website's drawings rarely change. Next.js sends files in public/ with
  // max-age=0, so every visit asked the server again (#341); browsers now keep
  // them for a day and may show the kept copy for a week while checking for a
  // newer one. A replaced drawing reaches returning visitors within a day.
  // Only picture files: the website's phone pages also live under /marketing
  // (lib/website-design.ts) and must never be kept like a picture.
  async headers() {
    return [
      { source: "/:path*", headers: SECURITY_HEADERS },
      { source: "/marketing/:file([^/]+\\.(?:webp|jpg|png))", headers: [{ key: "Cache-Control", value: "public, max-age=86400, stale-while-revalidate=604800" }] },
    ];
  },
};

export default nextConfig;
