import path from "path";
import { fileURLToPath } from "url";
import { defineConfig } from "vitest/config";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

export default defineConfig({
  test: {
    environment: "node",
    include: ["src/test/integration/**/*.integration.test.ts"],
    fileParallelism: false,
    pool: "forks",
    maxForks: 1,
    testTimeout: 60_000,
    setupFiles: [path.resolve(__dirname, "src/test/integration/vitest-setup.ts")],
  },
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "src"),
    },
  },
});
