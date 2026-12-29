import { Hanken_Grotesk, Newsreader } from "next/font/google";

/**
 * The brand name. Newsreader is the closest free match to JHA Times Now, set bold in globals.css. Once a web
 * licence is bought, put the file in this folder, import `localFont` from "next/font/local" and swap this line:
 * export const display = localFont({ src: "./times-now.woff2", variable: "--font-name" });
 */
export const display = Newsreader({ subsets: ["latin"], axes: ["opsz"], variable: "--font-name" });

/** Everything else. */
export const text = Hanken_Grotesk({ subsets: ["latin"], variable: "--font-text" });
