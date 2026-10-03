import type { Metadata, Viewport } from "next";
import { newsreader, newsreaderItalic, geist, sourceCodePro, mukta, kalam } from "./fonts";
import "./globals.css";
import { THEME_BOOTSTRAP } from "@/lib/marketing/theme";
import ThemeFollower from "@/components/app/ThemeFollower";

// One constant so the positioning is attested once, not per metadata field.
const SITE_TITLE = "Rahat — one system for the whole school";

export const metadata: Metadata = {
  metadataBase: new URL("https://app.userahat.com"),
  title: SITE_TITLE,
  description:
    "Rahat is being built to bring schoolwork, communication and administration together for Indian schools. Join the waitlist.",
  applicationName: "Rahat",
  authors: [{ name: "Harsh Sahrawat" }],
  openGraph: {
    title: SITE_TITLE,
    description:
      "Rahat is being built to bring schoolwork, communication and administration together for Indian schools. Join the waitlist.",
    url: "https://app.userahat.com",
    siteName: "Rahat",
    images: [
      {
        url: "/marketing/social.jpg",
        width: 1200,
        height: 630,
        alt: SITE_TITLE,
      },
    ],
    locale: "en_IN",
    type: "website",
  },
  twitter: {
    card: "summary_large_image",
    title: SITE_TITLE,
    description:
      "Rahat is being built to bring schoolwork, communication and administration together for Indian schools. Join the waitlist.",
    images: ["/marketing/social.jpg"],
  },
  icons: {
    icon: [
      { url: "/favicon.ico", sizes: "any" },
      { url: "/icon-192.png", type: "image/png", sizes: "192x192" },
      { url: "/icon-512.png", type: "image/png", sizes: "512x512" },
    ],
    apple: [{ url: "/apple-touch-icon.png", sizes: "180x180" }],
  },
  manifest: "/manifest.webmanifest",
  alternates: {
    canonical: "https://app.userahat.com",
  },
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#FBF1F1" },
    { media: "(prefers-color-scheme: dark)", color: "#2A1518" },
  ],
  width: "device-width",
  initialScale: 1,
};

const organizationJsonLd = {
  "@context": "https://schema.org",
  "@type": "Organization",
  name: "Rahat",
  url: "https://app.userahat.com",
  parentOrganization: { "@type": "Organization", name: "TaskOrbit Technologies Private Limited" },
  founder: {
    "@type": "Person",
    name: "Harsh Sahrawat",
  },
  description:
    "Rahat is a school operating system in development, made for Indian schools.",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html
      lang="en"
      suppressHydrationWarning
      className={`${newsreader.variable} ${newsreaderItalic.variable} ${geist.variable} ${sourceCodePro.variable} ${mukta.variable} ${kalam.variable}`}
    >
      <head>
        {/* The theme script changes only this html data attribute before hydration. */}
        <script dangerouslySetInnerHTML={{ __html: THEME_BOOTSTRAP }} />
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{
            __html: JSON.stringify(organizationJsonLd),
          }}
        />
        {/* Preserve the existing cookieless analytics integration. */}
        <script
          defer
          data-domain="userahat.com"
          src="https://plausible.io/js/script.js"
        />
      </head>
      <body>
        <a href="#main" className="skip-link">
          Skip to content
        </a>
        {children}
        <ThemeFollower />
      </body>
    </html>
  );
}
