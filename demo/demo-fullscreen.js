// Keep the chart, context menus and indicator dialog in the same fullscreen layer.
(() => {
    const button = document.getElementById('fullscreenBtn');
    const host = document.body;
    const enter = host.requestFullscreen || host.webkitRequestFullscreen;
    const exit = document.exitFullscreen || document.webkitExitFullscreen;
    const nativeHost = () => document.fullscreenElement || document.webkitFullscreenElement;
    let expanded = false;

    function update() {
        const active = nativeHost() === host || expanded;
        host.classList.toggle('chart-fullscreen', active);
        button.setAttribute('aria-pressed', String(active));
        button.title = active ? 'Exit full screen' : 'Full screen';
        button.setAttribute('aria-label', button.title);
        button.querySelector('i').className = active ? 'bi bi-fullscreen-exit' : 'bi bi-arrows-fullscreen';
    }

    button.addEventListener('click', async () => {
        if (nativeHost() === host) {
            await exit.call(document);
        } else if (expanded) {
            expanded = false;
        } else if (enter && exit && document.fullscreenEnabled !== false) {
            try {
                await enter.call(host);
            } catch {
                // Embedded browsers can deny fullscreen even after a user gesture.
                expanded = true;
            }
        } else {
            expanded = true;
        }
        update();
    });
    document.addEventListener('fullscreenchange', update);
    document.addEventListener('webkitfullscreenchange', update);
    document.addEventListener('keydown', event => {
        if (event.key === 'Escape' && expanded) {
            expanded = false;
            update();
        }
    });
})();
