import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import {startErrorReporting} from './game/telemetry';
import './index.css';

startErrorReporting();

createRoot(document.getElementById('root')!).render(<App />);
