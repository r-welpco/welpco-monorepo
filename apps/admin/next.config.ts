import type { NextConfig } from "next";
import path from "path";

const nextConfig: NextConfig = {
  // `pnpm check` runs the type-check task itself, so its build skips the second pass. Deploy builds still check.
  typescript: { ignoreBuildErrors: process.env.WELPCO_SKIP_BUILD_TYPECHECK === "1" },
  turbopack: {
    root: path.join(__dirname, "..", ".."),
  },
};

export default nextConfig;
