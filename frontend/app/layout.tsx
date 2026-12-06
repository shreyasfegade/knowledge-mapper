import type { Metadata, Viewport } from "next";
import { Inter } from "next/font/google";
import "./globals.css";

/* Self-hosted and preloaded by Next, rather than a render-blocking round-trip
   to fonts.googleapis.com on every cold visit. */
const inter = Inter({
  subsets: ["latin"],
  weight: ["300", "400", "500", "600", "700"],
  display: "swap",
  variable: "--font-inter",
});

const SITE = "https://knowledge-mapper-six.vercel.app";
const DESCRIPTION =
  "Turn a PDF into an interactive map of how its ideas connect — concepts, prerequisites, and causal links inferred by an LLM.";

export const metadata: Metadata = {
  metadataBase: new URL(SITE),
  title: "Knowledge Mapper",
  description: DESCRIPTION,
  openGraph: {
    title: "Knowledge Mapper",
    description: DESCRIPTION,
    url: SITE,
    siteName: "Knowledge Mapper",
    type: "website",
  },
  twitter: {
    card: "summary_large_image",
    title: "Knowledge Mapper",
    description: DESCRIPTION,
  },
};

export const viewport: Viewport = {
  themeColor: "#080a11",
  colorScheme: "dark",
  width: "device-width",
  initialScale: 1,
  // The canvas handles its own pinch-zoom; browser zoom on top fights it.
  maximumScale: 1,
  userScalable: false,
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={inter.variable}>
      <body>{children}</body>
    </html>
  );
}
