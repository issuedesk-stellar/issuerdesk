import { expect, type Page } from "@playwright/test";
import { Keypair } from "@stellar/stellar-sdk";

const FRIENDBOT = process.env.E2E_FRIENDBOT ?? "http://localhost:8000/friendbot";

/** A new funded account on the local network. */
export async function fundedKey(): Promise<Keypair> {
  const kp = Keypair.random();
  const res = await fetch(`${FRIENDBOT}?addr=${kp.publicKey()}`);
  if (!res.ok) throw new Error(`Friendbot failed: ${res.status} ${await res.text()}`);
  return kp;
}

/** Switches the app's wallet to an in-memory key (testnet/local only). */
export async function useKey(page: Page, kp: Keypair): Promise<void> {
  const button = page.getByTestId("wallet-button");
  await button.click();
  const disconnect = page.getByRole("button", { name: "Disconnect" });
  if (await disconnect.isVisible()) {
    await disconnect.click();
    await button.click();
  }
  await page.getByTestId("secret-input").fill(kp.secret());
  await page.getByRole("button", { name: "Use", exact: true }).click();
  await expect(page.getByTestId("wallet-address")).toHaveText(kp.publicKey());
  await page.keyboard.press("Escape");
}

/** Waits for the confirm dialog's simulation, signs, waits for the result and closes. */
export async function confirmAndSign(page: Page, opts: { reason?: string; typed?: string } = {}): Promise<void> {
  const dialog = page.getByRole("dialog");
  if (opts.typed) await dialog.getByTestId("confirm-typed").fill(opts.typed);
  if (opts.reason) await dialog.getByTestId("confirm-reason").fill(opts.reason);
  const pre = dialog.getByTestId("confirm-precheck");
  if (await pre.count()) await expect(pre).toContainText("would succeed");
  await dialog.getByTestId("confirm-submit").click();
  await expect(dialog.getByText("Done.")).toBeVisible({ timeout: 120_000 });
  await dialog.getByRole("button", { name: "Close" }).click();
}

/** Runs a plan with the PlanRunner and waits until every step is done. */
export async function runPlan(page: Page): Promise<void> {
  await page.getByTestId("plan-run").click();
  await expect(page.getByText("All steps are done.")).toBeVisible({ timeout: 10 * 60_000 });
}

export function tab(page: Page, name: string) {
  return page.getByRole("navigation", { name: "Token sections" }).getByRole("link", { name, exact: true });
}
