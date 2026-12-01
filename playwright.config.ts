import { defineConfig } from "@playwright/test";

/**
 * Browser tests run against `next dev` in replay mode: PDF reading, quote verification and the
 * calculator are real; model responses come from hand-authored fixtures (no live model, no API key).
 * Uses the locally installed Microsoft Edge (channel "msedge"); set PW_CHANNEL=chrome to use Chrome.
 */
export default defineConfig({
  testDir: "tests/e2e",
  timeout: 120_000,
  fullyParallel: false,
  workers: 1,
  reporter: [["list"]],
  use: {
    baseURL: "http://localhost:3200",
    channel: process.env.PW_CHANNEL ?? "msedge",
    viewport: { width: 1440, height: 1000 },
  },
  webServer: {
    command: "npx next dev -p 3200",
    url: "http://localhost:3200",
    reuseExistingServer: false,
    timeout: 180_000,
    env: { OUTEARN_MODEL_PROVIDER: "replay", OUTEARN_REPLAY_DIR: "tests/fixtures/model-responses" },
  },
});
