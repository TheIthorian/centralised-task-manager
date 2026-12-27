import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';
import App from './App.js';
import config from './config.js';
import { initI18n } from './i18n/index.js';
import { captureInstallPrompt } from './lib/install-prompt.js';
import { syncServiceWorker } from './lib/service-worker.js';
import { DensityProvider } from './theme/DensityContext.js';
import { ThemeProvider } from './theme/ThemeContext.js';

const root = document.getElementById('root');

if (!root) throw new Error('Root element not found');

captureInstallPrompt();

// The catalogue is loaded before the first render, so no screen ever flashes key paths.
await initI18n();

createRoot(root).render(
    <StrictMode>
        <ThemeProvider>
            <DensityProvider>
                <App />
            </DensityProvider>
        </ThemeProvider>
    </StrictMode>,
);

void syncServiceWorker({ enabled: config.serviceWorkerEnabled });
