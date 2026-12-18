const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const { PrimitiveHitTestLocation } = require('../src/core/primitives/primitive-api.js');
const { CommandStack } = require('../src/core/interaction/command-stack.js');
const {
    BuiltInDrawingType: T, DrawingController, DrawingDefinitionRegistry, getDrawingDefinition,
    registerBuiltInTechnicalDrawings, builtInTechnicalDrawingDefinitions,
} = require('../src/drawings/index.js');
const { createRecordingContext } = require('./render/recording-context.js');

const plot = { x: 0, y: 0, width: 800, height: 600 };
const pivots = [[50, 440], [170, 140], [310, 380], [470, 120], [600, 320], [730, 80]];
const identity = x => x;

function render(type, xy, options = {}, priceToCoordinate = identity) {
    const definition = getDrawingDefinition(type);
    const model = {
        type, paneId: 'main', id: 'tool', visible: true, locked: false, zOrder: 0,
        points: xy.map(([time, price]) => ({ time, price })),
        options: definition.normalizeOptions({ ...definition.defaultOptions, ...options }),
    };
    const { primitive } = definition.create(model, { preview() {}, commit() {}, cancel() {} });
    primitive.attached({
        chart: { subscribeInteractionStateChange() {} },
        timeToCoordinate: identity, priceToCoordinate,
        theme: () => ({ backgroundColor: '#111', fontFamily: 'monospace' }),
        addDisposable() {}, pixelRatio: () => 1,
    });
    const { ctx, ops } = createRecordingContext();
    primitive.paneViews()[0].renderer().draw({
        pane: { ...plot, plot, isLast: true },
        useMediaCoordinateSpace: consumer => consumer({ context: ctx, mediaSize: plot }),
    });
    const hit = (x, y) => primitive.hitTest({ x, y }, { location: PrimitiveHitTestLocation.Pane }) !== null;
    const labels = ops.filter(op => op.startsWith('fillText(')).map(op => op.split('"')[1]);
    return { ops, labels, hit };
}

