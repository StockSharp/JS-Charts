import type { CandlestickData, IChartApi, ISeriesApi } from '../core/chart-api.js';
import type { ICommandStack } from '../core/interaction/command-stack.js';
import type { DrawingController } from '../drawings/drawing-controller.js';
import type { DrawingOptions, DrawingPoint } from '../drawings/drawing-model.js';

type Engine = typeof import('../index.js');
export interface DrawingDemoOptions {
    candles?: () => readonly CandlestickData[] | null;
    initialExample?: boolean;
}
export interface DrawingTarget {
    chart: IChartApi;
    series: () => Pick<ISeriesApi, 'coordinateToPrice'> | null;
    tools: DrawingController;
    commands: ICommandStack;
}

// The terminal persists drawings between visits. Use a reserved ID prefix
// so loading a different sample also replaces a restored sample, never a user's mark.
const examplePrefix = 'sschart-demo-example-';

// Translate the sample geometry once. From then on the drawing is attached to
// actual time and price coordinates, including on an ordinal or derived series.
function anchors(target: DrawingTarget, candles?: readonly CandlestickData[] | null): DrawingPoint[] {
    const { chart } = target;
    const time = chart.timeScale();
    const range = time.getVisibleRange();
    if (candles && candles.length > 143 && range && range.from <= candles[0].time && range.to >= candles[143].time) {
        return [0, 6, 12, 28, 52, 76, 101, 121, 143].map((index, i) => ({
            time: candles[index].time, price: i % 2 ? candles[index].high : candles[index].low,
        }));
    }
    const source = target.series();
    if (!source || !range) return [];
    const size = chart.panes()[0].getSize();
    const left = time.timeToCoordinate(range.from), right = time.timeToCoordinate(range.to);
    if (!size.height || left === null || right === null || right <= left) return [];
    const points: DrawingPoint[] = [];
    for (const [x, y] of [[.06,.78], [.14,.55], [.23,.68], [.35,.33], [.45,.49],
        [.56,.17], [.67,.51], [.78,.32], [.91,.63]]) {
        const at = time.coordinateToTime(left + x * (right - left));
        const price = source.coordinateToPrice(size.height * y);
        if (at === null || price === null) return [];
        points.push({ time: at, price });
    }
    return points;
}

function exampleGroups(t: Engine['BuiltInDrawingType']): Record<string, [string, number[]][]> {
    return {
        waves: [[t.ElliottImpulse, [0, 1, 2, 3, 4, 5]], [t.ElliottCorrection, [5, 6, 7, 8]]],
        harmonic: [[t.HarmonicXABCD, [2, 5, 6, 7, 8]]],
        fork: [[t.AndrewsPitchfork, [4, 5, 6]]],
        channel: [[t.ParallelChannel, [2, 8, 5]]],
        arc: [[t.Arc, [2, 8, 5]]],
        fib: [[t.FibonacciArcs, [6, 5]]],
    };
}

export function syncPresets(engine: Engine, tools?: DrawingController): void {
    const groups = exampleGroups(engine.BuiltInDrawingType);
    const types = tools?.drawings().filter(d => d.id.startsWith(examplePrefix)).map(d => d.type).join(',');
    document.querySelectorAll<HTMLButtonElement>('[data-example]').forEach(btn => {
        const sample = groups[btn.dataset.example!];
        btn.setAttribute('aria-pressed', String(sample?.map(([type]) => type).join(',') === types));
    });
}

export function loadPreset(engine: Engine, target: DrawingTarget, name: string, candles?: readonly CandlestickData[] | null): boolean {
    const t = engine.BuiltInDrawingType;
    const presets = exampleGroups(t);
    if (!Object.hasOwn(presets, name)) return false;
    const points = anchors(target, candles);
    if (points.length !== 9) return false;
    const { tools, commands } = target;
    tools.cancelCreation();
    commands.transaction('Load drawing example', () => {
        // Preserve hand-drawn annotations and the terminal's saved layouts.
        for (const item of tools.drawings()) {
            if (item.id.startsWith(examplePrefix) && !item.locked) tools.remove(item.id);
        }
        for (const [type, indices] of presets[name]) {
            const options: DrawingOptions | undefined = type === t.ElliottCorrection ? { originVisible: false, color: '#3584e5' }
                : type === t.ElliottImpulse ? { color: '#df8b17' } : undefined;
            const base = examplePrefix + type;
            let id = base;
            for (let i = 2; tools.has(id); i++) id = base + '-' + i;
            tools.create(type, indices.map(i => points[i]), { id, options });
        }
    });
    return true;
}

export function bindPresets(onSelect: (name: string) => void): void {
    const select = document.getElementById('drawExample') as HTMLSelectElement;
    document.querySelectorAll<HTMLButtonElement>('[data-example]').forEach(btn => {
        btn.onclick = () => onSelect(btn.dataset.example!);
    });
    select.onchange = () => {
        onSelect(select.value);
        select.value = '';
        select.blur();
    };
}

