import { expect, test } from '@playwright/test';
import {
  authRoute, fixturePage, historyRoute,
} from './helpers/analysisHistoryFixtures.js';

const rows = Array.from({ length: 6 }, (_, index) => ({
  entry_id: index + 1,
  created_at: new Date(Date.UTC(2026, 10, 23, 0, index * 5)).toISOString(),
  field1: 18 + index,
  field2: 101 + index,
}));

const themeSelect = (page) => page.getByRole('combobox', { name: 'Chart colour theme' });

async function routeDashboard(page) {
  await page.route(authRoute, (route) => route.fulfill({
    json: { data: { accessToken: 'colour-accessibility-token' } },
  }));
  await page.route('**/api/datasets/5', (route) => route.fulfill({
    json: {
      mappings: [
        { storageField: 'field1', displayName: 'Temperature' },
        { storageField: 'field2', displayName: 'Pressure' },
      ],
    },
  }));
  await page.route('**/api/datasets/5/series', (route) => route.fulfill({ json: rows }));
  await page.route('**/api/analyse', (route) => route.fulfill({
    json: {
      alerts: [
        {
          alert_id: 'ca-anomaly-1',
          alert_type: 'POINTWISE_ANOMALY',
          timestamp: rows[2].created_at,
          target: { metrics: ['Temperature'] },
          severity: 'HIGH',
          message: 'Unusual temperature reading',
          supporting_values: { sensor_value: rows[2].field1 },
        },
        {
          alert_id: 'ca-corr-1',
          alert_type: 'CORRELATION_CHANGE',
          timestamp: rows[4].created_at,
          target: { metrics: ['Temperature', 'Pressure'] },
          severity: 'MEDIUM',
          message: 'Correlation changed',
          time_window: {
            start: rows[1].created_at,
            end: rows[4].created_at,
          },
        },
      ],
    },
  }));
}

async function routeHistory(page) {
  await page.route(authRoute, (route) => route.fulfill({
    json: { data: { accessToken: 'history-colour-accessibility-token' } },
  }));
  await page.route(/\/api\/datasets(?:\?.*)?$/, (route) => route.fulfill({
    json: [{ id: 42, name: 'Demonstration dataset' }],
  }));
  await page.route(historyRoute, (route) => route.fulfill({
    json: fixturePage(new URL(route.request().url()).searchParams),
  }));
}

test('supports all four colour accessibility themes with non-colour indicators and computed styles', async ({ page }) => {
  await page.addInitScript(() => localStorage.removeItem('iot-chart-theme'));
  await routeDashboard(page);
  await page.goto('/dashboard/5');
  await page.getByRole('button', { name: 'Temperature', exact: true }).click();
  await page.getByRole('button', { name: 'Pressure', exact: true }).click();
  await page.getByRole('button', { name: 'Run Analysis', exact: true }).click();

  const selector = themeSelect(page);
  await expect(selector).toHaveValue('default');
  await expect(page.locator('html')).toHaveAttribute('data-chart-theme', 'default');

  const timeline = page.getByRole('img', { name: 'Sensor timeline' });
  const lines = timeline.locator('path.recharts-line-curve');
  const legend = page.getByRole('list', { name: 'Sensor timeline series' });
  await expect(lines).toHaveCount(2);
  await expect(legend).toContainText('Temperature');
  await expect(legend).toContainText('Pressure');
  await expect(legend.locator('svg')).toHaveCount(2);
  await expect(legend.locator('circle')).toHaveCount(1);
  await expect(legend.locator('rect')).toHaveCount(1);

  const expectedByTheme = [
    ['default', '#005f9e', '#a34a00', 'rgb(109, 40, 217)', 'rgb(22, 163, 74)'],
    ['protanopia', '#0062a3', '#9a5b00', 'rgb(0, 98, 163)', 'rgb(0, 122, 120)'],
    ['deuteranopia', '#0b5cad', '#b45309', 'rgb(11, 92, 173)', 'rgb(11, 92, 173)'],
    ['monochrome', '#111827', '#374151', 'rgb(55, 65, 81)', 'rgb(31, 41, 55)'],
  ];

  const relationshipBand = page.locator('.relationship-change').first();
  const statusBar = page.locator('.developer-status-bar');
  const statusDot = statusBar.locator('.server-status-dot.status-good');
  await expect(statusBar).toContainText('System status');
  await expect(statusBar).toContainText('Operational');

  for (const [themeName, firstStroke, secondStroke, relBorder, statusGoodBg] of expectedByTheme) {
    await selector.selectOption(themeName);
    await expect(selector).toHaveValue(themeName);
    await expect(page.locator('html')).toHaveAttribute('data-chart-theme', themeName);
    await expect(lines.nth(0)).toHaveAttribute('stroke', firstStroke);
    await expect(lines.nth(1)).toHaveAttribute('stroke', secondStroke);
    await expect(lines.nth(1)).toHaveAttribute('stroke-dasharray', /8px, 4px/);
    await expect(relationshipBand).toHaveCSS('border-top-color', relBorder);
    await expect(statusDot).toHaveCSS('background-color', statusGoodBg);

    const miniChartLine = page.getByRole('button', { name: /focus pressure/i }).locator('path.recharts-line-curve');
    await expect(miniChartLine).toHaveAttribute('stroke', secondStroke);
    await expect(miniChartLine).toHaveAttribute('stroke-dasharray', '8 4');
  }

  // Monochrome applies greyscale styling to in-scope Dashboard controls and status elements.
  await expect(page.getByRole('button', { name: 'Temperature', exact: true })).toHaveCSS('background-color', 'rgb(31, 41, 55)');
  await expect(page.getByRole('button', { name: 'Run Analysis', exact: true })).toHaveCSS('background-color', 'rgb(31, 41, 55)');
});

