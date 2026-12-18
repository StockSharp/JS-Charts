// Both graphics APIs consume the same instance stream. Coordinates stay in CSS
// pixels until the vertex shader so a DPR change only changes the viewport.
const words = 9;
export const instanceBytes = words * 4;
export class CanvasPaintRequired extends Error {}

function byte(value: number): number { return Math.min(255, Math.max(0, Math.round(value))); }

// Pack RGBA in vertex attribute byte order. Leave named colours, wide gamut
// colours and other CSS syntax to the browser's normal Canvas implementation.
function parseColor(css: string): number {
    const color = css.trim();
    if (/^#(?:[\da-f]{3,4}|[\da-f]{6}|[\da-f]{8})$/i.test(color)) {
        const digits = color.length <= 5
            ? color.slice(1).replace(/./g, '$&$&') : color.slice(1);
        const n = parseInt(digits.padEnd(8, 'f'), 16);
        return (n >>> 24) | ((n >>> 8) & 0xff00) | ((n & 0xff00) << 8) | (n << 24);
    }
    const match = /^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)(?:\s*,\s*(\d*\.?\d+))?\s*\)$/i.exec(color);
    if (match) return byte(+match[1]) | (byte(+match[2]) << 8)
        | (byte(+match[3]) << 16) | (byte(Number(match[4] ?? 1) * 255) << 24);
    if (color === 'transparent') return 0;
    throw new CanvasPaintRequired();
}

export class SeriesBatch {
    private readonly colors = new Map<string, number>();
    private floats = new Float32Array(words * 256);
    private packed = new Uint32Array(this.floats.buffer);
    count = 0;

    get buffer(): ArrayBuffer { return this.floats.buffer; }
    get byteLength(): number { return this.count * instanceBytes; }

    private color(css: string): number {
        let value = this.colors.get(css);
        if (value === undefined) {
            value = parseColor(css);
            if (this.colors.size >= 512) this.colors.clear();
            this.colors.set(css, value);
        }
        return value;
    }

    // kind 0: two vertical edges, with optional pane-relative gradient.
    // kind 1/2: butt/round segment, optionally with a transparent centre.
    private push(x0: number, y0: number, x1: number, y1: number, a: number, b: number,
                 kind: number, top: string, bottom: string): void {
        if (!Number.isFinite(x0 + y0 + x1 + y1 + a + b)) return;
        const offset = this.count * words;
        if (offset >= this.floats.length) {
            // Bound temporary memory even for very large Point & Figure columns.
            if (this.count >= 1 << 20) throw new CanvasPaintRequired();
            const next = new Float32Array(this.floats.length * 2);
            new Uint32Array(next.buffer).set(this.packed);
            this.floats = next;
            this.packed = new Uint32Array(next.buffer);
        }
        const data = this.floats;
        data[offset] = x0; data[offset + 1] = y0;
        data[offset + 2] = x1; data[offset + 3] = y1;
        data[offset + 4] = a; data[offset + 5] = b; data[offset + 6] = kind;
        this.packed[offset + 7] = this.color(top);
        this.packed[offset + 8] = bottom === top ? this.packed[offset + 7] : this.color(bottom);
        this.count++;
    }

    rect(x: number, y: number, width: number, height: number, color: string): void {
        this.push(x, y, x + width, y, y + height, y + height, 0, color, color);
    }

    fill(x0: number, y0: number, x1: number, y1: number, base0: number, base1: number,
         top: string, bottom = top): void {
        // Split a crossing band at the exact intersection instead of painting
        // overlapping triangles on the wrong side of the crossing.
        if ((y0 - base0) * (y1 - base1) < 0) {
            const t = (y0 - base0) / (y0 - base0 + base1 - y1);
            const x = x0 + t * (x1 - x0), y = y0 + t * (y1 - y0);
            this.push(x0, y0, x, y, base0, y, 0, top, bottom);
            this.push(x, y, x1, y1, y, base1, 0, top, bottom);
        } else this.push(x0, y0, x1, y1, base0, base1, 0, top, bottom);
    }

    line(x0: number, y0: number, x1: number, y1: number, width: number, color: string, round = false): void {
        this.push(x0, y0, x1, y1, width, 0, round ? 2 : 1, color, color);
    }

    circle(x: number, y: number, radius: number, color: string, innerRadius = 0): void {
        this.push(x, y, x, y, radius * 2, innerRadius, 2, color, color);
    }
}

export interface SeriesDevice {
    readonly type: 'webgpu' | 'webgl2';
    readonly canvas: HTMLCanvasElement;
    paint(batch: SeriesBatch, frame: Float32Array<ArrayBuffer>): void;
    dispose(): void;
}
