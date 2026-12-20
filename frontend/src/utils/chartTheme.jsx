import { createContext, useContext, useEffect, useMemo, useState } from 'react';
import { CHART_THEMES } from './chartThemeConfig.js';

const THEME_STORAGE_KEY = 'iot-chart-theme';

const sharedThemeValues = {
  '--chart-surface': '#ffffff',
  '--chart-text': '#0f172a',
  '--chart-muted-text': '#475569',
  '--chart-axis-text': '#334155',
  '--chart-grid': '#cbd5e1',
  '--chart-border': '#64748b',
  '--chart-tooltip-border': '#64748b',
  '--chart-focus': '#005f9e',
  '--chart-anomaly': '#9f1239',
  '--chart-anomaly-surface': '#fff1f2',
  '--chart-relationship': '#6d28d9',
  '--chart-relationship-surface': '#ede9fe',
  '--chart-severity-high-bg': '#fee2e2',
  '--chart-severity-high-fg': '#991b1b',
  '--chart-severity-high-border': '#dc2626',
  '--chart-severity-medium-bg': '#fef3c7',
  '--chart-severity-medium-fg': '#92400e',
  '--chart-severity-medium-border': '#d97706',
  '--chart-severity-low-bg': '#dbeafe',
  '--chart-severity-low-fg': '#1e40af',
  '--chart-severity-low-border': '#2563eb',
  '--chart-status-good': '#16a34a',
  '--chart-status-down': '#dc2626',
  '--chart-status-checking': '#64748b',
};

const initialTheme = () => {
  if (typeof window === 'undefined') return 'default';

  const savedTheme = window.localStorage.getItem(THEME_STORAGE_KEY);
  return Object.hasOwn(CHART_THEMES, savedTheme) ? savedTheme : 'default';
};

const ChartThemeContext = createContext(null);

export function ChartThemeProvider({ children }) {
  const [themeName, setThemeName] = useState(initialTheme);
  const theme = CHART_THEMES[themeName];
  const themeTokens = theme.tokens;

  useEffect(() => {
    const root = document.documentElement;
    root.dataset.chartTheme = themeName;
    Object.entries({ ...sharedThemeValues, ...themeTokens }).forEach(([name, value]) => root.style.setProperty(name, value));
    window.localStorage.setItem(THEME_STORAGE_KEY, themeName);
  }, [themeName, themeTokens]);

  const value = useMemo(() => ({
    themeName,
    theme,
    setThemeName,
  }), [themeName, theme]);

  return (
    <ChartThemeContext.Provider value={value}>
      {children}
    </ChartThemeContext.Provider>
  );
}

// This companion hook intentionally shares the provider module.
// eslint-disable-next-line react-refresh/only-export-components
export function useChartTheme() {
  const context = useContext(ChartThemeContext);
  if (!context) throw new Error('useChartTheme must be used inside ChartThemeProvider');
  return context;
}

