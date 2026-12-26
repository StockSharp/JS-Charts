import { expect, test, type Page } from '@playwright/test';

const annotations = (page: Page) => page.evaluate(() => (window as any).demoDrawings.drawings());

async function sketch(page: Page, selector: string) {
    await page.click('#quickPen');
    const canvas = page.locator(selector + ' canvas[data-sschart-layer="overlay"]').first();
    const b = (await canvas.boundingBox())!;
    await page.mouse.move(b.x + b.width * .2, b.y + b.height * .25);
    await page.mouse.down();
    await page.mouse.move(b.x + b.width * .6, b.y + b.height * .65, { steps: 10 });
    await page.mouse.up();
    const [stroke] = await annotations(page);
    expect(stroke.type).toBe('freehand');
    expect(stroke.points.length).toBeGreaterThan(2);
    return stroke;
}

test('all price styles support drawing and changing a sample preserves pen strokes', async ({ page }) => {
    await page.goto('/demo/terminal.html?indicators=classic');
    for (const type of ['bar', 'line', 'area', 'heikin', 'renko', 'pf', 'candle']) {
        await page.selectOption('#priceType', type);
        const stroke = await sketch(page, '#chartContainer');
        await page.click('[data-example="waves"]');
        expect(await annotations(page)).toHaveLength(3);
        await page.click('[data-example="channel"]');
        expect(await annotations(page)).toEqual([stroke, expect.objectContaining({ type: 'parallel-channel' })]);
        await page.click('#drawUndo');
        expect(await annotations(page)).toHaveLength(3);
        await page.click('#drawClear');
    }
});

test('switching order-flow examples preserves time and price and updates the sidebar', async ({ page }) => {
    await page.goto('/demo/orderflow.html?mode=footprint');
    const stroke = await sketch(page, '#chart');
    for (const mode of ['profile', 'tpo', 'footprint']) {
        const link = page.locator('.chart-links a[href*="mode=' + mode + '"]');
        await link.click();
        await expect(link).toHaveAttribute('aria-current', 'page');
        expect(await annotations(page)).toEqual([stroke]);
    }
    await page.click('#addIndicatorBtn');
    await expect(page.locator('[data-close-modal]').first()).toBeVisible();
});

test('history and order editing share the same drawing controls', async ({ page }) => {
    await page.goto('/demo/backfill.html');
    const stroke = await sketch(page, '#chart');
    await page.click('#olderBtn');
    await expect(page.locator('#status')).toContainText('550');
    expect(await annotations(page)).toEqual([stroke]);
    await page.click('.chart-links a[href*="trading.html"]');
    await expect(page.locator('.chart-links a[aria-current]')).toHaveText('Order editing');
    await sketch(page, '#chart');
    await page.click('#drawUndo');
    expect(await annotations(page)).toEqual([]);
});

test('chart examples load editable studies without drawing presets', async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', err => errors.push(err.message));
    await page.goto('/demo/terminal.html?drawings');
    for (const [layout, count, subpanes] of [['overlay', 6, 0], ['panes', 7, 3], ['classic', 2, 1]] as const) {
        await page.locator('.chart-links a[href="?indicators=' + layout + '"]').click();
        await expect(page.locator('.chart-sub-pane')).toHaveCount(subpanes);
        await expect(page.locator('.chart-links a[aria-current]')).toHaveAttribute('href', '?indicators=' + layout);
        expect(await page.evaluate(() => (window as any).demoDrawings.drawings())).toEqual([]);
        if (layout === 'panes') {
            await expect(page.locator('.chart-sub-pane')).toContainText(['Money Flow Index', 'MACD Histogram', 'Stochastic']);
            await expect(page.locator('#drawTools')).toBeVisible();
        }
        await page.click('#addIndicatorBtn');
        await expect(page.locator('.active-indicator-item')).toHaveCount(count);
        await page.click('[data-close-modal]');
        await page.click('#realtimeBtn');
        await expect(page.locator('#realtimeBtn')).toHaveAttribute('aria-pressed', 'true');
        await page.waitForTimeout(425);
        await page.click('#realtimeBtn');
    }
    expect(errors).toEqual([]);
});

test('fullscreen keeps zoom and indicators, and All fits history separately', async ({ page }) => {
    await page.goto('/demo/terminal.html?indicators=panes');
    const chart = page.locator('#chartContainer');
    const before = (await chart.boundingBox())!;
    const expand = page.locator('#fullscreenBtn');
    await page.click('[data-range="30"]');
    await expand.click();
    await expect.poll(() => page.evaluate(() => document.fullscreenElement === document.body)).toBe(true);
    await expect(expand).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('#drawTools')).toBeHidden();
    await expect(page.locator('.work-head')).toBeHidden();
    await expect.poll(async () => (await chart.boundingBox())!.width).toBeGreaterThan(before.width);
    await expect(page.locator('[data-range="30"]')).toHaveAttribute('aria-pressed', 'true');
    await page.click('#addIndicatorBtn');
    await expect(page.locator('.active-indicator-item')).toHaveCount(7);
    await page.click('[data-close-modal]');
    await expand.click();
    await expect(page.locator('#drawTools')).toBeVisible();
    await page.click('#fitBtn');
    await expect(page.locator('#fitBtn')).toHaveAttribute('aria-pressed', 'true');
    await expand.click();
    await expect(expand).toHaveAttribute('aria-pressed', 'true');
    await page.evaluate(() => document.exitFullscreen());
    await expect(expand).toHaveAttribute('aria-pressed', 'false');
    await expect(page.locator('.chart-sub-pane')).toHaveCount(3);
});

test('compact menu and in-page fullscreen work on a narrow device without fullscreen support', async ({ page }) => {
    await page.addInitScript(() => Object.defineProperty(document, 'fullscreenEnabled', { value: false }));
    await page.emulateMedia({ colorScheme: 'light' });
    await page.setViewportSize({ width: 390, height: 805 });
    await page.goto('/demo/terminal.html?drawings');
    await page.click('#fullscreenBtn');
    await expect(page.locator('#chartExample')).toBeHidden();
    await page.keyboard.press('Escape');
    await expect(page.locator('#chartExample')).toBeVisible();
    await page.selectOption('#chartExample', { label: 'Volume profile' });
    await expect(page.locator('[data-mode=profile]')).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('#chart canvas').first()).toBeVisible();
    await page.click('[data-mode=tpo]');
    await expect(page).toHaveURL(/mode=tpo/);
    await page.reload();
    await expect(page.locator('[data-mode=tpo]')).toHaveAttribute('aria-pressed', 'true');
    await page.click('[data-mode=footprint]');
    await expect(page).toHaveURL(/mode=footprint/);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
    await expect(page.locator('html')).toHaveAttribute('data-bs-theme', 'light');
    await page.click('#themeBtn');
    await expect(page.locator('html')).toHaveAttribute('data-bs-theme', 'dark');
    await page.click('.brand-link');
    await expect(page.locator('#chartExample')).toBeVisible();
    await expect(page.locator('html')).toHaveAttribute('data-bs-theme', 'dark');
});
