import { BuiltInDrawingType as Tool, type LineDrawingOptions } from './built-in-line-drawings.js';
import type { DrawingInstance } from './drawing-model.js';
import type { DrawingDefinition, DrawingDefinitionRegistry, DrawingPrimitiveEvents } from './drawing-registry.js';
import { createInteractiveDrawingBinding } from './interactive-drawing-primitive.js';
import { angleLine, channel, crossLine, cyclic, pitchfork } from './line-geometry.js';
import { pattern } from './pattern-geometry.js';
import { arcThroughPoint, extension, pitchfan, radial, skewedRetracement, timeZones } from './projection-geometry.js';
import { technicalVisual, type GeometryBuilder } from './technical-drawing.js';

export interface TechnicalDrawingOptions extends LineDrawingOptions {
    readonly fillColor: string;
    readonly labelsVisible: boolean;
    readonly fontSize: number;
}

export interface ProjectionDrawingOptions extends TechnicalDrawingOptions {
    readonly levels: readonly number[];
}

export interface ElliottDrawingOptions extends TechnicalDrawingOptions {
    /** Hide the zero when this wave shares a pivot with the previous wave. */
    readonly originVisible: boolean;
}

const blue = '#4285ed';
const amber = '#e69925';
const teal = '#12af99';
const violet = '#a378f1';
const rings = [0.382, 0.5, 0.618, 0.786, 1];

function definition(
    type: Tool,
    name: string,
    count: number,
    build: GeometryBuilder,
    color = blue,
    levels?: readonly number[],
): DrawingDefinition<TechnicalDrawingOptions> {
    const visual = technicalVisual(build);
    const wave = type.startsWith('elliott-');
    const defaults: TechnicalDrawingOptions = {
        color, lineWidth: 2, lineStyle: 0, fillColor: color + '21',
        labelsVisible: type !== Tool.Sector, fontSize: wave ? 14 : 12,
        ...(wave && { originVisible: true }),
        ...(levels && { levels: Object.freeze(levels) }),
    };
    return Object.freeze({
        type,
        name,
        points: Object.freeze({ min: count, max: type === Tool.Polyline ? 256 : count }),
        defaultOptions: Object.freeze(defaults),
        normalizeOptions(options: TechnicalDrawingOptions) {
            const { color, lineWidth, lineStyle, fillColor, labelsVisible, fontSize } = options;
            if (typeof color !== 'string' || !color.trim() || typeof fillColor !== 'string' || !fillColor.trim())
                throw new TypeError('sschart: drawing color and fillColor must be non-empty strings');
            if (!Number.isFinite(lineWidth) || lineWidth <= 0 || lineWidth > 20)
                throw new RangeError('sschart: drawing lineWidth must be in (0, 20]');
            if (!Number.isInteger(lineStyle) || lineStyle < 0 || lineStyle > 4)
                throw new RangeError('sschart: invalid drawing lineStyle');
            if (typeof labelsVisible !== 'boolean')
                throw new TypeError('sschart: drawing labelsVisible must be boolean');
            if (!Number.isFinite(fontSize) || fontSize < 8 || fontSize > 48)
                throw new RangeError('sschart: drawing fontSize must be in [8, 48]');
            const style = {
                color: color.trim(), lineWidth, lineStyle, fillColor: fillColor.trim(), labelsVisible, fontSize,
            };
            if (wave) {
                if (typeof options.originVisible !== 'boolean')
                    throw new TypeError('sschart: drawing originVisible must be boolean');
                return Object.freeze({ ...style, originVisible: options.originVisible });
            }
            if (!levels) return Object.freeze(style);
            const values = options.levels;
            if (!Array.isArray(values) || !values.length || values.length > 32
                || values.some(n => !Number.isFinite(n) || n < 0 || n > 10000))
                throw new RangeError('sschart: drawing levels require 1..32 finite ratios in [0, 10000]');
            return Object.freeze({ ...style, levels: Object.freeze([...new Set(values)].sort((a, b) => a - b)) });
        },
        create(instance: DrawingInstance<TechnicalDrawingOptions>, events: DrawingPrimitiveEvents<TechnicalDrawingOptions>) {
            return createInteractiveDrawingBinding(instance, events, visual);
        },
    });
}

