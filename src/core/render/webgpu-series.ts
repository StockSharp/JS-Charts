import { instanceBytes, type SeriesDevice } from './series-batch.js';

// lib.dom declares the WebGPU interfaces but omits these runtime flag sets
// and the canvas overload in some TypeScript releases.
declare const GPUBufferUsage: Readonly<Record<'UNIFORM' | 'VERTEX' | 'COPY_DST', number>>;
declare const GPUTextureUsage: Readonly<Record<'RENDER_ATTACHMENT', number>>;

const shader = `
@group(0) @binding(0) var<uniform> frame: vec4f;

struct Vertex {
    @builtin(position) position: vec4f,
    @location(0) color: vec4f,
    @location(1) local: vec2f,
    @location(2) ring: vec3f,
};

@vertex fn vertexMain(
    @builtin(vertex_index) id: u32,
    @location(0) points: vec4f, @location(1) shape: vec3f,
    @location(2) top: vec4f, @location(3) bottom: vec4f
) -> Vertex {
    let uv = vec2f(f32(id & 1u), f32(id >> 1u));
    var p = mix(points.xy, points.zw, uv.x);
    var out: Vertex;
    if (shape.z == 0.0) {
        p.y = mix(p.y, mix(shape.x, shape.y, uv.x), uv.y);
    } else {
        let d = points.zw - points.xy;
        let size = length(d);
        let dir = select(vec2f(1, 0), d / max(size, 0.00001), size > 0.0);
        let r = shape.x * 0.5;
        let pad = select(0.0, r, shape.z == 2.0);
        out.local = vec2f(mix(-pad, size + pad, uv.x), (2.0 * uv.y - 1.0) * r);
        if (pad > 0.0) { out.ring = vec3f(size, shape.y, r); }
        p = points.xy + dir * out.local.x + vec2f(-dir.y, dir.x) * out.local.y;
    }
    out.position = vec4f(p / frame.xy * vec2f(2, -2) + vec2f(-1, 1), 0, 1);
    out.color = mix(top, bottom, clamp((p.y - frame.z) / max(1.0, frame.w - frame.z), 0.0, 1.0));
    return out;
}

@fragment fn fragmentMain(in: Vertex) -> @location(0) vec4f {
    if (in.ring.z > 0.0) {
        let dist = length(in.local - vec2f(clamp(in.local.x, 0.0, in.ring.x), 0));
        if (dist > in.ring.z || dist < in.ring.y) { discard; }
    }
    return vec4f(in.color.rgb * in.color.a, in.color.a);
}
`;

export async function createWebGPUDevice(onLoss: (message: string) => void,
                                         cancelled: () => boolean): Promise<SeriesDevice | null> {
    if (typeof navigator === 'undefined' || !navigator.gpu) throw new Error('WebGPU unavailable');
    const gpu = navigator.gpu;
    const adapter = await gpu.requestAdapter();
    if (cancelled()) return null;
    if (!adapter) throw new Error('No WebGPU adapter');
    const device = await adapter.requestDevice();
    let disposed = false;
    let context: GPUCanvasContext | null = null;
    let vertices: GPUBuffer | undefined;
    let msaa: GPUTexture | undefined;
    const onError = (event: GPUUncapturedErrorEvent) => {
        event.preventDefault();
        if (!disposed) onLoss(event.error.message);
    };
    const dispose = () => {
        if (disposed) return;
        disposed = true;
        device.removeEventListener('uncapturederror', onError);
        context?.unconfigure();
        vertices?.destroy();
        msaa?.destroy();
        device.destroy();
    };
    if (cancelled()) { dispose(); return null; }

    device.addEventListener('uncapturederror', onError);
    void device.lost.then((info) => { if (!disposed) onLoss(info.message || 'WebGPU device lost'); });
    try {
        const canvas = document.createElement('canvas');
        context = canvas.getContext('webgpu') as GPUCanvasContext | null;
        if (!context) throw new Error('WebGPU canvas unavailable');
        const format = gpu.getPreferredCanvasFormat();
        const module = device.createShaderModule({ code: shader });
        const blend: GPUBlendComponent = { srcFactor: 'one', dstFactor: 'one-minus-src-alpha' };
        const pipeline = await device.createRenderPipelineAsync({
            label: 'SSChart series',
            layout: 'auto',
            vertex: { module, entryPoint: 'vertexMain', buffers: [{
                arrayStride: instanceBytes, stepMode: 'instance',
                attributes: [
                    { shaderLocation: 0, offset: 0, format: 'float32x4' },
                    { shaderLocation: 1, offset: 16, format: 'float32x3' },
                    { shaderLocation: 2, offset: 28, format: 'unorm8x4' },
                    { shaderLocation: 3, offset: 32, format: 'unorm8x4' },
                ],
            }] },
            fragment: { module, entryPoint: 'fragmentMain', targets: [
                { format, blend: { color: blend, alpha: blend } },
            ] },
            primitive: { topology: 'triangle-strip' },
            multisample: { count: 4 },
        });
        if (cancelled()) { dispose(); return null; }
        context.configure({ device, format, alphaMode: 'premultiplied' });
        const uniform = device.createBuffer({ size: 16, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
        const group = device.createBindGroup({
            layout: pipeline.getBindGroupLayout(0),
            entries: [{ binding: 0, resource: { buffer: uniform } }],
        });

        return {
            type: 'webgpu', canvas, dispose,
            paint(batch, frame) {
                const { width, height } = canvas;
                if (Math.max(width, height) > device.limits.maxTextureDimension2D)
                    throw new Error('Chart exceeds WebGPU texture limit');
                if (!msaa || msaa.width !== width || msaa.height !== height) {
                    msaa?.destroy();
                    msaa = device.createTexture({
                        size: [width, height], format, sampleCount: 4, usage: GPUTextureUsage.RENDER_ATTACHMENT,
                    });
                }
                if (!vertices || vertices.size < batch.byteLength) {
                    vertices?.destroy();
                    vertices = device.createBuffer({
                        size: batch.buffer.byteLength, usage: GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST,
                    });
                }
                device.queue.writeBuffer(uniform, 0, frame);
                device.queue.writeBuffer(vertices, 0, batch.buffer, 0, batch.byteLength);
                const encoder = device.createCommandEncoder();
                const pass = encoder.beginRenderPass({ colorAttachments: [{
                    view: msaa.createView(), resolveTarget: context!.getCurrentTexture().createView(),
                    loadOp: 'clear', clearValue: [0, 0, 0, 0], storeOp: 'discard',
                }] });
                pass.setPipeline(pipeline);
                pass.setBindGroup(0, group);
                pass.setVertexBuffer(0, vertices);
                pass.draw(4, batch.count);
                pass.end();
                device.queue.submit([encoder.finish()]);
            },
        };
    } catch (error) {
        dispose();
        throw error;
    }
}
