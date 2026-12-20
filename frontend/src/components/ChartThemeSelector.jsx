import { useChartTheme } from '../utils/chartTheme.jsx';
import { CHART_THEMES } from '../utils/chartThemeConfig.js';

const ChartThemeSelector = () => {
  const { themeName, setThemeName } = useChartTheme();

  return (
    <div className="chart-theme-selector">
      <label htmlFor="chart-colour-theme">Chart colour theme</label>
      <select
        id="chart-colour-theme"
        value={themeName}
        onChange={(event) => setThemeName(event.target.value)}
        aria-describedby="chart-colour-theme-help"
      >
        {Object.entries(CHART_THEMES).map(([name, theme]) => (
          <option key={name} value={name}>{theme.label}</option>
        ))}
      </select>
      <span id="chart-colour-theme-help" className="chart-theme-selector__help">
        Applies to Dashboard charts and remains selected on this device.
      </span>
    </div>
  );
};

export default ChartThemeSelector;
