import type { Metadata } from "next";
import { Inter, JetBrains_Mono } from "next/font/google";
import "@xterm/xterm/css/xterm.css";
import "reactflow/dist/style.css";
import "./globals.css";
import { Providers } from "./providers";

const sans = Inter({ subsets: ["latin"], variable: "--font-sans", display: "swap" });
const mono = JetBrains_Mono({ subsets: ["latin"], variable: "--font-mono", display: "swap" });

const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3100";

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: { default: "OpsForge", template: "%s · OpsForge" },
  description: "OpsForge – a hands-on DevOps engineering academy. Real lab environments, production-inspired challenges and validated projects.",
  applicationName: "OpsForge",
  keywords: ["DevOps", "Docker", "Kubernetes", "hands-on labs", "interactive terminal", "DevOps interview preparation", "troubleshooting"],
  openGraph: {
    type: "website",
    siteName: "OpsForge",
    title: "OpsForge – Don't just learn DevOps. Practice it.",
    description: "Master Docker, Kubernetes and modern DevOps through real interactive labs, practical engineering challenges and hands-on projects.",
    images: [{ url: "/brand/og.png", width: 1200, height: 630, alt: "OpsForge" }],
  },
  twitter: { card: "summary_large_image", title: "OpsForge", description: "Build skills. Break things. Master engineering.", images: ["/brand/og.png"] },
};

// Applies the saved theme before paint to avoid a flash.
const themeScript = `try{if(localStorage.getItem('dl-theme')==='light')document.documentElement.classList.add('light')}catch(e){}`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${sans.variable} ${mono.variable}`} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body className="min-h-screen font-sans">
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
