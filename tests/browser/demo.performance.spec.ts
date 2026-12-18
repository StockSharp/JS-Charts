import { expect, test } from '@playwright/test';

test('showcase exposes examples, freehand and marker without searching the picker', async ({ page }) => {
    await page.goto('/demo/terminal.html?example=channel');
    await expect(page.locator('[data-example="channel"]')).toHaveAttribute('aria-pressed', 'true');
    await page.click('[data-example="harmonic"]');
    await expect(page.locator('[data-example="harmonic"]')).toHaveAttribute('aria-pressed', 'true');
    await page.click('#quickPen');
    await expect(page.locator('#drawTool')).toHaveValue('freehand');
    await page.click('#quickMarker');
    await expect(page.locator('#drawTool')).toHaveValue('highlighter');
    await page.keyboard.press('Escape');
    await expect(page.locator('#drawTool')).toHaveValue('');
    await page.goto('/demo/terminal.html?tool=freehand');
    await expect(page.locator('#quickPen')).toHaveAttribute('aria-pressed', 'true');
    expect(await page.evaluate(() => (window as any).demoDrawings.drawings())).toEqual([]);
    await page.click('[data-range="30"]');
    await expect(page.locator('[data-range="30"]')).toHaveAttribute('aria-pressed', 'true');
});

test('benchmark reports real frames and keeps unavailable renderers out of other rows', async ({ page }) => {
    test.setTimeout(60_000);
    await page.addInitScript(() => Object.defineProperty(navigator, 'gpu', { value: undefined }));
    await page.goto('/demo/performance.html?case=pan&renderer=canvas&visible=200');
    await expect(page.locator('#caseName')).toHaveText('100,000 candles');
    await expect(page.locator('#visibleCount')).toHaveValue('200');
    await expect(page.locator('#compareAll')).toBeEnabled({ timeout: 20000 });
    await expect(page.locator('#runState')).toContainText('Test complete');
    await expect(page.locator('#drawInfo')).toContainText('5 series');
    await page.click('#compareAll');
    await expect(page.locator('#runState')).toContainText('renderers measured', { timeout: 25000 });
    const data = await page.locator('#result-canvas td').allTextContents();
    expect(Number(data[0])).toBeGreaterThan(0);
    expect(Number.parseFloat(data[2])).toBeGreaterThanOrEqual(Number.parseFloat(data[1]));
    expect(Number(data[3])).toBeGreaterThan(0);
    await expect(page.locator('#result-webgpu')).toContainText('Unavailable');
    await expect(page.locator('#rendererStatus')).toHaveText('Canvas');
    await page.selectOption('#visibleCount', '500');
    await page.click('#runTest');
    await expect(page.locator('#runState')).toContainText('Stopped');
    await expect(page.locator('#result-canvas td').first()).toHaveText('-');
});

test('mobile benchmark can switch between live updates and a million-point line', async ({ page }) => {
    test.setTimeout(60_000);
    await page.setViewportSize({ width: 390, height: 800 });
    await page.goto('/demo/performance.html?case=stream&renderer=canvas');
    await expect(page.locator('#runState')).toContainText('Updating the last candle', { timeout: 15000 });
    await page.click('[data-case="line"]');
    await expect(page.locator('#caseName')).toHaveText('1,000,000 points');
    await expect(page.locator('#visibleCount')).toHaveValue('10000');
    await expect(page.locator('#runState')).toContainText('Test complete', { timeout: 30000 });
    await expect(page.locator('#drawInfo')).toContainText('1 series');
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
});