export const builtInTechnicalDrawingDefinitions: readonly DrawingDefinition<TechnicalDrawingOptions>[] =
    Object.freeze([
        definition(Tool.Polyline, 'Polyline', 2, (g, points) => g.path(points)),
        definition(Tool.ExtendedLine, 'Extended line', 2, (g, [a, b]) => g.line(a, b, false, -Infinity, Infinity)),
        definition(Tool.CrossLine, 'Cross line', 1, crossLine),
        definition(Tool.AngleLine, 'Trend angle', 2, angleLine),
        definition(Tool.ParallelChannel, 'Parallel channel', 3, channel('parallel')),
        definition(Tool.FlatChannel, 'Flat top / bottom channel', 3, channel('flat')),
        definition(Tool.DisjointChannel, 'Disjoint channel', 3, channel('disjoint')),
        definition(Tool.AndrewsPitchfork, 'Andrews pitchfork', 3, pitchfork('andrews'), amber),
        definition(Tool.SchiffPitchfork, 'Schiff pitchfork', 3, pitchfork('schiff'), amber),
        definition(Tool.ModifiedSchiffPitchfork, 'Modified Schiff pitchfork', 3, pitchfork('modified'), amber),
        definition(Tool.InsidePitchfork, 'Inside pitchfork', 3, pitchfork('inside'), amber),
        definition(Tool.ElliottImpulse, 'Elliott impulse (12345)', 6, pattern('012345'), amber),
        definition(Tool.ElliottCorrection, 'Elliott correction (ABC)', 4, pattern('0ABC'), amber),
        definition(Tool.ElliottTriangle, 'Elliott triangle (ABCDE)', 6, pattern('0ABCDE'), amber),
        definition(Tool.ElliottDoubleCombo, 'Elliott double combo (WXY)', 4, pattern('0WXY'), amber),
        definition(Tool.ElliottTripleCombo, 'Elliott triple combo (WXYXZ)', 6, pattern('0WXYXZ'), amber),
        definition(Tool.HarmonicXABCD, 'Harmonic XABCD', 5, pattern('XABCD', true), violet),
        definition(Tool.HarmonicABCD, 'Harmonic ABCD', 4, pattern('ABCD', true), violet),
        definition(Tool.Arc, 'Three-point arc', 3, arcThroughPoint, teal),
        definition(Tool.FibonacciSkewedRetracement, 'Sloped Fibonacci retracement', 3, skewedRetracement,
            teal, [0, 0.236, 0.382, 0.5, 0.618, 0.786, 1]),
        definition(Tool.FibonacciExtension, 'Fibonacci extension', 3, extension, teal, [0, 0.618, 1, 1.618, 2.618]),
        definition(Tool.FibonacciTimeZone, 'Fibonacci time zones', 2, timeZones, teal, [0, 1, 2, 3, 5, 8, 13, 21, 34, 55, 89]),
        definition(Tool.FibonacciArcs, 'Fibonacci arcs', 2, radial('arcs'), teal, rings),
        definition(Tool.FibonacciCircles, 'Fibonacci circles', 2, radial('circles'), teal, rings),
        definition(Tool.FibonacciWedge, 'Fibonacci wedge', 3, radial('wedge'), teal, rings),
        definition(Tool.Pitchfan, 'Pitchfan', 3, pitchfan, teal, [0, 0.236, 0.382, 0.5, 0.618, 0.764, 1]),
        definition(Tool.Sector, 'Sector', 3, radial('wedge'), blue, rings),
        definition(Tool.CyclicLine, 'Cyclic lines', 2, cyclic(false)),
        definition(Tool.CyclicArc, 'Cyclic arcs', 2, cyclic(true)),
    ]);

export function registerBuiltInTechnicalDrawings(registry: DrawingDefinitionRegistry): void {
    for (const entry of builtInTechnicalDrawingDefinitions) registry.register(entry);
}
