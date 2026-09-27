import type { MetadataRoute } from "next";

export default function sitemap(): MetadataRoute.Sitemap {
  const base = "https://app.userahat.com";
  const lastModified = new Date();

  return [
    {
      url: `${base}/`,
      lastModified,
      changeFrequency: "weekly",
      priority: 1,
    },
    { url: `${base}/meet-rahat`, lastModified, changeFrequency: "monthly", priority: 0.7 },
    { url: `${base}/our-journey`, lastModified, changeFrequency: "monthly", priority: 0.7 },
    { url: `${base}/trust`, lastModified, changeFrequency: "monthly", priority: 0.7 },
    {
      url: `${base}/privacy`,
      lastModified,
      changeFrequency: "yearly",
      priority: 0.3,
    },
    {
      url: `${base}/terms`,
      lastModified,
      changeFrequency: "yearly",
      priority: 0.3,
    },
  ];
}
