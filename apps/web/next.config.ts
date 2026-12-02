import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  cacheComponents: true,
  // Auto-memoises components (same as the mobile app), so e.g. the lecture player's 4x/second time updates
  // re-render only the player, not the transcript and notes.
  reactCompiler: true,
  partialPrefetching: true,
  // voyageai optionally imports node-llama-cpp (local embedder we never use); load these with plain Node require.
  serverExternalPackages: ["voyageai", "sharp", "@deepgram/sdk"],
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
