import { expect, test } from '@playwright/test';

test('edits inputs, source, pane, scale and every output through the controller', async ({ page }) => {
    await page.goto('/demo/terminal.html');
    await page.locator('#addIndicatorBtn').click();
    await expect(page.locator('.active-indicator-item')).toHaveCount(2);
    await expect(page.locator('.indicator-category-tab')).toHaveCount(11);
    await expect(page.locator('.indicator-category-tab')).toContainText([
        'All', 'Favorites', 'Trend', 'Momentum', 'Volatility', 'Volume', 'Price',
        'Support & Resistance', 'Market Strength', 'Cycle', 'Statistical',
    ]);
    await page.locator('.indicator-search-input').fill('ao');
    const visibleItems = page.locator('.indicator-list-item:visible');
    await expect(visibleItems).toHaveCount(1);
    await expect(visibleItems).toHaveAttribute(
        'data-id',
        'AwesomeOscillator',
    );
    await visibleItems.locator('.indicator-favorite-toggle').click();
    await page.locator('.indicator-category-tab[data-group="__favorites__"]').click();
    await expect(visibleItems).toHaveCount(1);
    await page.locator('.indicator-category-tab[data-group="All"]').click();
    await page.locator('.indicator-search-input').fill('');
    const firstActive = page.locator('.active-indicator-item').first();
    await firstActive.locator('.active-indicator-edit').click();

    await expect(page.locator('.indicator-settings-title')).toContainText('Bollinger');
    await expect(page.locator('.indicator-source-select option[value="field:hlc3"]')).toHaveCount(1);
    const derivedSource = await page.locator(
        '.indicator-source-select option[value^="indicator:"]',
    ).first().getAttribute('value');
    expect(derivedSource).not.toBeNull();
    await page.locator('.indicator-source-select').selectOption(derivedSource!);

    await page.locator('[data-parameter-id="length"]').fill('21');
    const targetPane = await page.locator(
        '.indicator-target-select option:not([value="__main__"])',
    ).first().getAttribute('value');
    expect(targetPane).not.toBeNull();
    await page.locator('.indicator-target-select').selectOption(targetPane!);
    await page.locator('.indicator-scale-select').selectOption('left');

    const output = page.locator('.indicator-output-row').first();
    await expect(page.locator('.indicator-output-row')).toHaveCount(3);
    await output.locator('.indicator-output-color').fill('#123456');
    await output.locator('.indicator-output-width').fill('3');
    await output.locator('.indicator-output-line-style').selectOption('2');
    await output.locator('.indicator-output-precision').selectOption('4');
    await output.locator('.indicator-output-visible').uncheck();
    await page.locator('.indicator-save-btn').click();

    await expect(page.locator('.indicator-editor-error')).toBeHidden();
    // Reopen from the active list so we inspect the saved configuration, not unsaved fields.
    const reopen = () => page.locator('.active-indicator-edit').filter({ hasText: 'Bollinger' }).click();
    await reopen();
    await expect(page.locator('[data-parameter-id="length"]')).toHaveValue('21');
    await expect(page.locator('.indicator-source-select')).toHaveValue(derivedSource!);
    await expect(page.locator('.indicator-target-select')).toHaveValue(targetPane!);
    await expect(page.locator('.indicator-scale-select')).toHaveValue('left');
    await expect(output.locator('.indicator-output-color')).toHaveValue('#123456');
    await expect(output.locator('.indicator-output-width')).toHaveValue('3');
    await expect(output.locator('.indicator-output-line-style')).toHaveValue('2');
    await expect(output.locator('.indicator-output-precision')).toHaveValue('4');
    await expect(output.locator('.indicator-output-visible')).not.toBeChecked();

    await page.locator('.indicator-template-name').fill('Bands 21');
    await page.locator('.indicator-template-create-btn').click();
    await expect(page.locator('.indicator-template-select option')).toHaveCount(2);
    await page.locator('[data-parameter-id="length"]').fill('25');
    await page.locator('.indicator-save-btn').click();
    await page.locator('.indicator-template-select').selectOption({ label: 'Bands 21' });
    await page.locator('.indicator-template-apply-btn').click();
    await expect(page.locator('[data-parameter-id="length"]')).toHaveValue('21');
    await reopen();
    await expect(page.locator('[data-parameter-id="length"]')).toHaveValue('21');
    await page.locator('.indicator-template-select').selectOption({ label: 'Bands 21' });
    await page.locator('.indicator-template-remove-btn').click();
    await expect(page.locator('.indicator-template-select option')).toHaveCount(1);
});
