import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  turbopack: { root: import.meta.dirname },
  // Photos have a version in their address, so any query is allowed. Each screen is sent the size it needs.
  images: { localPatterns: [{ pathname: "/**" }], qualities: [75, 90] },
};

export default nextConfig;
