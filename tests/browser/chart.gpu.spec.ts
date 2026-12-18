import { expect, test, type Page } from '@playwright/test';

const fixture = '/tests/browser/fixtures/chart.html';
type Mode = 'webgpu' | 'webgl2';

async function open(page: Page, mode: Mode) {
    await page.goto(fixture);
    const available = await page.evaluate(async (mode) => {
        if (mode === 'webgpu') return !!(await navigator.gpu?.requestAdapter());
        return !!document.createElement('canvas').getContext('webgl2');
    }, mode);
    test.skip(!available, mode + ' unavailable on this browser');
}

for (const mode of ['webgpu', 'webgl2'] as const) {
    test(mode + ' renders all eight built-ins into screenshots at Canvas coordinates', async ({ page }) => {
        await open(page, mode);
        const result = await page.evaluate(async (mode) => {
            const S = (window as any).SSChart;
            const frame = () => new Promise<void>(r => requestAnimationFrame(() => requestAnimationFrame(() => r())));
            const options = { width: 440, height: 240, autoSize: false, layout: { background: { color: '#000' } } };
            const canvas = S.createChart(document.createElement('div'), options);
            const chart = S.createChart(document.getElementById('chart'), { ...options, renderer: mode });
            while (chart.rendererInfo().initializing) await frame();
            const cases = [];
            const data = [12, 16, 10, 14, 11, 17, 9, 15, 13, 18].map((v, i) => ({
                time: 1600000000 + 60 * i, open: v + (i % 2 ? 2 : -2), close: v, high: v + 3, low: v - 3,
                value: v, upper: v + 2, lower: v - 2,
            }));
            const ink = '#ff00ff';
            const style = {
                color: ink, lineColor: ink, upColor: ink, downColor: ink, fillColor: ink,
                upperColor: ink, lowerColor: ink, topColor: '#f0ff', bottomColor: 'rgba(255,0,255,0.2)',
                pointMarkersVisible: true, lineWidth: 3, lastValueVisible: false, boxSize: 1,
            };
            const pixels = (ch: any) => {
                const pic = ch.takeScreenshot();
                return pic.getContext('2d').getImageData(0, 0, pic.width, pic.height).data;
            };
            const strength = (p: Uint8ClampedArray, i: number) => Math.max(0, Math.min(p[i], p[i + 2]) - p[i + 1]);
            for (const type of ['Candlestick', 'Bar', 'Line', 'Histogram', 'Area', 'Band', 'Renko', 'PointFigure']) {
                const series = [canvas, chart].map(ch => {
                    const s = ch.addSeries(S[type + 'Series'], style);
                    s.setData(data);
                    ch.timeScale().fitContent();
                    return s;
                });
                await frame();
                const a = pixels(canvas), b = pixels(chart);
                let ink = 0, error = 0;
                for (let i = 0; i < a.length; i += 4) {
                    const left = strength(a, i), right = strength(b, i);
                    ink += left;
                    error += Math.abs(left - right);
                }
                cases.push({ type, ink, difference: error / ink, ...chart.rendererInfo() });
                canvas.removeSeries(series[0]);
                chart.removeSeries(series[1]);
            }
            chart.remove();
            canvas.remove();
            return cases;
        }, mode);
        for (const row of result) {
            expect(row, JSON.stringify(row)).toMatchObject({ active: mode, gpuSeries: 1, canvasSeries: 0, drawCalls: 1 });
            expect(row.ink, row.type).toBeGreaterThan(255 * 100);
            // Antialiasing differs between Canvas paths and the two GPU rasterizers.
            expect(row.difference, JSON.stringify(row)).toBeLessThan(0.25);
        }
    });

    test(mode + ' keeps mixed paint order, clipping, live data and resizing', async ({ page }) => {
        await open(page, mode);
        const result = await page.evaluate(async mode => {
            const S = (window as any).SSChart;
            const chart = S.createChart(document.getElementById('chart'), { renderer: mode, width: 480, height: 320 });
            const frame = () => new Promise<void>(r => requestAnimationFrame(() => requestAnimationFrame(() => r())));
            const notices: any[] = [];
            const off = chart.subscribeRendererChange((info: any) => notices.push(info));
            const data = [2, 4, 2, 4, 3].map((value, time) => ({ value, time: time + 1 }));
            const add = (pane: any, def: any, options: object) => {
                const s = pane.addSeries(def, { ...options, lastValueVisible: false });
                s.setData(data);
                return s;
            };
            add(chart, S.HistogramSeries, { color: '#ff0000' });
            add(chart, { type: 'Cover', defaultOptions: {}, renderer: {
                draw({ target, pane }: any) {
                    target.fillStyle = '#0000ff';
                    target.fillRect(pane.left, pane.top, pane.width, pane.height);
                },
            } }, {});
            const line = add(chart, S.LineSeries, { color: '#0f0', lineWidth: 6 });
            const pane = chart.addPane();
            add(pane, S.HistogramSeries, { color: '#f0f' });
            add(pane, S.LineSeries, { color: '#ff0', lineStyle: 2 });
            add(pane, S.LineSeries, { color: 'white' });
            chart.timeScale().fitContent();
            while (chart.rendererInfo().initializing) await frame();
            await frame();
            const measure = () => {
                const pic = chart.takeScreenshot();
                const { width, height } = pic;
                const p = pic.getContext('2d').getImageData(0, 0, width, height).data;
                let red = 0, blue = 0, green = 0, magenta = 0, lastGreen = 0, firstMagenta = height;
                for (let i = 0; i < p.length; i += 4) {
                    const [r, g, b] = [p[i], p[i + 1], p[i + 2]];
                    if (r > 240 && g < 16 && b < 16) red++;
                    if (b > 240 && g < 16 && r < 16) blue++;
                    if (g > 240 && b < 16 && r < 16) { green++; lastGreen = Math.floor(i / 4 / width); }
                    if (g < 16 && b > 240 && r > 240) { magenta++; firstMagenta = Math.min(firstMagenta, Math.floor(i / 4 / width)); }
                }
                return { width, height, red, blue, green, magenta, lastGreen, firstMagenta, ...chart.rendererInfo() };
            };
            const before = measure();
            chart.resize(555, 390);
            line.update({ time: 6, value: 5 });
            chart.timeScale().fitContent();
            await frame();
            const after = measure();
            off();
            chart.applyOptions({ renderer: 'canvas' });
            await frame();
            const switched = measure();
            chart.remove();
            return { before, after, switched, lastNotice: notices.at(-1), dpr: devicePixelRatio };
        }, mode);
        expect(result.lastNotice?.active).toBe(mode);
        expect(result.after.width).toBe(555 * result.dpr);
        expect(result.after.height).toBe(390 * result.dpr);
        for (const snap of [result.before, result.after]) {
            expect(snap).toMatchObject({ active: mode, gpuSeries: 3, canvasSeries: 3, drawCalls: 3, red: 0 });
            expect(snap.blue).toBeGreaterThan(500);
            expect(snap.green).toBeGreaterThan(300);
            expect(snap.magenta).toBeGreaterThan(500);
            expect(snap.lastGreen).toBeLessThan(snap.firstMagenta);
        }
        expect(result.switched).toMatchObject({ active: 'canvas', gpuSeries: 0, canvasSeries: 6, drawCalls: 0 });
    });

    test(mode + ' recovers from device loss and releases the chart', async ({ page }) => {
        await open(page, mode);
        await page.evaluate(async mode => {
            const S = (window as any).SSChart;
            const original = HTMLCanvasElement.prototype.getContext;
            let lost: () => void;
            HTMLCanvasElement.prototype.getContext = function (...args: any[]) {
                const ctx: any = original.apply(this, args as any);
                if (args[0] === 'webgpu') lost = () => ctx.getConfiguration().device.destroy();
                if (args[0] === 'webgl2') lost = () => ctx.getExtension('WEBGL_lose_context').loseContext();
                return ctx;
            } as typeof original;
            const ch = (window as any).gpuChart = S.createChart(document.getElementById('chart'), { renderer: mode });
            ch.addSeries(S.LineSeries, { color: '#f00', lineWidth: 4 })
                .setData([{ time: 1, value: 1 }, { time: 2, value: 2 }]);
            ch.timeScale().fitContent();
            (window as any).lose = () => lost();
        }, mode);
        await page.waitForFunction(() => (window as any).gpuChart.rendererInfo().drawCalls === 1);
        await page.evaluate(() => (window as any).lose());
        await page.waitForFunction(() => {
            const info = (window as any).gpuChart.rendererInfo();
            return info.active === 'canvas' && !!info.reason && info.canvasSeries === 1;
        });
        await page.evaluate(() => (window as any).gpuChart.remove());
        await expect(page.locator('#chart canvas')).toHaveCount(0);
    });
}

