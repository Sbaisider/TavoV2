import path from "node:path";
import { fileURLToPath } from "node:url";
import bundleAnalyzer from "@next/bundle-analyzer";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  outputFileTracingRoot: path.join(__dirname),
};

// Performance budget (P2): genera i report di bundle size quando ANALYZE=true.
// In build normale è no-op a costo zero. Vedi docs/PWA_PERFORMANCE_BUDGET.md.
const withBundleAnalyzer = bundleAnalyzer({
  enabled: process.env.ANALYZE === "true",
  // Genera i report HTML statici in .next/analyze/ senza aprire il browser.
  openAnalyzer: false,
});

export default withBundleAnalyzer(nextConfig);
