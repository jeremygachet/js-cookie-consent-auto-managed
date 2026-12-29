import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["test/**/*.test.ts"],
    environment: "jsdom",
    environmentOptions: { jsdom: { url: "http://shop.example.com/a/b/page" } },
    coverage: {
      provider: "v8",
      include: ["src/**/*.ts"],
      // Types only: there is nothing to run.
      exclude: ["src/core/types.ts"],
      reporter: ["text", "html", "lcov"],
      thresholds: { 100: true },
    },
  },
});
