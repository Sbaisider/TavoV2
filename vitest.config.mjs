import path from "path";
import { fileURLToPath } from "url";
import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

export default defineConfig({
  plugins: [react()],
  test: {
    environment: "node",
    environmentMatchGlobs: [["src/test/component/**", "jsdom"]],
    include: [
      "src/test/integration/**/*.integration.test.ts",
      "src/test/unit/**/*.test.ts",
      "src/test/component/**/*.test.tsx",
    ],
    fileParallelism: false,
    pool: "forks",
    maxForks: 1,
    testTimeout: 60_000,
    setupFiles: [path.resolve(__dirname, "src/test/integration/vitest-setup.ts")],
  },
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "src"),
      // TS-1.3: il pacchetto reale "server-only" lancia fuori da React Server;
      // nei test i service/repo girano legittimamente su Node.
      "server-only": path.resolve(__dirname, "src/test/stubs/server-only.ts"),
    },
  },
});
