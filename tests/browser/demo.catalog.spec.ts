import { expect, test, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';

const fits = async (page: Page) => {
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    expect(overflow).toBeLessThanOrEqual(0);
};

test('gallery filters real previews and keeps the selected group on return', async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', e => errors.push(e.message));
    await page.goto('/demo/');
    const gallery = page.getByRole('region', { name: 'Chart examples' });
    const cards = gallery.getByRole('link');
    expect(await cards.count()).toBeGreaterThanOrEqual(9);
    const all = await cards.count();
    for (const card of await cards.all()) {
        await card.scrollIntoViewIfNeeded();
        await expect(card.locator('canvas').first()).toBeVisible();
    }
    await page.getByRole('button', { name: 'Order flow' }).click();
    await expect(cards).toHaveCount(3);
    await cards.filter({ hasText: 'Volume profile' }).click();
    await expect(page.locator('[data-mode=profile]')).toHaveAttribute('aria-pressed', 'true');
    await page.goBack();
    await expect(cards).toHaveCount(3);
    await page.getByRole('button', { name: 'All', exact: true }).click();
    await expect(cards).toHaveCount(all);
    await fits(page);
    expect(errors).toEqual([]);
});

test('theme carries through the gallery, plain terminal, order editing and comparison', async ({ page }) => {
    await page.addInitScript(() => {
        if (!localStorage.getItem('sschart.demo.theme')) localStorage.setItem('sschart.demo.theme', 'light');
    });
    await page.goto('/demo/');
    await expect(page.locator('html')).toHaveAttribute('data-bs-theme', 'light');
    await page.getByRole('link', { name: 'Candlesticks', exact: true }).click();
    await expect(page.locator('html')).toHaveAttribute('data-bs-theme', 'light');
    await page.click('#themeBtn');
    await page.click('.chart-links a[href*="trading.html"]');
    await expect(page.locator('html')).toHaveAttribute('data-bs-theme', 'dark');
    await page.getByRole('link', { name: 'Compare', exact: true }).click();
    await expect(page.locator('html')).toHaveAttribute('data-bs-theme', 'dark');
    await page.click('#themeBtn');
    await page.getByRole('link', { name: 'Examples', exact: true }).click();
    await expect(page.locator('html')).toHaveAttribute('data-bs-theme', 'light');
});

test('comparison and README list the same libraries and capabilities', async ({ page }) => {
    await page.goto('/demo/compare-lightweight-charts.html');
    const table = page.getByRole('table');
    const labels = await table.locator('thead th').allTextContents();
    expect(labels).toHaveLength(5);
    const readme = readFileSync('README.md', 'utf8').split('## Comparison')[1]?.split('\n## ')[0];
    for (const label of labels.slice(1)) expect(readme).toContain(label.trim());
    const rows = table.locator('tbody tr:visible');
    const count = await rows.count();
    expect(count).toBeGreaterThanOrEqual(7);
    const features = readme.split('\n').filter(line => line.startsWith('| ['));
    expect(features).toHaveLength(count);
    for (const [i, row] of (await rows.all()).entries()) {
        const label = (await row.locator('th').innerText()).trim();
        const href = await row.locator('a').getAttribute('href');
        expect(features[i]).toContain('[' + label + '](https://stocksharp.github.io/JS-Charts/demo/' + href!.slice(2) + ')');
        const values = features[i].split('|').slice(2, -1).map(value => value.trim());
        expect(await row.locator('td').allTextContents()).toEqual(values);
    }
    await page.getByLabel('Differences only').check();
    expect(await rows.count()).toBeLessThan(count);
    await expect(table.getByRole('link', { name: 'Volume profile' })).toBeVisible();
    await page.getByLabel('Differences only').uncheck();
    await expect(rows).toHaveCount(count);
    await expect(page.getByRole('link', { name: /Web Terminal/ })).toHaveAttribute('href', 'https://broker.stocksharp.com/trader/');
    await fits(page);
});

test('narrow screens compare one competitor at a time without horizontal scrolling', async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 760 });
    await page.goto('/demo/');
    await fits(page);
    await page.getByRole('link', { name: 'Compare', exact: true }).click();
    const columns = page.locator('thead th:visible');
    await expect(columns).toHaveCount(3);
    for (const label of ['KLineChart', 'Highcharts Stock', 'Lightweight Charts']) {
        await page.getByLabel('Compare with').selectOption({ label });
        await expect(columns.last()).toHaveText(label);
        await fits(page);
    }
    await page.setViewportSize({ width: 1200, height: 840 });
    await expect(columns).toHaveCount(5);
    await page.getByRole('link', { name: 'Footprint' }).click();
    await expect(page.locator('[data-mode=footprint]')).toHaveAttribute('aria-pressed', 'true');
});

test('drawing shortcuts share the full tool picker and keep the chart usable on mobile', async ({ page }) => {
    await page.emulateMedia({ colorScheme: 'light' });
    await page.goto('/demo/terminal.html?drawings');
    await expect(page.locator('html')).toHaveAttribute('data-bs-theme', 'light');
    const tools = page.getByRole('group', { name: 'Drawing tools' });
    const picker = tools.locator('#drawTool');
    const box = (await tools.boundingBox())!;
    expect(box.width).toBeLessThan(box.height);
    for (const name of ['trend-line', 'fibonacci-retracement', 'rectangle', 'measure']) {
        const button = tools.locator('[data-tool="' + name + '"]');
        await button.click();
        await expect(picker).toHaveValue(name);
        await expect(button).toHaveAttribute('aria-pressed', 'true');
        await page.keyboard.press('Escape');
        await expect(button).toHaveAttribute('aria-pressed', 'false');
    }
    await page.click('#drawBtn');
    await expect(page.locator('#drawTools')).toBeHidden();
    await page.setViewportSize({ width: 320, height: 640 });
    await expect(page.locator('#chartExample')).toBeVisible();
    await picker.selectOption('rectangle');
    await expect(page.locator('#drawCancel')).toBeVisible();
    for (const bar of ['.work-head', '.work-tools', '.instrument']) {
        expect(await page.locator(bar).evaluate(el => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(0);
    }
});

test('the simulated broker rejects one order and clears the rejection switch', async ({ page }) => {
    await page.goto('/demo/trading.html?orders');
    const reject = page.locator('#rejectBtn');
    const plot = page.locator('#chart canvas[data-sschart-layer="overlay"]').first();
    const orders = page.locator('#ordersList .row');
    const count = await orders.count();
    const place = () => plot.click({ position: { x: 90, y: 58 }, modifiers: ['Control'] });
    await reject.click();
    await expect(reject).toHaveAttribute('aria-pressed', 'true');
    await place();
    await expect(page.locator('#log .reject')).toHaveCount(1);
    await expect(orders).toHaveCount(count);
    await expect(reject).toHaveText('Reject next change');
    await expect(reject).toHaveAttribute('aria-pressed', 'false');
    await place();
    await expect(page.locator('#log .accept')).toHaveCount(1);
    await expect(orders).toHaveCount(count + 1);
    await page.setViewportSize({ width: 320, height: 680 });
    await expect(page.locator('#fullscreenBtn')).toBeInViewport();
    const header = (await page.locator('.demo-header').boundingBox())!;
    expect(header.height).toBeLessThan(60);
});
