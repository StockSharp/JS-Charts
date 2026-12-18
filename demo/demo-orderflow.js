// Footprint and volume profile use the same simulated trades at each price.
// TPO uses OHLC bars grouped by session.
(function () {
    'use strict';
    var pal = Demo.bindTheme(function (next) {
        var range = chart.timeScale().getVisibleLogicalRange();
        pal = next;
        chart.applyOptions(Demo.chartTheme(pal, { mode: 'ordinal' }));
        var active = seg.querySelector('.on').getAttribute('data-mode');
        build(active);
        if (range) chart.timeScale().setVisibleLogicalRange(range);
    });

    var TICK = 0.25;
    var chart = SSChart.createChart(Demo.el('chart'), Demo.chartTheme(pal, { mode: 'ordinal' }));
    var exactBars = Demo.genExactBars(90, { tickSize: TICK, step: 300, seed: 1234 });
    var sessionSize = 18;
    var tpoBars = exactBars.map(function (bar, index) {
        return {
            time: bar.time, open: bar.open, high: bar.high, low: bar.low, close: bar.close,
            sessionId: 'S' + Math.floor(index / sessionSize),
        };
    });

    var current = [];   // series instances for the active mode

    var DESC = {
        footprint: 'Bid × ask at each price · 5-minute bars',
        profile: 'Volume at each price in the visible range',
        tpo: 'One letter per 5-minute interval · 90-minute sessions',
    };

    function clear() {
        current.forEach(function (s) { try { chart.removeSeries(s); } catch (e) { /* already gone */ } });
        current = [];
    }

    function build(mode) {
        clear();
        var available = (Demo.el('chart').clientHeight - 38) * 0.84;
        if (mode === 'footprint') {
            var fp = chart.addSeries(SSChart.FootprintSeries, {
                tickSize: TICK,
                mode: SSChart.FootprintDisplayMode.BidAsk,
                detailLevel: SSChart.FootprintDetailLevel.Auto,
                bidColor: pal.bid, askColor: pal.ask,
                showUnfinishedAuctions: true,
            });
            fp.setData(exactBars);
            current = [fp];
            // Start with enough width for both bid and ask, including on a phone.
            var bars = Math.max(2, Math.min(20, Math.floor((Demo.el('chart').clientWidth - 68) / 85)));
            chart.timeScale().setVisibleLogicalRange({ from: exactBars.length - bars - 0.5, to: exactBars.length - 0.5 });
        } else if (mode === 'profile') {
            var c = chart.addSeries(SSChart.CandlestickSeries, {
                upColor: pal.up, downColor: pal.down, borderVisible: false,
                wickUpColor: pal.up, wickDownColor: pal.down,
            });
            c.setData(exactBars);
            var profileWidth = 0.32;
            var vp = chart.addSeries(SSChart.ExactVolumeProfileSeries, {
                tickSize: TICK,
                // Visible mode: the profile recomputes over whatever candles are in
                // view, so it changes as you zoom / scroll (Fixed pins one range).
                rangeMode: SSChart.VolumeProfileRangeMode.Visible,
                displayMode: SSChart.VolumeProfileDisplayMode.BidAsk,
                bidColor: pal.bid, askColor: pal.ask,
                showLabels: true, profileWidth: profileWidth, fontSize: 10,
            });
            vp.setData(exactBars);
            current = [c, vp];
            // Leave room for the profile so it does not cover the latest prices.
            var count = available >= 12 * 46 ? exactBars.length : available >= 12 * 35 ? 27 : 14;
            var from = exactBars.length - count - 0.5;
            chart.timeScale().setVisibleLogicalRange({ from: from, to: from + count / (1 - profileWidth - 0.02) });
        } else {
            var tpo = chart.addSeries(SSChart.TpoSeries, {
                tickSize: TICK, displayMode: SSChart.TpoDisplayMode.Auto, letterColor: pal.text,
                fontSize: 10, pocColor: '#dc8f26',
                showPoc: true, showValueArea: true, showInitialBalance: true, showSinglePrints: true,
            });
            tpo.setData(tpoBars);
            current = [tpo];
            var sessions = Math.max(1, Math.min(available >= 11 * 46 ? 3 : 1, Math.floor((Demo.el('chart').clientWidth - 68) / 305)));
            chart.timeScale().setVisibleLogicalRange({ from: tpoBars.length - sessionSize * sessions - 0.5, to: tpoBars.length - 0.5 });
        }
        Demo.el('modeDesc').textContent = Demo.t(DESC[mode]);
    }

    // ---- mode segmented control --------------------------------------------
    var seg = Demo.el('modeSeg');

    // One place that switches the rendering, so the buttons and the right-click menu cannot
    // disagree about which one is active.
    function selectMode(mode) {
        Array.prototype.forEach.call(seg.querySelectorAll('.tbtn'), function (b) {
            var active = b.getAttribute('data-mode') === mode;
            b.classList.toggle('on', active);
            b.setAttribute('aria-pressed', String(active));
            if (active) document.title = b.textContent + ' | StockSharp';
        });
        var url = new URL(location.href);
        if (url.searchParams.get('mode') !== mode) {
            url.searchParams.set('mode', mode);
            history.replaceState(null, '', url.href);
        }
        ChartExamples.highlight();
        build(mode);
        // Use the active series' bar shape for the legend and any user studies.
        ui.setCandles(mode === 'tpo' ? tpoBars : exactBars);
    }

    seg.addEventListener('click', function (e) {
        var btn = e.target.closest('[data-mode]');
        if (!btn) return;
        selectMode(btn.getAttribute('data-mode'));
    });
    // ---- right-click menu ----------------------------------------------------
    //
    // The same three renderings the segmented control offers, one right-click away. Every row is
    // the page's: the menu module contributes none of its own, which is what lets it sit on a
    // page that has no indicators at all.
    var MODES = [
        ['footprint', 'Footprint', 'bi bi-grid-3x3-gap'],
        ['profile', 'Volume profile', 'bi bi-bar-chart-steps'],
        ['tpo', 'TPO', 'bi bi-fonts'],
    ];
    var ui = SSChartUI.createChartUi(chart, {
        container: Demo.el('chart'),
        host: Demo.uiHost,
        priceSource: null,
        chartTypes: [],
        storage: SSChartUI.localChartUiStorage('sschart:demo:orderflow'),
        provideItems: function () {
            var active = seg.querySelector('.on').getAttribute('data-mode');
            return [MODES.map(function (entry) {
                return {
                    key: entry[0],
                    label: Demo.t(entry[1]),
                    icon: entry[2],
                    // The rendering already on screen stays listed and unclickable, so the menu
                    // says which one is current instead of hiding it.
                    disabled: entry[0] === active,
                    invoke: function () { selectMode(entry[0]); },
                };
            })];
        },
    });

    var requested = new URLSearchParams(location.search).get('mode');
    selectMode(MODES.some(function (entry) { return entry[0] === requested; }) ? requested : 'footprint');
    ChartExamples.mount(chart, function () { return current[0]; }, { dialog: ui.dialog });
})();
