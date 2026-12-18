import { lineDash, pointSegmentDistance } from '../primitives/drawing-utils.js';
import type { TechnicalDrawingOptions } from './built-in-technical-drawings.js';
import { clipParametric } from './drawing-geometry.js';
import type {
    DrawingPrimitiveDrawContext,
    DrawingPrimitiveGeometryContext,
    DrawingPrimitiveVisual,
    DrawingScreenPoint as Point,
} from './interactive-drawing-primitive.js';

type Stroke =
    | { kind: 'line'; a: Point; b: Point; guide: boolean }
    | { kind: 'arc'; center: Point; radius: number; start: number; sweep: number; guide: boolean };

type Label = { text: string; anchor: Point; offset: number };
export const turn = Math.PI * 2;
export const positiveAngle = (angle: number): number => (angle % turn + turn) % turn;
export const angle = (a: Point, b: Point): number => Math.atan2(b.y - a.y, b.x - a.x);
export const distance = (a: Point, b: Point): number => Math.hypot(b.x - a.x, b.y - a.y);
export const polar = (center: Point, radius: number, radians: number): Point => ({
    x: center.x + radius * Math.cos(radians),
    y: center.y + radius * Math.sin(radians),
});

/** A single screen-space description drives painting and picking, including curved strokes. */
export class DrawingGeometry {
    readonly strokes: Stroke[] = [];
    readonly labels: Label[] = [];
    readonly fills: Point[][] = [];
    constructor(readonly context: DrawingPrimitiveGeometryContext) {}

    line(a: Point, b: Point, guide = false, from = 0, to = 1): void {
        const segment = clipParametric(a, b, this.context.plot, from, to);
        if (segment) this.strokes.push({ kind: 'line', a: segment.start, b: segment.end, guide });
    }

    ray(a: Point, b: Point): void {
        this.line(a, b, false, 0, Infinity);
    }

    path(points: readonly Point[], guide = false): void {
        for (let i = 1; i < points.length; i++) this.line(points[i - 1], points[i], guide);
    }

    arc(center: Point, radius: number, start: number, sweep: number, guide = false): void {
        if (radius > 0 && Number.isFinite(radius) && sweep !== 0)
            this.strokes.push({ kind: 'arc', center, radius, start, sweep, guide });
    }

    label(text: string, anchor: Point, offset = 0): void {
        if (this.context.instance.options.labelsVisible)
            this.labels.push({ text, anchor, offset });
    }
}

export type GeometryBuilder = (geometry: DrawingGeometry, points: readonly Point[]) => void;

function strokeHit(stroke: Stroke, p: Point, tolerance: number): boolean {
    if (stroke.kind === 'line') return pointSegmentDistance(p, stroke.a, stroke.b) <= tolerance;
    const { center, radius, start, sweep } = stroke;
    if (Math.abs(distance(center, p) - radius) > tolerance) return false;
    const delta = positiveAngle((angle(center, p) - start) * Math.sign(sweep));
    return delta <= Math.abs(sweep)
        || distance(p, polar(center, radius, start)) <= tolerance
        || distance(p, polar(center, radius, start + sweep)) <= tolerance;
}

function paint(g: DrawingGeometry, context: DrawingPrimitiveDrawContext): void {
    const { context: ctx, theme, plot } = context;
    const style = context.instance.options as TechnicalDrawingOptions;
    ctx.fillStyle = style.fillColor;
    for (const polygon of g.fills) {
        ctx.beginPath();
        ctx.moveTo(polygon[0].x, polygon[0].y);
        for (const p of polygon.slice(1)) ctx.lineTo(p.x, p.y);
        ctx.fill();
    }
    ctx.strokeStyle = style.color;
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    for (const guide of [true, false]) {
        ctx.lineWidth = guide ? Math.max(1, style.lineWidth / 2) : style.lineWidth;
        ctx.setLineDash(guide ? [4, 4] : [...lineDash(style.lineStyle, style.lineWidth)]);
        ctx.beginPath();
        for (const stroke of g.strokes) {
            if (stroke.guide !== guide) continue;
            if (stroke.kind === 'line') {
                ctx.moveTo(stroke.a.x, stroke.a.y);
                ctx.lineTo(stroke.b.x, stroke.b.y);
            } else {
                const { center, radius, start, sweep } = stroke;
                const first = polar(center, radius, start);
                ctx.moveTo(first.x, first.y);
                ctx.arc(center.x, center.y, radius, start, start + sweep, sweep < 0);
            }
        }
        ctx.stroke();
    }
    ctx.setLineDash([]);
    if (g.labels.length === 0) return;
    ctx.font = `600 ${style.fontSize}px ${theme.fontFamily}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const height = style.fontSize + 4;
    const occupied: { x: number; y: number; width: number }[] = [];
    for (const { text, anchor, offset } of g.labels) {
        if (anchor.x < plot.x || anchor.x > plot.x + plot.width
            || anchor.y < plot.y || anchor.y > plot.y + plot.height) continue;
        const width = Math.ceil(ctx.measureText(text).width) + 6;
        const x = Math.max(plot.x + width / 2, Math.min(plot.x + plot.width - width / 2, anchor.x));
        const y = Math.max(plot.y + height / 2, Math.min(plot.y + plot.height - height / 2,
            anchor.y + offset * height));
        if (occupied.some(box => Math.abs(x - box.x) < (width + box.width) / 2
            && Math.abs(y - box.y) < height)) continue;
        occupied.push({ x, y, width });
        ctx.fillStyle = theme.backgroundColor;
        ctx.fillRect(x - width / 2, y - height / 2, width, height);
        ctx.fillStyle = style.color;
        ctx.fillText(text, x, y);
    }
}

export function technicalVisual(build: GeometryBuilder): DrawingPrimitiveVisual {
    function geometry(context: DrawingPrimitiveGeometryContext): DrawingGeometry {
        const g = new DrawingGeometry(context);
        build(g, context.points);
        return g;
    }
    return {
        draw(context) { paint(geometry(context), context); },
        hitTest(point, context) {
            const tolerance = Math.max(6, (context.instance.options as TechnicalDrawingOptions).lineWidth / 2 + 4);
            return geometry(context).strokes.some(stroke => strokeHit(stroke, point, tolerance)) ? {} : null;
        },
    };
}
