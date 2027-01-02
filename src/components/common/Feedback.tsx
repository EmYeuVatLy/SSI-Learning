import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { AlertTriangle, ArrowRight, CheckCircle2, CircleAlert, Info, X } from 'lucide-react';

const icons = { success: CheckCircle2, info: Info, warning: AlertTriangle, error: CircleAlert };
type Tone = keyof typeof icons;
export type Notice = string | {
  title: string;
  detail?: string;
  action?: { label: string; run: () => void };
};
export const NotifyContext = React.createContext<(tone: Tone, notice: Notice) => void>(() => {});
type Entry = { id: number; route: string; tone: Tone; message: Exclude<Notice, string> };

function Toast({entry, remove}: {entry: Entry; remove: (id: number) => void}) {
  const { id, tone, message: {title, detail, action} } = entry;
  const Icon = icons[tone];
  const [closing, setClosing] = useState(false);
  const toast = useRef<HTMLDivElement>(null);
  const [hidden, setHidden] = useState(document.hidden);
  const duration = tone === 'error' ? 0 : action ? 8000 : tone === 'success' ? 5000 : 6500;
  useEffect(() => {
    const visibility = () => setHidden(document.hidden);
    const hover = (event: PointerEvent) => {
      if (!toast.current || event.pointerType === 'touch') return;
      const {left,right,top,bottom} = toast.current.getBoundingClientRect();
      toast.current.toggleAttribute('data-hover', event.clientX >= left && event.clientX <= right && event.clientY >= top && event.clientY <= bottom);
    };
    const leave = () => toast.current?.removeAttribute('data-hover');
    document.addEventListener('pointerleave',leave);
    window.addEventListener('pointermove',hover);
    document.addEventListener('visibilitychange', visibility);
    return () => {document.removeEventListener('pointerleave',leave); window.removeEventListener('pointermove',hover); document.removeEventListener('visibilitychange', visibility);};
  }, []);
  useEffect(() => {
    if (!closing) return;
    const timer = setTimeout(() => remove(id), matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 170);
    return () => clearTimeout(timer);
  }, [closing, id, remove]);
  return <div ref={toast} className="ssi-feedback ssi-toast" data-tone={tone} data-closing={closing}>
    <span className="feedback-icon"><Icon size={21}/></span>
    <div>
      <div role={tone === 'error' ? 'alert' : 'status'} aria-atomic="true">
        <strong>{title}</strong>
        {detail && <p>{detail}</p>}
      </div>
      {action && entry.route === location.pathname && <button type="button" className="feedback-link" disabled={closing}
        onClick={() => {remove(id); action.run();}}>{action.label} <ArrowRight size={15}/></button>}
    </div>
    <button type="button" className="feedback-x" aria-label={'Đóng thông báo ' + title}
      onClick={() => setClosing(true)}><X size={17}/></button>
    {!!duration && <span aria-hidden="true" className="feedback-time" data-hidden={hidden}
      style={{'--duration': duration + 'ms'} as React.CSSProperties} onAnimationEnd={() => setClosing(true)}/>}
  </div>;
}

export function useFeedback() {
  const [queue, setQueue] = useState<Entry[]>([]);
  const sequence = useRef(0);
  const remove = useCallback((id: number) => setQueue(q => q.filter(t => t.id !== id)), []);
  const clear = useCallback(() => setQueue([]), []);
  const notify = useCallback((tone: Tone, notice: Notice) => {
    const message = typeof notice === 'string' ? { title: notice } : notice;
    const dialog = document.querySelector('dialog.ssi-decision[open]');
    if (dialog && tone === 'error') {
      dialog.dispatchEvent(new CustomEvent('feedback-error',{detail:[message.title, message.detail].filter(Boolean).join(' ')}));
      return;
    }
    const entry = { route: location.pathname, id: ++sequence.current, tone, message };
    setQueue(q => [...q.filter(t => {
      if (t.tone === 'error' && t.route === entry.route && !t.message.action && tone !== 'info') return false;
      return t.tone !== tone || t.message.title !== message.title || t.message.detail !== message.detail;
    }).slice(-2), entry]);
  }, []);
  const feedback = <div className="ssi-feedback-stack">
    {queue.map(entry => <Toast key={entry.id} entry={entry} remove={remove}/>)}
  </div>;
  return {feedback, notify, clear};
}

