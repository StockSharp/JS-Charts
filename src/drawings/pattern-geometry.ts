import { interpolate } from './drawing-geometry.js';
import type { GeometryBuilder } from './technical-drawing.js';
import type { DrawingScreenPoint as Point } from './interactive-drawing-primitive.js';

// A partially placed drawing is padded with its last preview point by DrawingController.
// Leave its remaining pivot letters and ratios hidden until the pointer moves.
function placed(points: readonly Point[]): readonly Point[] {
    let count = points.length;
    while (count > 1 && points[count - 1].x === points[count - 2].x
        && points[count - 1].y === points[count - 2].y) count--;
    return points.slice(0, count);
}

export function pattern(letters: string, harmonic = false): GeometryBuilder {
    return (g, points) => {
        const pivots = placed(points);
        g.path(pivots);
        for (const [i, p] of pivots.entries()) {
            if (i === 0 && g.context.instance.options.originVisible === false) continue;
            const previous = pivots[i - 1] ?? p;
            const next = pivots[i + 1] ?? p;
            g.label(letters[i], p, p.y <= (previous.y + next.y) / 2 ? -1 : 1);
        }
        if (!harmonic) return;
        const anchors = g.context.instance.points;
        // The labels compare absolute price movements, even on a logarithmic chart.
        function ratio(from: number, to: number, numerator: number, denominator: number): void {
            if (to >= pivots.length) return;
            g.line(pivots[from], pivots[to], true);
            const value = Math.abs(numerator / denominator);
            if (denominator !== 0 && Number.isFinite(value))
                g.label(value.toFixed(3), interpolate(pivots[from], pivots[to]));
        }
        for (let i = 2; i < pivots.length; i++) {
            ratio(i - 2, i, anchors[i].price - anchors[i - 1].price,
                anchors[i - 1].price - anchors[i - 2].price);
        }
        if (letters === 'XABCD') {
            if (pivots.length >= 3) g.fills.push(pivots.slice(0, 3));
            if (pivots.length >= 5) g.fills.push(pivots.slice(2, 5));
            ratio(0, 4, anchors[4].price - anchors[1].price, anchors[1].price - anchors[0].price);
        } else {
            ratio(0, 3, anchors[3].price - anchors[2].price, anchors[1].price - anchors[0].price);
        }
    };
}