/** The demo uses the same public SSChart global as a standalone host. */
export function mountDrawingTools(
    engine: Engine,
    chart: IChartApi,
    series: DrawingTarget['series'],
    options: DrawingDemoOptions,
): void {
    const button = (id: string) => document.getElementById(id) as HTMLButtonElement;
    const picker = document.getElementById('drawTool') as HTMLSelectElement;
    const status = document.getElementById('drawStatus')!;
    const undo = button('drawUndo');
    const redo = button('drawRedo');
    const clear = button('drawClear');
    const remove = button('drawDelete');
    const finish = button('drawFinish');
    const cancel = button('drawCancel');
    const tools = new engine.DrawingController({ chart });
    const commands = chart.commandStack();
    const target = { chart, series, tools, commands };
    const t = engine.BuiltInDrawingType;
    const registered = engine.getDrawingTypes();
    const quick = document.querySelectorAll<HTMLButtonElement>('[data-tool]');
    picker.options[0].text = 'All tools (' + registered.length + ')';
    for (const type of registered)
        picker.append(new Option(engine.getDrawingDefinition(type)!.name, type));

    const selected = () => {
        const primitive = chart.interactionState().selected?.primitive;
        if (!(primitive instanceof engine.InteractiveDrawingPrimitive)) return undefined;
        const { id } = primitive.instance();
        return tools.ownsPrimitive(id, primitive) ? tools.get(id) : undefined;
    };
    function sync(): void {
        const active = tools.creation();
        const current = selected();
        const history = commands.snapshot();
        const drawings = tools.drawings();
        const count = drawings.length;
        syncPresets(engine, tools);
        quick.forEach(btn => btn.setAttribute('aria-pressed', String(active?.type === btn.dataset.tool)));
        document.body.classList.toggle('placing', !!active);
        undo.disabled = !history.canUndo;
        redo.disabled = !history.canRedo;
        clear.disabled = count === 0;
        remove.disabled = !current;
        cancel.hidden = !active;
        const stroke = active && engine.getDrawingDefinition(active.type)?.placement === 'stroke';
        finish.hidden = !active || !!stroke || active.minimumPoints === active.maximumPoints;
        finish.disabled = !active || active.points.length < active.minimumPoints;
        picker.value = active?.type ?? '';
        let message = 'Select a tool to start drawing';
        if (stroke) {
            message = 'Drag on the chart to draw';
        } else if (active) {
            const progress = active.type === t.Polyline
                ? String(active.points.length) : `${active.points.length}/${active.maximumPoints}`;
            message = `${engine.getDrawingDefinition(active.type)!.name} · ${progress}`;
        } else if (current) {
            message = `${engine.getDrawingDefinition(current.type)!.name} · Drag any handle`;
        } else if (count) {
            message = `${count} ${count === 1 ? 'drawing' : 'drawings'} · Select a line to edit`;
        }
        if (status.textContent !== message) status.textContent = message;
    }
    function example(name: string): void {
        if (!loadPreset(engine, target, name, options.candles?.())) status.textContent = 'Waiting for chart data';
    }
    function choose(type: string): void {
        tools.cancelCreation();
        if (!type || !registered.includes(type)) return;
        if (type === t.Text || type === t.Note) {
            const text = window.prompt('Label text')?.trim();
            if (!text) { sync(); return; }
            tools.beginCreation(type, { options: { text } });
        } else tools.beginCreation(type);
        picker.blur();
    }
    picker.onchange = () => choose(picker.value);
    quick.forEach(btn => btn.onclick = () => {
        const type = btn.dataset.tool!;
        choose(tools.creation()?.type === type ? '' : type);
    });
    bindPresets(example);
    document.addEventListener('keydown', e => {
        if (e.key === 'Escape' && tools.creation()) tools.cancelCreation();
    });
    finish.onclick = () => tools.finishCreation();
    cancel.onclick = () => tools.cancelCreation();
    clear.onclick = () => { tools.cancelCreation(); tools.clear(); };
    undo.onclick = () => { tools.cancelCreation(); commands.undo(); };
    redo.onclick = () => { tools.cancelCreation(); commands.redo(); };
    remove.onclick = () => { const item = selected(); if (item) tools.remove(item.id); };
    tools.subscribeCreation(sync);
    commands.subscribe(sync);
    chart.subscribeInteractionStateChange(sync);
    sync();

    // Expose the example to the browser console so visitors can try the controller API.
    Object.assign(window, { demoDrawings: tools });
    const params = new URLSearchParams(location.search);
    const requested = params.get('example') ?? 'waves';
    if (params.get('tool') && registered.includes(params.get('tool')!)) {
        choose(params.get('tool')!);
    } else if (options.initialExample || params.has('example')) {
        const open = () => {
            example(Object.hasOwn(exampleGroups(t), requested) ? requested : 'waves');
            commands.clear();
        };
        if (options.initialExample) open();
        else requestAnimationFrame(open);
    }
}
