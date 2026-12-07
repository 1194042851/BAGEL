/**
 * Multi-topic time-series plots, exercised in a real browser.
 *
 * Alignment and field reading have unit tests. What is only provable here is
 * the wiring: the picker lists the bag's topics and fields, an added series
 * becomes a chip and a column in the chart's data summary, a cross-topic
 * expression evaluates, and removing the series takes it away again.
 */

import { test, expect, type Page, type ConsoleMessage } from '@playwright/test';
import { writeSyntheticMcap } from '../fixtures/synth';

function watchForErrors(page: Page): string[] {
  const problems: string[] = [];
  page.on('pageerror', (e) => problems.push(`pageerror: ${e.message}`));
  page.on('console', (m: ConsoleMessage) => {
    if (m.type() === 'error' && !/favicon|source ?map|GL Driver/i.test(m.text())) {
      problems.push(`console.error: ${m.text()}`);
    }
  });
  return problems;
}

/** /fast at 10 Hz ramping 0..9, /slow at 1 Hz holding 100..109. Different rates, offset stamps. */
async function twoRateBag(): Promise<Buffer> {
  const fast = Array.from({ length: 100 }, (_, i) => ({
    logTime: 1_000_000_000n + BigInt(i) * 100_000_000n,
    value: { data: i / 10 },
  }));
  const slow = Array.from({ length: 10 }, (_, i) => ({
    logTime: 1_050_000_000n + BigInt(i) * 1_000_000_000n,
    value: { data: 100 + i },
  }));
  return Buffer.from(
    await writeSyntheticMcap([
      { topic: '/fast', type: 'std_msgs/msg/Float64', messages: fast },
      { topic: '/slow', type: 'std_msgs/msg/Float64', messages: slow },
    ]),
  );
}

const zeros = (n: number) => new Array(n).fill(0);

/** A 10-sample IMU: enough numeric fields to prove a new plot hides them all. */
async function imuBag(): Promise<Buffer> {
  const messages = Array.from({ length: 10 }, (_, i) => {
    const yaw = (i / 9) * (Math.PI / 2);
    return {
      logTime: 1_000_000_000n + BigInt(i) * 100_000_000n,
      value: {
        header: { stamp: { sec: 1, nanosec: i * 100_000_000 }, frame_id: 'imu' },
        orientation: { x: 0, y: 0, z: Math.sin(yaw / 2), w: Math.cos(yaw / 2) },
        orientation_covariance: zeros(9),
        angular_velocity: { x: 0, y: 0, z: 0 },
        angular_velocity_covariance: zeros(9),
        linear_acceleration: { x: 0, y: 0, z: 9.81 },
        linear_acceleration_covariance: zeros(9),
      },
    };
  });
  return Buffer.from(await writeSyntheticMcap([{ topic: '/imu', type: 'sensor_msgs/msg/Imu', messages }]));
}

test('add a series from another topic, use it in an expression, then remove it', async ({ page }) => {
  const problems = watchForErrors(page);
  await page.goto('/');
  await page
    .locator('[data-testid="file-input"]')
    .setInputFiles({ name: 'rates.mcap', mimeType: 'application/octet-stream', buffer: await twoRateBag() });

  const row = page.locator('.topic-row', { hasText: '/fast' }).first();
  await expect(row).toBeVisible({ timeout: 60_000 });
  await row.hover();
  await row.getByRole('button', { name: '打开时间序列曲线' }).click();
  await expect(page.getByRole('button', { name: 'data', exact: true })).toBeVisible({ timeout: 30_000 });

  await page.getByRole('button', { name: '+ 曲线' }).click();
  await page.getByLabel('话题', { exact: true }).fill('/slow');
  await expect(page.getByLabel('字段', { exact: true })).toHaveValue('data', { timeout: 15_000 });
  // The default name is derived from the topic, so it cannot collide with the primary `data`.
  await expect(page.getByLabel('表达式名称')).toHaveValue('slow_data');
  await page.getByRole('button', { name: '添加', exact: true }).click();

  await expect(page.getByRole('button', { name: 'slow_data', exact: true })).toBeVisible();
  // The chart's accessible summary lists a row for the new series with real numbers.
  const summary = page.locator('table.sr-only tr', { hasText: 'slow_data' });
  await expect(summary).toContainText('100');
  await expect(summary).toContainText('109');

  // A cross-topic expression: fast minus the held slow value.
  await page.getByRole('button', { name: /f\(x\)/ }).click();
  await page.getByPlaceholder(/sqrt/).fill('slow_data - data');
  await page.getByRole('button', { name: '添加', exact: true }).click();
  const exprRow = page.locator('table.sr-only tr', { hasText: 'slow_data - data' });
  await expect(exprRow).toBeVisible();
  // slow steps 100..109 once a second while fast ramps 0..9.9, so with slow held between its
  // samples, slow - fast peaks at exactly 100 (the row where slow just published and fast is
  // still on its previous sample) and never drops below ~99.
  const cells = await exprRow.locator('td').allInnerTexts();
  expect(Number(cells[2])).toBeCloseTo(100, 5);
  expect(Number(cells[1])).toBeGreaterThan(98.9);
  expect(Number(cells[1])).toBeLessThan(100);

  await page.getByRole('button', { name: 'Remove series slow_data' }).click();
  await expect(page.getByRole('button', { name: 'slow_data', exact: true })).toHaveCount(0);

  expect(problems).toEqual([]);
});

