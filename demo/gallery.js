// Small, non-interactive views of the same series as the full demos.
// Keep GPU contexts and input gestures for the example the visitor opens.
(() => {
    const filters = document.querySelector('.filters');
    const buttons = [...filters.querySelectorAll('button')];
    const cards = [...document.querySelectorAll('.example')];
    const mounted = new Map();

    function draw(host) {
        const mode = host.dataset.preview;
        const css = getComputedStyle(host);
        const color = key => css.getPropertyValue('--t-' + key).trim();
        const up = color('green'), down = color('red'), blue = color('accent');
        const plot = document.createElement('div');
        plot.className = 'plot';
        host.append(plot);
        const grid = { color: color('grid') };
        const volumes = mode === 'candles' || mode === 'pan';
        const chart = SSChart.createChart(plot, {
            autoSize: true, renderer: 'canvas', handleScroll: false, handleScale: false,
            layout: { background: { color: color('panel') }, textColor: color('text-dim'), fontFamily: color('font'), fontSize: 10, attributionLogo: false },
            timeScale: { visible: false, mode: 'ordinal', rightOffset: 0 },
            rightPriceScale: { borderColor: 'transparent', scaleMargins: { top: .08, bottom: volumes ? .25 : .08 } },
            grid: { vertLines: grid, horzLines: grid },
        });
        let tools;
        mounted.set(host, () => {
            tools?.dispose();
            chart.remove();
            plot.remove();
        });
        const add = (kind, data, options, pane) => {
            const series = chart.addSeries(kind, { priceScaleId: pane ? 'study' : 'right', lastValueVisible: false, priceLineVisible: false, ...options }, pane);
            series.setData(data);
            return series;
        };
        const candles = data => add(SSChart.CandlestickSeries, data, {
            upColor: up, downColor: down, wickUpColor: up, wickDownColor: down, borderVisible: false,
        });
        const line = (data, color, pane) => add(SSChart.LineSeries, data, { color, lineWidth: 1.65 }, pane);
        const data = SampleData;
        if (mode === 'footprint' || mode === 'profile') {
            const bars = Demo.genExactBars(mode === 'footprint' ? 5 : 42, { tickSize: .25, seed: 1234 });
            const options = { tickSize: .25, bidColor: up, askColor: down, fontSize: 10 };
            if (mode === 'footprint') {
                add(SSChart.FootprintSeries, bars, { ...options, mode: SSChart.FootprintDisplayMode.BidAsk });
                chart.timeScale().setVisibleLogicalRange({ from: -.5, to: bars.length - .5 });
                return;
            } else {
                candles(bars);
                add(SSChart.ExactVolumeProfileSeries, bars, {
                    ...options, profileWidth: .36, rangeMode: SSChart.VolumeProfileRangeMode.Visible,
                    displayMode: SSChart.VolumeProfileDisplayMode.BidAsk, showLabels: false,
                });
                chart.timeScale().setVisibleLogicalRange({ from: -.5, to: bars.length / .62 });
                return;
            }
        } else if (mode === 'tpo') {
            const bars = Demo.genExactBars(30, { tickSize: .25, seed: 163 });
            add(SSChart.TpoSeries, Demo.tpoSessions(bars, 15), {
                tickSize: .25, fontSize: 10, letterColor: color('text'),
                showPoc: true, showValueArea: true, displayMode: SSChart.TpoDisplayMode.Auto,
            });
        } else if (mode === 'history') {
            const bars = Demo.genCandles(115, { seed: 555, step: 3600 });
            candles(bars.slice(49));
            line(bars.slice(49).map((bar, i) => ({
                time: bar.time, value: bars.slice(i, i + 50).reduce((sum, b) => sum + b.close, 0) / 50,
            })), blue);
        } else if (mode === 'line' || mode === 'stream') {
            const count = mode === 'line' ? 900 : 100;
            const points = Demo.genCandles(count, { seed: mode === 'stream' ? 17 : 555, drift: .04 });
            const stroke = mode === 'line' ? color('violet') : up;
            const trace = points.map(bar => ({ time: bar.time, value: bar.close }));
            add(SSChart.AreaSeries, trace, {
                lineColor: stroke, lineWidth: mode === 'line' ? 1.25 : 2,
                topColor: stroke + '44', bottomColor: stroke + '00', lastValueVisible: mode === 'stream',
            });
        } else if (mode === 'trading') {
            const bars = Demo.genCandles(36, { seed: 321, drift: .03 });
            const series = candles(bars);
            const prices = bars.map(b => b.close);
            for (const [title, price, color] of [['Sell', Math.max(...prices), down], ['Buy', Math.min(...prices), blue]]) {
                series.createPriceLine({ title, price: Math.round(price), color, axisLabelVisible: true, lineWidth: 1 });
            }
        } else if (mode === 'drawing') {
            const bars = data.candles.slice(0, 149);
            candles(bars);
            tools = new SSChart.DrawingController({ chart });
            const anchors = [12, 76, 101, 121, 143].map((n, i) => ({
                time: bars[n].time, price: i % 2 ? bars[n].high : bars[n].low,
            }));
            const shape = tools.create(SSChart.BuiltInDrawingType.HarmonicXABCD, anchors, { options: { color: blue } });
            tools.select(shape.id);
        } else {
            const n = mode === 'pan' ? 180 : mode === 'panes' ? 72 : mode === 'overlay' ? 98 : 54;
            candles(data.candles.slice(-n));
            if (volumes) {
                const bars = add(SSChart.HistogramSeries, data.volume.slice(-n), { priceScaleId: 'volume' });
                bars.priceScale().applyOptions({ scaleMargins: { top: .81, bottom: 0 } });
            }
            if (mode === 'overlay' || mode === 'pan') {
                line(data.ema8.slice(-n), color('gold'));
                line(data.ema21.slice(-n), blue);
                line(data.ema55.slice(-n), color('violet'));
            } else if (mode === 'panes') {
                const oscillator = chart.addPane({ height: 38, minHeight: 24 });
                const momentum = chart.addPane({ height: 42, minHeight: 24 });
                line(data.rsi.slice(-n), color('violet'), oscillator);
                add(SSChart.HistogramSeries, data.macd.slice(-n), {}, momentum);
                line(data.macdLine.slice(-n), blue, momentum);
                line(data.macdSignal.slice(-n), color('gold'), momentum);
            } else {
                line(data.sma20.slice(-n), blue);
            }
        }
        chart.timeScale().fitContent();
    }

    const observer = new IntersectionObserver(entries => {
        for (const { target, isIntersecting } of entries) {
            if (isIntersecting && !mounted.has(target)) draw(target);
            if (!isIntersecting && mounted.has(target)) {
                mounted.get(target)();
                mounted.delete(target);
            }
        }
    }, { rootMargin: '160px' });
    for (const card of cards) observer.observe(card.querySelector('.preview'));
    document.addEventListener('chart-theme', () => {
        for (const [host, dispose] of mounted) {
            dispose();
            draw(host);
        }
    });

    function filter(group) {
        const selected = buttons.find(btn => btn.dataset.filter === group) || buttons[0];
        for (const btn of buttons) btn.setAttribute('aria-pressed', String(btn === selected));
        for (const card of cards) card.hidden = selected !== buttons[0] && card.dataset.group !== selected.dataset.filter;
    }
    for (const button of buttons) button.onclick = () => {
        const url = new URL(location.href);
        if (button === buttons[0]) url.searchParams.delete('group');
        else url.searchParams.set('group', button.dataset.filter);
        history.replaceState(null, '', url);
        filter(button.dataset.filter);
    };
    filter(new URLSearchParams(location.search).get('group'));
    filters.hidden = false;
})();
