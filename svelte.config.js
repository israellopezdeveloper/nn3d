import adapter from "@sveltejs/adapter-static";
import { vitePreprocess } from "@sveltejs/vite-plugin-svelte";

/** @type {import('@sveltejs/kit').Config} */
const config = {
  preprocess: vitePreprocess(),
  kit: {
    // The demo site (src/routes) is fully static. BASE_PATH lets it be
    // served from a sub-path such as GitHub Pages (/nn3d).
    adapter: adapter(),
    paths: { base: process.env.BASE_PATH ?? "" },
  },
};

export default config;
