import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';

/** WCAG 2.1 AA checks (axe-core) on each main state, in both themes. Map tiles are excluded. */
async function audit(page: Page) {
  const results = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
    .exclude('.leaflet-tile-pane')
    .analyze();
  return results.violations.map((v) => ({
    id: v.id,
    impact: v.impact,
    help: v.help,
    nodes: v.nodes.slice(0, 4).map((n) => n.target.join(' ')),
  }));
}

const STATES: { name: string; open: (page: Page) => Promise<void> }[] = [
  { name: 'idle', open: async (p) => p.getByRole('button', { name: 'Idle', exact: true }).click() },
  {
    name: 'plan review',
    open: async (p) => p.getByRole('button', { name: 'Plan review', exact: true }).click(),
  },
  {
    name: 'live',
    open: async (p) => p.getByRole('button', { name: 'Live + rebalance', exact: true }).click(),
  },
  {
    name: 'summary',
    open: async (p) => p.getByRole('button', { name: 'Summary', exact: true }).click(),
  },
];

for (const theme of ['dark', 'light'] as const) {
  for (const state of STATES) {
    test(`no WCAG AA violations: ${state.name} (${theme})`, async ({ page }) => {
      await page.goto('/');
      await page.emulateMedia({ reducedMotion: 'reduce' });
      if (theme === 'light') await page.getByLabel('Toggle dark or light theme').click();
      await state.open(page);
      await page.waitForTimeout(2500);
      expect(await audit(page)).toEqual([]);
    });
  }
}

test('no WCAG AA violations in dialogs and drawers', async ({ page }) => {
  await page.goto('/');
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.getByRole('button', { name: 'Live + rebalance', exact: true }).click();
  await page.waitForTimeout(1500);
  for (const open of [
    () => page.getByLabel('Open passenger info preview').click(),
    () => page.getByLabel('Open scenario and demo controls').click(),
    () => page.getByTestId('stage-deployment_plan').click(),
  ]) {
    await open();
    await page.waitForTimeout(500);
    expect(await audit(page)).toEqual([]);
    await page.keyboard.press('Escape');
  }
});
