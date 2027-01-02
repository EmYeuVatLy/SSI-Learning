import { createRoot } from 'react-dom/client';
import { Power } from 'lucide-react';
import { Decision } from './Feedback';

type DesktopBridge = {
  addEventListener: (name: 'message', callback: (event: MessageEvent) => void) => void;
  postMessage: (text: string) => void;
};

// Only the main window of clients supporting this protocol advertises SSIExit/1.
export const desktopExit = typeof window !== 'undefined' && window.top === window &&
  navigator.userAgent.includes(' SSIExit/1')
  ? (window as Window & {chrome?: {webview?: DesktopBridge}}).chrome?.webview
  : undefined;

export function setupDesktopExit() {
  const bridge = desktopExit;
  if (!bridge || document.getElementById('ssi-exit-dialog')) return;

  // Keep confirmation independent of the active route, modal or quiz.
  const host = document.body.appendChild(document.createElement('div'));
  host.id = 'ssi-exit-dialog';
  const root = createRoot(host);
  let open = false;
  const finish = (exit: boolean) => {
    if (!open) return;
    open = false;
    root.render(null);
    bridge.postMessage(exit ? 'ssi.exitAccepted' : 'ssi.exitCanceled');
  };

  bridge.addEventListener('message', event => {
    if (event.data !== 'ssi.askExit' || open) return;
    open = true;
    root.render(<Decision
      tone="error"
      icon={Power}
      focusCancel
      title="Thoát SSI Training?"
      message="Hãy lưu bài làm hoặc nộp bài kiểm tra trước khi thoát. Những thay đổi chưa lưu có thể bị mất."
      cancelLabel="Ở lại"
      confirmLabel="Thoát ứng dụng"
      onClose={() => finish(false)}
      onConfirm={() => finish(true)}
    />);
  });
  bridge.postMessage('ssi.exitReady');
}
