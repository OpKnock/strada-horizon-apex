import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import './index.css';

const rootElement = document.getElementById('root');

if (!rootElement) {
    throw new Error(
        'Unable to start Strada Horizon: the root element (#root) was not found in index.html.',
    );
}

createRoot(rootElement).render(
    <StrictMode>
        <App />
    </StrictMode>,
);
