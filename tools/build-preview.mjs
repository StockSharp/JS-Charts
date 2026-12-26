// Stage the combined Cloudflare demo from two built checkouts. No deployment,
// repository data, source maps, credentials or entire dependency directories.
import { readFileSync, writeFileSync, mkdirSync, readdirSync, existsSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { transform } from 'esbuild';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const controls = resolve(process.argv[2] || join(root, '..', 'JS-TradingControls'));
const output = join(root, 'dist', 'preview-pages-site');
const read = (file, base = root) => readFileSync(join(base, file), 'utf8').replaceAll('\r\n', '\n');
const inventory = new Set();

function publish(file, bytes) {
    const target = join(output, file);
    mkdirSync(dirname(target), { recursive: true });
    writeFileSync(target, bytes);
    inventory.add(file);
}

function checkFolder(dir, prefix = '') {
    if (!existsSync(dir)) return;
    for (const item of readdirSync(dir, { withFileTypes: true })) {
        if (item.isSymbolicLink()) throw new Error('Links are not allowed in the output directory');
        const name = prefix + item.name;
        if (item.isDirectory()) checkFolder(join(dir, item.name), name + '/');
        else if (!inventory.has(name)) throw new Error('Unexpected public file ' + name);
    }
}

const assets = new Map([
    ['sschart.js', read('dist/sschart.js')],
    ['sschartui.js', read('dist/sschartui.js')],
    ['ssindicators.js', read('dist/ssindicators.js')],
    ['chart-app.js', read('dist/chart-app.js')],
    ['chart-examples.js', read('dist/chart-examples.js')],
    ['sample-data.js', read('demo/sample-data.js')],
    ['demo-theme.js', read('demo/demo-theme.js')],
    ['demo-shared.js', read('demo/demo-shared.js')],
    ['demo-orderflow.js', read('demo/demo-orderflow.js')],
    ['demo-trading.js', read('demo/demo-trading.js')],
    ['demo-backfill.js', read('demo/demo-backfill.js')],
    ['demo-performance.js', read('demo/demo-performance.js')],
    ['workspace.css', read('demo/workspace.css')],
    ['chart-stack.css', read('demo/chart-stack.css')],
    ['chart-ui.css', read('styles/chart-ui.css')],
    ['demo.css', read('demo/demo.css')],
    ['bootstrap-icons.min.css', read('demo/vendor/bootstrap-icons/bootstrap-icons.min.css')],
    ['sstradingcontrols.js', read('dist/sstradingcontrols.js', controls)],
    ['dockview-core.min.noStyle.js', read('node_modules/dockview-core/dist/dockview-core.min.noStyle.js', controls)],
    ['dockview.css', read('node_modules/dockview-core/dist/styles/dockview.css', controls)],
    ['theme.css', read('styles/theme.css', controls)],
    ['trading-controls.css', read('styles/trading-controls.css', controls)],
    ['board.css', read('demo/demo.css', controls)],
    ['preview-controls.css', read('demo/preview-controls.css')],
    ['i18n.js', read('demo/i18n.js', controls) + '\n' + read('demo/preview-i18n.js')],
    ['load.js', read('demo/load.js', controls)],
    ['board.js', read('demo/demo.js', controls).replace("new URLSearchParams(location.search).get('renderer');",
        "new URLSearchParams(location.search).get('renderer') ?? 'auto';")],
]);

for (const [name, code] of assets) {
    const css = name.endsWith('.css');
    const data = await transform(code, {
        loader: css ? 'css' : 'js', minifyWhitespace: true, legalComments: 'inline', target: 'es2020',
    });
    publish('assets/' + name, data.code);
}
for (const ext of ['woff2', 'woff'])
    publish('assets/fonts/bootstrap-icons.' + ext, readFileSync(join(root, 'demo/vendor/bootstrap-icons/fonts/bootstrap-icons.' + ext)));
publish('assets/favicon.svg', read('demo/favicon.svg'));

function page(path, html, title) {
    const prepared = html
        .replace(/<script src="[^"]*i18n\.js"><\/script>/g, '')
        .replace(/<script src="[^"]*chart-examples\.js">/, '<script src="./i18n.js"></script>\n$&')
        .replace('<html ', '<html data-preview="/" ')
        .replace(/<title>.*?<\/title>/, '<title>' + title + ' | StockSharp</title>')
        .replace('<head>', '<head>\n<meta name="robots" content="noindex,nofollow,noarchive">')
        .replace(/<link rel="icon"[^>]+\.ico"[^>]*>/g, '')
        .replace(/<link rel="canonical"[^>]+>/g, '')
        .replace(/(src|href)="[^"]*?([^/"]+\.(?:css|js|svg))"/g, (original, attr, name) => {
            if (!inventory.has('assets/' + name)) throw new Error('Missing asset ' + original);
            return attr + '="/assets/' + name + '"';
        })
        .replaceAll('data-bs-theme="dark"', 'data-bs-theme="light"');
    publish(path + 'index.html', prepared);
}
// The combined preview supplies TradingControls to the demos. Production chart
// bundles and standalone engine examples do not depend on the trading package.
function withToolbar(html) {
    const chartUi = html.includes('sschartui.js') ? '' : '<script src="./sschartui.js"></script>';
    const result = html
        .replace('<body ', '<body data-chart-widget ')
        .replace('<link rel="stylesheet" href="./workspace.css" />',
            '<link rel="stylesheet" href="./theme.css"><link rel="stylesheet" href="./trading-controls.css">'
            + '<link rel="stylesheet" href="./workspace.css"><link rel="stylesheet" href="./preview-controls.css">')
        .replace(/<button id="fullscreenBtn".*?<\/button>/, '')
        .replace('<script src="./demo-fullscreen.js"></script>', chartUi
            + '<script src="./sstradingcontrols.js"></script><script src="./board.js"></script>');
    if (!result.includes('data-chart-widget') || !result.includes('board.js') || result.includes('id="fullscreenBtn"'))
        throw new Error('Chart toolbar could not replace the standalone host');
    return result;
}

const chart = withToolbar(read('demo/terminal.html'))
    .replace('<body data-chart-widget ', '<body data-chart-widget data-showcase ')
    .replace(/<label class="work-picker price-type">[\s\S]*?(?=<button id="realtimeBtn")/, '')
    .replace('<div class="chart-legend" id="chartLegend"></div>', '')
    .replace(/<!-- indicator picker[\s\S]*?(?=<!-- Indicators load)/, '');
const performance = withToolbar(read('demo/performance.html'));
const load = '/load/?rate=200&amp;book=1&amp;auto=1';
page('', chart, 'Chart');
page('performance/', performance.replace(/(<nav aria-label="Test scenario">[\s\S]*?)<\/nav>/,
    '$1<a class="feed-link" href="' + load + '">Trade feed</a></nav>'), 'Performance');
page('orderflow/', withToolbar(read('demo/orderflow.html')), 'Order flow');
page('backfill/', withToolbar(read('demo/backfill.html')), 'History backfill');
page('orders/', withToolbar(read('demo/trading.html')), 'Order editing');

function board(file, feed) {
    const html = read('demo/' + file + '.html', controls);
    const actions = html.match(/(<button id="themeBtn"[\s\S]*?)<\/header>/)[1];
    const buttons = html.split('<span class="spacer"></span>')[1].split('<button id="themeBtn"')[0];
    return html.replace(/<body[^>]*>[\s\S]*?<\/header>/, '<body class="workbench board' + (feed ? ' feed' : '') + '">'
        + '<div class="board-actions">' + actions + '</div>'
        + '<div class="work-grid"><section class="plot-desk"><div class="demo-header">' + buttons + '</div>')
        .replace('</footer>', '</footer></section></div>\n<script src="./chart-examples.js"></script>')
        .replace('href="./demo.css"', 'href="./board.css"')
        .replace('src="./demo.js"', 'src="./board.js"')
        .replace('</head>', '<link rel="stylesheet" href="./bootstrap-icons.min.css"><link rel="stylesheet" href="./workspace.css"><link rel="stylesheet" href="./preview-controls.css"></head>');
}
page('terminal/', board('index', false), 'Trading terminal');
page('load/', board('load', true), 'Trade feed test');
publish('_headers', `/*
  X-Robots-Tag: noindex, nofollow, noarchive
  X-Content-Type-Options: nosniff
  Referrer-Policy: no-referrer
  Cache-Control: no-cache
  Content-Security-Policy: default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; connect-src 'none'; base-uri 'none'; object-src 'none'; form-action 'none'; frame-ancestors 'none'
`);
checkFolder(output);
console.log(inventory.size + ' public files in ' + output);
