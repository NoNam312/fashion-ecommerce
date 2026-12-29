import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Y2K Fit Room",
  description: "Dress a 3D character in real pieces and see how the whole fit works together.",
  // Remove at launch (Phase 4).
  robots: { index: false, follow: false },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en-AU">
      <body className="font-sans antialiased">{children}</body>
    </html>
  );
}
