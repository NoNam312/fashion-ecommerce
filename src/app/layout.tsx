import type { Metadata } from "next";
import { BRAND } from "@/lib/brand";
import { display, text } from "./fonts";
import "./globals.css";

export const metadata: Metadata = {
  title: BRAND,
  description: "Y2K streetwear on a living 3D character, so you can see how each piece works with the rest of the fit.",
  // Remove at launch (Phase 4).
  robots: { index: false, follow: false },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en-AU" className={`${display.variable} ${text.variable}`}>
      <body className="font-sans antialiased">{children}</body>
    </html>
  );
}
