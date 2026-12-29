import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import {AboutBlankCloaker} from './components/AboutBlankCloaker.tsx';
import {SettingsPage} from './components/SettingsPage.tsx';
import {isAboutBlankPath} from './core/aboutBlankCloaker.ts';
import {isSettingsPath} from './core/panicKey.ts';
import './index.css';

const pathname = window.location.pathname;
const RootComponent = isAboutBlankPath(pathname)
  ? AboutBlankCloaker
  : isSettingsPath(pathname)
    ? SettingsPage
    : App;

createRoot(document.getElementById('root')!).render(<RootComponent />);
