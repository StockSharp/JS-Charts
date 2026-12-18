// Trading-from-the-chart showcase (M10). The chart only renders canonical
// broker state and emits intents; the demo "broker" (Demo.makeFakeBroker) owns
// the orders/positions and confirms or rejects each intent. Drag is optimistic:
// a preview follows the cursor until the broker resolves the intent.
(function () {
    'use strict';
    var pal = Demo.bindTheme(function (next) {
        pal = next;
        chart.applyOptions(Demo.chartTheme(pal, { mode: 'ordinal' }));
        styles.setTheme(pal);
    });

    var TICK = 0.25;
    var chart = SSChart.createChart(Demo.el('chart'), Demo.chartTheme(pal, { mode: 'ordinal' }));
    var candles = chart.addSeries(SSChart.CandlestickSeries, {
        upColor: pal.up, downColor: pal.down, borderVisible: false,
        wickUpColor: pal.up, wickDownColor: pal.down,
        priceFormat: { type: 'price', precision: 2, minMove: 0.01 },
    });
    var bars = Demo.genCandles(160, { startPrice: 100, step: 86400, seed: 7 });

    // ---- broker-owned canonical state (seed) --------------------------------
    var lastTime = bars[bars.length - 1].time;
    var seedOrders = [
        { id: 'ob1', side: 'buy', type: 'limit', status: 'working', timeInForce: 'good-till-cancelled', quantity: 2, filledQuantity: 0, price: 96.00, revision: 1, permissions: { canModify: true, canCancel: true }, label: 'BID' },
        { id: 'os1', side: 'sell', type: 'limit', status: 'working', timeInForce: 'good-till-cancelled', quantity: 1, filledQuantity: 0, price: 104.00, revision: 1, permissions: { canModify: true, canCancel: true }, label: 'ASK' },
        { id: 'be', side: 'buy', type: 'limit', status: 'working', timeInForce: 'good-till-cancelled', quantity: 1, filledQuantity: 0, price: 98.00, revision: 1, permissions: { canModify: true, canCancel: true }, bracket: { groupId: 'bkt1', role: 'entry' } },
        { id: 'bsl', side: 'sell', type: 'stop', status: 'working', timeInForce: 'good-till-cancelled', quantity: 1, filledQuantity: 0, stopPrice: 95.00, revision: 1, permissions: { canModify: true, canCancel: true }, bracket: { groupId: 'bkt1', role: 'stop-loss', parentOrderId: 'be' } },
        { id: 'btp', side: 'sell', type: 'limit', status: 'working', timeInForce: 'good-till-cancelled', quantity: 1, filledQuantity: 0, price: 103.00, revision: 1, permissions: { canModify: true, canCancel: true }, bracket: { groupId: 'bkt1', role: 'take-profit', parentOrderId: 'be' } },
    ];
    var seedPositions = [
        { id: 'pos1', side: 'long', quantity: 3, averagePrice: 100.00, revision: 1, pnl: { realized: 0, unrealized: 45, currency: 'USD', markPrice: 101.50 }, permissions: { canClose: true, canReverse: true, canProtect: true } },
    ];
    var seedExecutions = [
        { id: 'ex1', orderId: 'be', time: bars[bars.length - 40].time, side: 'buy', price: 100.00, quantity: 3, liquidity: 'taker' },
        { id: 'ex2', time: bars[bars.length - 22].time, side: 'sell', price: 101.50, quantity: 1, liquidity: 'maker', fee: -0.02, feeCurrency: 'USD' },
    ];
    var seedQuote = { time: lastTime, bidPrice: 100.75, bidSize: 5, askPrice: 101.00, askSize: 4, lastPrice: 100.75, lastSize: 1 };

    // ---- trading layer + interactive primitive ------------------------------
    var layer = new SSChart.TradingLayer({ tickSize: TICK });
    // The sample position and its execution share a price. Keep the P&L in
    // the positions panel when both labels would overlap on a phone.
    var plot = Demo.el('chart');
    var showPnl = plot.clientWidth >= 420;
    var primitive = new SSChart.TradingLayerPrimitive(layer, {
        autoscale: true, showQuote: false, translate: Demo.t, showPnl: showPnl
    });
    chart.attachPrimitive(primitive, { series: candles });
    new ResizeObserver(function () {
        var next = plot.clientWidth >= 420;
        if (next === showPnl) return;
        showPnl = next;
        primitive.applyOptions({ showPnl: showPnl });
    }).observe(plot);

    var broker = Demo.makeFakeBroker(layer, {
        orders: seedOrders, positions: seedPositions,
        onLog: log,
        delayMs: 700,
    });
    layer.setExecutions(seedExecutions);
    layer.setQuote(seedQuote);
    // Wrap between quotes, keeping each price and size together.
    function quoteText(name, price, size) {
        return [Demo.t(name), fmt(price), '×', size].join('\u00a0');
    }
    Demo.el('marketQuote').textContent = [
        quoteText('Bid', seedQuote.bidPrice, seedQuote.bidSize),
        quoteText('Ask', seedQuote.askPrice, seedQuote.askSize),
        quoteText('Last', seedQuote.lastPrice, seedQuote.lastSize)
    ].join('   ');

    // Ctrl+left = buy limit, Ctrl+right = sell limit (placement bridge → intent).
    new SSChart.TradingOrderPlacementAdapter(chart, layer, {
        quantity: 1, orderType: 'limit', modifier: 'ctrl', title: Demo.t('ORDER'), color: pal.accent,
    });

    // ---- right-click menu ----------------------------------------------------
    //
    // The package menu places nothing itself: order placement is the page's, and this is what
    // that looks like. Ctrl+click does the same thing through TradingOrderPlacementAdapter - the
    // menu is the discoverable half of the same gesture.
    var ui = SSChartUI.createChartUi(chart, {
        container: Demo.el('chart'),
        host: Demo.uiHost,
        priceSource: candles,
        chartTypes: [],
        storage: SSChartUI.localChartUiStorage('sschart:demo:trading'),
        provideItems: function (ctx) {
            if (ctx.price === null) return [];
            var resting = layer.state().orders.filter(function (o) {
                return Math.abs(o.price - ctx.price) < TICK * 2;
            });
            return [
                [
                    {
                        key: 'buy',
                    label: Demo.t('Buy limit') + ' @ ' + ctx.priceText,
                        icon: 'bi bi-arrow-up-circle',
                        tone: SSChartUI.ChartContextMenuTone.Positive,
                        invoke: function () { layer.requestPlaceOrder({ side: 'buy', type: 'limit', price: ctx.price, quantity: 1 }); },
                    },
                    {
                        key: 'sell',
                    label: Demo.t('Sell limit') + ' @ ' + ctx.priceText,
                        icon: 'bi bi-arrow-down-circle',
                        tone: SSChartUI.ChartContextMenuTone.Negative,
                        invoke: function () { layer.requestPlaceOrder({ side: 'sell', type: 'limit', price: ctx.price, quantity: 1 }); },
                    },
                ],
                [{
                    key: 'cancel',
                    icon: 'bi bi-x-circle',
                    label: resting.length === 1
                    ? Demo.t('Cancel the order at {0}', ctx.priceText)
                    : Demo.t('Cancel {0} orders at {1}', resting.length, ctx.priceText),
                    // Greyed out rather than hidden: a menu whose rows move between right-clicks
                    // is one the reader has to re-read every time.
                    disabled: resting.length === 0,
                    invoke: function () { resting.forEach(function (o) { layer.requestCancelOrder(o.id); }); },
                }],
            ];
        },
    });

    var styles = Demo.priceStyles(chart, candles, ui, pal);
    styles.switcher.setRawCandles(bars);
    chart.timeScale().setVisibleLogicalRange({ from: bars.length - 70, to: bars.length + 4 });
    ui.setCandles(bars);
    // Removing a series detaches its trading primitive. Keep the existing
    // broker, orders and pending requests when linking it to the new series.
    styles.switcher.onSeriesChanged(function (next) {
        candles = next;
        chart.attachPrimitive(primitive, { series: next });
    });
    var toolbar = ChartExamples.mount(chart, function () { return candles; }, { dialog: ui.dialog });
    if (toolbar) toolbar.setTypeSwitcher(styles.switcher);

    // ---- side panel: orders / positions / log -------------------------------
    layer.subscribeChanges(renderState);
    renderState();

    function renderState() {
        var s = layer.state();
        var ol = Demo.el('ordersList'); ol.innerHTML = '';
        s.orders.forEach(function (o) {
            var px = o.price !== undefined ? o.price : o.stopPrice;
            var row = document.createElement('div');
            row.className = 'row ' + (o.side === 'buy' ? 'buy' : 'sell');
            var roleLabel = o.bracket && { 'entry': 'ENTRY', 'stop-loss': 'SL', 'take-profit': 'TP' }[o.bracket.role];
            row.innerHTML = '<span class="tag">' + (o.label || roleLabel || o.type) + '</span>'
                + '<span class="mono">' + Demo.t(o.side) + ' ' + o.quantity + '</span>'
                + '<span class="mono px">' + fmt(px) + '</span>';
            ol.appendChild(row);
        });
        Demo.el('ordersCount').textContent = s.orders.length;
        var pl = Demo.el('posList'); pl.innerHTML = '';
        s.positions.forEach(function (p) {
            var up = p.pnl ? p.pnl.unrealized : 0;
            var row = document.createElement('div');
            row.className = 'row ' + (p.side === 'long' ? 'buy' : 'sell');
            row.innerHTML = '<span class="tag">' + (p.label || Demo.t(p.side) + ' ' + p.quantity) + '</span>'
                + '<span class="mono">@' + fmt(p.averagePrice) + '</span>'
                + '<span class="mono px ' + (up >= 0 ? 'pos' : 'neg') + '">' + (up >= 0 ? '+' : '') + up + '</span>';
            pl.appendChild(row);
        });
        Demo.el('posCount').textContent = s.positions.length;
    }

    function log(kind, text) {
        var box = Demo.el('log');
        var line = document.createElement('div');
        line.className = 'log-line ' + kind;
        line.textContent = '[' + kind + '] ' + text;
        box.insertBefore(line, box.firstChild);
        while (box.childNodes.length > 60) box.removeChild(box.lastChild);
    }

    function fmt(v) { return v === undefined ? '—' : v.toFixed(2); }

    // ---- controls -----------------------------------------------------------
    var rejectBtn = Demo.el('rejectBtn');
    rejectBtn.addEventListener('click', function () {
        var next = !broker.state.rejectNext;
        broker.setRejectNext(next);
        rejectBtn.classList.toggle('on', next);
        rejectBtn.textContent = Demo.t(next ? 'Will reject next ✗' : 'Reject next intent');
    });
    Demo.el('resetBtn').addEventListener('click', function () { location.reload(); });

})();
