import { expect, test, type Page } from '@playwright/test';

const stored = (page: Page) => page.evaluate(() => (window as any).demoDrawings.drawings());
const frame = (page: Page) => page.evaluate(() => new Promise<void>(resolve =>
    requestAnimationFrame(() => requestAnimationFrame(() => resolve()))));

test('one continuous stroke makes one command, cancelling a drag leaves no mark', async ({ page }) => {
    await page.goto('/demo/terminal.html?drawings');
    await page.locator('#drawClear').click();
    const canvas = page.locator('#chartContainer canvas[data-sschart-layer="overlay"]');
    for (const type of ['freehand', 'highlighter']) {
        await page.selectOption('#drawTool', type);
        const { x, y } = (await canvas.boundingBox())!;
        await page.mouse.move(x + 150, y + 100);
        await page.mouse.down();
        await page.mouse.move(x + 290, y + 170, { steps: 24 });
        await page.mouse.move(x + 450, y + 110, { steps: 24 });
        expect(await stored(page)).toEqual([]);
        await page.mouse.up();
        const saved = await stored(page);
        expect(saved).toHaveLength(1);
        expect(saved[0].type).toBe(type);
        expect(saved[0].points.length).toBeGreaterThan(30);
        await page.locator('#drawUndo').click();
        expect(await stored(page)).toEqual([]);
        await page.locator('#drawRedo').click();
        expect(await stored(page)).toEqual(saved);
        await page.locator('#drawClear').click();
    }
    await page.selectOption('#drawTool', 'freehand');
    await canvas.dispatchEvent('pointerdown', { pointerId: 31, clientX: 120, clientY: 235, button: 0 });
    await canvas.dispatchEvent('pointermove', { pointerId: 31, clientX: 190, clientY: 245 });
    await canvas.dispatchEvent('pointercancel', { pointerId: 31 });
    await expect(page.locator('#drawTool')).toHaveValue('');
    expect(await stored(page)).toEqual([]);
});

test('switches presets as a single command and keeps the shared fifth wave visible', async ({ page }) => {
    await page.goto('/demo/terminal.html?drawings');
    await page.selectOption('#drawExample', 'waves');
    const [impulse, correction] = await stored(page);
    expect(impulse.points[5]).toEqual(correction.points[0]);
    expect(correction.options.originVisible).toBe(false);
    await page.selectOption('#drawExample', 'harmonic');
    const [pattern] = await stored(page);
    expect(pattern.type).toBe('harmonic-xabcd');
    expect(pattern.points).toHaveLength(5);
    await page.locator('#drawUndo').click();
    expect(await stored(page)).toEqual([impulse, correction]);
    await page.locator('#drawRedo').click();
    expect(await stored(page)).toEqual([pattern]);
});

test('places every technical drawing through the terminal picker, including variable-length paths', async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', e => errors.push(e.message));
    await page.goto('/demo/terminal.html?drawings');
    await page.locator('#drawClear').click();
    const tools = await page.evaluate(() => (window as any).SSChart.builtInTechnicalDrawingDefinitions.map(
        ({ type, points }: any) => ({ type, ...points })));
    expect(tools).toHaveLength(29);
    await expect(page.locator('#drawTool option')).toHaveCount(43);
    const canvas = page.locator('#chartContainer canvas[data-sschart-layer="overlay"]');
    for (const { type, min, max } of tools) {
        await page.selectOption('#drawTool', type);
        const box = (await canvas.boundingBox())!;
        const count = min === max ? min : min + 1;
        for (let i = 0; i < count; i++) {
            await page.mouse.click(box.x + 120 + 125 * i, box.y + (i % 2 === 0 ? 310 : 140) - 13 * i);
        }
        if (min !== max) await page.locator('#drawFinish').click();
        await expect(page.locator('#drawTool'), type).toHaveValue('');
        await frame(page);
        const drawings = await stored(page);
        expect(drawings, type).toHaveLength(1);
        expect(drawings[0].type).toBe(type);
        expect(drawings[0].points).toHaveLength(count);
        await page.locator('#drawClear').click();
    }
    expect(errors).toEqual([]);
});

test('edits an arc handle, undoes the gesture and restores it without an unfinished wave', async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', e => errors.push(e.message));
    await page.goto('/demo/terminal.html?drawings');
    await page.locator('#drawClear').click();
    await page.selectOption('#drawTool', 'arc');
    const box = (await page.locator('#chartContainer canvas[data-sschart-layer="overlay"]').boundingBox())!;
    for (const [x, y] of [[130, 130], [400, 130], [270, 55]]) await page.mouse.click(box.x + x, box.y + y);
    const before = await stored(page);
    await frame(page);
    await page.mouse.click(box.x + 270, box.y + 55);
    await expect(page.locator('#drawDelete')).toBeEnabled();
    await page.mouse.down();
    await page.mouse.move(box.x + 300, box.y + 93, { steps: 6 });
    await page.mouse.up();
    const after = await stored(page);
    expect(after[0].points.slice(0, 2)).toEqual(before[0].points.slice(0, 2));
    expect(after[0].points[2]).not.toEqual(before[0].points[2]);
    await page.locator('#drawUndo').click();
    expect(await stored(page)).toEqual(before);
    await page.locator('#drawRedo').click();
    expect(await stored(page)).toEqual(after);
    await page.selectOption('#drawTool', 'elliott-impulse');
    await page.mouse.click(box.x + 320, box.y + 130);
    await page.mouse.move(box.x + 480, box.y + 260);
    await expect(page.locator('#drawStatus')).toContainText('1/6');
    await page.locator('#drawCancel').click();
    await expect(page.locator('#drawTool')).toHaveValue('');
    const saved = await stored(page);
    expect(saved).toEqual(after);
    await page.reload();
    await page.evaluate(items => (window as any).demoDrawings.replaceAll(items), saved);
    await expect(page.locator('#drawStatus')).toContainText('1 drawing');
    await frame(page);
    await page.mouse.click(box.x + 300, box.y + 93);
    await expect(page.locator('#drawStatus')).toContainText('Three-point arc');
    await page.locator('#drawDelete').click();
    expect(await stored(page)).toEqual([]);
    expect(errors).toEqual([]);
});
