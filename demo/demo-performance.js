/* Browser benchmark for the public SSChart bundle. Each measured frame
   requests one price change or pan on the same deterministic time series. */
(() => {
    'use strict';
    const el = id => document.getElementById(id);
    const t = window.SSChartDemoLocale?.t
        ?? ((key, ...args) => key.replace(/\{(\d+)\}/g, (token, n) => args[n] ?? token));
    const params = new URLSearchParams(location.search);
    const scenario = ['pan', 'stream', 'line'].includes(params.get('case')) ? params.get('case') : 'pan';
    const line = scenario === 'line';
    const stream = scenario === 'stream';
    const count = line ? 1_000_000 : 100_000;
    const names = { canvas: 'Canvas', webgl2: 'WebGL2', webgpu: 'WebGPU' };
    const mode = el('rendererMode'), size = el('visibleCount'), run = el('runTest'), compare = el('compareAll');
    const chartHost = el('benchChart'), graph = el('frameGraph');
    const frame = () => new Promise(resolve => requestAnimationFrame(resolve));
    const duration = 3000;
    const origin = Date.UTC(2024, 0, 1) / 1000;
    const time = i => origin + i * 60;
    const format = number => number.toLocaleString(document.documentElement.lang || 'en-US');
    const maColors = ['#d5961e', '#4887e2', '#9764c9'];
    const lengths = [10, 30, 70];
    let dark = localStorage.getItem('sschart.demo.theme') === 'dark';
    let chart, price, volume, last, averages;
    let running = false, comparing = false, cancelled = false;
    let stopReason = '', samples = [], traceColor = '';
    let viewport = 0, lastShown = 0;
    let currentRow = null;

    for (const link of document.querySelectorAll('a[data-case]')) {
        if (link.dataset.case === scenario) link.setAttribute('aria-current', 'page');
    }
    const choices = line ? [1000, 10000, 50000, 100000, 250000] : [200, 500, 2000, 10000, 50000];
    for (const n of choices) size.add(new Option(format(n), n));
    const requested = Number(params.get('visible'));
    size.value = String(choices.includes(requested) ? requested : choices[1]);
    mode.value = Object.hasOwn(names, params.get('renderer')) ? params.get('renderer') : 'auto';
    el('caseName').textContent = t(line ? '{0} points' : '{0} candles', format(count));
    el('scenarioNote').textContent = stream ? t('Replaces the last candle, volume and three moving averages each frame.')
        : line ? t('Pans a window across a one-million-point line.') : t('Pans a window across five series on one chart.');
    if (!line) {
        lengths.forEach((length, i) => {
            const label = document.createElement('span');
            const color = document.createElement('i');
            color.style.background = maColors[i];
            label.append(color, 'SMA ' + length);
            el('seriesKey').append(label);
        });
    } else el('seriesKey').textContent = t('1 minute · Line');

    function palette() {
        return dark
            ? { background: '#14181f', grid: '#222832', text: '#a8b4c3', border: '#303843', up: '#20b49a', down: '#ee6871', line: '#80aeff' }
            : { background: '#ffffff', grid: '#edf0f4', text: '#596778', border: '#dde2e8', up: '#0a9683', down: '#de4c57', line: '#2359bd' };
    }
    function options() {
        const p = palette();
        return {
            layout: { background: { color: p.background }, textColor: p.text, fontFamily: 'Segoe UI, sans-serif', attributionLogo: false },
            grid: { vertLines: { color: p.grid }, horzLines: { color: p.grid } },
            rightPriceScale: { borderColor: p.border, scaleMargins: { top: 0.06, bottom: line ? 0.06 : 0.19 } },
            timeScale: { borderColor: p.border, timeVisible: true, secondsVisible: false, locale: document.documentElement.lang || 'en-GB' },
        };
    }
    function theme() {
        document.documentElement.dataset.bsTheme = dark ? 'dark' : 'light';
        el('themeBtn').innerHTML = dark ? '<i class="bi bi-sun"></i>' : '<i class="bi bi-moon"></i>';
        const p = palette();
        traceColor = p.line;
        if (chart) {
            chart.applyOptions(options());
            price.applyOptions(line ? { color: p.line } : { upColor: p.up, downColor: p.down });
            trace();
        }
    }

    // Generate once. Data creation, indicator preparation and renderer startup
    // are outside the timed interval. All renderers use the same price window.
    async function prepare() {
        const p = palette();
        chart = SSChart.createChart(chartHost, { ...options(), renderer: mode.value });
        chart.subscribeRendererChange(showDevice);
        price = chart.addSeries(line ? SSChart.LineSeries : SSChart.CandlestickSeries, line
            ? { color: p.line, lineWidth: 1.5 }
            : { upColor: p.up, downColor: p.down, borderVisible: false });
        const bars = new Array(count);
        let seed = 37521, close = 132;
        function rand() {
            seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
            return seed / 4294967296;
        }
        for (let i = 0; i < count; i++) {
            const open = close;
            close = open + 0.012 * (132 - open) + 0.09 * Math.sin(i / 23) + (rand() - 0.5) * 1.42;
            bars[i] = line ? { time: time(i), value: close }
                : { time: time(i), open, close, high: Math.max(open, close) + rand() * 0.53, low: Math.min(open, close) - rand() * 0.53 };
            if (i > 0 && i % 100000 === 0) await frame();
        }
        price.setData(bars);
        last = bars[count - 1];
        // Limit the first paint before yielding. The full history stays in the chart.
        setWindow(count - 1);
        if (!line) {
            volume = chart.addSeries(SSChart.HistogramSeries, { priceScaleId: 'volume', lastValueVisible: false });
            volume.priceScale().applyOptions({ scaleMargins: { top: 0.83, bottom: 0 } });
            volume.setData(bars.map(b => ({
                time: b.time, value: 150 + 690 * rand() + Math.abs(b.close - b.open) * 500,
                color: b.close < b.open ? '#e0536266' : '#0c9b8666',
            })));
            averages = lengths.map((length, index) => {
                const series = chart.addSeries(SSChart.LineSeries, { color: maColors[index], lineWidth: 1.5, lastValueVisible: false });
                let sum = 0;
                const values = [];
                for (let j = 0; j < count; j++) {
                    sum += bars[j].close;
                    if (j >= length) sum -= bars[j - length].close;
                    if (j >= length - 1) values.push({ time: bars[j].time, value: sum / length });
                }
                series.setData(values);
                return { series, length, previous: sum - last.close };
            });
        }
        setWindow(count - 1);
        await frame();
        await frame();
        showDevice(chart.rendererInfo());
    }

    function setWindow(end) {
        chart.timeScale().setVisibleRange({ from: time(end - Number(size.value) + 1), to: time(end) });
    }
    function update(i) {
        if (!stream) {
            const step = Math.max(1, Math.floor(Number(size.value) / 320));
            const offset = (i * step) % (count - Number(size.value) + 1);
            setWindow(count - 1 - offset);
            return;
        }
        const close = last.open + 1.8 * Math.sin(i / 8) + 0.25 * Math.sin(i * 0.71);
        price.update({ time: last.time, open: last.open, close, high: Math.max(close, last.high), low: Math.min(close, last.low) });
        volume.update({ time: last.time, value: 450 + i * 2, color: close < last.open ? '#e0536299' : '#0c9b8699' });
        for (const { series, length, previous } of averages)
            series.update({ time: last.time, value: (previous + close) / length });
    }
    function showDevice(info) {
        const output = el('rendererStatus');
        output.value = info.initializing ? t('Starting…') : names[info.active];
        output.dataset.gpu = String(info.gpuSeries > 0);
        output.title = info.reason || names[info.active];
        const series = info.canvasSeries + info.gpuSeries;
        el('drawInfo').textContent = t('{0} series', series) + ' · ' + (info.drawCalls
            ? t(info.drawCalls === 1 ? '{0} GPU draw' : '{0} GPU draws', info.drawCalls) : 'Canvas');
    }
    async function selectRenderer(renderer) {
        chart.applyOptions({ renderer });
        const start = performance.now();
        do {
            await frame();
            if (cancelled || performance.now() - start > 10000) return null;
        } while (chart.rendererInfo().initializing);
        await frame();
        const info = chart.rendererInfo();
        showDevice(info);
        return info;
    }

    function row(key, values) {
        const tr = el('result-' + key);
        while (tr.cells.length > 1) tr.deleteCell(-1);
        for (const value of values) {
            const cell = tr.insertCell();
            if (values.length === 1) cell.colSpan = 4;
            cell.textContent = value;
        }
    }
    function clearResults() {
        for (const name of Object.keys(names)) row(name, ['-', '-', '-', '-']);
    }
    function trace() {
        const w = graph.clientWidth, h = graph.clientHeight;
        if (!w || !h) return;
        const ratio = window.devicePixelRatio || 1;
        if (graph.width !== Math.round(w * ratio)) graph.width = Math.round(w * ratio);
        if (graph.height !== Math.round(h * ratio)) graph.height = Math.round(h * ratio);
        const ctx = graph.getContext('2d');
        ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
        ctx.clearRect(0, 0, w, h);
        const p = palette();
        const ceiling = Math.max(40, Math.ceil(Math.max(0, ...samples) / 20) * 20);
        const height = h - 16;
        const y = ms => 8 + (1 - ms / ceiling) * height;
        ctx.font = '11px Segoe UI, sans-serif';
        ctx.textBaseline = 'middle';
        for (let i = 0; i <= 2; i++) {
            const ms = ceiling * i / 2;
            ctx.fillStyle = p.text;
            ctx.fillText(ms + ' ms', 0, y(ms));
            ctx.fillStyle = p.border;
            ctx.fillRect(51, Math.round(y(ms)), w - 51, 1);
        }
        if (!samples.length) return;
        ctx.beginPath();
        let elapsed = 0;
        const totalMs = Math.max(duration, samples.reduce((a, b) => a + b, 0));
        for (const ms of samples) {
            elapsed += ms;
            ctx.lineTo(51 + elapsed / totalMs * (w - 51), y(ms));
        }
        ctx.lineWidth = 1.6;
        ctx.strokeStyle = traceColor;
        ctx.stroke();
        ctx.lineTo(51 + elapsed / totalMs * (w - 51), y(0));
        ctx.lineTo(51, y(0));
        ctx.closePath();
        ctx.fillStyle = traceColor + '14';
        ctx.fill();
    }

    function display(elapsed) {
        el('liveFps').textContent = (1000 * samples.length / elapsed).toFixed(1) + ' FPS';
        el('runProgress').style.width = Math.min(100, 100 * elapsed / duration) + '%';
        trace();
    }

    async function measure(renderer) {
        el('runState').textContent = t('Starting {0}…', names[renderer] || t('the chart'));
        const info = await selectRenderer(renderer);
        if (cancelled) return false;
        if (!info || (renderer !== 'auto' && renderer !== info.active)) {
            if (renderer !== 'auto') row(renderer, [info ? t('Unavailable') : t('Start timed out')]);
            return false;
        }
        const key = info.active;
        currentRow = el('result-' + key);
        currentRow.classList.add('measuring');
        el('currentRun').textContent = names[key];
        el('liveFps').textContent = '';
        el('runState').textContent = t(stream ? 'Updating the last candle' : 'Panning through history') + ' · ' + t('{0} in view', format(Number(size.value)));
        el('runProgress').style.width = '0%';
        samples = [];
        trace();
        setWindow(count - 1);
        for (let i = 0; i < 6; i++) {
            if (cancelled) return false;
            update(i);
            await frame();
        }
        // The chart queues its paint before the next requestAnimationFrame.
        // Count complete browser frame intervals, never raw setter calls.
        let previous = await frame(), elapsed = 0;
        lastShown = 0;
        for (let i = 6; elapsed < duration; i++) {
            if (cancelled) return false;
            update(i);
            const now = await frame();
            if (cancelled) return false;
            if (chart.rendererInfo().active !== key) {
                row(key, ['Renderer changed']);
                return false;
            }
            const ms = now - previous;
            previous = now;
            if (ms <= 0) continue;
            samples.push(ms);
            elapsed += ms;
            if (elapsed - lastShown > 180) { display(elapsed); lastShown = elapsed; }
        }
        if (!samples.length) return false;
        display(elapsed);
        const sorted = samples.slice().sort((a, b) => a - b);
        const median = (sorted[(sorted.length - 1) >> 1] + sorted[sorted.length >> 1]) / 2;
        const p95 = sorted[Math.ceil(sorted.length * 0.95) - 1];
        row(key, [(1000 * samples.length / elapsed).toFixed(1), median.toFixed(1) + ' ms', p95.toFixed(1) + ' ms', format(samples.length)]);
        return true;
    }

    function controls() {
        mode.disabled = size.disabled = el('themeBtn').disabled = running;
        run.disabled = false;
        compare.disabled = running;
        run.innerHTML = (running ? '<i class="bi bi-stop-fill"></i>' : '<i class="bi bi-play-fill"></i>') + t(running ? 'Stop' : 'Run test');
        chartHost.classList.toggle('running', running);
        ChartExamples.setReady(!running);
    }
    function stop(reason) {
        if (!running) return;
        stopReason = reason;
        cancelled = true;
    }
    async function start(all) {
        if (running) return;
        running = true;
        comparing = all;
        cancelled = false;
        stopReason = '';
        controls();
        const width = chartHost.clientWidth, height = chartHost.clientHeight;
        const dimensions = width + '×' + height + ' · ' + devicePixelRatio + '×';
        if (comparing || viewport !== dimensions) clearResults();
        viewport = dimensions;
        let completed = 0;
        try {
            for (const key of comparing ? Object.keys(names) : [mode.value]) {
                if (await measure(key)) completed++;
                currentRow?.classList.remove('measuring');
                if (cancelled) break;
            }
            el('runState').textContent = cancelled ? stopReason
                : !completed ? t('Requested renderer unavailable. Select Auto to use another renderer.')
                : (comparing ? t('{0} of 3 renderers measured', completed) : t('Test complete')) + ' · ' + dimensions;
        } catch (error) {
            el('runState').textContent = t('Test interrupted.') + ' ' + error.message;
        } finally {
            currentRow?.classList.remove('measuring');
            el('runProgress').style.width = '0%';
            if (comparing) chart.applyOptions({ renderer: mode.value });
            running = false;
            controls();
        }
    }
    async function init() {
        clearResults();
        theme();
        mode.disabled = size.disabled = el('themeBtn').disabled = true;
        await frame();
        await prepare();
        ChartExamples.mount(chart, () => price);
        el('themeBtn').onclick = () => {
            dark = !dark;
            theme();
            localStorage.setItem('sschart.demo.theme', dark ? 'dark' : 'light');
        };
        run.onclick = () => running ? stop(t('Stopped. Partial results were discarded.')) : start(false);
        compare.onclick = () => start(true);
        mode.onchange = () => start(false);
        size.onchange = () => { clearResults(); start(false); };
        document.addEventListener('visibilitychange', () => {
            if (document.hidden) stop(t('Tab hidden. Run the test again to measure active frames.'));
        });
        let previousSize = chartHost.clientWidth + '/' + chartHost.clientHeight;
        new ResizeObserver(() => {
            const next = chartHost.clientWidth + '/' + chartHost.clientHeight;
            if (next !== previousSize) {
                previousSize = next;
                stop(t('Chart resized. Run the test again at the new size.'));
                clearResults();
                samples = [];
                el('liveFps').textContent = '';
                el('currentRun').textContent = '';
                el('runState').textContent = t('Chart resized. Run the test again at the new size.');
                trace();
            }
        }).observe(chartHost);
        // A shared link to a drawing should open ready for placement.
        if (params.has('tool') || params.has('example')) {
            controls();
            el('runState').textContent = t('Ready. Run a test to measure this chart.');
        } else await start(false);
    }
    init().catch(error => { el('runState').textContent = t('Unable to start.') + ' ' + error.message; });
})();
