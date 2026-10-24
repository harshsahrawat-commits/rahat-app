import type { MetadataRoute } from "next";
import { WEBSITE_ORIGIN } from "@/lib/site-address";

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      {
        userAgent: "*",
        allow: "/",
        disallow: ["/api/"],
      },
    ],
    // Both addresses serve this file. Neither keeps crawlers out of the old
    // pages on app.userahat.com: they must reach them to see the move to
    // userahat.com (lib/site-address.ts).
    sitemap: `${WEBSITE_ORIGIN}/sitemap.xml`,
  };
}