test('Escape closes the picker without closing the panel', async ({ page }) => {
  await page.goto('/');
  await page
    .locator('[data-testid="file-input"]')
    .setInputFiles({ name: 'rates.mcap', mimeType: 'application/octet-stream', buffer: await twoRateBag() });
  const row = page.locator('.topic-row', { hasText: '/fast' }).first();
  await expect(row).toBeVisible({ timeout: 60_000 });
  await row.hover();
  await row.getByRole('button', { name: '打开时间序列曲线' }).click();
  await page.getByRole('button', { name: '+ 曲线' }).click();
  await page.getByLabel('话题', { exact: true }).press('Escape');
  await expect(page.getByLabel('话题', { exact: true })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'data', exact: true })).toBeVisible();
});

test('sidebar field rows: expand, drag a field onto the plot, and use the + picker', async ({ page }) => {
  const problems = watchForErrors(page);
  await page.goto('/');
  await page
    .locator('[data-testid="file-input"]')
    .setInputFiles({ name: 'rates.mcap', mimeType: 'application/octet-stream', buffer: await twoRateBag() });

  const fastRow = page.locator('.topic-row', { hasText: '/fast' }).first();
  await expect(fastRow).toBeVisible({ timeout: 60_000 });

  // Open the plot from /fast first so there is a drop target.
  await fastRow.hover();
  await fastRow.getByRole('button', { name: '打开时间序列曲线' }).click();
  await expect(page.getByRole('button', { name: 'data', exact: true })).toBeVisible({ timeout: 30_000 });
  const target = page.locator('[data-testid="plot-drop-target"]');

  // Expand /slow's fields.
  const slowRow = page.locator('.topic-row', { hasText: '/slow' }).first();
  await slowRow.hover();
  await slowRow.getByRole('button', { name: '展开 /slow 字段' }).click();
  const slowField = page.locator('#topic-list [aria-label="字段 data"]');
  await expect(slowField).toBeVisible({ timeout: 15_000 });
  await slowField.scrollIntoViewIfNeeded();

  // Drag the field row onto the plot panel body.
  await slowField.dragTo(target);
  await expect(page.getByRole('button', { name: 'slow_data', exact: true })).toBeVisible({ timeout: 15_000 });

  // The "+" picker on the same field adds a second copy (alias de-duplicated).
  // Fields stay expanded after the drag, so no second expand click.
  await slowField.getByRole('button', { name: '把 data 添加到曲线' }).click();
  await page.getByRole('menuitem', { name: '/fast' }).click();
  await expect(page.getByRole('button', { name: 'slow_data_2', exact: true })).toBeVisible({ timeout: 15_000 });

  expect(problems).toEqual([]);
});

test('new plot from + picker starts blank: only the added field is visible', async ({ page }) => {
  const problems = watchForErrors(page);
  await page.goto('/');
  await page
    .locator('[data-testid="file-input"]')
    .setInputFiles({ name: 'imu.mcap', mimeType: 'application/octet-stream', buffer: await imuBag() });

  const row = page.locator('.topic-row', { hasText: '/imu' }).first();
  await expect(row).toBeVisible({ timeout: 60_000 });
  await row.hover();
  await row.getByRole('button', { name: '展开 /imu 字段' }).click();
  const field = page.locator('#topic-list [aria-label="字段 linear_acceleration.z"]');
  await expect(field).toBeVisible({ timeout: 15_000 });
  await field.hover();
  await field.getByRole('button', { name: '把 linear_acceleration.z 添加到曲线' }).click();

  // Create a fresh plot and add this one field. The anchor topic's other fields
  // must stay hidden, otherwise the new plot is a wall of curves to untick.
  await page.getByRole('menuitem', { name: '+ 新建曲线面板' }).click();
  // The chip row always renders a toggle for every field; what must differ is
  // the chart. The sr-only summary table lists only the *visible* series, so it
  // proves the new plot starts with the one added field and no others.
  const newPanel = page.locator('[data-testid="plot-drop-target"]').last();
  await expect(newPanel.locator('table.sr-only tr', { hasText: 'imu_z' })).toBeVisible({ timeout: 15_000 });
  // The primary topic has ~37 numeric fields; none of them may be plotted here.
  await expect(newPanel.locator('table.sr-only tr')).toHaveCount(2); // header + imu_z

  expect(problems).toEqual([]);
});
