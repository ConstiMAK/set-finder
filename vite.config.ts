import { defineConfig } from "vitest/config";

export default defineConfig({
  // The worker bundle contains OpenCV, which is about 15 MB.
  worker: { format: "es" },
  build: { chunkSizeWarningLimit: 15_000 },
  test: {
    // OpenCV exports a Promise, which Vitest's CommonJS interop would break.
    deps: { interopDefault: false },
  },
});
