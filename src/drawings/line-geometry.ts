import { interpolate } from './drawing-geometry.js';
import { angle, distance, polar, type GeometryBuilder } from './technical-drawing.js';

export const crossLine: GeometryBuilder = (g, [p]) => {
    const { x, y, width, height } = g.context.plot;
    g.line({ x, y: p.y }, { x: x + width, y: p.y });
    g.line({ x: p.x, y }, { x: p.x, y: y + height });
};

export const angleLine: GeometryBuilder = (g, [a, b]) => {
    g.line(a, b);
    const radians = angle(a, b);
    const radius = Math.min(42, distance(a, b) * 0.6);
    if (radius < 1) return;
    g.line(a, { x: a.x + radius + 10, y: a.y }, true);
    g.arc(a, radius, 0, radians);
    g.label(`${Math.round(-radians * 180 / Math.PI)}°`, polar(a, radius + 22, radians / 2));
};

export function channel(kind: 'parallel' | 'flat' | 'disjoint'): GeometryBuilder {
    return (g, [a, b, c]) => {
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        if (!dx && !dy) return;
        let start = a;
        let end = b;
        let second = c;
        let last = { x: c.x + dx, y: c.y + dy };
        if (kind === 'flat') {
            second = { x: Math.min(a.x, b.x, c.x), y: c.y };
            last = { x: Math.max(a.x, b.x, c.x), y: c.y };
            if (dx < 0) [second, last] = [last, second];
        } else if (kind === 'parallel') {
            // Align in time regardless of zoom or aspect ratio. Only a vertical
            // channel needs alignment in price. Keep the third handle on its edge.
            const t = dx === 0 ? (c.y - a.y) / dy : (c.x - a.x) / dx;
            const low = Math.min(0, t);
            const high = Math.max(1, t);
            start = interpolate(a, b, low);
            end = interpolate(a, b, high);
            last = interpolate(c, last, high - t);
            second = { x: c.x + (low - t) * dx, y: c.y + (low - t) * dy };
        }
        g.fills.push([start, end, last, second]);
        g.line(start, end);
        g.line(second, last);
        g.line(interpolate(start, second), interpolate(end, last), true);
    };
}

export function pitchfork(kind: 'andrews' | 'schiff' | 'modified' | 'inside'): GeometryBuilder {
    return (g, [a, b, c]) => {
        g.path([a, b, c], true);
        let origin = a;
        let through = interpolate(b, c);
        let boundary = c;
        if (kind === 'schiff') origin = { x: a.x, y: (a.y + b.y) / 2 };
        if (kind === 'modified') origin = interpolate(a, b);
        if (kind === 'inside') {
            boundary = interpolate(a, b);
            origin = interpolate(boundary, b);
            through = { x: origin.x + c.x - boundary.x, y: origin.y + c.y - boundary.y };
        }
        const dx = through.x - origin.x;
        const dy = through.y - origin.y;
        if (Math.hypot(dx, dy) < 1e-6) return;
        g.ray(origin, through);
        for (const p of [b, boundary]) g.ray(p, { x: p.x + dx, y: p.y + dy });
    };
}

export function cyclic(arc: boolean): GeometryBuilder {
    return (g, [a, b]) => {
        const step = Math.abs(b.x - a.x);
        const { x, y, width, height } = g.context.plot;
        // A collapsed interval would otherwise generate unbounded strokes on zoom-out.
        if (step < 2) {
            g.line({ x: a.x, y }, { x: a.x, y: y + height });
            return;
        }
        const first = x + ((a.x - x) % step + step) % step - step;
        for (let i = 0; i <= Math.ceil(width / step) + 1; i++) {
            const left = first + i * step;
            if (arc) g.arc({ x: left + step / 2, y: a.y }, step / 2, Math.PI, b.y <= a.y ? Math.PI : -Math.PI);
            else g.line({ x: left, y }, { x: left, y: y + height });
        }
    };
}
