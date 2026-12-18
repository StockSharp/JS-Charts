import type { DrawingScreenPoint } from './interactive-drawing-primitive.js';

export interface Segment {
    readonly start: DrawingScreenPoint;
    readonly end: DrawingScreenPoint;
}

export function interpolate(a: DrawingScreenPoint, b: DrawingScreenPoint, t = 0.5): DrawingScreenPoint {
    return { x: a.x + t * (b.x - a.x), y: a.y + t * (b.y - a.y) };
}

/** Liang-Barsky clipping for a segment or ray expressed by its t interval. */
export function clipParametric(
    start: DrawingScreenPoint,
    end: DrawingScreenPoint,
    plot: Readonly<{ x: number; y: number; width: number; height: number }>,
    minimum: number,
    maximum: number,
): Segment | null {
    const dx = end.x - start.x;
    const dy = end.y - start.y;
    if (dx === 0 && dy === 0) return contains(plot, start) ? { start, end } : null;
    let from = minimum;
    let to = maximum;
    const constrain = (origin: number, delta: number, low: number, high: number): boolean => {
        if (delta === 0) return origin >= low && origin <= high;
        const first = (low - origin) / delta;
        const second = (high - origin) / delta;
        from = Math.max(from, Math.min(first, second));
        to = Math.min(to, Math.max(first, second));
        return from <= to;
    };
    if (!constrain(start.x, dx, plot.x, plot.x + plot.width)
        || !constrain(start.y, dy, plot.y, plot.y + plot.height)) return null;
    return Object.freeze({
        start: Object.freeze({ x: start.x + dx * from, y: start.y + dy * from }),
        end: Object.freeze({ x: start.x + dx * to, y: start.y + dy * to }),
    });
}

function contains(
    plot: Readonly<{ x: number; y: number; width: number; height: number }>,
    point: DrawingScreenPoint,
): boolean {
    return point.x >= plot.x && point.x <= plot.x + plot.width
        && point.y >= plot.y && point.y <= plot.y + plot.height;
}
