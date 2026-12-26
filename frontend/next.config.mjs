/** @type {import('next').NextConfig} */
const nextConfig = {
  // start-bedcheck.ps1 builds into its own folder, so it never clashes with `npm run dev`.
  distDir: process.env.NEXT_DIST_DIR || ".next",
};

export default nextConfig;
