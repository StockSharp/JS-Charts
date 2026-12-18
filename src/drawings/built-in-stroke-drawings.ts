import { pointSegmentDistance } from '../primitives/drawing-utils.js';
import { BuiltInDrawingType as Tool } from './built-in-line-drawings.js';
import type { DrawingInstance, DrawingOptions } from './drawing-model.js';
import type { DrawingDefinition, DrawingDefinitionRegistry, DrawingPrimitiveEvents } from './drawing-registry.js';
import { createInteractiveDrawingBinding, type DrawingPrimitiveVisual } from './interactive-drawing-primitive.js';

export interface StrokeDrawingOptions extends DrawingOptions {
    readonly color: string;
    readonly lineWidth: number;
    readonly opacity: number;
}

const strokeVisual: DrawingPrimitiveVisual = {
    handles: 'ends',
    draw({ context, points, instance }) {
        const { color, lineWidth, opacity } = instance.options as StrokeDrawingOptions;
        context.save();
        context.strokeStyle = color;
        context.globalAlpha = opacity;
        context.lineWidth = lineWidth;
        context.lineCap = context.lineJoin = 'round';
        context.setLineDash([]);
        // One path keeps the joins of a translucent marker at a uniform opacity.
        context.beginPath();
        context.moveTo(points[0].x, points[0].y);
        for (let i = 1; i < points.length; i++) context.lineTo(points[i].x, points[i].y);
        context.stroke();
        context.restore();
    },
    hitTest(point, { points, instance }) {
        const tolerance = Math.max(5, (instance.options as StrokeDrawingOptions).lineWidth / 2 + 2);
        for (let i = 1; i < points.length; i++)
            if (pointSegmentDistance(point, points[i - 1], points[i]) <= tolerance) return {};
        return null;
    },
};

function stroke(type: Tool, name: string, defaults: StrokeDrawingOptions): DrawingDefinition<StrokeDrawingOptions> {
    return Object.freeze({
        type, name, placement: 'stroke' as const,
        points: Object.freeze({ min: 2, max: 2048 }),
        defaultOptions: Object.freeze(defaults),
        normalizeOptions({ color, lineWidth, opacity }: StrokeDrawingOptions) {
            if (typeof color !== 'string' || !color.trim()) throw new TypeError('sschart: stroke color is required');
            if (!Number.isFinite(lineWidth) || lineWidth <= 0 || lineWidth > 80)
                throw new RangeError('sschart: stroke width must be in (0, 80]');
            if (!Number.isFinite(opacity) || opacity <= 0 || opacity > 1)
                throw new RangeError('sschart: stroke opacity must be in (0, 1]');
            return Object.freeze({ color: color.trim(), lineWidth, opacity });
        },
        create(instance: DrawingInstance<StrokeDrawingOptions>, events: DrawingPrimitiveEvents<StrokeDrawingOptions>) {
            return createInteractiveDrawingBinding(instance, events, strokeVisual);
        },
    });
}

export const builtInStrokeDrawingDefinitions = Object.freeze([
    stroke(Tool.Freehand, 'Freehand pen', { color: '#359cf5', lineWidth: 2, opacity: 1 }),
    stroke(Tool.Highlighter, 'Highlighter', { color: '#ffc933', lineWidth: 18, opacity: 0.38 }),
]);

export function registerBuiltInStrokeDrawings(registry: DrawingDefinitionRegistry): void {
    for (const definition of builtInStrokeDrawingDefinitions) registry.register(definition);
}
