import { appendBuiltInSeries, isBuiltInRenderer } from '../../series/built-in-renderers.js';
import type { SeriesRendererContext } from '../../series/registry.js';
import { SeriesBatch, type SeriesDevice } from './series-batch.js';
import { createWebGLDevice } from './webgl-series.js';
import { createWebGPUDevice } from './webgpu-series.js';

export type ChartRenderer = 'canvas' | 'auto' | 'webgpu' | 'webgl2';

export interface ChartRendererInfo {
    readonly requested: ChartRenderer;
    readonly active: Exclude<ChartRenderer, 'auto'>;
    readonly initializing: boolean;
    /** Diagnostic when a preferred backend could not run. */
    readonly reason: string | null;
    /** Visible series and GPU submissions in the most recent base frame. */
    readonly gpuSeries: number;
    readonly canvasSeries: number;
    readonly drawCalls: number;
}

export function validateRenderer(mode: ChartRenderer): void {
    if (!['canvas', 'webgpu', 'webgl2', 'auto'].includes(mode))
        throw new RangeError('sschart: renderer must be canvas, webgpu, webgl2 or auto');
}

function message(error: unknown): string {
    return error instanceof Error ? error.message : String(error);
}

// Wide candles and padded neighbour bars can extend into the price axis.
// Clip only the built-in series. Custom renderers keep their original pane clip.
function clipPlot(ctx: CanvasRenderingContext2D, pane: SeriesRendererContext['pane']): void {
    ctx.beginPath();
    ctx.rect(pane.left, pane.top, pane.width, pane.height);
    ctx.clip();
    ctx.beginPath();
}

function paintCanvas(renderer: object, context: SeriesRendererContext, draw: () => void): void {
    const ctx = context.target;
    ctx.save();
    try {
        if (isBuiltInRenderer(renderer)) clipPlot(ctx, context.pane);
        draw();
    } finally { ctx.restore(); }
}

// Series share a GPU draw until a Canvas renderer or a pane boundary intervenes.
// Only the existing base and interaction canvases are exposed to the host.
export class SeriesCompositor {
    private requested: ChartRenderer = 'canvas';
    private initializing = false;
    private reason: string | null = null;
    private generation = 0;
    private device: SeriesDevice | null = null;
    private batch: SeriesBatch | null = null;
    private readonly frame = new Float32Array(4);
    private pane!: SeriesRendererContext['pane'];
    private readonly pending: Array<() => void> = [];
    private readonly listeners = new Set<(info: ChartRendererInfo) => void>();
    private previous: ChartRendererInfo | undefined;
    private gpuSeries = 0;
    private canvasSeries = 0;
    private drawCalls = 0;

    constructor(private readonly redraw: () => void) {}

    info(): ChartRendererInfo {
        return {
            requested: this.requested, active: this.device?.type ?? 'canvas',
            initializing: this.initializing, reason: this.reason,
            gpuSeries: this.gpuSeries, canvasSeries: this.canvasSeries, drawCalls: this.drawCalls,
        };
    }

    subscribe(callback: (info: ChartRendererInfo) => void): () => void {
        this.listeners.add(callback);
        return () => this.listeners.delete(callback);
    }

    configure(mode: ChartRenderer): void {
        if (this.requested === mode && (this.initializing || this.device || mode === 'canvas')) return;
        const id = ++this.generation;
        this.device?.dispose();
        this.device = null;
        this.batch = null;
        this.requested = mode;
        this.reason = null;
        this.initializing = mode === 'auto' || mode === 'webgpu';
        if (this.initializing) void this.startWebGPU(id);
        else if (mode === 'webgl2') this.startWebGL(id);
        this.redraw();
    }

    private async startWebGPU(id: number): Promise<void> {
        try {
            const device = await createWebGPUDevice(
                reason => this.fail(id, 'webgpu', reason), () => this.generation !== id,
            );
            if (!device) return;
            if (id !== this.generation) { device.dispose(); return; }
            this.device = device;
            this.initializing = false;
            this.redraw();
        } catch (error) {
            this.fail(id, 'webgpu', message(error));
        }
    }

    private startWebGL(id: number): void {
        try {
            this.device = createWebGLDevice(reason => this.fail(id, 'webgl2', reason));
        } catch (error) {
            this.fail(id, 'webgl2', message(error));
        }
    }

    private fail(id: number, type: SeriesDevice['type'], reason: string): void {
        if (id !== this.generation) return;
        ++this.generation;
        this.device?.dispose();
        this.device = null;
        this.batch = null;
        this.initializing = false;
        this.reason = this.reason ? this.reason + ' / ' + reason : reason;
        if (this.requested === 'auto' && type === 'webgpu') this.startWebGL(this.generation);
        this.redraw();
    }

    beginFrame(): void {
        this.pending.length = this.gpuSeries = this.canvasSeries = this.drawCalls = 0;
        if (this.batch) this.batch.count = 0;
    }

    draw(renderer: object, context: SeriesRendererContext, dpr: number, canvasDraw: () => void): void {
        if (this.device) {
            const batch = this.batch ??= new SeriesBatch();
            if (appendBuiltInSeries(renderer, context, batch)) {
                this.pane = context.pane;
                this.pending.push(() => paintCanvas(renderer, context, canvasDraw));
                return;
            }
            this.flush(context.target, dpr);
        }
        paintCanvas(renderer, context, canvasDraw);
        this.canvasSeries++;
    }

    flush(ctx: CanvasRenderingContext2D, dpr: number): void {
        if (!this.pending.length) return;
        const device = this.device;
        const batch = this.batch;
        try {
            if (device && batch && batch.count > 0) {
                const { width, height } = ctx.canvas;
                const canvas = device.canvas;
                if (canvas.width !== width) canvas.width = width;
                if (canvas.height !== height) canvas.height = height;
                this.frame[0] = width / dpr;
                this.frame[1] = height / dpr;
                this.frame[2] = this.pane.top;
                this.frame[3] = this.pane.bottom;
                device.paint(batch, this.frame);
                ctx.save();
                try {
                    clipPlot(ctx, this.pane);
                    ctx.setTransform(1, 0, 0, 1, 0, 0);
                    ctx.drawImage(canvas, 0, 0);
                } finally { ctx.restore(); }
                this.drawCalls++;
            }
            if (device && batch) {
                this.gpuSeries += this.pending.length;
                batch.count = 0;
                this.pending.length = 0;
                return;
            }
        } catch (error) {
            if (device) this.fail(this.generation, device.type, message(error));
        }
        // Keep this frame complete even on a synchronous allocation or draw failure.
        for (const draw of this.pending) draw();
        this.canvasSeries += this.pending.length;
        this.pending.length = 0;
    }

    endFrame(): void {
        if (this.listeners.size === 0) return;
        const info = this.info(), prev = this.previous;
        if (prev && prev.active === info.active && prev.requested === info.requested
            && prev.initializing === info.initializing && prev.reason === info.reason
            && prev.drawCalls === info.drawCalls && prev.gpuSeries === info.gpuSeries
            && prev.canvasSeries === info.canvasSeries) return;
        this.previous = info;
        for (const listener of this.listeners) {
            try { listener(info); } catch { /* diagnostic observers cannot break rendering */ }
        }
    }

    dispose(): void {
        ++this.generation;
        this.device?.dispose();
        this.device = null;
        this.batch = null;
        this.pending.length = 0;
        this.listeners.clear();
    }
}