test('keeps selector, charts, relationship timeline, and tooltips keyboard accessible with visible focus', async ({ page }) => {
  await routeDashboard(page);
  await page.goto('/dashboard/5');
  await page.getByRole('button', { name: 'Temperature', exact: true }).click();
  await page.getByRole('button', { name: 'Pressure', exact: true }).click();
  await page.getByRole('button', { name: 'Run Analysis', exact: true }).click();

  const selector = themeSelect(page);
  await selector.focus();
  await expect(selector).toBeFocused();
  await expect(selector).toHaveCSS('outline-style', 'solid');
  await page.keyboard.press('Tab');
  const homeLink = page.getByRole('link', { name: 'Home', exact: true });
  await expect(homeLink).toBeFocused();
  await page.keyboard.press('Shift+Tab');
  await expect(selector).toBeFocused();

  const miniChart = page.getByRole('button', { name: /focus temperature/i });
  await miniChart.focus();
  await expect(miniChart).toBeFocused();
  await expect(miniChart).toHaveCSS('outline-style', 'solid');
  await page.keyboard.press('Enter');

  const relationshipBand = page.locator('.relationship-change').first();
  await relationshipBand.focus();
  await expect(relationshipBand).toBeFocused();
  await expect(relationshipBand).toHaveCSS('outline-style', 'solid');
  await expect(relationshipBand.locator('.relationship-tooltip')).toBeVisible();

  const surface = page.getByRole('img', { name: 'Sensor timeline' }).locator('svg.recharts-surface[tabindex="0"]');
  await surface.focus();
  const tooltip = page.locator('.sensor-chart-tooltip');
  await expect(tooltip).toBeVisible();
  await expect(tooltip).toContainText('Temperature');
});

test('applies theme status tokens, monochrome styles, and reload persistence on Analysis History', async ({ page }) => {
  await routeDashboard(page);
  await routeHistory(page);
  await page.goto('/dashboard/5');
  await themeSelect(page).selectOption('protanopia');
  await expect(page.locator('html')).toHaveAttribute('data-chart-theme', 'protanopia');

  await page.getByRole('link', { name: 'Analysis History', exact: true }).click();
  await expect(page).toHaveURL(/\/analysis-history$/);
  await expect(page.getByRole('table', { name: 'Analysis runs' })).toBeVisible();
  await expect(themeSelect(page)).toHaveValue('protanopia');

  const highBadge = page.locator('.analysis-history__severity[data-severity="HIGH"]').first();
  const lowBadge = page.locator('.analysis-history__severity[data-severity="LOW"]').first();
  await expect(highBadge).toHaveCSS('background-color', 'rgb(30, 41, 59)');
  await expect(highBadge).toHaveCSS('color', 'rgb(255, 255, 255)');
  await expect(lowBadge).toHaveCSS('background-color', 'rgb(224, 242, 254)');

  await themeSelect(page).selectOption('deuteranopia');
  await expect(highBadge).toHaveCSS('background-color', 'rgb(30, 58, 95)');

  await themeSelect(page).selectOption('monochrome');
  await expect(page.locator('html')).toHaveAttribute('data-chart-theme', 'monochrome');
  await expect(highBadge).toHaveCSS('background-color', 'rgb(31, 41, 55)');
  await expect(page.locator('.analysis-history__streams li').first()).toHaveCSS('background-color', 'rgb(243, 244, 246)');

  await page.reload();
  await expect(themeSelect(page)).toHaveValue('monochrome');
  await expect(page.locator('html')).toHaveAttribute('data-chart-theme', 'monochrome');
  await expect(highBadge).toHaveCSS('background-color', 'rgb(31, 41, 55)');
});

test('keeps History filter and pagination controls keyboard reachable with visible focus', async ({ page }) => {
  await routeHistory(page);
  await page.goto('/analysis-history?pageSize=2');
  const filter = page.getByRole('combobox', { name: 'Dataset' });
  await filter.focus();
  await expect(filter).toBeFocused();
  await expect(filter).toHaveCSS('outline-style', 'solid');

  const nextButton = page.getByRole('button', { name: 'Next' });
  await nextButton.focus();
  await expect(nextButton).toBeFocused();
  await expect(nextButton).toHaveCSS('outline-style', 'solid');
  await page.keyboard.press('Enter');
  await expect(page.getByText('Page 2 of 2')).toBeVisible();

  await filter.focus();
  await filter.selectOption('42');
  await expect(filter).toHaveValue('42');
});
