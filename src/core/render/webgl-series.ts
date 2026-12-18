import { instanceBytes, type SeriesDevice } from './series-batch.js';

// Same instance format and CSS-to-clip transform as the WGSL pipeline.
const vertexSource = `#version 300 es
layout(location=0) in vec4 points;
layout(location=1) in vec3 shape;
layout(location=2) in vec4 topColor;
layout(location=3) in vec4 bottomColor;
uniform vec4 frame;
out vec4 color;
out vec2 local;
out vec3 ring;
void main() {
    vec2 uv = vec2(gl_VertexID & 1, gl_VertexID >> 1);
    vec2 p = mix(points.xy, points.zw, uv.x);
    local = vec2(0);
    ring = vec3(0);
    if (shape.z == 0.0) {
        p.y = mix(p.y, mix(shape.x, shape.y, uv.x), uv.y);
    } else {
        vec2 d = points.zw - points.xy;
        float size = length(d);
        vec2 dir = size > 0.0 ? d / size : vec2(1, 0);
        float r = shape.x * 0.5;
        float pad = shape.z == 2.0 ? r : 0.0;
        local = vec2(mix(-pad, size + pad, uv.x), (2.0 * uv.y - 1.0) * r);
        if (pad > 0.0) ring = vec3(size, shape.y, r);
        p = points.xy + dir * local.x + vec2(-dir.y, dir.x) * local.y;
    }
    gl_Position = vec4(p / frame.xy * vec2(2, -2) + vec2(-1, 1), 0, 1);
    color = mix(topColor, bottomColor, clamp((p.y - frame.z) / max(1.0, frame.w - frame.z), 0.0, 1.0));
}`;

const fragmentSource = `#version 300 es
precision highp float;
in vec4 color;
in vec2 local;
in vec3 ring;
out vec4 pixel;
void main() {
    if (ring.z > 0.0) {
        float dist = length(local - vec2(clamp(local.x, 0.0, ring.x), 0));
        if (dist > ring.z || dist < ring.y) discard;
    }
    pixel = vec4(color.rgb * color.a, color.a);
}`;

export function createWebGLDevice(onLoss: (message: string) => void): SeriesDevice {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2', { premultipliedAlpha: true, antialias: true, depth: false });
    if (!gl) throw new Error('WebGL2 unavailable');
    const program = gl.createProgram();
    const buffer = gl.createBuffer();
    const onLost = () => onLoss('WebGL2 context lost');
    const dispose = () => {
        canvas.removeEventListener('webglcontextlost', onLost);
        gl.deleteBuffer(buffer);
        gl.deleteProgram(program);
        gl.getExtension('WEBGL_lose_context')?.loseContext();
    };
    try {
        if (!program || !buffer) throw new Error('WebGL2 initialization failed');
        for (const [type, source] of [[gl.VERTEX_SHADER, vertexSource], [gl.FRAGMENT_SHADER, fragmentSource]] as const) {
            const shader = gl.createShader(type);
            if (!shader) throw new Error('WebGL2 shader unavailable');
            gl.shaderSource(shader, source);
            gl.compileShader(shader);
            gl.attachShader(program, shader);
            gl.deleteShader(shader);
        }
        gl.linkProgram(program);
        if (!gl.getProgramParameter(program, gl.LINK_STATUS))
            throw new Error(gl.getProgramInfoLog(program) || 'WebGL2 shader initialization failed');
        canvas.addEventListener('webglcontextlost', onLost);
        gl.useProgram(program);
        const uniform = gl.getUniformLocation(program, 'frame');
        gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
        // This detached canvas belongs to one pipeline, so its default VAO
        // retains the attribute bindings between frames.
        for (const [i, size, offset] of [[0, 4, 0], [1, 3, 16], [2, 4, 28], [3, 4, 32]]) {
            gl.enableVertexAttribArray(i);
            gl.vertexAttribPointer(i, size, i < 2 ? gl.FLOAT : gl.UNSIGNED_BYTE, i >= 2, instanceBytes, offset);
            gl.vertexAttribDivisor(i, 1);
        }
        gl.enable(gl.BLEND);
        gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
        let capacity = 0;
        return {
            type: 'webgl2', canvas, dispose,
            paint(batch, frame) {
                if (gl.drawingBufferWidth !== canvas.width || gl.drawingBufferHeight !== canvas.height)
                    throw new Error('WebGL2 drawing buffer unavailable');
                gl.viewport(0, 0, canvas.width, canvas.height);
                gl.clear(gl.COLOR_BUFFER_BIT);
                gl.uniform4fv(uniform, frame);
                if (batch.byteLength > capacity) {
                    capacity = batch.buffer.byteLength;
                    gl.bufferData(gl.ARRAY_BUFFER, capacity, gl.DYNAMIC_DRAW);
                }
                gl.bufferSubData(gl.ARRAY_BUFFER, 0, new Uint8Array(batch.buffer, 0, batch.byteLength));
                gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, batch.count);
            },
        };
    } catch (error) {
        dispose();
        throw error;
    }
}
