import { defineConfig } from "@playwright/test";

const baseURL = "http://localhost:4006";

export default defineConfig({
  testMatch: "desktop.lif.ts",
  timeout: 90_000,
  use: { baseURL },
  webServer: {
    command: "npx --yes lif-serve -p 4006 --no-peer",
    cwd: "../..",
    url: baseURL,
  },
});
