import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from '@/app/App';
import { initPwa } from '@/lib/pwa';
import { initMonitoring, reportError } from '@/lib/monitoring';
// Self-hosted fonts (no request to Google; only the subsets a page uses are downloaded).
import '@fontsource-variable/inter';
import '@fontsource-variable/fraunces/opsz.css';
import '@/styles/index.css';

initMonitoring();
initPwa();

createRoot(document.getElementById('root')!, {
  onUncaughtError: (error, info) => reportError(error, { source: 'react-uncaught', componentStack: info.componentStack }),
  onCaughtError: (error, info) => reportError(error, { source: 'error-boundary', componentStack: info.componentStack }),
}).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
