import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  turbopack: { root: import.meta.dirname },
  // Loads its own files at run time, so it must not be bundled.
  serverExternalPackages: ["@electric-sql/pglite"],
  // Photos have a version in their address, so any query is allowed. Each screen is sent the size it needs.
  images: { localPatterns: [{ pathname: "/**" }], qualities: [75, 90] },
};

export default nextConfig;
