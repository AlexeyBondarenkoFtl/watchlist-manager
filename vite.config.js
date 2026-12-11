import { defineConfig } from "vite";
import { sveltekit } from "@sveltejs/kit/vite";

const proxy = {
  "/api": "http://127.0.0.1:1421",
};

export default defineConfig({
  plugins: [sveltekit()],
  server: {
    port: 1420,
    strictPort: true,
    proxy,
  },
  preview: {
    port: 1420,
    strictPort: true,
    proxy,
  },
});
