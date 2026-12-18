import { concisePrice } from '../primitives/drawing-utils.js';
import type { ProjectionDrawingOptions } from './built-in-technical-drawings.js';
import { interpolate } from './drawing-geometry.js';
import {
    angle, distance, polar, positiveAngle, turn,
    type DrawingGeometry, type GeometryBuilder,
} from './technical-drawing.js';

/** The first two points are the ends, the third lies on the circular arc. */
export const arcThroughPoint: GeometryBuilder = (g, [a, b, c]) => {
    const bx = b.x - a.x;
    const by = b.y - a.y;
    const cx = c.x - a.x;
    const cy = c.y - a.y;
    const det = 2 * (bx * cy - by * cx);
    if (Math.abs(det) < 1e-6 * Math.max(1, distance(a, b) * distance(a, c))) {
        g.path([a, c, b]);
        return;
    }
    const ab = bx * bx + by * by;
    const ac = cx * cx + cy * cy;
    const center = {
        x: a.x + (ab * cy - ac * by) / det,
        y: a.y + (bx * ac - cx * ab) / det,
    };
    const start = angle(center, a);
    const end = positiveAngle(angle(center, b) - start);
    const through = positiveAngle(angle(center, c) - start);
    g.arc(center, distance(center, a), start, through <= end ? end : end - turn);
};

const levels = (g: DrawingGeometry) => (g.context.instance.options as ProjectionDrawingOptions).levels;

/** A-B is the baseline. Translating B onto C defines the 100% parallel. */
export const skewedRetracement: GeometryBuilder = (g, [a, b, c]) => {
    g.line(b, c, true);
    let previous: [typeof a, typeof b] | undefined;
    for (const level of levels(g)) {
        const end = interpolate(b, c, level);
        const start = { x: a.x + end.x - b.x, y: a.y + end.y - b.y };
        g.line(start, end);
        g.label(String(level), end, -0.65);
        if (previous) {
            g.fills.push([previous[0], previous[1], end, start]);
            previous = undefined;
        } else previous = [start, end];
    }
};

export const extension: GeometryBuilder = (g, [a, b, c]) => {
    const { points } = g.context.instance;
    const { plot } = g.context;
    const right = plot.x + plot.width;
    const change = points[1].price - points[0].price;
    g.path([a, b, c], true);
    for (const level of levels(g)) {
        const price = points[2].price + change * level;
        const y = g.context.priceToCoordinate(price);
        if (y === null || !Number.isFinite(y)) continue;
        g.line({ x: c.x, y }, { x: right, y });
        if (c.x < right) g.label(`${level} · ${concisePrice(price)}`, { x: right, y }, -0.65);
    }
};

export const timeZones: GeometryBuilder = (g, [a, b]) => {
    const { y, height } = g.context.plot;
    for (const level of levels(g)) {
        const x = interpolate(a, b, level).x;
        g.line({ x, y }, { x, y: y + height });
        g.label(String(level), { x, y }, 1);
    }
};

export const pitchfan: GeometryBuilder = (g, [a, b, c]) => {
    g.line(b, c, true);
    for (const level of levels(g)) {
        const p = interpolate(b, c, level);
        g.ray(a, p);
        g.label(String(level), p);
    }
};

export function radial(kind: 'arcs' | 'circles' | 'wedge'): GeometryBuilder {
    return (g, [a, b, c]) => {
        const radius = distance(a, b);
        const direction = angle(a, b);
        g.line(a, b, true);
        let start = direction - Math.PI / 2;
        let sweep = kind === 'circles' ? turn : Math.PI;
        if (kind === 'wedge') {
            start = direction;
            sweep = positiveAngle(angle(a, c) - start);
            if (sweep > Math.PI) sweep -= turn;
            g.line(a, polar(a, Math.max(radius, distance(a, c)), start + sweep), true);
        }
        for (const level of levels(g)) {
            const r = radius * level;
            g.arc(a, r, start, sweep);
            g.label(String(level), polar(a, r, kind === 'wedge' ? start + sweep / 2 : direction));
        }
    };
}
