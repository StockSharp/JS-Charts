import markup from '../../demo/workspace.html';
import { bindPresets, loadPreset, mountDrawingTools, syncPresets, type DrawingDemoOptions, type DrawingTarget } from './demo-drawings.js';
import type { IChartApi } from '../core/chart-api.js';

declare const SSChart: typeof import('../index.js');
declare const SSChartDemoLocale: {
    t(key: string): string;
    localize(root: ParentNode): void;
    mount(head: HTMLElement): void;
};
type StudyDialog = Pick<import('./indicator-dialog.js').IndicatorDialog, 'show' | 'showForPane'>;
type Panel = DrawingTarget & DrawingDemoOptions & {
    widget: { drawings: { chooseTool(type: string): void } };
};
declare function attachDemoToolbar(plot: HTMLElement, state: { storageKey: string }, chart: IChartApi, dialog?: StudyDialog): {
    setTypeSwitcher(source: import('./chart-type-switcher.js').ChartTypeSwitcher | null): void;
    drawings: Panel['widget']['drawings'] & {
        controller: DrawingTarget['tools'];
        commands: DrawingTarget['commands'];
        rootEl: HTMLElement;
    };
};

const body = document.body;
const primary = body.classList.contains('terminal');
const widgetPage = body.hasAttribute('data-chart-widget');
const bench = body.classList.contains('performance');
const board = body.classList.contains('board');
const feed = body.classList.contains('feed');
const base = document.documentElement.dataset.preview;
const template = document.createElement('template');
template.innerHTML = markup;
if (base) {
    SSChartDemoLocale.localize(template.content);
    SSChartDemoLocale.localize(document.body);
}
const section = (name: string) => template.content.querySelector<HTMLElement>('.' + name)!;
const head = section('work-head');
const rail = section('example-rail');
const toolbar = section('work-tools');
const foot = section('work-foot');
const studies = section('study-actions');
const toggle = toolbar.querySelector<HTMLButtonElement>('#drawBtn')!;
const picker = rail.querySelector<HTMLSelectElement>('#chartExample')!;
const desk = document.querySelector<HTMLElement>('.plot-desk')!;
const query = new URLSearchParams(location.search);

