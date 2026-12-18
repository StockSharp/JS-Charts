// Demo wiring for the chart UI layer.
//
// It mounts the layer the way a consumer does - one `createChartUi` call - which is what keeps that
// API honest: an option awkward for somebody else is awkward here first. The chart-type switcher is
// wired separately because this page is the one that switches renderings.
//
// The engine is loaded separately and published as the `SSChart` global.
import { ChartTypeSwitcher } from './chart-type-switcher.js';
declare const ChartExamples: typeof import('./demo-workspace.js');
import type { ChartOptions, ChartRenderer, ChartRendererInfo, OrderPlace } from '../core/chart-api.js';
import {
    ChartType,
    allChartTypes,
    createChartUi,
    defaultChartTypePalette,
    isDerivedChartType,
    localChartUiStorage,
    standaloneHost,
    type ChartTypeValue,
} from './ui.js';
import {
    getIndicatorPainterNames,
    hasIndicatorPainter,
    registerIndicatorPainter,
} from './indicators/painters/index.js';

declare const SSChart: any;

// The combined site supplies this factory from the trading demo. The chart
// package remains usable by itself, without a dependency on TradingControls.
type DemoBar = import('./chart-type-switcher.js').ChartTypeSwitcherCandle;
interface DemoWidget {
    readonly chart: import('../core/chart-api.js').IChartApi;
    readonly series: import('../core/chart-api.js').ISeriesApi;
    readonly ui: import('./chart-ui.js').ChartUi;
    readonly chartType: ChartTypeValue;
    readonly drawings: {
        controller: import('../drawings/drawing-controller.js').DrawingController;
        commands: import('../core/interaction/command-stack.js').ICommandStack;
        chooseTool(type: string): void;
        rootEl: HTMLElement;
    };
    setData(bars: readonly DemoBar[]): void;
    update(bar: DemoBar): void;
    refreshTheme(): void;
    onSeriesChanged(handler: (series: import('../core/chart-api.js').ISeriesApi, type: ChartTypeValue) => void): () => void;
}
declare const createDemoChart: (element: HTMLElement, state: {
    storageKey: string; options: ChartOptions; chartType: ChartTypeValue;
}) => DemoWidget;

// The demo speaks English, formats numbers the package's own way and logs its messages. A real
// page passes its own translator, its own price ladder and its own toast.
const demoLanguage = (window as Window & { SSChartDemoLocale?: {
    t: typeof standaloneHost.translate;
} }).SSChartDemoLocale;
const uiHost = demoLanguage ? { ...standaloneHost, translate: demoLanguage.t } : standaloneHost;
const t = uiHost.translate;

// What the legend's chart-type dropdown offers here: everything the switcher implements. A page
// whose toolbar renders fewer buttons passes fewer entries.
const CHART_TYPE_MENU = [
    { value: ChartType.Candle, label: 'Candles', icon: 'bi bi-bar-chart-fill' },
    { value: ChartType.Bar, label: 'Bars', icon: 'bi bi-bar-chart-line' },
    { value: ChartType.Line, label: 'Line', icon: 'bi bi-graph-up' },
    { value: ChartType.Area, label: 'Area', icon: 'bi bi-graph-up-arrow' },
    { value: ChartType.HeikinAshi, label: 'Heikin-Ashi', icon: 'bi bi-bar-chart-steps' },
    { value: ChartType.Renko, label: 'Renko', icon: 'bi bi-grid-3x3' },
    { value: ChartType.PointFigure, label: 'Point and Figure', icon: 'bi bi-x-diamond' },
];

// Plugin surface for applications that consume the browser bundles. Module
// consumers can import the same functions from indicators/painters/index.ts.
Object.assign((window as any).SSChart, {
    registerIndicatorPainter,
    hasIndicatorPainter,
    getIndicatorPainterNames,
});

