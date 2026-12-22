import { expect, test } from "@playwright/test";

import { confirmAndSign, fundedKey, runPlan, tab, useKey } from "./helpers";

/**
 * The main flow from the spec, against a local network: deploy, onboard two
 * investors, mint, a refused transfer, the fix, a successful transfer, a
 * freeze, and a wallet recovery. Every step signs real transactions.
 */
test("deploy, onboard, mint, refuse, fix, transfer, freeze, recover", async ({ page }) => {
  const [admin, a, b] = await Promise.all([fundedKey(), fundedKey(), fundedKey()]);
  const { Keypair } = await import("@stellar/stellar-sdk");
  const b2 = Keypair.random();

  // 1. Deploy with the wizard.
  await page.goto("/deploy");
  await useKey(page, admin);
  await page.getByTestId("deploy-name").fill("E2E Property Fund");
  await page.getByTestId("deploy-symbol").fill("EPF");
  await page.getByTestId("generate-issuer-key").click();
  await page.getByTestId("countries-country_allow").fill("840");
  await page.getByTestId("deploy-review").click();
  await expect(page.getByTestId("plan-steps").locator("li").first()).toBeVisible();
  await runPlan(page);
  await page.getByTestId("open-new-token").click();
  await expect(page.getByTestId("token-title")).toContainText("E2E Property Fund");

  // 2. Onboard two investors: A in the United States (allowed), B in Germany (not yet).
  for (const [kp, country] of [
    [a, "840"],
    [b, "276"],
  ] as const) {
    await page.getByTestId("onboard-wallet").fill(kp.publicKey());
    await page.getByTestId("onboard-country").fill(country);
    await page.getByTestId("onboard-prepare").click();
    await runPlan(page);
  }
  await expect(page.getByTestId(`investor-${a.publicKey()}`)).toBeVisible();
  await expect(page.getByTestId(`investor-${b.publicKey()}`)).toBeVisible();

  // 3. Mint 1,000 to A.
  await tab(page, "Operations").click();
  await page.getByTestId("mint-to").fill(a.publicKey());
  await page.getByTestId("mint-amount").fill("1000");
  await page.getByTestId("op-mint").click();
  await confirmAndSign(page, { reason: "Initial subscription" });

  // 4. A sends 100 to B: refused before signing, because Germany is not allowed.
  await useKey(page, a);
  await page.getByTestId("send-to").fill(b.publicKey());
  await page.getByTestId("send-amount").fill("100");
  await page.getByTestId("op-send").click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByTestId("confirm-precheck")).toContainText("Would be refused");
  await expect(dialog.getByTestId("confirm-precheck")).toContainText("386");
  await expect(dialog.getByTestId("confirm-submit")).toBeDisabled();
  await dialog.getByRole("button", { name: "Cancel" }).click();

  // The checker explains the same refusal.
  await tab(page, "Check a transfer").click();
  await page.getByTestId("check-from").fill(a.publicKey());
  await page.getByTestId("check-to").fill(b.publicKey());
  await page.getByTestId("check-amount").fill("100");
  await page.getByTestId("check-submit").click();
  await expect(page.getByTestId("check-verdict")).toHaveText("It would be refused.");
  await expect(page.locator('[data-status="fail"]').first()).toContainText("Country allow list");

  // 5. Fix: the admin allows Germany.
  await useKey(page, admin);
  await tab(page, "Rules").click();
  await page.getByTestId("country-input-country_allow").fill("276");
  await page.getByTestId("country-add-country_allow").click();
  await confirmAndSign(page);

  // 6. The same transfer now goes through.
  await useKey(page, a);
  await tab(page, "Operations").click();
  await page.getByTestId("send-to").fill(b.publicKey());
  await page.getByTestId("send-amount").fill("100");
  await page.getByTestId("op-send").click();
  await confirmAndSign(page);

  // 7. The admin freezes B's wallet.
  await useKey(page, admin);
  await page.getByTestId("freeze-wallet").fill(b.publicKey());
  await expect(page.getByTestId("freeze-wallet-status")).toContainText("Balance 100");
  await page.getByTestId("op-freeze").click();
  await confirmAndSign(page, { reason: "Lost device reported" });

  // 8. Recovery: B's identity and balance move to a new wallet, which stays frozen.
  await page.getByTestId("recover-from").fill(b.publicKey());
  await page.getByTestId("recover-to").fill(b2.publicKey());
  await page.getByTestId("op-recover").click();
  await confirmAndSign(page, { typed: b.publicKey(), reason: "Investor lost access" });
  await page.getByTestId("freeze-wallet").fill(b2.publicKey());
  const status = page.getByTestId("freeze-wallet-status");
  await expect(status).toContainText("Balance 100");
  await expect(status).toContainText("wallet frozen");
  await expect(status).not.toContainText("not registered");

  // 9. The audit log shows the story and exports CSV.
  await tab(page, "Log").click();
  await expect(page.locator('[data-event="recovery_success"]')).toBeVisible();
  await expect(page.locator('[data-event="address_frozen"]').first()).toBeVisible();
  await expect(page.getByText("Your note (this browser only): Investor lost access").first()).toBeVisible();
  const download = page.waitForEvent("download");
  await page.getByTestId("export-csv").click();
  const file = await download;
  expect(file.suggestedFilename()).toMatch(/\.csv$/);
});
