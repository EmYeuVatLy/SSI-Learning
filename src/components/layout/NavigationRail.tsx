import { Menu, Power } from 'lucide-react';
import { useEffect, useRef, useState, type ComponentType } from 'react';
import { desktopExit } from '../common/DesktopExit';
import './NavigationRail.css';

export interface RailLink {
  label: string;
  href: string;
  icon: ComponentType<{ className?: string }>;
  active: boolean;
  divider: boolean;
  count?: number;
  open: () => void;
}

const preference = 'ssi-sidebar-collapsed';

export function NavigationRail({ links, inboxOpen }: { links: RailLink[]; inboxOpen: boolean }) {
  const [narrow, setNarrow] = useState(() => window.matchMedia('(max-width: 1023px)').matches);
  // The legacy value "true" meant icons only, which is now the default.
  const [hidden, setHidden] = useState(() => localStorage.getItem(preference) === 'hidden');
  const [drawer, setDrawer] = useState(false);
  const [tip, setTip] = useState<{ text: string; y: number } | null>(null);
  const button = useRef<HTMLButtonElement>(null);
  const open = narrow ? drawer : !hidden;
  const current = links.find(link => link.active)?.href;

  useEffect(() => {
    const media = window.matchMedia('(max-width: 1023px)');
    const resize = () => {
      setNarrow(media.matches);
      setDrawer(false);
      setTip(null);
    };
    media.addEventListener('change', resize);
    return () => media.removeEventListener('change', resize);
  }, []);

  useEffect(() => {
    setTip(null);
    setDrawer(false);
  }, [current, inboxOpen]);

  useEffect(() => {
    if (!drawer) return;
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const trigger = button.current;
    trigger?.focus({ preventScroll: true });
    return () => {
      document.body.style.overflow = overflow;
      trigger?.focus({ preventScroll: true });
    };
  }, [drawer]);

  function toggle() {
    setTip(null);
    if (narrow) setDrawer(!drawer);
    else {
      localStorage.setItem(preference, hidden ? 'false' : 'hidden');
      setHidden(!hidden);
    }
  }

  function describe(el: HTMLElement, link: RailLink) {
    const rect = el.getBoundingClientRect();
    const text = link.count ? `${link.label} · ${link.count} chờ xử lý` : link.label;
    setTip({ text, y: Math.min(innerHeight - 24, rect.top + rect.height / 2) });
  }

  function describeExit(element: HTMLElement) {
    const rect = element.getBoundingClientRect();
    setTip({text:'Thoát ứng dụng', y:rect.top + rect.height / 2});
  }
  const action = open ? 'Đóng menu điều hướng' : 'Mở menu điều hướng';
  return (
    <aside id="ssi-primary-sidebar" className="ssi-sidebar" data-open={open} data-desktop-exit={!!desktopExit || undefined}
      role={drawer ? 'dialog' : undefined} aria-modal={drawer || undefined} aria-label="Menu điều hướng"
      onKeyDown={event => {
        if (event.key === 'Escape') {
          setTip(null);
          setDrawer(false);
        }
        if (!drawer || event.key !== 'Tab') return;
        const last = event.currentTarget.querySelector<HTMLElement>(desktopExit ? '.ssi-exit' : 'a:last-of-type');
        if (event.shiftKey && event.target === button.current) {
          event.preventDefault();
          last?.focus();
        } else if (!event.shiftKey && event.target === last) {
          event.preventDefault();
          button.current?.focus();
        }
      }}>
      {drawer && <div className="ssi-menu-backdrop" aria-hidden="true" onClick={toggle} />}
      <button type="button" ref={button} className="ssi-rail-toggle" onClick={toggle}
        title={action} aria-label={action} aria-expanded={open} aria-controls="ssi-rail-links">
        <Menu aria-hidden="true" size={22} />
      </button>
      <nav id="ssi-rail-links" aria-label="Điều hướng chính" inert={!open} onScroll={() => setTip(null)}>
        {links.map(link => (
          <a key={link.href} href={link.href} role="button" aria-label={link.label}
            aria-description={link.count ? `${link.count} chờ xử lý` : undefined}
            aria-current={link.active ? 'page' : undefined} data-divider={link.divider || undefined}
            onPointerEnter={e => describe(e.currentTarget, link)}
            onPointerLeave={() => setTip(null)}
            onFocus={e => { if (e.currentTarget.matches(':focus-visible')) describe(e.currentTarget, link); }}
            onBlur={() => setTip(null)}
            onKeyDown={e => { if (e.key === ' ') { e.preventDefault(); e.currentTarget.click(); } }}
            onClick={event => {
              if (event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
              event.preventDefault();
              setTip(null);
              setDrawer(false);
              link.open();
            }}>
            <link.icon className="ssi-rail-icon" />
            {!!link.count && <span aria-hidden="true">{link.count > 99 ? '99+' : link.count}</span>}
          </a>
        ))}
      </nav>
      {desktopExit && <div className="ssi-rail-footer" inert={!open}>
        <button type="button" className="ssi-exit" aria-label="Thoát ứng dụng" aria-haspopup="dialog"
          onPointerEnter={e => describeExit(e.currentTarget)}
          onPointerLeave={() => setTip(null)}
          onFocus={e => {if (e.currentTarget.matches(':focus-visible')) describeExit(e.currentTarget)}}
          onBlur={() => setTip(null)}
          onClick={() => {
            setTip(null);
            desktopExit?.postMessage('ssi.requestExit');
          }}>
          <Power size={21} strokeWidth={2} aria-hidden="true" />
        </button>
      </div>}
      {tip && open && <div className="ssi-rail-tip" role="tooltip" style={{ top: tip.y }}>{tip.text}</div>}
    </aside>
  );
}
