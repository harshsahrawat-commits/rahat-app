import type { Metadata, Viewport } from "next";
import { lexend, newsreader } from "./fonts";
import "./globals.css";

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
        // The picture is the wordmark alone (scripts/build-social-image.mjs).
        alt: "Rahat",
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

// Rahat is light only (the owner, 7 October 2026), so the browser's bar takes
// the paper colour whatever the device's own setting.
export const viewport: Viewport = {
  themeColor: "#FBF1F1",
  colorScheme: "light",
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
      className={`${lexend.variable} ${newsreader.variable}`}
    >
      <head>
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
      </body>
    </html>
  );
}
