import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Cloudflare Pages serves this directory. There is no Node server.
  output: "export",
  images: { unoptimized: true },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