type Question = {
  title: string;
  message: string;
  context?: string;
  tone?: Tone;
  confirmLabel: string;
  cancelLabel?: string | null;
};
type DecisionProps = Question & {
  icon?: typeof Info;
  focusCancel?: boolean;
  onClose: () => void;
  onConfirm: () => void;
  busy?: boolean;
  disabled?: boolean;
  children?: React.ReactNode;
};

export function Decision({icon, focusCancel, title, message, context, tone='warning', confirmLabel, cancelLabel='Hủy',
  onClose, onConfirm, busy, disabled, children}: DecisionProps) {
  const ref = useRef<HTMLDialogElement>(null);
  const [error, setError] = useState('');
  // Native modal dialogs render above the toast layer and make it inert.
  useEffect(() => {
    const dialog = ref.current!;
    const report = (e: Event) => setError((e as CustomEvent<string>).detail);
    dialog.addEventListener('feedback-error', report);
    return () => dialog.removeEventListener('feedback-error', report);
  }, []);
  useEffect(() => { if (busy) setError(''); }, [busy]);
  const leaving = useRef(false);
  const Icon = icon ?? icons[tone];
  const description = React.useId();
  useLayoutEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    if (focusCancel) dialog.querySelector<HTMLButtonElement>('.feedback-buttons button')?.focus();
    else dialog.querySelector('textarea')?.focus();
    return () => dialog.close();
  }, []);
  function finish(callback: () => void) {
    const element = ref.current;
    if (!element || busy || leaving.current) return;
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return callback();
    leaving.current = true;
    element.dataset.closing = 'true';
    window.setTimeout(() => {
      if (!element.isConnected) return;
      leaving.current = false;
      delete element.dataset.closing;
      callback();
    }, 160);
  }
  return <dialog ref={ref} role="dialog" aria-label={title} aria-describedby={description}
    className="ssi-feedback ssi-decision" data-tone={tone}
    onCancel={e => {e.preventDefault(); finish(onClose);}}
    onKeyDown={e => e.stopPropagation()}
    onClick={e => {if (e.target === e.currentTarget) finish(onClose);}}>
    <div>
      <span className="feedback-icon"><Icon size={25}/></span>
      <button type="button" disabled={busy} className="feedback-x" onClick={() => finish(onClose)}
        aria-label={focusCancel ? "Đóng hộp thoại" : "Đóng cửa sổ"}><X size={19}/></button>
      <h2>{title}</h2>
      <p id={description}>{message}</p>
      {context && <div className="feedback-context">{context}</div>}
      {children}
      {error && <p role="alert">{error}</p>}
      <div className="feedback-buttons">
        {cancelLabel && <button type="button" disabled={busy} onClick={() => finish(onClose)}>{cancelLabel}</button>}
        <button type="button" disabled={busy || disabled} onClick={() => busy === undefined ? finish(onConfirm) : onConfirm()}>
          {confirmLabel}
        </button>
      </div>
    </div>
  </dialog>;
}

// One pending navigation decision at a time. Never replay a decision after signing out.
let cancelQuestion: (() => void) | undefined;
export function dismissQuestion() { cancelQuestion?.(); }
export function ask(question: Question) {
  if (cancelQuestion) return Promise.resolve(false);
  return new Promise<boolean>(resolve => {
    const host = document.createElement('div');
    document.body.append(host);
    const root = createRoot(host);
    function answer(ok: boolean) {
      cancelQuestion = undefined;
      root.unmount();
      host.remove();
      resolve(ok);
    }
    cancelQuestion = () => answer(false);
    root.render(<Decision {...question} onClose={cancelQuestion} onConfirm={() => answer(true)}/>);
  });
}
