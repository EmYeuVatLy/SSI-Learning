import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import { setupDesktopExit } from './components/common/DesktopExit';
import '@fontsource/be-vietnam-pro/400.css';
import '@fontsource/be-vietnam-pro/500.css';
import '@fontsource/be-vietnam-pro/600.css';
import '@fontsource/be-vietnam-pro/700.css';
import '@fontsource/be-vietnam-pro/800.css';
import '@fontsource/be-vietnam-pro/900.css';
import '@fontsource/be-vietnam-pro/400-italic.css';
import '@fontsource/be-vietnam-pro/500-italic.css';
import '@fontsource/be-vietnam-pro/600-italic.css';
import '@fontsource/be-vietnam-pro/700-italic.css';
import './index.css';
import './components/common/Feedback.css';
import './v4-parity.css';
import './v4-layout.css';
import './design-system/tokens.css';
import './design-system/strict.css';
import './design-system/support.css';
import './design-system/results.css';
import './design-system/calendar.css';
import './design-system/attendance.css';
import './design-system/learner-performance.css';
import {PairAndroid} from './components/layout/InstantAlerts';
import './design-system/tabs-progress.css';
import './design-system/motion.css';
import {setupPwa} from './services/pwa';
import {AndroidDownloadPage, PwaControls} from './components/common/PwaControls';
import {setupNative} from './services/native';

if(import.meta.env.MODE!=='native' && new URLSearchParams(location.search).get('inbox')==='1') sessionStorage.setItem('ssi:inbox','1');
setupDesktopExit();
const root = createRoot(document.getElementById('root')!);
if(import.meta.env.MODE!=='native' && ['/ket-noi','/mo-ung-dung'].includes(location.pathname)) {
  const ticket=location.pathname==='/ket-noi'?location.hash.slice(1):'';
  history.replaceState(null,'',location.pathname);
  void setupPwa().catch(()=>{});
  root.render(<PairAndroid ticket={ticket}/>);
} else if (import.meta.env.MODE !== 'native' && /^\/android\/?$/.test(location.pathname)) {
  root.render(<AndroidDownloadPage />);
  void setupPwa().catch(()=>{});
} else {
  root.render(<PwaControls><App /></PwaControls>);
  void setupPwa().catch(()=>{});
  void setupNative().catch(()=>{});
}
