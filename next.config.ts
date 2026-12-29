import type { NextConfig } from "next";

const config: NextConfig = {
  // Keep PGlite's WASM and native modules out of the bundle.
  serverExternalPackages: ["@electric-sql/pglite", "postgres", "web-push", "nodemailer"],
  outputFileTracingIncludes: { "/**": ["./drizzle/**"] },
  // Stops Next picking a parent folder that happens to have its own lockfile.
  turbopack: { root: import.meta.dirname },
  outputFileTracingRoot: import.meta.dirname,
  poweredByHeader: false,
  // Lets a second server (e.g. the e2e run) build into its own folder.
  distDir: process.env.NEXT_DIST_DIR || ".next",
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
        ],
      },
      { source: "/sw.js", headers: [{ key: "Cache-Control", value: "no-cache, no-store, must-revalidate" }] },
    ];
  },
};
export default config;
