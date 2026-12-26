// Apply the same preference before the gallery and chart canvases paint.
(() => {
    const key = 'sschart.demo.theme';
    const root = document.documentElement;
    const preferred = () => {
        const saved = localStorage.getItem(key);
        if (saved === 'dark' || saved === 'light') return saved;
        return matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
    };
    root.dataset.theme = root.dataset.bsTheme = preferred();

    document.addEventListener('DOMContentLoaded', () => {
        const button = document.getElementById('themeBtn');
        const translate = window.SSChartDemoLocale?.t ?? (label => label);
        function refresh() {
            const theme = preferred();
            const changed = theme !== root.dataset.bsTheme;
            root.dataset.theme = root.dataset.bsTheme = theme;
            button.title = translate(theme === 'light' ? 'Dark theme' : 'Light theme');
            button.setAttribute('aria-label', button.title);
            if (changed) document.dispatchEvent(new Event('chart-theme'));
        }
        button.addEventListener('click', () => {
            localStorage.setItem(key, root.dataset.bsTheme === 'light' ? 'dark' : 'light');
            refresh();
        });
        refresh();
        window.addEventListener('pageshow', event => { if (event.persisted) refresh(); });
    });
})();
