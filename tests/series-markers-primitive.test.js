const { describe, it } = require('node:test');
const assert = require('node:assert/strict');

const { createChart, createSeriesMarkers, LineSeries } = require('../src/index.js');
const { PrimitiveZOrder } = require('../src/core/primitives/primitive-api.js');
const { SeriesMarkersPrimitive } = require('../src/core/primitives/series-markers-primitive.js');
const { createHeadlessDom } = require('./headless-dom.js');
const { createRecordingContext } = require('./render/recording-context.js');

describe('SeriesMarkersPrimitive', () => {
    it('owns a sorted marker snapshot and invalidates only while attached', () => {
        let updates = 0;
        const primitive = new SeriesMarkersPrimitive({
            createPriceToCoordinate: () => null,
            pointAtTime: () => null,
            priceValue: () => null,
        });
        const late = { time: 20, position: 'aboveBar', color: '#f00', shape: 'circle' };
        const early = { time: 10, position: 'belowBar', color: '#0f0', shape: 'square' };

        primitive.setMarkers([late, early]);
        assert.deepEqual(primitive.markers(), [early, late]);
        primitive.attached({ requestUpdate: () => updates++ });
        primitive.setMarkers([late]);
        assert.equal(updates, 1);
        assert.deepEqual(primitive.markers(), [late]);
        assert.equal(primitive.paneViews()[0].zOrder(), PrimitiveZOrder.Normal);

        primitive.detached();
        primitive.setMarkers([]);
        assert.equal(updates, 1);
        assert.deepEqual(primitive.markers(), []);
    });

    it('projects only the visible markers, including markers sharing the viewport edges', () => {
        const { ctx } = createRecordingContext();
        const plot = { x: 8, y: 0, width: 4, height: 100 };
        const drawnTimes = [];
        let projections = 0;
        const primitive = new SeriesMarkersPrimitive({
            createPriceToCoordinate: () => () => 50,
            pointAtTime: (time) => {
                drawnTimes.push(time);
                return { time, value: 1 };
            },
            priceValue: (point) => point.value,
        });
        const marker = { position: 'inBar', shape: 'circle', color: '#f00' };
        const markers = Array.from({ length: 100_000 }, (_, time) => ({ ...marker, time }));
        markers.push({ ...marker, time: 50_000 });
        primitive.setMarkers(markers);
        primitive.attached({
            timeToCoordinate: (time) => {
                projections++;
                const offset = time - 50_000;
                // Consecutive times occupy one pixel at the edge across a closed session.
                return plot.x + (offset < -1 ? offset + 1 : Math.max(0, offset));
            },
            theme: () => ({ fontFamily: 'sans-serif' }),
        });

        primitive.paneViews()[0].renderer().draw({
            pane: { plot },
            useMediaCoordinateSpace: (draw) => draw({ context: ctx }),
        });

        assert.deepEqual(drawnTimes, [49_999, 50_000, 50_000, 50_001, 50_002, 50_003, 50_004]);
        assert.ok(projections < 80, `expected logarithmic lookup, projected ${projections} markers`);
    });

    it('calculates the price range once for all markers in a frame', () => {
        const dom = createHeadlessDom();
        const chart = createChart(dom.host, { width: 800, height: 400 });
        try {
            const series = chart.addSeries(LineSeries);
            const data = Array.from({ length: 64 }, (_, index) => ({ time: index * 60, value: index + 10 }));
            series.setData(data);
            chart.timeScale().fitContent();
            const plugin = createSeriesMarkers(series);
            dom.flushFrames();

            const priceBounds = chart.priceBounds.bind(chart);
            let boundsCalls = 0;
            chart.priceBounds = (...args) => {
                boundsCalls++;
                return priceBounds(...args);
            };
            chart.timeScale().fitContent();
            dom.flushFrames();
            const callsWithoutMarkers = boundsCalls;
            boundsCalls = 0;

            plugin.setMarkers(data.map(({ time }) => ({ time, position: 'inBar', shape: 'circle', color: '#f00' })));
            dom.flushFrames();

            assert.equal(boundsCalls, callsWithoutMarkers + 1);
        } finally {
            chart.remove();
            dom.restore();
        }
    });
});
