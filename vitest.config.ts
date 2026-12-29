import { defineConfig } from "vitest/config";
export default defineConfig({
  test: { include: ["test/**/*.test.ts"], environment: "jsdom", environmentOptions: { jsdom: { url: "http://shop.example.com/a/b/page" } } },
});
