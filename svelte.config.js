// The page is a static build. There is no Node server.
import adapter from "@sveltejs/adapter-static";
import { vitePreprocess } from "@sveltejs/vite-plugin-svelte";

const configured = process.env.BASE_PATH ?? "";
const base = configured === "/" ? "" : configured.replace(/\/$/, "");

/** @type {import('@sveltejs/kit').Config} */
const config = {
  preprocess: vitePreprocess(),
  kit: {
    adapter: adapter({
      fallback: "index.html",
    }),
    paths: {
      base,
    },
  },
};

export default config;
