import type { Metadata } from "next";
import { Inter, JetBrains_Mono } from "next/font/google";
import "@xterm/xterm/css/xterm.css";
import "reactflow/dist/style.css";
import "./globals.css";
import { Providers } from "./providers";
import { BRAND, brandThemeCss } from "@/lib/brand";

const sans = Inter({ subsets: ["latin"], variable: "--font-sans", display: "swap" });
const mono = JetBrains_Mono({ subsets: ["latin"], variable: "--font-mono", display: "swap" });

const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3100";

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: { default: BRAND.name, template: `%s · ${BRAND.name}` },
  description: `${BRAND.name} – ${BRAND.description}`,
  applicationName: BRAND.name,
  keywords: ["DevOps", "Docker", "Kubernetes", "hands-on labs", "interactive terminal", "DevOps interview preparation", "troubleshooting"],
  openGraph: {
    type: "website",
    siteName: BRAND.name,
    title: `${BRAND.name} – ${BRAND.headline}`,
    description: "Master Docker, Kubernetes and modern DevOps through real interactive labs, practical engineering challenges and hands-on projects.",
    images: [{ url: BRAND.logo.ogImage, width: 1200, height: 630, alt: BRAND.name }],
  },
  twitter: { card: "summary_large_image", title: BRAND.name, description: BRAND.tagline, images: [BRAND.logo.ogImage] },
};

// Applies the saved theme before paint to avoid a flash.
const themeScript = `try{if(localStorage.getItem('dl-theme')==='light')document.documentElement.classList.add('light')}catch(e){}`;
const brandCss = brandThemeCss();

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${sans.variable} ${mono.variable}`} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
        {brandCss && <style dangerouslySetInnerHTML={{ __html: brandCss }} />}
      </head>
      <body className="min-h-screen font-sans">
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
