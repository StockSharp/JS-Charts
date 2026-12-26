// The unfiltered HTML also works without scripting and provides stable links to each demo.
(() => {
    const table = document.querySelector('.matrix table');
    const picker = document.getElementById('competitor');
    const differences = document.getElementById('differences');
    const narrow = matchMedia('(max-width: 800px)');

    function refresh() {
        for (const row of table.rows) {
            for (const cell of row.cells) {
                cell.hidden = narrow.matches && cell.cellIndex > 1 && cell.cellIndex !== Number(picker.value);
            }
            if (row.parentElement === table.tBodies[0]) {
                const visible = Array.from(row.cells).slice(1).filter(cell => !cell.hidden);
                row.hidden = differences.checked && visible.every(cell => cell.textContent === visible[0].textContent);
            }
        }
    }

    if (location.hash === '#sources') document.getElementById('sources').open = true;
    document.querySelector('.compare-options').hidden = false;
    picker.addEventListener('change', refresh);
    differences.addEventListener('change', refresh);
    narrow.addEventListener('change', refresh);
    refresh();
})();
