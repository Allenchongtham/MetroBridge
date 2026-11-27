import { expect, test } from '@playwright/test';

/** Brief 13: layout at the two demo resolutions. Screenshots go to test-results/layout/. */
const VIEWPORTS = [
  { width: 1920, height: 1080 },
  { width: 1440, height: 900 },
];
const STATES = ['Idle', 'Plan review', 'Live + rebalance', 'Summary'];

for (const vp of VIEWPORTS) {
  test(`layout fits ${vp.width}×${vp.height}`, async ({ page }) => {
    await page.setViewportSize(vp);
    await page.goto('/');
    for (const state of STATES) {
      await page.getByRole('button', { name: state, exact: true }).click();
      await page.waitForTimeout(2500);

      // No page-level scrolling: the control room fills the screen exactly.
      const overflow = await page.evaluate(() => ({
        x: document.documentElement.scrollWidth - window.innerWidth,
        y: document.documentElement.scrollHeight - window.innerHeight,
      }));
      expect(overflow, `${state}: page overflow`).toEqual({ x: 0, y: 0 });

      // Every region is on screen and fully inside the viewport.
      for (const region of [
        page.getByRole('banner'),
        page.getByLabel('Key figures', { exact: true }),
        page.getByRole('complementary', { name: 'Stations' }),
        page.locator('.leaflet-container'),
        page.getByRole('complementary', { name: 'Context panel' }),
        page.getByRole('tablist', { name: 'Dock' }),
      ]) {
        const box = await region.boundingBox();
        expect(box, `${state}: region missing`).not.toBeNull();
        expect(box!.x).toBeGreaterThanOrEqual(0);
        expect(box!.y).toBeGreaterThanOrEqual(0);
        expect(box!.x + box!.width).toBeLessThanOrEqual(vp.width + 0.5);
        expect(box!.y + box!.height).toBeLessThanOrEqual(vp.height + 0.5);
      }
      await expect(page.getByText('SIMULATION', { exact: true })).toBeVisible();
      await page.screenshot({
        path: `test-results/layout/${vp.width}x${vp.height}-${state.replace(/\W+/g, '-').toLowerCase()}.png`,
      });
    }
  });
}
