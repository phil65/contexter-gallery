import { defineConfig } from "astro/config";

// Base path can be overridden in CI for GitHub Pages project sites (e.g. BASE_PATH=/contexter-gallery/)
const base = process.env.BASE_PATH || "/";
const site = process.env.SITE_URL || "https://phil65.github.io";

export default defineConfig({
  site,
  base,
  output: "static",
  trailingSlash: "ignore",
  build: {
    assets: "_assets",
  },
  vite: {
    server: {
      headers: {
        "Access-Control-Allow-Origin": "*",
      },
    },
    preview: {
      headers: {
        "Access-Control-Allow-Origin": "*",
      },
    },
  },
});
