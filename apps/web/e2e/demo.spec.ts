import { expect, test } from "@playwright/test";

/** The demo token must be viewable with no wallet connected. */
test("the demo token opens without a wallet", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByTestId("network-badge")).toContainText("unaudited");
  await page.getByTestId("open-demo").click();
  await expect(page.getByTestId("token-title")).toBeVisible();
  await expect(page.getByTestId("health-ok")).toBeVisible({ timeout: 120_000 });
  await expect(page.getByTestId("wallet-button")).toHaveText("Connect wallet");
  await page.getByRole("link", { name: "Log", exact: true }).click();
  await expect(page.getByTestId("log-complete")).toContainText("Complete from ledger");
  await expect(page.getByTestId("log-event").first()).toBeVisible();
});

test("every page has its notices and works on a phone", async ({ browser }) => {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  for (const path of ["/", "/deploy", "/docs"]) {
    await page.goto(path);
    await expect(page.getByText("This is software, not legal advice.").first()).toBeVisible();
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(overflow).toBeLessThanOrEqual(1);
  }
  await page.close();
});
