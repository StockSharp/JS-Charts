import type { LineStyleValue } from '../core/chart-api.js';
import { clipParametric, type Segment } from './drawing-geometry.js';
import { lineDash, pointSegmentDistance } from '../primitives/drawing-utils.js';
import type { DrawingInstance, DrawingOptions } from './drawing-model.js';
import {
    DrawingDefinitionRegistry,
    type DrawingDefinition,
    type DrawingPrimitiveEvents,
} from './drawing-registry.js';
import {
    createInteractiveDrawingBinding,
    type DrawingPrimitiveDrawContext,
    type DrawingPrimitiveGeometryContext,
    type DrawingPrimitiveVisual,
    type DrawingScreenPoint,
} from './interactive-drawing-primitive.js';

export const BuiltInDrawingType = Object.freeze({
    HorizontalLine: 'horizontal-line',
    VerticalLine: 'vertical-line',
    TrendLine: 'trend-line',
    Ray: 'ray',
    Rectangle: 'rectangle',
    Text: 'text',
    Note: 'note',
    FibonacciRetracement: 'fibonacci-retracement',
    FibonacciSkewedRetracement: 'fibonacci-skewed-retracement',
    Freehand: 'freehand',
    Highlighter: 'highlighter',
    Measure: 'measure',
    LongPosition: 'long-position',
    ShortPosition: 'short-position',
    Polyline: 'polyline',
    ExtendedLine: 'extended-line',
    CrossLine: 'cross-line',
    AngleLine: 'angle-line',
    ParallelChannel: 'parallel-channel',
    FlatChannel: 'flat-channel',
    DisjointChannel: 'disjoint-channel',
    AndrewsPitchfork: 'andrews-pitchfork',
    SchiffPitchfork: 'schiff-pitchfork',
    ModifiedSchiffPitchfork: 'modified-schiff-pitchfork',
    InsidePitchfork: 'inside-pitchfork',
    ElliottImpulse: 'elliott-impulse',
    ElliottCorrection: 'elliott-correction',
    ElliottTriangle: 'elliott-triangle',
    ElliottDoubleCombo: 'elliott-double-combo',
    ElliottTripleCombo: 'elliott-triple-combo',
    HarmonicXABCD: 'harmonic-xabcd',
    HarmonicABCD: 'harmonic-abcd',
    Arc: 'arc',
    FibonacciExtension: 'fibonacci-extension',
    FibonacciTimeZone: 'fibonacci-time-zone',
    FibonacciArcs: 'fibonacci-arcs',
    FibonacciCircles: 'fibonacci-circles',
    FibonacciWedge: 'fibonacci-wedge',
    Pitchfan: 'pitchfan',
    Sector: 'sector',
    CyclicLine: 'cyclic-line',
    CyclicArc: 'cyclic-arc',
} as const);
export type BuiltInDrawingType = typeof BuiltInDrawingType[keyof typeof BuiltInDrawingType];

export interface LineDrawingOptions extends DrawingOptions {
    readonly color: string;
    readonly lineWidth: number;
    readonly lineStyle: LineStyleValue;
}

type SegmentResolver = (context: DrawingPrimitiveGeometryContext) => Segment | null;

const horizontalVisual = lineVisual(({ points, plot }) => {
    const anchor = points[0];
    return anchor === undefined ? null : {
        start: { x: plot.x, y: anchor.y },
        end: { x: plot.x + plot.width, y: anchor.y },
    };
});

const verticalVisual = lineVisual(({ points, plot }) => {
    const anchor = points[0];
    return anchor === undefined ? null : {
        start: { x: anchor.x, y: plot.y },
        end: { x: anchor.x, y: plot.y + plot.height },
    };
});

const trendVisual = lineVisual(({ points, plot }) => points.length < 2
    ? null
    : clipParametric(points[0], points[1], plot, 0, 1));

