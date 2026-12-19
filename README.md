# StockSharp JS Trading Charts

[![Build and test](https://github.com/StockSharp/JS-Charts/actions/workflows/ci.yml/badge.svg)](https://github.com/StockSharp/JS-Charts/actions/workflows/ci.yml)
[![npm version](https://img.shields.io/npm/v/%40stocksharp%2Fchart.svg)](https://www.npmjs.com/package/@stocksharp/chart)
[![License](https://img.shields.io/badge/license-StockSharp%20EULA-c8202f.svg)](LICENSE)

**StockSharp JS Trading Charts** supports Canvas, WebGPU and WebGL2. One chart owns
native panes and a single time axis, with custom series, primitives, indicators,
exact order flow (footprint / volume profile / TPO) and a broker-agnostic trading
layer — published as a typed ESM package and the `SSChart` global.

The indicators it draws come from
[`@stocksharp/indicators`](https://github.com/StockSharp/JS-Indicators) — ~165 of
them, checked against the C# StockSharp platform. That package is this engine's only
runtime dependency, and it can be used on its own by anything that wants the numbers
without a chart.

[Financial charting demos](https://stocksharp.github.io/JS-Charts/demo/) ·
[Lightweight Charts alternative](https://stocksharp.github.io/JS-Charts/demo/compare-lightweight-charts.html) ·
[JavaScript footprint chart](https://stocksharp.github.io/JS-Charts/demo/orderflow.html) ·
[Trading chart with order editing](https://stocksharp.github.io/JS-Charts/demo/trading.html) ·
[StockSharp website](https://stocksharp.com/) ·
[GitHub repository](https://github.com/StockSharp/JS-Charts) ·
[Issue tracker](https://github.com/StockSharp/JS-Charts/issues)

![StockSharp JS Trading Charts terminal — candlesticks with Bollinger Bands, an Ichimoku cloud, Fractals, a moving average and an RSI sub-pane](sample.png)

## Screenshots

| Order flow — footprint | Trading from the chart |
| --- | --- |
| ![Exact footprint: bid/ask volume at every price with imbalance highlighting](screenshots/footprint.png) | ![Broker-agnostic trading layer: order lines, a long position with live P&L, bracket and bid/ask/last quotes](screenshots/trading.png) |
| **Order flow — volume profile (visible range)** | **Order flow — per-bar volume profiles** |
| ![Exact volume profile with point-of-control and value area, recomputed over the visible range](screenshots/volume-profile.png) | ![Per-bar exact volume profiles, each with its own point-of-control and value area](screenshots/volume-profile-per-bar.png) |

## Quick start

### With npm

```sh
npm install @stocksharp/chart
```

```ts
import { createChart, CandlestickSeries } from '@stocksharp/chart';

const container = document.createElement('div');
document.body.append(container);
const chart = createChart(container);
const candles = chart.addSeries(CandlestickSeries, {});
candles.setData([{ time: 1, open: 100, high: 102, low: 99, close: 101 }]);
```

### Without a bundler

Save this example as `index.html` and open it in a browser. Load Indicators
before Chart. The browser build reads `SSIndicators` at startup, even when
the chart only displays candles.

```html
<!doctype html>
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>StockSharp candlestick chart</title>
<div id="chart"></div>
<script src="https://unpkg.com/@stocksharp/indicators@4.0.0/dist/ssindicators.js"></script>
<script src="https://unpkg.com/@stocksharp/chart@2.8.0/dist/sschart.js"></script>
<script>
  const chart = SSChart.createChart(document.getElementById('chart'));
  const candles = chart.addSeries(SSChart.CandlestickSeries, {});
  // Hourly candles with Unix timestamps in seconds.
  candles.setData([
    { time: 1704186000, open: 100, high: 104, low: 99, close: 103 },
    { time: 1704189600, open: 103, high: 105, low: 101, close: 102 },
    { time: 1704193200, open: 102, high: 106, low: 100, close: 105 },
    { time: 1704196800, open: 105, high: 108, low: 104, close: 107 },
    { time: 1704200400, open: 107, high: 109, low: 103, close: 104 },
  ]);
  // Leave half an hour on each side so both end candles fit.
  chart.timeScale().setVisibleRange({ from: 1704184200, to: 1704202200 });
</script>
```

### The UI layer

The engine draws; `@stocksharp/chart/ui` draws the controls around it — the crosshair
legend, the right-click menu, the chart-type switcher and the indicator picker.
It is a separate entry point because a page can want one without the other: a
report with a sparkline needs no menus.

```ts
import { createChart, CandlestickSeries } from '@stocksharp/chart';
import { ChartLegend, standaloneHost, fullscreenMenuLayer } from '@stocksharp/chart/ui';
import '@stocksharp/chart/ui.css';

const legend = new ChartLegend({
  container: document.getElementById('legend'),
  host: standaloneHost,                 // your translator, formatters and toasts
  paneHost: paneManager,
  chartTypes: [{ value: 'candle', label: 'Candles', icon: 'bi bi-bar-chart-fill' }],
  menuLayer: fullscreenMenuLayer,
});
legend.init(chart);
```

Every module here takes a `ChartUiHost`: the page words its own strings, formats
its own numbers and shows its own messages. Nothing in the layer reaches for a
global, which is what lets it render on a page that is not the terminal it grew
up in. `standaloneHost` answers all three itself — English as written,
magnitude-based numbers, messages to the console — and is where a first
integration starts.

In the browser it ships as `dist/sschartui.js`, publishing `SSChartUI`. Load the
engine first: the UI layer reads it off the `SSChart` global rather than carrying
a second copy, because a chart matches a series definition by identity and a
definition from a second copy is one it does not know.

```html
<script src="https://unpkg.com/@stocksharp/indicators@4.0.0/dist/ssindicators.js"></script>
<script src="https://unpkg.com/@stocksharp/chart@2.8.0/dist/sschart.js"></script>
<script src="https://unpkg.com/@stocksharp/chart@2.8.0/dist/sschartui.js"></script>
<link rel="stylesheet" href="https://unpkg.com/@stocksharp/chart@2.8.0/styles/chart-ui.css" />
```

The stylesheet is required — those modules emit class names and nothing else.
Every colour in it is a `--chart-ui-*` custom property with a dark default, so a
page restyles by declaring the tokens rather than by overriding rules.

#### Trades on the candles

`TradeMarks` marks executed trades on a candle series: a mark for each side of
every bar a trade fell in, buys under the bar and sells over it, and the list of a
mark's trades beside the pointer. The legend names the trades of the bar under the
pointer - side, volume and price, as it names a line's value there - and names the
chart and the lines a page draws itself:

```ts
import { createSeriesMarkers } from '@stocksharp/chart';
import { TradeMarks } from '@stocksharp/chart/ui';

const marks = new TradeMarks({
  chart, series: candles, markers: createSeriesMarkers(candles),
  container: chartElement,              // the trade list opens in it
  host: standaloneHost,
  colors: { buy: '#3b9cff', sell: '#ff9f43', unknown: '#8a8a8a' },
});
marks.setTrades([{ time: 1709316000, side: 'buy', price: 62022.3, volume: 0.414 }]);

legend.setTitle('BTCUSDT@BNB');
legend.setLines([{ name: 'Equity', color: '#c084fc', valueAt: (time) => equity.get(time) }]);
legend.setTradeMarks(marks);
```

A page that needs the legend and the trade marks and nothing else - a backtest
report, say - imports them from `@stocksharp/chart/legend`. `./ui` brings the
indicator dialog with it, and with the dialog the whole indicator catalogue.

## What's here

```
src/index.ts          public ESM entry (createChart, addSeries, timeScale, …)
src/core/             the chart engine (Canvas, WebGPU, WebGL2, panes, scales, hit-test)
src/chart/            the UI layer, published as @stocksharp/chart/ui:
  ui.ts               its public entry point
  chart-host.ts       what a module asks of its page: translate, format, notify, modal
  engine.ts           the engine, in one place, so the browser bundle can read it off
                      the global instead of carrying a second copy
  indicators/         IndicatorEngine + IndicatorRenderer + IndicatorSettings +
                      painters/ (the drawing half; the maths is @stocksharp/indicators)
  chart-legend.ts     OHLCV + indicator-value legend (crosshair-driven)
  chart-context-menu.ts   right-click menu; a page contributes its own rows
  chart-pane-manager.ts   oscillator sub-panes over the engine's native panes
  indicator-dialog.ts     indicator picker (search / categories / params / active list)
  chart-type-switcher.ts  candle / bar / line / area / heikin / renko / P&F
  app.ts              demo wiring — mounts the modules through their public options
styles/chart-ui.css   the layer's stylesheet, published as @stocksharp/chart/ui.css
demo/                 the showcase (index.html + terminal CSS + seeded market data)
build.mjs             esbuild -> dist/sschart.js (SSChart global), dist/sschartui.js
                      (SSChartUI) and dist/chart-app.js; also copies the indicator
                      package's dist/ssindicators.js beside them
```

The engine (`src/index.ts` / `src/core/`) is the shared source of truth; the demo
loads it as the `SSChart` global, then the UI layer on top.

## Demo

The [drawing workspace](demo/terminal.html?drawings), order flow, order editing,
history and performance demos share the same **Examples** sidebar. On a phone,
use the selectors above the chart. The examples use simulated data.

Choose a chart type, then draw with **Pen**, **Highlighter** or **All tools**.
You can also load a sample such as [Andrews pitchfork on Renko](demo/terminal.html?type=renko&example=fork).
Picking a different sample replaces the previous sample and keeps your own annotations
on the current chart. Drawing is paused during a performance measurement.

- Switch between [footprint](demo/orderflow.html?mode=footprint),
  [volume profile](demo/orderflow.html?mode=profile) and [TPO](demo/orderflow.html?mode=tpo)
  without leaving the chart. Drawings stay at the same time and price. The active mode is in the URL.
- Open [six overlays](demo/terminal.html?indicators=overlay) or
  [four synchronized panes](demo/terminal.html?indicators=panes). Choose **Indicators**
  to edit the studies or **Play** to stream new prices.
- **Full screen** expands the workspace and retains the current zoom. The same button
  or Escape exits. **All** fits the loaded history. Browsers without native fullscreen
  support expand the chart within the page.

The [classic chart](demo/terminal.html?indicators=classic) starts with Bollinger Bands and RSI.

- **Main chart** — candlestick with volume, trade markers and a crosshair legend;
  the chart-type dropdown switches the render between candlestick, bar, line, area,
  Heikin-Ashi, Renko and Point & Figure.
- **Indicators** — the **Indicators** button or *Add indicator…* on the context menu opens the
  real picker over the full StockSharp indicator catalog; overlays draw on the main
  chart, oscillators (RSI, MACD, …) get their own spine-synced sub-pane with a proper
  0–100 scale; the legend shows each study's value at the crosshair. All recompute
  live on the streaming feed.
- **Light / dark** theme toggle re-colours the whole stack, and a play/pause
  **Play** button streams new bars with live indicator recompute.

## Series rendering

Open [Performance](demo/performance.html) to pan through 100,000 candles with volume
and three averages, update the last candle, or pan across a million-point line.
**In view** controls how much of the loaded history is on screen. **Compare all**
runs each available renderer for three seconds after warm-up using the same sample
data. FPS, median frame time and P95 measure browser frame intervals. Display refresh
and tab visibility affect the results.

The [terminal demo](demo/terminal.html?renderer=auto) selects a renderer automatically.
Use the selector to switch while a feed is running. The adjacent indicator reports
the active backend. Hover over it for series counts, GPU draws and any fallback reason.

```js
const chart = SSChart.createChart(container, { renderer: 'auto' });
const stop = chart.subscribeRendererChange(info => console.log(info));
console.log(chart.rendererInfo());
chart.applyOptions({ renderer: 'webgpu' });
// Call stop() to unsubscribe or chart.remove() to release the entire chart.
```

| `renderer` | Selection |
| --- | --- |
| `canvas` | Library default. No GPU device is requested. |
| `auto` | Tries WebGPU, then WebGL2, then Canvas. |
| `webgpu` | Requests WebGPU and falls back to Canvas. |
| `webgl2` | Requests WebGL2 and falls back to Canvas. |

Use HTTPS or localhost for WebGPU. The chart draws with Canvas while the device
starts. If the device is lost, the chart redraws on the next available backend.
The selected API alone does not identify hardware acceleration or predict speed.

Candlestick, Bar, Line, Histogram, Area, Band, Renko and PointFigure share an
instanced GPU pipeline. Consecutive compatible series in a pane share one draw.
The engine uses Canvas for custom series, dashed strokes, unsupported CSS colors,
axes, text, drawing tools and interaction overlays. It preserves layer order
and includes all layers in `takeScreenshot()`. The `gpuSeries`, `canvasSeries`
and `drawCalls` counters describe the most recent base frame.

## Usage

Load the indicator package and the engine bundle — in that order, the engine reads the
`SSIndicators` global the package publishes — then drive it with a small declarative
API. `time` is UNIX **seconds**:

```html
<div id="chart" style="width:800px;height:400px"></div>
<script src="dist/ssindicators.js"></script>
<script src="dist/sschart.js"></script>
<script>
  const chart = SSChart.createChart(document.getElementById('chart'), {
    layout: { background: { type: 'solid', color: '#131820' }, textColor: '#8b97a7' },
    grid:   { vertLines: { color: '#1e2633' }, horzLines: { color: '#1e2633' } },
    rightPriceScale: { borderColor: '#1e2633' },
    timeScale: { borderColor: '#1e2633', timeVisible: true },
    crosshair: { mode: SSChart.CrosshairMode.Normal },
  });

  // candlesticks
  const candles = chart.addSeries(SSChart.CandlestickSeries, {
    upColor: '#00c853', downColor: '#ff3d57', borderVisible: false,
  });
  candles.setData([
    { time: 1704153600, open: 120, high: 122, low: 119, close: 121 },
    { time: 1704240000, open: 121, high: 124, low: 120, close: 123 },
  ]);

  // an overlay line (e.g. a moving average) on the same pane
  const ma = chart.addSeries(SSChart.LineSeries, { color: '#f0b90b', lineWidth: 2 });
  ma.setData([{ time: 1704153600, value: 120.5 }, { time: 1704240000, value: 122.0 }]);

  // trade markers + a price line
  SSChart.createSeriesMarkers(candles, [
    { time: 1704240000, position: 'belowBar', color: '#00c853', shape: 'arrowUp', text: 'BUY' },
  ]);
  candles.createPriceLine({ price: 123, color: '#4a9eff', lineStyle: SSChart.LineStyle.Dashed, title: 'entry' });

  // realtime: same time replaces the last bar, a newer time appends a new one
  candles.update({ time: 1704326400, open: 123, high: 123.5, low: 122.8, close: 123.2 });

  chart.timeScale().fitContent();
</script>
```

Series types: `CandlestickSeries`, `BarSeries`, `LineSeries`, `AreaSeries`,
`HistogramSeries`, `RenkoSeries`, `PointFigureSeries`, `FootprintSeries`,
`ExactVolumeProfileSeries`, `ClusterSeries`, `BoxSeries2`. The legacy
`VolumeProfileSeries` is retained only as an unsupported migration marker and
does not distribute candle volume across price bins. In a TypeScript build you can instead
`import { createChart, CandlestickSeries } from '@stocksharp/chart'` and bundle it.

For the **full terminal experience** — indicator engine over the whole catalog,
crosshair legend, oscillator sub-panes, right-click menu and the picker dialog —
import them from `@stocksharp/chart/ui`; [`src/chart/app.ts`](src/chart/app.ts)
mounts every one of them through the same public options you get.

### Interactive drawings

Open [Drawing tools](demo/terminal.html?drawings) or choose **Examples** in the terminal.
Drag with [Pen](demo/terminal.html?tool=freehand) or **Highlighter** to draw by hand.
For geometric tools, click the anchors on one pane. Select a stroke to move
the drawing or drag a handle to move one point. **Finish** completes a polyline and
**Cancel** discards a draft. Selecting an example replaces the drawings in one undoable
step. In the example, try `demoDrawings.drawings()` in the console to inspect its data.

The chart owns geometry, hit testing, editing and serialization. For a terminal toolbar
with localized tool groups, chart-scoped shortcuts and saved instrument layouts, use
`DrawingToolbarWidget` from [JS-TradingControls](https://github.com/StockSharp/JS-TradingControls).
The chart runs independently of that package.

```ts
import { BuiltInDrawingType as Tool, DrawingController } from '@stocksharp/chart';

const drawings = new DrawingController({ chart });
drawings.beginCreation(Tool.AndrewsPitchfork);
// The third click commits the fork. The host can also supply all points at once.
// drawings.create(Tool.Arc, [leftEnd, rightEnd, pointOnCurve]);
// chart.commandStack().undo();
```

| Tool | How to place it |
| --- | --- |
| Elliott impulse, correction, triangle, double or triple combination | Start at 0 and mark 12345, ABC, ABCDE, WXY or WXYXZ. Set `originVisible: false` on a wave that starts at a previous wave's endpoint. |
| Harmonic XABCD or ABCD | Click the five or four pivots in letter order. The dotted lines show ratios of absolute price changes. XABCD shows AB/XA, BC/AB, CD/BC and AD/XA. ABCD shows BC/AB, CD/BC and CD/AB. Zero denominators are omitted. |
| Andrews, Schiff, modified Schiff or inside pitchfork | Choose the pivot and two opposing swings. The fork follows the anchors as they move. |
| Parallel, flat or disjoint channel | The first two points set the trend. The third sets the opposite boundary. A disjoint channel starts its second segment at the third point. |
| Three-point arc | Place both ends, then set the curvature with a point on the arc. |
| Fibonacci extension, time zones, arcs, circles, wedge and pitchfan | Set a move or radius with two points. Add a projection origin for extensions, or a second direction for wedges and fans. Ratios are configurable with `levels`. |
| Cyclic lines and arcs, sector | Set the spacing with two points. A sector uses a third point to set the other boundary. |
| Polyline, extended line, cross line and angle | Place successive vertices, two points for a line or an angle, or one for a cross. The angle is measured on screen. |
| Freehand pen and highlighter | Press and drag in one pane, then release to commit one undoable stroke. The marker has adjustable width and opacity. |
| Sloped Fibonacci retracement | Draw the baseline with two points. Place the third point on the parallel at 100%. Change the ratios through `levels`. |

Use `getDrawingDefinition(type)?.placement === 'stroke'` to distinguish drag tools
from click tools. The controller handles both through `beginCreation`. A stroke
stores its samples in time and price coordinates and retains at most 2048 points.
`drawings.select(id)` selects a visible item by id. Pass `null` to clear the selection.
Check `drawings.ownsPrimitive(id, primitive)` when more than one controller shares a chart.

These are manual annotations. The user chooses each pivot. Labels and price ratios
update on edit. To persist the models, serialize `drawings.drawings()` as JSON and pass
the parsed array to `drawings.replaceAll()` after the panes are available. Call
`drawings.dispose()` before removing the chart.

### Custom indicator painters

An indicator is drawn as one or more ordinary lines by default. To opt into a
special renderer, put a stable painter name in its `catalog.json` entry:

```json
{
  "kind": "MyIndicator",
  "name": "My indicator",
  "pane": "separate",
  "painter": "my-histogram"
}
```

Register a factory before adding that indicator. A fresh painter is created for
each indicator instance; `paint` creates and returns its series, while `update`
refreshes them on every live recalculation:

```js
SSChart.registerIndicatorPainter('my-histogram', () => ({
  paint(ctx) {
    const color = ctx.nextColor();
    const bars = ctx.addSeries('histogram', { color, title: 'My histogram' }, ctx.output('value'));
    return { series: [bars], colors: [color] };
  },
  update(ctx, series) {
    series[0].setData(ctx.output('value'));
  },
}));
```

TypeScript consumers can import the contract and registry from
`src/chart/indicators/painters/index.ts`. If a painter name is absent or is not
registered, the renderer safely falls back to normal lines.

### Exact order-flow data

Order flow uses an explicit `FootprintBar` contract. `bidVolume` is the volume of
aggressive sells executed against resting bids; `askVolume` is the volume of
aggressive buys executed against resting asks. Every level price and OHLC price
must align to the instrument tick size:

```ts
const bars = normalizeFootprintBars([{
  dataMode: OrderFlowDataMode.Exact,
  time: 1704240000,
  open: 100.00,
  high: 100.02,
  low: 99.99,
  close: 100.01,
  levels: [
    { price: 99.99, bidVolume: 18, askVolume: 0, tradeCount: 2 },
    { price: 100.00, bidVolume: 12, askVolume: 20, tradeCount: 5 },
    { price: 100.01, bidVolume: 4, askVolume: 31, tradeCount: 6 },
    { price: 100.02, bidVolume: 0, askVolume: 9, tradeCount: 1 },
  ],
}], { tickSize: 0.01 });
```

`ApproximateFootprintBar` is a separate discriminated type with only
`totalVolume` and a mandatory approximation reason. The library never invents a
bid/ask split or silently passes candle-volume distribution as exact footprint
data. Legacy `ClusterData`/`VolumeProfileData` remain explicitly deprecated
approximation contracts during compatibility migration.

Classified executions can be aggregated incrementally without rebuilding prior
bars. `FootprintAggregator.push(trade)` emits either a one-bar `update` patch for
the active interval or a one-bar `append` patch for the next interval. Bar
boundaries are aligned by `barDuration` and optional `timeOrigin`; OHLC and every
level are derived only from the supplied executions.

`calculateFootprintMetrics` is a pure calculation path for total bid/ask,
delta, POC, value area, diagonal/stacked imbalance, and auction completion. Buy
imbalance compares `ask(P)` to `bid(P - tick)`; sell imbalance compares `bid(P)`
to `ask(P + tick)`. Viewport zoom is deliberately absent from these options.

`FootprintSeries` is a regular `CustomSeriesDefinition`, so it is added with
`chart.addSeries(FootprintSeries, { tickSize, mode })` and does not add a branch
to the chart core. It supports `bid-ask`, `delta`, `total`, and `ladder` modes.
Automatic detail switches only the presentation between numbers, heatmap cells,
and an OHLC/delta summary; all three use the same cached metrics.

`calculateVolumeProfile` and `ExactVolumeProfileAccumulator` aggregate the exact
levels themselves, including POC and value area; candle volume is never spread
between low and high. The accumulator supports append and replace-last through
level deltas. `calculateDevelopingVolumeProfile` exposes cumulative POC/VAH/VAL.
For heterogeneous input, `resolveVolumeProfile` returns an explicit
`approximate` or `mixed` unavailable result instead of producing a profile.

`ExactVolumeProfileSeries` renders that calculation as a non-time-scale custom
overlay. Its range is explicitly `visible`, `fixed`, or `session`; session mode
uses serializable half-open session ranges rather than runtime callbacks. Fixed
and session profiles remain visible outside their source viewport, and optional
developing POC/VAH/VAL paths share the same selected exact bars.

`TpoSeries` is a separate Market Profile custom series. Its `TpoBar` input has
an explicit serializable `sessionId`; calculation produces per-session TPO
counts, letters, POC, value area, initial balance, and single prints. Automatic
zoom switches only between letters and compact blocks and never changes those
session calculations.

## Build & view

```
npm install        # once, to fetch esbuild and link ../JS-Indicators
npm run build      # bundles src -> dist/
npm run serve      # http://localhost:8791/demo/index.html
npm test           # typecheck + public-API snapshot + the node:test suite
```

To build the combined preview locally, build both this project and JS-TradingControls,
then run `node tools/build-preview.mjs ../JS-TradingControls`. Serve
`dist/preview-pages-site` at the site root to include the terminal and trade feed test.

## Tests

`build-tests.mjs` esbuild-bundles `tests/**/*.test.js` into `tests/_dist`, then
`node --test` runs them. What is covered here is the chart: series, panes, drawings,
order flow, persistence, and the indicator *engine* — how a computed series reaches a
pane, a painter and the legend.

Whether an indicator's value is right is settled in
[JS-Indicators](https://github.com/StockSharp/JS-Indicators), against a live C# build
rather than against a fixture. A number that looks wrong on screen is a bug to open
there, not here.

## Notes

- Porting the stack surfaced and fixed a few latent engine bugs (chart-level
  `priceScale(id)`, whitespace/warm-up points poisoning the price-scale bounds,
  a fallback for ordinal sub-pane scales, `scrollToRealTime`). These live in
  `src/core/` here; folding them back into the terminal's copy is a follow-up.
