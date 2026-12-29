import type { Metadata, Viewport } from "next";
import { Atkinson_Hyperlegible_Next } from "next/font/google";
import { Providers } from "@/components/providers";
import "./globals.css";

// Designed by the Braille Institute to keep similar letters easy to tell apart.
const hyperlegible = Atkinson_Hyperlegible_Next({
  variable: "--font-hyperlegible",
  subsets: ["latin"],
  adjustFontFallback: false, // Next.js has no size data for this font yet
});

export const metadata: Metadata = {
  title: { default: "FrailtyMap", template: "%s | FrailtyMap" },
  description: "A simple daily health check-in for older adults and their families.",
};

export const viewport: Viewport = { themeColor: "#0f4a96" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={hyperlegible.variable}>
      <body className="min-h-dvh font-sans antialiased">
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
