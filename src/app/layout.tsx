import type { Metadata, Viewport } from "next";
import { Inter, JetBrains_Mono } from "next/font/google";
import { Suspense } from "react";
import { NavProgress } from "@/components/ui/NavProgress";
import { ConsentBanner } from "@/components/marketing/ConsentBanner";
import { Analytics } from "@/components/marketing/Analytics";
import "./globals.css";

const inter = Inter({ subsets: ["latin"], variable: "--font-inter" });
const jetbrains = JetBrains_Mono({ subsets: ["latin"], variable: "--font-jetbrains" });

const APP_URL = process.env.APP_URL || "https://fluentwith.com";

export const metadata: Metadata = {
  metadataBase: new URL(APP_URL),
  title: {
    default: "fluentwith - Speak English with confidence",
    template: "%s · fluentwith",
  },
  description:
    "Voice-to-voice English coaching that actually trains you for real conversations — interviews, meetings, networking. Structured reports and personalized drills built around your recurring mistakes.",
  applicationName: "fluentwith",
  manifest: "/manifest.json",
  icons: {
    icon: [
      { url: "/favicon.ico", sizes: "any" },
      { url: "/favicon-16x16.png", type: "image/png", sizes: "16x16" },
      { url: "/favicon-32x32.png", type: "image/png", sizes: "32x32" },
      { url: "/favicon-48x48.png", type: "image/png", sizes: "48x48" },
    ],
    apple: [
      { url: "/apple-touch-icon.png", sizes: "180x180" },
    ],
  },
  appleWebApp: {
    capable: true,
    statusBarStyle: "default",
    title: "fluentwith",
  },
  formatDetection: { telephone: false },
  openGraph: {
    type: "website",
    siteName: "fluentwith",
    locale: "en_US",
    images: [
      {
        url: "/fluentwithlogo.jpg",
        alt: "fluentwith",
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    images: ["/fluentwithlogo.jpg"],
  },
  robots: {
    index: true,
    follow: true,
    googleBot: { index: true, follow: true },
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#fbfaf7",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${inter.variable} ${jetbrains.variable}`}>
      <body className="min-h-dvh antialiased">
        <Suspense fallback={null}>
          <NavProgress />
        </Suspense>
        {children}
        {/* Consent banner is rendered globally so it appears once per
            browser regardless of which page the user lands on. The
            Analytics loader self-gates on consent — no-ops until the
            user has clicked "Accept analytics". */}
        <ConsentBanner />
        <Analytics />
      </body>
    </html>
  );
}
