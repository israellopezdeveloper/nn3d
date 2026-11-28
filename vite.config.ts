import { sveltekit } from "@sveltejs/kit/vite";
import { defineConfig } from "vitest/config";

export default defineConfig({
  plugins: [sveltekit()],

  // Under Vitest, resolve Svelte's browser build (not `svelte/index-server`).
  // Only override in tests: an empty list would break the dev client.
  ...(process.env.VITEST ? { resolve: { conditions: ["browser"] } } : {}),

  test: {
    environment: "jsdom",
    globals: true,
    setupFiles: ["./vitest.setup.ts"],
    include: ["src/**/*.test.ts"],
  },
});
