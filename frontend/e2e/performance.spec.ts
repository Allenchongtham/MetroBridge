import { expect, test } from '@playwright/test';

/**
 * Brief 13: smooth with >= 100 buses at 1 update/s. `?loadtest=120` adds 120 synthetic buses
 * (mock data only) on top of the scenario's 24, each sending telemetry every second.
 */
test('stays responsive with 140+ buses updating every second', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.goto('/?loadtest=120');
  await page.getByRole('button', { name: 'Live + rebalance', exact: true }).click();

  await expect
    .poll(() => page.locator('.leaflet-marker-pane .bus-marker').count(), { timeout: 15_000 })
    .toBeGreaterThanOrEqual(140);

  // Main-thread time over 10 s of streaming.
  const busyMs = await page.evaluate(async () => {
    let busy = 0;
    const obs = new PerformanceObserver((list) => {
      for (const e of list.getEntries()) busy += e.duration;
    });
    obs.observe({ type: 'longtask', buffered: false });
    await new Promise((r) => setTimeout(r, 10_000));
    obs.disconnect();
    return busy;
  });
  console.log(`long-task time over 10 s with 140+ buses: ${Math.round(busyMs)} ms`);
  expect(busyMs).toBeLessThan(3000);

  // The UI still answers quickly: find a load-test bus and open it.
  await page.keyboard.press('3');
  await page.getByLabel('Search buses').fill('KA-99-LT-0042');
  const started = Date.now();
  await page.getByRole('row', { name: /KA-99-LT-0042/ }).click();
  await expect(page.getByRole('heading', { name: 'KA-99-LT-0042' })).toBeVisible({ timeout: 2000 });
  console.log(`bus detail opened in ${Date.now() - started} ms`);

  expect(errors).toEqual([]);
});