test('auto falls back in order and explicit modes preserve the Canvas chart', async ({ page }) => {
    await page.goto(fixture);
    const result = await page.evaluate(async () => {
        const S = (window as any).SSChart;
        const frame = () => new Promise<void>(r => requestAnimationFrame(() => requestAnimationFrame(() => r())));
        Object.defineProperty(navigator, 'gpu', { value: undefined });
        const gl = !!document.createElement('canvas').getContext('webgl2');
        const chart = S.createChart(document.getElementById('chart'), { renderer: 'auto' });
        chart.addSeries(S.HistogramSeries).setData([{ time: 1, value: 2 }, { time: 2, value: 4 }]);
        await frame();
        const auto = chart.rendererInfo();
        chart.applyOptions({ renderer: 'webgpu' });
        await frame();
        const explicit = chart.rendererInfo();
        const original = HTMLCanvasElement.prototype.getContext;
        HTMLCanvasElement.prototype.getContext = function (...args: any[]) {
            return args[0] === 'webgl2' ? null : original.apply(this, args as any);
        } as typeof original;
        chart.applyOptions({ renderer: 'auto' });
        await frame();
        const fallback = chart.rendererInfo();
        chart.remove();
        return { auto, explicit, fallback, gl };
    });
    expect(result.auto.active).toBe(result.gl ? 'webgl2' : 'canvas');
    expect(result.explicit).toMatchObject({ requested: 'webgpu', active: 'canvas', canvasSeries: 1 });
    expect(result.fallback).toMatchObject({ requested: 'auto', active: 'canvas', canvasSeries: 1 });
    expect(result.fallback.reason).toMatch(/WebGPU.*WebGL2/);
});
