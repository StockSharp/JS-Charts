import markup from '../../demo/workspace.html';
import { bindPresets, loadPreset, mountDrawingTools, type DrawingDemoOptions, type DrawingTarget } from './demo-drawings.js';
import type { IChartApi } from '../core/chart-api.js';

declare const SSChart: typeof import('../index.js');

const body = document.body;
const primary = body.classList.contains('terminal');
const bench = body.classList.contains('performance');
const board = body.classList.contains('board');
const feed = body.classList.contains('feed');
const base = document.documentElement.dataset.preview;
const template = document.createElement('template');
template.innerHTML = markup;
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

if (!base) rail.querySelector('[data-nav="feed"]')!.remove();
for (const link of template.content.querySelectorAll<HTMLAnchorElement>('a[href]')) {
    link.setAttribute('href', route(link.getAttribute('href')!));
}
head.querySelector('img')!.src = document.querySelector<HTMLLinkElement>('link[rel="icon"]')!.href;
const nav = head.querySelectorAll('nav a');
nav[bench || feed ? 1 : board ? 2 : 0].setAttribute('aria-current', 'page');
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
        foot.querySelector('.data-source')!.textContent = 'Simulated data';
    }
    if (primary) desk.querySelector('.study-slot')!.replaceWith(studies);
    const caption = desk.querySelector('.chart-caption');
    if (caption) foot.querySelector('.data-source')!.replaceWith(caption);
    desk.prepend(toolbar);
    desk.append(foot);
}
body.prepend(head);
desk.parentElement!.append(rail);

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

export function mount(chart: IChartApi, series: DrawingTarget['series'], options: DrawingDemoOptions & {
    dialog?: Pick<import('./indicator-dialog.js').IndicatorDialog, 'show' | 'showForPane'>;
} = {}): void {
    const dialog = options.dialog;
    if (dialog) {
        desk.querySelector('#fullscreenBtn')!.before(studies);
        studies.querySelector<HTMLButtonElement>('#addIndicatorBtn')!.onclick = () => dialog.show();
        studies.querySelector<HTMLButtonElement>('#addPaneBtn')!.onclick = () => dialog.showForPane('__new__');
    }
    mountDrawingTools(SSChart, chart, series, options);
    setReady(true);
}

export function setReady(ready: boolean): void {
    for (const input of document.querySelectorAll<HTMLButtonElement | HTMLSelectElement>(
        '#drawTool, #quickPen, #quickMarker, #drawExample, [data-example]',
    )) input.disabled = !ready;
}

if (!board) {
    setReady(false);
} else {
    // The docked terminal owns its drawing controller, undo history and storage.
    // A feed-only page can open a sample on the main price chart.
    type Panel = DrawingTarget & { toolbar: HTMLElement };
    let target: Panel | null = null;
    document.addEventListener('stocksharp:chart-panel', event => {
        target = (event as CustomEvent<Panel | null>).detail;
        Object.assign(window, { demoDrawings: target?.tools });
        if (!target) return;
        const panel = target;
        const picker = panel.toolbar.querySelector('select')!;
        const buttons = [...toolbar.querySelectorAll<HTMLButtonElement>('[data-tool]')].map(btn => {
            const shortcut = btn.cloneNode(true) as HTMLButtonElement;
            shortcut.className = 'drawing-action';
            shortcut.onclick = () => {
                picker.value = picker.value === shortcut.dataset.tool ? '' : shortcut.dataset.tool!;
                picker.dispatchEvent(new Event('change'));
            };
            return shortcut;
        });
        picker.before(...buttons);
        panel.tools.subscribeCreation(() => {
            for (const btn of buttons) btn.setAttribute('aria-pressed', String(panel.tools.creation()?.type === btn.dataset.tool));
        });
    });
    bindPresets(name => {
        if (!target) return location.assign(route('?example=' + encodeURIComponent(name)));
        target.toolbar.querySelector<HTMLButtonElement>('[data-action="cancel"]')?.click();
        if (loadPreset(SSChart, target, name)) target.toolbar.scrollIntoView({ block: 'nearest' });
    });
}
