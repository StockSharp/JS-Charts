// History-backfill showcase. A ChartDataController is wired to a fake async
// datafeed of 2500 bars. It serves an initial page, then — as the visible range
// approaches the oldest loaded bar on zoom-out / scroll-left — fetches the next
// older page and prepends it. An SMA line recomputes over whatever history has
// been loaded so far, demonstrating that indicators extend with backfill. The
// same mechanism drives an exact footprint series in "Footprint" mode.
(function () {
    'use strict';
    var pal = Demo.bindTheme(function (next) {
        pal = next;
        chart.applyOptions(Demo.chartTheme(pal, { mode: 'ordinal' }));
        if (styles) styles.setTheme(pal);
        else priceSeries.applyOptions({ bidColor: pal.bid, askColor: pal.ask });
    });

    var TICK = 0.25;
    var SMA_PERIOD = 50;
    var chart = SSChart.createChart(Demo.el('chart'), Demo.chartTheme(pal, { mode: 'ordinal' }));

    // Full deterministic histories (2500 bars each). The feed pages over these.
    var candleHistory = Demo.genCandles(2500, { startPrice: 100, step: 3600, seed: 555 });
    var footprintHistory = Demo.genExactBars(2500, { tickSize: TICK, step: 3600, seed: 555 });

    var controller = null, priceSeries = null, mode = 'candles';
    var drawingsReady = false, toolbar = null, styles = null, candleType = 'candle';

    function teardown() {
        if (toolbar) toolbar.setTypeSwitcher(null);
        styles = null;
        if (controller) { controller.dispose(); controller = null; }
        if (priceSeries) { try { chart.removeSeries(priceSeries); } catch (e) { /* gone */ } }
        priceSeries = null;
    }

    // ChartDataController writes complete OHLC windows on a prepend. Forward
    // its series operations to the active renderer, including for a page that
    // started loading before the user switched style.
    function priceFeed(switcher) {
        return {
            setData: function (bars) { switcher.setRawCandles(bars); },
            update: function (bar) { switcher.updatePrice(bar); },
            applyOptions: function (options) { switcher.getCurrentSeries().applyOptions(options); },
            barsInLogicalRange: function (range) { return switcher.getCurrentSeries().barsInLogicalRange(range); },
        };
    }

    function build(next) {
        ChartExamples.setReady(false);
        teardown();
        mode = next;
        var all = mode === 'candles' ? candleHistory : footprintHistory;

        if (mode === 'candles') {
            priceSeries = chart.addSeries(SSChart.CandlestickSeries, {
                upColor: pal.up, downColor: pal.down, borderVisible: false,
                wickUpColor: pal.up, wickDownColor: pal.down,
            });
            styles = Demo.priceStyles(chart, priceSeries, ui, pal);
            styles.switcher.onSeriesChanged(function (series, type) {
                priceSeries = series;
                candleType = type;
            });
        } else {
            priceSeries = chart.addSeries(SSChart.FootprintSeries, {
                tickSize: TICK, mode: SSChart.FootprintDisplayMode.BidAsk,
                detailLevel: SSChart.FootprintDetailLevel.Auto,
                bidColor: pal.bid, askColor: pal.ask,
            });
            ui.menu.setPriceSource(priceSeries);
        }
        controller = new SSChart.ChartDataController({
            chart: chart, series: styles ? priceFeed(styles.switcher) : priceSeries,
            dataSource: Demo.makeArrayFeed(all, { latencyMs: 400 }),
            initialCount: 300, historyCount: 250, historyPrefetchThreshold: 40,
            autoPrefetch: true,
        });
        controller.subscribe(onSnapshot);
        var loadingController = controller;
        controller.setSelection({ symbol: mode === 'candles' ? 'DEMO' : 'DEMO-OF', resolution: '1h' })
            .then(function () {
                if (controller !== loadingController) return;
                if (styles) styles.switcher.switchType(candleType);
                var loaded = styles ? styles.switcher.getIndicatorCandles().length : controller.rawData().length;
                var span = mode === 'footprint' ? Math.max(2, Math.floor((Demo.el('chart').clientWidth - 68) / 85)) : 90;
                chart.timeScale().setVisibleLogicalRange({ from: Math.max(0, loaded - span) - 0.5, to: loaded - 0.5 });
                if (!drawingsReady) {
                    toolbar = ChartExamples.mount(chart, function () { return priceSeries; }, { dialog: ui.dialog });
                    drawingsReady = true;
                } else ChartExamples.setReady(true);
                if (toolbar) toolbar.setTypeSwitcher(styles ? styles.switcher : null);
            })
            .catch(function () { /* surfaced in status */ });
    }

    var lastLoaded = -1;
    function onSnapshot(snap) {
        if (snap.status === 'ready' && snap.loadedBars !== lastLoaded) {
            lastLoaded = snap.loadedBars;
            // Indicators recompute over the whole loaded window, so an older page arriving at the
            // left extends them backwards rather than leaving a study that starts mid-chart. The
            // SMA this page opens with is one of them, which is why it appears in the legend and
            // can be edited and removed like any other.
            ui.setCandles(styles ? styles.switcher.getIndicatorCandles() : controller.rawData());
        }
        renderStatus(snap);
    }

    function renderStatus(snap) {
        var loading = snap.loadingHistory;
        Demo.el('olderBtn').disabled = loading || !snap.hasMoreBefore;
        Demo.el('status').innerHTML =
            '<span class="st">' + Demo.t('symbol') + ' <b>' + (snap.selection ? snap.selection.symbol : '—') + '</b></span>'
            + '<span class="st">' + Demo.t('loaded') + ' <b>' + snap.loadedBars + '</b> / 2500</span>'
            + '<span class="st">' + Demo.t('more before') + ' <b>' + Demo.t(snap.hasMoreBefore ? 'yes' : 'no') + '</b></span>'
            + '<span class="st ' + (loading ? 'busy' : '') + '">' + Demo.t(loading ? 'loading older…' : 'idle') + '</span>'
            + (snap.historyError ? '<span class="st err">' + Demo.t('error') + '</span>' : '');
    }

    // ---- controls -----------------------------------------------------------
    var seg = Demo.el('modeSeg');
    seg.addEventListener('click', function (e) {
        var btn = e.target.closest('[data-mode]');
        if (!btn || btn.classList.contains('on')) return;
        Array.prototype.forEach.call(seg.querySelectorAll('.tbtn'), function (b) { b.classList.remove('on'); });
        btn.classList.add('on');
        lastLoaded = -1;
        build(btn.getAttribute('data-mode'));
    });

    function loadOlder() {
        if (controller) controller.loadMoreBefore();
    }

    Demo.el('olderBtn').addEventListener('click', loadOlder);

    // ---- right-click menu ----------------------------------------------------
    //
    // This page is about pulling older history, so that goes first; the indicator rows come from
    // the shared stack below it. Every row comes from here - the menu module contributes none of
    // its own, which is what lets it sit on a page with no broker behind it.
    var ui = SSChartUI.createChartUi(chart, {
        container: Demo.el('chart'),
        host: Demo.uiHost,
        priceSource: null,
        chartTypes: [],
        storage: SSChartUI.localChartUiStorage('sschart:demo:backfill'),
        provideItems: function () {
            var snap = controller ? controller.snapshot() : null;
            return [
                [{
                    key: 'older',
                    label: Demo.t('Load older history'),
                    icon: 'bi bi-arrow-bar-left',
                    // Greyed out rather than hidden once the feed is exhausted or a load is in
                    // flight, so the row keeps its place and says why it cannot act.
                    disabled: snap === null || !snap.hasMoreBefore || snap.loadingHistory,
                    invoke: loadOlder,
                }, {
                    key: 'fit',
                    label: Demo.t('Fit loaded range'),
                    icon: 'bi bi-arrows-collapse-vertical',
                    invoke: function () { chart.timeScale().fitContent(); },
                }],
            ];
        },
    });


    build('candles');
    // The overlay the page is about, added the way a reader would add it: through the engine, so it
    // is in the legend with its value under the cursor rather than being a line nothing names.
    var sma = ui.engine.add('SimpleMovingAverage', { length: SMA_PERIOD }, '__main__');
    if (sma) {
        for (var key of Object.keys(ui.engine.getOutputStyles(sma.id)))
            ui.engine.setOutputStyle(sma.id, key, { color: pal.accent });
    }
})();
