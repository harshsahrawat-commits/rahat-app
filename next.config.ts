import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  reactStrictMode: true,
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
  // The website's drawings rarely change. Next.js sends files in public/ with
  // max-age=0, so every visit asked the server again (#341); browsers now keep
  // them for a day and may show the kept copy for a week while checking for a
  // newer one. A replaced drawing reaches returning visitors within a day.
  // Only picture files: the website's phone pages also live under /marketing
  // (lib/website-design.ts) and must never be kept like a picture.
  async headers() {
    return [
      { source: "/marketing/:file([^/]+\\.(?:webp|jpg|png))", headers: [{ key: "Cache-Control", value: "public, max-age=86400, stale-while-revalidate=604800" }] },
    ];
  },
};

export default nextConfig;