function boot() {
    const S = (window as any).SampleData;
    const container = document.getElementById('chartContainer');
    if (!container || !S) return;

    // Light / dark chart palettes. The page chrome re-themes automatically via
    // terminal.css's [data-bs-theme] CSS vars; the chart canvases (main chart +
    // every sub-pane) are re-coloured explicitly by applyTheme().
    interface ChartPalette {
        surf: string; text: string; grid: string; border: string;
        cross: string; crossLabel: string; up: string; down: string;
    }
    type ThemeName = 'dark' | 'light';
    const THEMES: Record<ThemeName, ChartPalette> = {
        dark:  { surf: '#14181f', text: '#a8b4c3', grid: '#222832', border: '#303843', cross: '#66768a', crossLabel: '#4272ce', up: '#20b49a', down: '#ee6871' },
        light: { surf: '#ffffff', text: '#596778', grid: '#edf0f4', border: '#dde2e8', cross: '#a8b3c2', crossLabel: '#2359bd', up: '#0a9683', down: '#de4c57' },
    };
    const params = new URLSearchParams(location.search);
    const requested = params.get('indicators');
    const studies = requested === 'overlay' || requested === 'panes' || requested === 'classic' ? requested : null;
    const showcase = !!studies || document.body.hasAttribute('data-showcase') || params.has('drawings')
        || params.has('example') || params.has('tool');
    const classic = !showcase || studies === 'classic';
    let themeName: ThemeName = showcase && localStorage.getItem('sschart.demo.theme') !== 'dark' ? 'light' : 'dark';
    function themeChrome(): void {
        document.documentElement.dataset.bsTheme = themeName;
        const toggle = document.getElementById('themeBtn')!;
        toggle.innerHTML = themeName === 'light' ? '<i class="bi bi-moon"></i>' : '<i class="bi bi-sun"></i>';
        toggle.title = t(themeName === 'light' ? 'Dark theme' : 'Light theme');
        toggle.setAttribute('aria-label', toggle.title);
    }
    themeChrome();
    const chartTheme = (p: ChartPalette) => ({
        layout: { background: { type: 'solid', color: p.surf }, textColor: p.text, fontFamily: "'Segoe UI',sans-serif", fontSize: 12, attributionLogo: false },
        grid: { vertLines: { color: p.grid }, horzLines: { color: p.grid } },
        rightPriceScale: { borderColor: p.border },
        leftPriceScale: { borderColor: p.border },
            timeScale: { borderColor: p.border, timeVisible: true, secondsVisible: false, locale: document.documentElement.lang || 'en-GB' },
        crosshair: { mode: SSChart.CrosshairMode.Normal,
                     vertLine: { color: p.cross, labelBackgroundColor: p.crossLabel },
                     horzLine: { color: p.cross, labelBackgroundColor: p.crossLabel } },
    });

    const mode = document.querySelector<HTMLSelectElement>('#rendererMode');
    const status = document.querySelector<HTMLOutputElement>('#rendererStatus');
    const query = params.get('renderer');
    const renderer: ChartRenderer = query === 'webgpu' || query === 'webgl2' || query === 'canvas' ? query : 'auto';
    const palette = THEMES[themeName];
    const options = { ...chartTheme(palette), renderer };
    const initialType = allChartTypes.find(type => type === params.get('type')) ?? ChartType.Candle;
    const widget = document.body.hasAttribute('data-chart-widget') ? createDemoChart(container, {
        storageKey: 'sschart:demo:daily:' + (studies ?? 'chart'), options, chartType: initialType,
    }) : null;
    const chart = widget?.chart ?? SSChart.createChart(container, options);
    if (mode && status) {
        const names = { webgpu: 'WebGPU', webgl2: 'WebGL2', canvas: 'Canvas' };
        const updateStatus = (info: ChartRendererInfo) => {
            status.value = info.initializing ? t('Starting…') : names[info.active];
            status.dataset.gpu = String(info.gpuSeries > 0);
            const calls = t(info.drawCalls === 1 ? '{0} GPU draw' : '{0} GPU draws', String(info.drawCalls));
            status.title = [info.reason, t('{0} GPU series, {1} Canvas series, {2}', String(info.gpuSeries), String(info.canvasSeries), calls)]
                .filter(Boolean).join('\n');
        };
        mode.value = renderer;
        updateStatus(chart.rendererInfo());
        chart.subscribeRendererChange(updateStatus);
        mode.addEventListener('change', () => chart.applyOptions({ renderer: mode.value }));
    }
    const live = S.candles.map((c: any) => ({ time: c.time, open: c.open, high: c.high, low: c.low, close: c.close, volume: c.vol, levels: c.levels }));
    function quote(): void {
        const close = live[live.length - 1].close;
        const change = (close / live[live.length - 2].close - 1) * 100;
        const label = document.getElementById('lastChange')!;
        document.getElementById('lastClose')!.textContent = close.toFixed(2);
        label.textContent = (change > 0 ? '+' : '') + change.toFixed(2) + '%';
        label.dataset.direction = change < 0 ? 'down' : 'up';
    }
    quote();

    function rememberType(type: ChartTypeValue): void {
        const url = new URL(location.href);
        if (url.protocol !== 'file:' && url.searchParams.get('type') !== type) {
            url.searchParams.set('type', type);
            history.replaceState(null, '', url.href);
        }
    }

    // Only the engine-only demo has its own series, UI and type selector.
    // On the combined site all three, including live study updates, belong to the widget.
    const view = widget ?? (() => {
        let candleSeries = chart.addSeries(SSChart.CandlestickSeries, {
            upColor: palette.up, downColor: palette.down, borderVisible: false, wickUpColor: palette.up, wickDownColor: palette.down,
        });
        const volumeSeries = chart.addSeries(SSChart.HistogramSeries, {
            priceScaleId: '', priceFormat: { type: 'volume' }, lastValueVisible: classic,
        });
        try { volumeSeries.priceScale().applyOptions({ scaleMargins: { top: 0.82, bottom: 0 } }); } catch { /* */ }
        const volColor = (c: any) => (c.close >= c.open ? 'rgba(12,155,134,0.34)' : 'rgba(224,83,98,0.32)');
        candleSeries.setData(live);
        volumeSeries.setData(live.map((c: any) => ({ time: c.time, value: c.volume, color: volColor(c) })));
        chart.timeScale().fitContent();

        // The whole UI layer in one call: pane chrome, indicator engine and renderer, the three
        // controllers, the legend, the picker and the right-click menu, wired in the order that works.
        // The dialog's markup is this page's own, server-rendered and localised, so it is handed over
        // rather than built; a page with none omits it and gets one.
        const dialogEl = document.getElementById('indicatorModal');
        const ui = createChartUi(chart, {
            container,
            host: uiHost,
            priceSource: candleSeries,
            chartTypes: CHART_TYPE_MENU,
            storage: localChartUiStorage('sschart'),
            dialogRoot: dialogEl ?? undefined,
        });
        const { engine, legend, dialog, menu } = ui;
        ui.setCandles(live);

        // "+ Pane" toolbar button and the main chart's right-click "Add pane…" open
        // the picker with the target preset to a NEW pane — picking a study and
        // pressing Add then creates the pane with that study in it (so the pane is
        // labelled by its indicator, and cancelling leaves no empty pane behind).
        const addNewPane = () => dialog.showForPane('__new__');

        // Chart-type switcher, driven by the legend's per-pane chart-type dropdown.
        const typeSwitcher = new ChartTypeSwitcher({
            chart,
            series: candleSeries,
            initialType: ChartType.Candle,
            availableTypes: allChartTypes,
            palette: defaultChartTypePalette,
            host: uiHost,
        });
        typeSwitcher.setRawCandles(live);   // shares the ref, so it always rebuilds from the live window
        // The one place that learns a switch happened, so nothing has to patch a method to find out.
        typeSwitcher.onSeriesChanged(series => {
            candleSeries = series;
            menu.setPriceSource(series);
        });
        const priceType = document.getElementById('priceType') as HTMLSelectElement;
        for (const item of CHART_TYPE_MENU) priceType.add(new Option(item.label, item.value));
        legend.onChartTypeChange = (value: string) => {
            const type = value as ChartTypeValue;
            priceType.value = type;
            typeSwitcher.switchType(type);
            rememberType(type);
            // Renko / P&F own one stable streaming transform. The visible custom
            // series and indicators therefore consume identical boxes/columns while
            // live replacements rewind only their provisional tail.
            const derived = isDerivedChartType(type);
            const indicatorCandles = typeSwitcher.getIndicatorCandles();
            engine.setCandles(indicatorCandles, { rewindableTail: derived });
            legend.setRawCandles(indicatorCandles);
            if (derived) volumeSeries.setData([]);
            else volumeSeries.setData(live.map((c: any) => ({ time: c.time, value: c.volume, color: volColor(c) })));
        };

        priceType.onchange = () => {
            legend.setChartType(priceType.value);
            legend.onChartTypeChange!(priceType.value);
            priceType.blur();
        };
        const requestedType = params.get('type');
        if (requestedType && CHART_TYPE_MENU.some(item => item.value === requestedType)) {
            legend.setChartType(requestedType);
            legend.onChartTypeChange(requestedType);
        }

        // Toolbar buttons.
        const addBtn = document.getElementById('addIndicatorBtn');
        if (addBtn) addBtn.addEventListener('click', () => dialog.show());
        const addPaneBtn = document.getElementById('addPaneBtn');
        if (addPaneBtn) addPaneBtn.addEventListener('click', addNewPane);
        return {
            ui,
            get series() { return candleSeries; },
            get chartType() { return typeSwitcher.getCurrentType(); },
            onSeriesChanged: typeSwitcher.onSeriesChanged.bind(typeSwitcher),
            update(bar: DemoBar) {
                const derived = isDerivedChartType(typeSwitcher.getCurrentType());
                typeSwitcher.updatePrice(bar);
                if (!derived) volumeSeries.update({ time: bar.time, value: bar.volume, color: volColor(bar) });
                engine.onLiveUpdate();
                legend.setRawCandles(typeSwitcher.getIndicatorCandles());
            },
        };
    })();
    if (widget) {
        widget.setData(live);
        widget.onSeriesChanged((_series, type) => rememberType(type));
    }
    const { ui } = view;
    const { engine, legend } = ui;
    engine.subscribeChange(() => { if (themeName !== 'dark') applyTheme(); });
    if (classic && SSChart.createSeriesMarkers && S.markers) {
        const markers = S.markers.map((marker: { text: string }) => ({ ...marker, text: t(marker.text) }));
        SSChart.createSeriesMarkers(view.series, markers);
        view.onSeriesChanged(series => SSChart.createSeriesMarkers(series, markers));
    }

    const ranges = document.querySelectorAll<HTMLButtonElement>('[data-range]');
    ranges.forEach(btn => btn.onclick = () => {
        const days = Number(btn.dataset.range);
        if (days) chart.timeScale().setVisibleRange({ from: live[live.length - days].time, to: live[live.length - 1].time });
        else chart.timeScale().fitContent();
    });
    chart.timeScale().subscribeVisibleTimeRangeChange(() => {
        const r = chart.timeScale().getVisibleRange();
        if (!r) return;
        ranges.forEach(btn => {
            const days = Number(btn.dataset.range);
            const selected = days ? r.from === live[live.length - days].time && r.to === live[live.length - 1].time
                : r.from <= live[0].time && r.to >= live[live.length - 1].time;
            btn.setAttribute('aria-pressed', String(selected));
        });
    });

    // Theme toggle: flips the page chrome (terminal.css [data-bs-theme] vars) and
    // re-colours every chart canvas — main chart + candle series + all sub-panes.
    function applyTheme() {
        const p = THEMES[themeName];
        themeChrome();
        // One engine option bag goes to the main chart and to every sub-pane adapter, each
        // reading only the keys it owns. The annotation sits on the variable, not on
        // chartTheme's return, so keys the engine ignores stay in the literal untouched.
        const opts: ChartOptions = chartTheme(p);
        chart.applyOptions(opts);
        if (widget) widget.refreshTheme();
        else view.series.applyOptions({ upColor: p.up, downColor: p.down, wickUpColor: p.up, wickDownColor: p.down });
        ui.paneManager.getPanes().forEach((id: string) => {
            const pane = ui.paneManager.getChart(id);
            if (pane) pane.applyOptions(opts);
        });
    }
    const themeBtn = document.getElementById('themeBtn');
    if (themeBtn) themeBtn.addEventListener('click', () => {
        themeName = themeName === 'dark' ? 'light' : 'dark';
        applyTheme();
        if (showcase) localStorage.setItem('sschart.demo.theme', themeName);
    });

    // Use the same editable studies as the picker. Each preset starts from a clean chart.
    if (classic) {
        engine.add('BollingerBands', { length: 20, stdDev: 2 });
        engine.add('RelativeStrengthIndex', { length: 14 });
    } else if (studies) {
        engine.add('BollingerBands', { length: 20 }, '__main__');
        engine.add('ExponentialMovingAverage', { length: 9 }, '__main__');
        engine.add('SimpleMovingAverage', { length: 50 }, '__main__');
        if (studies === 'overlay') {
            engine.add('VolumeWeightedMovingAverage', { length: 30 }, '__main__');
            engine.add('WeightedMovingAverage', { length: 100 }, '__main__');
            engine.add('ParabolicSar', {}, '__main__');
        } else {
            const rsi = engine.add('RelativeStrengthIndex', { length: 14 }, '__new__');
            if (rsi?.paneId) engine.add('MoneyFlowIndex', { length: 14 }, rsi.paneId, { priceScaleId: 'right' });
            engine.add('MovingAverageConvergenceDivergenceHistogram', {}, '__new__');
            engine.add('StochasticOscillator', { kLength: 14, dLength: 3 }, '__new__');
            // Reserve half the available height for the price. Leave the dividers draggable.
            const height = Math.max(64, Math.min(160, Math.floor((container.clientHeight - 22) / 6)));
            for (const pane of chart.panes()) {
                if (pane.id() === 'main') continue;
                pane.applyOptions({ height });
                pane.priceScale('right').applyOptions({ scaleMargins: { top: Math.max(0.2, 24 / height), bottom: 0.1 } });
            }
        }
        const label = document.querySelector<HTMLElement>('.data-source')!;
        const describe = () => {
            const count = chart.panes().length;
        label.textContent = t(count === 1 ? '{0} indicators · {1} pane' : '{0} indicators · {1} panes',
            String(engine.getIndicators().length), String(count));
        };
        engine.subscribeChange(describe);
        describe();
    }
    if (studies) {
        // The catalog's bright defaults target a black chart. Keep the preset
        // readable on white, without overriding any subsequent user edits.
        const colors: Record<string, string[]> = {
            BollingerBands: ['#6887b8', '#4978b8', '#6887b8'],
            ExponentialMovingAverage: ['#d58428'],
            SimpleMovingAverage: ['#8658c9'],
            VolumeWeightedMovingAverage: ['#009485'],
            WeightedMovingAverage: ['#cb516c'],
            ParabolicSar: ['#416dc6'],
            RelativeStrengthIndex: ['#875bc9'],
            MoneyFlowIndex: ['#d68127'],
            MovingAverageConvergenceDivergenceHistogram: ['#397dd1', '#d68127', '#7aa6ca'],
            StochasticOscillator: ['#008f88', '#cc547a'],
        };
        for (const entry of engine.getIndicators()) {
            const palette = colors[entry.type];
            if (!palette) continue;
            Object.keys(engine.getOutputStyles(entry.id) || {}).forEach((key, index) => {
                if (palette[index]) engine.setOutputStyle(entry.id, key, { color: palette[index] });
            });
            for (const series of entry.seriesRefs) series.applyOptions({ lastValueVisible: false });
        }
    }
    legend.refresh();
    const candles = () => view.chartType === ChartType.Candle ? live : null;
    const initialExample = showcase && !studies && !params.has('type');
    if (widget) {
        const { drawings } = widget;
        document.dispatchEvent(new CustomEvent('stocksharp:chart-panel', {
            detail: {
                widget, chart, candles, series: () => widget.series, tools: drawings.controller,
                commands: drawings.commands, toolbar: drawings.rootEl, initialExample,
            },
        }));
    } else ChartExamples.mount(chart, () => view.series, { candles, initialExample });

    // ---- realtime feed: mutate the shared array in place; time-aligned studies
    //      consume append/replace patches through the incremental runtime ----
    const feed = S.makeFeed();
    let timer: any = null;
    function step() {
        const bar = feed.next(5);
        const lv = S.levelsFor(bar);   // per-bar volume-by-price for the footprint (cluster / box) types
        const next = { time: bar.time, open: bar.open, high: bar.high, low: bar.low, close: bar.close, volume: bar.vol, levels: lv };
        if (live[live.length - 1].time === next.time) live[live.length - 1] = next;
        else live.push(next);
        view.update(next);
        try { chart.timeScale().scrollToRealTime(); } catch { /* */ }
        quote();
    }
    const rtBtn = document.getElementById('realtimeBtn');
    if (rtBtn) rtBtn.addEventListener('click', () => {
        if (timer) { clearInterval(timer); timer = null; rtBtn.classList.remove('on'); }
        else { timer = setInterval(step, 350); rtBtn.classList.add('on'); }
        rtBtn.setAttribute('aria-pressed', String(timer !== null));
        rtBtn.querySelector('i')!.className = timer ? 'bi bi-pause-fill' : 'bi bi-play-fill';
        rtBtn.querySelector('span')!.textContent = t(timer ? 'Pause' : 'Play');
    });

    // ---- Resting order lines with a buy/sell side, driven by the chart's OWN order engine — the one
    //      the terminal uses. Each line is `draggable`, so the chart owns the whole gesture: hover it
    //      (ns-resize), drag it up/down (autoscale frozen + label anchored so it stays WYSIWYG,
    //      pinned to the edge if it leaves the view), release to commit. The "✕" cancels it.
    //      Placement is terminal-style: HOLD Ctrl → a neutral amber "⊕ ORDER" preview tracks the
    //      cursor (side not decided yet); Ctrl+click opens a Buy/Sell chooser at that price — the
    //      terminal does the same with its right-click "Buy at price / Sell at price" menu.
    (function orderLineDemo() {
        const fmt = (p: number) => p.toFixed(2);
        const snap = (p: number) => Math.round(p * 100) / 100;
        const BUY = '#00c853';
        const SELL = '#ff3d57';

        type RestingOrder = { price: number; side: string; color: string };
        const orders = new Set<RestingOrder>();

        function attachOrder(order: RestingOrder): void {
            const { price, side, color } = order;
            let line: any;
            const candleSeries = view.series;
            line = candleSeries.createPriceLine({
                price, color, lineWidth: 2, axisLabelVisible: true, draggable: true,
                title: `${side} @ ${fmt(price)}`,
                onDrag: (p: number) => line.applyOptions({ title: `${side} @ ${fmt(p)}` }),
                onDragCommit: (p: number) => {
                    order.price = p;
                    line.applyOptions({ title: `${side} @ ${fmt(p)}` });
                },
                onClose: () => {
                    orders.delete(order);
                    candleSeries.removePriceLine(line);
                },
            });
        }

        function addOrder(price: number, side: string, color: string): void {
            const order = { price, side, color };
            orders.add(order);
            attachOrder(order);
        }
        view.onSeriesChanged(() => orders.forEach(attachOrder));

        const ref = snap(live[live.length - 1]?.close ?? 100);
        if (classic) {
            addOrder(snap(ref - 3), t('Buy'), BUY);
            addOrder(snap(ref + 3), t('Sell'), SELL);
        }

        // Order placement is the CHART's feature: hold Ctrl and the chart shows its own neutral amber
        // "⊕ ORDER" preview; on the click it EMITS an OrderPlace signal. The chart does not form the
        // order — the demo (the host) catches the signal and creates the line, choosing the side from
        // the mouse button (Ctrl + LEFT → Buy / green, Ctrl + RIGHT → Sell / red).
        chart.setOrderPlacement({ modifier: 'ctrl', title: t('ORDER') });
        chart.subscribeOrderPlace((e: OrderPlace) => {
            const price = snap(e.price);
            if (e.button === 2) addOrder(price, t('Sell'), SELL);
            else addOrder(price, t('Buy'), BUY);
        });
    })();
}

if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
else boot();