describe('technical drawing tools', () => {
    it('registers fixed point counts and a bounded polyline, round-trips every drawing as JSON', () => {
        const registry = new DrawingDefinitionRegistry();
        registerBuiltInTechnicalDrawings(registry);
        assert.equal(registry.types().length, 29);
        const commands = new CommandStack();
        const chart = {
            commandStack: () => commands, panes: () => [{ id: () => 'main' }],
            attachPrimitive() {}, detachPrimitive() {},
        };
        const tools = new DrawingController({ chart, registry });
        for (const { type, points } of builtInTechnicalDrawingDefinitions) {
            assert.equal(points.max, type === T.Polyline ? 256 : points.min);
            const anchors = pivots.slice(0, points.min).map(([time, price]) => ({ time, price }));
            assert.throws(() => tools.create(type, anchors.slice(1)), /requires/);
            tools.create(type, anchors);
            const result = render(type, pivots.slice(0, points.min));
            assert.ok(result.ops.some(op => /^(arc|lineTo)\(/.test(op)), type);
            const collapsed = render(type, Array(points.min).fill([250, 140]));
            assert.doesNotMatch([...result.ops, ...collapsed.ops].join(' '), /NaN|Infinity/, type);
        }
        const original = tools.drawings();
        tools.clear();
        assert.deepEqual(tools.replaceAll(JSON.parse(JSON.stringify(original))).restored, original);
        assert.equal(commands.snapshot().canUndo, false);
        tools.dispose();
    });

    it('places inclined Fibonacci levels parallel to AB with C on the 100 percent line', () => {
        const { hit, labels } = render(T.FibonacciSkewedRetracement,
            [[100, 400], [500, 300], [500, 100]], { levels: [0, 0.5, 1] });
        assert.deepEqual(labels, ['0', '0.5', '1']);
        assert.ok(hit(300, 350) && hit(300, 250) && hit(300, 150));
        assert.ok(!hit(300, 300) && !hit(300, 200));
    });

    it('picks the full width of a highlighter and validates stroke styles', () => {
        const xy = [[50, 100], [150, 100], [250, 200]];
        assert.equal(render(T.Freehand, xy).hit(105, 109), false);
        assert.equal(render(T.Highlighter, xy).hit(105, 109), true);
        assert.equal(render(T.Highlighter, xy).hit(205, 155), true);
        assert.throws(() => render(T.Highlighter, xy, { opacity: 1.1 }), /opacity/);
        assert.throws(() => render(T.Freehand, xy, { lineWidth: 0 }), /width/);
    });

    it('keeps the first and last stroke samples, isolates controllers and selects by id', () => {
        const registry = new DrawingDefinitionRegistry();
        registry.register({ ...getDrawingDefinition(T.Freehand), points: { min: 2, max: 6 } });
        const commands = new CommandStack();
        let stroke;
        let selection;
        const chart = {
            commandStack: () => commands, panes: () => [{ id: () => 'main' }],
            attachPrimitive() {}, detachPrimitive() {}, unsubscribeClick() {}, unsubscribeCrosshairMove() {},
            beginDrawing: listener => { stroke = listener; },
            finishDrawing: selected => { selection = selected; },
        };
        const tools = new DrawingController({ chart, registry });
        tools.beginCreation(T.Freehand);
        for (let i = 0; i < 24; i++) {
            stroke({ phase: i === 0 ? 'start' : i === 23 ? 'end' : 'move',
                paneId: 'main', x: i * 4, y: 1, time: i, price: 44 });
        }
        const [item] = tools.drawings();
        assert.ok(item.points.length <= 6);
        assert.equal(item.points[0].time, 0);
        assert.equal(item.points.at(-1).time, 23);
        tools.select(item.id);
        const other = new DrawingController({ chart, registry });
        other.add(item);
        assert.ok(tools.ownsPrimitive(item.id, selection.primitive));
        assert.equal(other.ownsPrimitive(item.id, selection.primitive), false);
        tools.select(null);
        assert.equal(selection, null);
        tools.dispose();
        other.dispose();
    });

    it('labels all Elliott variants, including shared pivots and in-progress waves', () => {
        for (const [type, text] of [
            [T.ElliottImpulse, '012345'], [T.ElliottCorrection, '0ABC'], [T.ElliottTriangle, '0ABCDE'],
            [T.ElliottDoubleCombo, '0WXY'], [T.ElliottTripleCombo, '0WXYXZ'],
        ]) {
            const xy = pivots.slice(0, text.length);
            assert.equal(render(type, xy).labels.join(''), text);
            assert.equal(render(type, xy, { originVisible: false }).labels.join(''), text.slice(1));
            assert.deepEqual(render(type, xy, { labelsVisible: false }).labels, []);
        }
        const draft = [pivots[0], pivots[1], ...Array(4).fill(pivots[2])];
        assert.deepEqual(render(T.ElliottImpulse, draft).labels, ['0', '1', '2']);
    });

    it('derives absolute harmonic leg ratios from prices, independent of nonlinear transforms', () => {
        const xy = [[50, 100], [200, 200], [350, 140], [500, 170], [700, 120]];
        const result = render(T.HarmonicXABCD, xy, {}, value => 550 - 90 * Math.log(value / 10));
        assert.deepEqual(result.labels, ['X', 'A', 'B', 'C', 'D', '0.600', '0.500', '1.667', '0.800']);
        assert.equal(result.ops.filter(s => s === 'fill()').length, 2);
        assert.deepEqual(render(T.HarmonicABCD, xy.slice(1)).labels, ['A', 'B', 'C', 'D', '0.500', '1.667', '0.833']);
        const flat = render(T.HarmonicXABCD, xy.map(([x]) => [x, 200]));
        assert.deepEqual(flat.labels, ['X', 'A', 'B', 'C', 'D']);
    });

    it('picks the circular stroke through the third point, not the chord or complementary arc', () => {
        const xy = [[100, 300], [500, 300], [300, 100]];
        for (const [a, b] of [[xy[0], xy[1]], [xy[1], xy[0]]]) {
            const { hit } = render(T.Arc, [a, b, xy[2]]);
            assert.ok(hit(300, 100) && hit(100, 300) && hit(500, 300));
            assert.ok(!hit(300, 500) && !hit(300, 300));
        }
        const major = render(T.Arc, [[100, 300], [300, 100], [500, 300]]);
        assert.ok(major.hit(300, 500) && !major.hit(159, 159));
        assert.ok(render(T.Arc, [[100, 300], [500, 300], [200, 300]]).hit(320, 300));
    });

    it('uses the median and two parallel rays for Andrews and moves the origin for the variants', () => {
        const anchors = [[100, 300], [300, 100], [300, 400]];
        const classic = render(T.AndrewsPitchfork, anchors);
        assert.ok(classic.hit(700, 150) && classic.hit(600, 25) && classic.hit(700, 300));
        assert.equal(classic.hit(700, 200), false);
        assert.ok(render(T.SchiffPitchfork, anchors).hit(700, 350));
        assert.ok(render(T.ModifiedSchiffPitchfork, anchors).hit(700, 450));
        assert.ok(render(T.InsidePitchfork, anchors).hit(400, 300));
    });

    it('keeps channel edges parallel, horizontal or offset as requested', () => {
        const xy = [[100, 150], [500, 250], [300, 400]];
        const parallel = render(T.ParallelChannel, xy);
        assert.ok(parallel.hit(100, 350) && parallel.hit(500, 450) && parallel.hit(300, 300));
        assert.ok(!parallel.hit(400, 400));
        assert.ok(render(T.FlatChannel, xy).hit(400, 400));
        const disjoint = render(T.DisjointChannel, xy);
        assert.ok(disjoint.hit(700, 500) && !disjoint.hit(100, 350));
        assert.ok(render(T.ParallelChannel, [[100, 250], [100, 50], [230, 120]]).hit(230, 220));
    });

    it('projects price extensions before scaling and bounds the repeated geometry on zoom-out', () => {
        const extension = render(T.FibonacciExtension, [[100, 100], [180, 400], [350, 150]],
            { levels: [1, 0.5, 0.5, 0] }, p => Math.sqrt(p) * 20);
        assert.ok(extension.hit(700, Math.sqrt(300) * 20));
        assert.deepEqual(extension.labels, ['0 · 150', '0.5 · 300', '1 · 450']);
        assert.throws(() => render(T.FibonacciArcs, pivots.slice(0, 2), { levels: [-1] }), /levels/);
        const tiny = render(T.CyclicLine, [[20, 200], [20.000001, 50]]);
        assert.ok(tiny.ops.length < 50);
        assert.ok(render(T.CyclicArc, [[80, 200], [180, 190]]).hit(330, 150));
        assert.ok(render(T.FibonacciTimeZone, [[20, 200], [40, 100]]).hit(280, 300));
    });
});
