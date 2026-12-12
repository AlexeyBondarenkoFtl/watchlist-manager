import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["domain/**/*.test.ts", "data/**/*.test.ts", "host/**/*.test.ts"],
  },
});