// The same template works in /demo on a local server, the standalone file
// and the combined Pages site. There is no second navigation list to maintain.
function route(href: string): string {
    if (href.startsWith('?')) {
        if (primary) return href;
        return (base || './terminal.html') + href;
    }
    if (!base) return href;
    if (href === './terminal.html?drawings' || href === './index.html') return base;
    if (href === './trading.html?orders') return base + 'orders/';
    if (href === './trading.html') return base + 'terminal/';
    if (href === './load.html') return base + 'load/?rate=200&book=1&auto=1';
    return base + href.replace(/^\.\//, '').replace('.html', '/');
}

if (base) head.querySelector('[data-nav="compare"]')!.remove();
else {
    rail.querySelector('[data-nav="feed"]')!.remove();
    head.querySelector('[data-nav="terminal"]')!.textContent = 'Trading';
}
for (const link of template.content.querySelectorAll<HTMLAnchorElement>('a[href]')) {
    link.setAttribute('href', route(link.getAttribute('href')!));
}
head.querySelector('img')!.src = document.querySelector<HTMLLinkElement>('link[rel="icon"]')!.href;
const current = bench || feed ? 'performance' : board || (!base && body.classList.contains('trading')) ? 'terminal' : 'chart';
head.querySelector('[data-nav="' + current + '"]')!.setAttribute('aria-current', 'page');
if (!primary && !bench) head.querySelector('.render-mode')!.replaceWith(Object.assign(document.createElement('span'), { className: 'flex-gap' }));
if (board) {
    if (localStorage.getItem('sschart.demo.theme') === 'dark') document.documentElement.dataset.bsTheme = 'dark';
    const actions = document.querySelector<HTMLElement>('.board-actions')!;
    head.querySelector('#themeBtn')!.replaceWith(...actions.children);
    actions.remove();
    head.querySelector('#themeBtn')!.addEventListener('click', () => {
        queueMicrotask(() => localStorage.setItem('sschart.demo.theme', document.documentElement.dataset.bsTheme!));
    });
    document.querySelector('.demo-header')!.append(toggle);
} else {
    if (!primary) {
        foot.querySelector('.ranges')!.remove();
        foot.querySelector('.data-source')!.textContent = base ? SSChartDemoLocale.t('Simulated data') : 'Simulated data';
    }
    if (widgetPage) {
        desk.querySelector('.instrument, .demo-header, .bench-caption')!.append(toggle);
        foot.querySelectorAll('#drawStatus, #drawFinish, #drawCancel').forEach(el => el.remove());
    } else {
        if (primary) desk.querySelector('.study-slot')!.replaceWith(studies);
        head.querySelector('#themeBtn')!.before(toggle);
        desk.before(toolbar);
    }
    const caption = desk.querySelector('.chart-caption');
    if (caption) foot.querySelector('.data-source')!.replaceWith(caption);
    desk.append(foot);
}
if (base) SSChartDemoLocale.mount(head);
body.prepend(head);
desk.parentElement!.append(rail);

// The canvas needs resolved colors. Read them from the same theme as the DOM.
export function palette() {
    const styles = getComputedStyle(document.documentElement);
    const color = (key: string) => styles.getPropertyValue('--t-' + key).trim();
    const up = color('green'), down = color('red');
    return {
        surf: color('panel'), text: color('text-dim'), grid: color('grid'), border: color('border'),
        cross: color('text-dim'), crossLabel: color('cross-label'), accent: color('accent'),
        up, down, bid: up, ask: down,
    };
}

function showRail(open: boolean): void {
    rail.hidden = !open;
    toggle.setAttribute('aria-expanded', String(open));
    toggle.classList.toggle('on', open);
}
toggle.onclick = () => showRail(!!rail.hidden);
showRail(true);
matchMedia('(max-width: 900px)').addEventListener('change', event => { if (event.matches) showRail(true); });

const details = document.getElementById('details');
const detailBtn = document.getElementById('detailBtn');
if (details && detailBtn) detailBtn.onclick = () => {
    details.hidden = !details.hidden;
    detailBtn.setAttribute('aria-expanded', String(!details.hidden));
};

const links = [...rail.querySelectorAll<HTMLAnchorElement>('.chart-links a, .perf-links a')];
for (const link of links) {
    picker.add(new Option(link.textContent!.trim(), link.href));
    // Stay on the same chart for order-flow views so in-progress analysis
    // remains anchored to the common underlying instrument.
    const mode = new URL(link.href).searchParams.get('mode');
    if (mode && body.classList.contains('orderflow')) link.onclick = event => {
        if (event.ctrlKey || event.shiftKey || event.metaKey || event.altKey) return;
        event.preventDefault();
        document.querySelector<HTMLButtonElement>('#modeSeg [data-mode="' + mode + '"]')!.click();
    };
}
picker.onchange = () => links.find(link => link.href === picker.value)?.click();

export function highlight(): void {
    const url = new URL(location.href);
    picker.selectedIndex = 0;
    for (const link of links) {
        const target = new URL(link.href);
        const active = target.pathname === url.pathname && ['indicators', 'case', 'mode'].every(key => {
            const expected = target.searchParams.get(key);
            if (expected === null) return true;
            return expected === (url.searchParams.get(key) ?? (key === 'case' ? 'pan' : ''));
        });
        if (active) {
            link.setAttribute('aria-current', 'page');
            picker.value = link.href;
            if (primary && query.has('indicators')) document.title = link.textContent + ' | StockSharp';
        } else link.removeAttribute('aria-current');
    }
}
highlight();

export function mount(chart: IChartApi, series: DrawingTarget['series'], options: DrawingDemoOptions & { dialog?: StudyDialog } = {}): ReturnType<typeof attachDemoToolbar> | undefined {
    const dialog = options.dialog;
    if (widgetPage) {
        // Order flow, backfill, orders and benchmarks manage their own data and series.
        const plot = desk.querySelector<HTMLElement>('#chart, #benchChart')!;
        const scope = location.pathname + (bench ? query.get('case') ?? 'pan' : '');
        const widget = attachDemoToolbar(plot, { storageKey: 'sschart:demo:' + scope }, chart, dialog);
        const { controller: tools, commands, rootEl: toolbar } = widget.drawings;
        document.dispatchEvent(new CustomEvent('stocksharp:chart-panel', {
            detail: { widget, chart, series, tools, commands, toolbar, candles: options.candles },
        }));
        setReady(true);
        return widget;
    }
    if (dialog) {
        desk.querySelector('#fullscreenBtn')!.before(studies);
        studies.querySelector<HTMLButtonElement>('#addIndicatorBtn')!.onclick = () => dialog.show();
        studies.querySelector<HTMLButtonElement>('#addPaneBtn')!.onclick = () => dialog.showForPane('__new__');
    }
    mountDrawingTools(SSChart, chart, series, options);
    setReady(true);
    return undefined;
}

export function setReady(ready: boolean): void {
    const bar = desk.querySelector<HTMLElement>('.chart-widget-bar');
    if (bar) bar.inert = !ready;
    for (const input of document.querySelectorAll<HTMLButtonElement | HTMLSelectElement>(
        '#drawTool, [data-tool], #drawExample, [data-example]',
    )) input.disabled = !ready;
}

if (!board && !(primary && widgetPage)) setReady(false);
if (board || widgetPage) {
    // Both hosts expose the same widget. The examples share its undo history and storage.
    let target: Panel | null = null;
    const sync = () => syncPresets(SSChart, target?.tools);
    document.addEventListener('stocksharp:chart-panel', event => {
        target?.commands.unsubscribe(sync);
        target = (event as CustomEvent<Panel | null>).detail;
        Object.assign(window, { demoDrawings: target?.tools });
        target?.commands.subscribe(sync);
        sync();
        if (!widgetPage || !target) return;
        const tool = query.get('tool');
        const example = query.get('example');
        if (tool && SSChart.getDrawingTypes().includes(tool)) {
            target.widget.drawings.chooseTool(tool);
        } else if (example || (target.initialExample && !target.tools.drawings().length)) {
            if (!loadPreset(SSChart, target, example ?? 'waves', target.candles?.()))
                loadPreset(SSChart, target, 'waves', target.candles?.());
            target.commands.clear();
        }
    });
    bindPresets(name => {
        if (!target) return location.assign(route('?example=' + encodeURIComponent(name)));
        target.widget.drawings.chooseTool('');
        loadPreset(SSChart, target, name, target.candles?.());
    });
}
