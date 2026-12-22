import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: {
    alias: {
      $lib: new URL("./src/lib", import.meta.url).pathname,
    },
  },
  test: {
    include: ["domain/**/*.test.ts", "data/**/*.test.ts", "host/**/*.test.ts", "src/**/*.test.ts"],
  },
});
