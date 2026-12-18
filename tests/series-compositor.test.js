const assert = require('node:assert/strict');
const { describe, it } = require('node:test');
const { SeriesBatch, instanceBytes, CanvasPaintRequired } = require('../src/core/render/series-batch.js');
const { SeriesCompositor, validateRenderer } = require('../src/core/render/series-compositor.js');
const { appendBuiltInSeries, builtInSeriesDefinitions } = require('../src/series/built-in-renderers.js');
const renderer = type => builtInSeriesDefinitions.find(item => item.type === type).renderer;
const context = {
    data: [{ time: 1, value: 1 }, { time: 2, value: 2 }], pane: { top: 0, bottom: 10 },
    priceToCoordinate: x => 10 - x, timeToCoordinate: t => t * 10, barSpacing: 10,
    options: {}, target: {},
};

describe('GPU series batches', () => {
    it('preserves packed RGBA bytes on growth, including float NaN bit patterns', () => {
        const batch = new SeriesBatch();
        batch.rect(1, 2, 3, 4, '#aaffffff');
        batch.rect(1, 2, 3, 4, '#013a');
        batch.rect(1, 2, 3, 4, 'rgba(86, 210, 0, .5)');
        for (let i = 0; i < 8192; ++i) batch.rect(i, 2, 3, 4, '#123456');
        const color = i => [...new Uint8Array(batch.buffer, i * instanceBytes + 28, 4)];
        assert.deepEqual(color(0), [170, 255, 255, 255]);
        assert.deepEqual(color(1), [0, 17, 51, 170]);
        assert.deepEqual(color(2), [86, 210, 0, 128]);
        assert.deepEqual(color(8194), [18, 52, 86, 255]);
        assert.equal(batch.byteLength, instanceBytes * 8195);
        assert.throws(() => batch.rect(0, 0, 1, 1, 'var(--accent)'), CanvasPaintRequired);
    });

    it('splits a crossing band at the actual crossing', () => {
        const batch = new SeriesBatch();
        batch.fill(0, 0, 10, 10, 10, 0, '#fff');
        assert.equal(batch.count, 2);
        assert.deepEqual([...new Float32Array(batch.buffer, 0, 6)], [0, 0, 5, 5, 10, 5]);
        assert.deepEqual([...new Float32Array(batch.buffer, instanceBytes, 6)], [5, 5, 10, 10, 5, 0]);
    });

    it('rolls back a partially appended series without changing earlier geometry', () => {
        const batch = new SeriesBatch();
        assert.equal(appendBuiltInSeries(renderer('Histogram'), context, batch), true);
        const first = new Uint8Array(batch.buffer, 0, batch.byteLength).slice();
        const mixed = { ...context, data: [context.data[0], { ...context.data[1], color: 'rebeccapurple' }] };
        assert.equal(appendBuiltInSeries(renderer('Histogram'), mixed, batch), false);
        assert.equal(appendBuiltInSeries(renderer('Area'), { ...context, options: { lineStyle: 2 } }, batch), false);
        assert.equal(appendBuiltInSeries({ ...renderer('Area') }, context, batch), false);
        assert.equal(batch.count, 2);
        assert.deepEqual(new Uint8Array(batch.buffer, 0, batch.byteLength), first);
    });

    it('replays a failed GPU submission on Canvas once in series order', () => {
        const paints = [];
        const compositor = new SeriesCompositor(() => paints.push('invalidate'));
        compositor.device = {
            type: 'webgl2', canvas: {}, dispose() { paints.push('dispose'); },
            paint() { throw new Error('device failure'); },
        };
        compositor.beginFrame();
        const ctx = { canvas: { width: 100, height: 100 }, save() {}, restore() {}, rect() {}, clip() {}, beginPath() {} };
        for (const type of ['Histogram', 'Line'])
            compositor.draw(renderer(type), { ...context, target: ctx }, 1, () => paints.push(type));
        compositor.flush(ctx, 1);
        compositor.flush(ctx, 1);
        assert.deepEqual(paints, ['dispose', 'invalidate', 'Histogram', 'Line']);
        assert.equal(compositor.info().canvasSeries, 2);
        assert.equal(compositor.info().reason, 'device failure');
        compositor.dispose();
    });

    it('rejects unknown modes before mounting a chart', () => {
        assert.throws(() => validateRenderer('bad'), /renderer/);
        for (const value of ['canvas', 'webgpu', 'webgl2', 'auto']) validateRenderer(value);
    });

    it('drops stale adapter requests after switching or removing the chart', async () => {
        const saved = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
        const requests = [];
        let devices = 0, renders = 0;
        const gpu = { requestAdapter: () => new Promise(resolve => requests.push(resolve)) };
        Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { gpu } });
        try {
            const compositor = new SeriesCompositor(() => renders++);
            compositor.configure('webgpu');
            compositor.configure('canvas');
            compositor.configure('auto');
            compositor.dispose();
            const count = renders;
            for (const resolve of requests)
                resolve({ requestDevice() { devices++; } });
            await new Promise(resolve => setImmediate(resolve));
            assert.equal(requests.length, 2);
            assert.equal(devices, 0);
            assert.equal(renders, count);
        } finally {
            if (saved) Object.defineProperty(globalThis, 'navigator', saved);
            else delete globalThis.navigator;
        }
    });
});
