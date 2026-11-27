import { expect, test, type Page } from '@playwright/test';

/**
 * Brief 13: `main_disruption` at 30× → approve → rebalance → summary, checking the acceptance
 * criteria from brief 12 along the way.
 */

const ghostCorridors = (page: Page) =>
  page.locator('path.leaflet-interactive[stroke-dasharray="8 7"]');

test('main disruption: plan → approve → rebalance → recovery → summary', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.goto('/');

  // Honesty: the SIMULATION badge is always visible.
  await expect(page.getByText('SIMULATION', { exact: true })).toBeVisible();

  // Start the main scenario at 30×.
  await page.getByLabel('Open scenario and demo controls').click();
  await page.getByRole('button', { name: /Main disruption/ }).click();
  await page.getByRole('button', { name: '30×', exact: true }).click();
  await page.keyboard.press('Escape');

  // Overview: line suspended, stations at risk, stranded estimate with "~".
  await expect(page.getByText(/DISRUPTION/).first()).toBeVisible({ timeout: 60_000 });
  await expect(page.getByText(/suspended/).first()).toBeVisible();
  await expect(page.getByText(/^~[\d,]+$/).first()).toBeVisible();

  // Decision: DEPLOY with reasons, then the plan (speed holds at 1× while it waits).
  const approve = page.getByRole('button', { name: /^Approve plan \(\d+ buses\)/ });
  await expect(approve).toBeVisible({ timeout: 90_000 });
  await expect(page.getByText(/1× hold/)).toBeVisible();
  await expect(page.getByText(/Route 201 is 95% full: protected/).first()).toBeVisible();
  await expect(ghostCorridors(page).first()).toBeVisible();

  // Approval: one click, toast confirms, corridors turn from dashed to solid.
  await approve.click();
  await expect(page.getByText(/^Plan PLN-\d+(\.R\d+)? approved$/)).toBeVisible();
  await expect(ghostCorridors(page)).toHaveCount(0);

  // Live: shuttles start moving people.
  await expect(page.getByText(/Cumulative shuttle boardings/)).toBeVisible({ timeout: 60_000 });

  // Rebalance: accept the suggestion when it arrives.
  const accept = page.getByRole('button', { name: /^Accept \(move \d+ bus(es)?\)$/ });
  await expect(accept).toBeVisible({ timeout: 180_000 });
  await accept.click();
  await expect(page.getByText(/buses rebalanced$/).first()).toBeVisible();

  // Recovery: metro restored switches to recovery, then the summary arrives.
  await page.getByRole('button', { name: /Simulate metro restored/ }).click();
  await expect(page.getByText('RECOVERY', { exact: false }).first()).toBeVisible();
  const stats = page.getByTestId('summary-stats');
  await expect(stats).toBeVisible({ timeout: 180_000 });

  // The value is the element right after its label.
  const stat = (label: string) =>
    stats.getByText(label, { exact: true }).locator('xpath=following-sibling::div[1]');
  await expect(stat('Busy routes affected')).toHaveText('0');
  await expect(stat('People moved')).toHaveText(/^~[\d,]+$/);
  await expect(stat('Avg wait (est.)')).toHaveText(/^\d+ min$/);
  await expect(stat('Time to approved plan')).toHaveText(/^\d+ min$/);
  await expect(stat('Rebalances')).not.toHaveText('0');

  // Summary chart (lazy-loaded Recharts) renders.
  await expect(page.locator('.recharts-area-area').first()).toBeVisible();

  expect(errors).toEqual([]);
});

test('disconnection shows a banner and recovers', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Live', exact: true }).click();
  await page.getByLabel('Open scenario and demo controls').click();
  await page.getByRole('button', { name: /disconnect/i }).click();
  await page.keyboard.press('Escape');
  await expect(page.getByText(/showing last known state/)).toBeVisible();
  await page.getByRole('button', { name: 'Reconnect' }).click();
  await expect(page.getByText(/showing last known state/)).toHaveCount(0);
  await expect(page.getByText('Live', { exact: true })).toBeVisible();
});
