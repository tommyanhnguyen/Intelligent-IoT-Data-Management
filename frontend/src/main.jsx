import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App.jsx';
import './index.css';
import { ChartThemeProvider } from './utils/chartTheme.jsx';

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <ChartThemeProvider>
      <App />
    </ChartThemeProvider>
  </React.StrictMode>
);