const rayVisual = lineVisual(({ points, plot }) => points.length < 2
    ? null
    : clipParametric(points[0], points[1], plot, 0, Number.POSITIVE_INFINITY));

const defaults: LineDrawingOptions = Object.freeze({
    color: '#2962ff',
    lineWidth: 2,
    lineStyle: 0,
});

export const builtInLineDrawingDefinitions: readonly DrawingDefinition<LineDrawingOptions>[] =
    Object.freeze([
        definition(BuiltInDrawingType.HorizontalLine, 'Horizontal Line', 1, horizontalVisual),
        definition(BuiltInDrawingType.VerticalLine, 'Vertical Line', 1, verticalVisual),
        definition(BuiltInDrawingType.TrendLine, 'Trend Line', 2, trendVisual),
        definition(BuiltInDrawingType.Ray, 'Ray', 2, rayVisual),
    ]);

export function registerBuiltInLineDrawings(registry: DrawingDefinitionRegistry): void {
    for (const definition of builtInLineDrawingDefinitions) registry.register(definition);
}

function definition(
    type: typeof BuiltInDrawingType.HorizontalLine
        | typeof BuiltInDrawingType.VerticalLine
        | typeof BuiltInDrawingType.TrendLine
        | typeof BuiltInDrawingType.Ray,
    name: string,
    pointCount: number,
    visual: DrawingPrimitiveVisual,
): DrawingDefinition<LineDrawingOptions> {
    return Object.freeze({
        type,
        name,
        points: Object.freeze({ min: pointCount, max: pointCount }),
        defaultOptions: defaults,
        normalizeOptions: normalizeLineOptions,
        create(
            instance: DrawingInstance<LineDrawingOptions>,
            events: DrawingPrimitiveEvents<LineDrawingOptions>,
        ) {
            return createInteractiveDrawingBinding(instance, events, visual);
        },
    });
}

function normalizeLineOptions(options: LineDrawingOptions): LineDrawingOptions {
    const color = options.color;
    if (typeof color !== 'string' || color.trim().length === 0)
        throw new TypeError('sschart: line drawing color must be a non-empty string');
    const lineWidth = options.lineWidth;
    if (!Number.isFinite(lineWidth) || lineWidth <= 0 || lineWidth > 20)
        throw new RangeError('sschart: line drawing lineWidth must be in the (0, 20] range');
    const lineStyle = options.lineStyle;
    if (!Number.isInteger(lineStyle) || lineStyle < 0 || lineStyle > 4)
        throw new RangeError('sschart: line drawing lineStyle is invalid');
    return Object.freeze({ color: color.trim(), lineWidth, lineStyle });
}

function lineVisual(resolve: SegmentResolver): DrawingPrimitiveVisual {
    return Object.freeze({
        draw(context: DrawingPrimitiveDrawContext) {
            const segment = resolve(context);
            if (segment === null) return;
            const options = context.instance.options as LineDrawingOptions;
            context.context.strokeStyle = options.color;
            context.context.lineWidth = options.lineWidth;
            context.context.setLineDash([...lineDash(options.lineStyle, options.lineWidth)]);
            context.context.beginPath();
            context.context.moveTo(segment.start.x, segment.start.y);
            context.context.lineTo(segment.end.x, segment.end.y);
            context.context.stroke();
            context.context.setLineDash([]);
        },
        hitTest(
            point: Readonly<DrawingScreenPoint>,
            context: DrawingPrimitiveGeometryContext,
        ) {
            const segment = resolve(context);
            if (segment === null) return null;
            const options = context.instance.options as LineDrawingOptions;
            const tolerance = Math.max(6, options.lineWidth / 2 + 4);
            return pointSegmentDistance(point, segment.start, segment.end) <= tolerance
                ? { cursor: 'move' }
                : null;
        },
        handleColor(instance: DrawingInstance) {
            return (instance.options as LineDrawingOptions).color;
        },
    });
}
