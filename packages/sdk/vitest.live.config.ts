import { defineConfig } from "vitest/config";

// Tests against a real network: a local quickstart container by default, or
// testnet with ISSUERDESK_NETWORK=testnet. Run by the scheduled workflow, not
// on every pull request.
export default defineConfig({
  test: {
    include: ["test/live/**/*.test.ts"],
    testTimeout: 900_000,
    hookTimeout: 300_000,
    fileParallelism: false,
  },
});
