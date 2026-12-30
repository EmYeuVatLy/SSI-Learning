import { useEffect, useId, useRef, useState } from 'react';
import type { PerformanceReport } from '../../../shared/performance';

// SVG scales with its container in both browsers and the packaged WebView.
// Null values leave gaps. Values above 100 are preserved in labels and the scale.
export function KpiChart({ rows, mode = 'bar', personal = false, target, selectedPeriod, onSelectPeriod }: { rows: PerformanceReport['trend']; mode?: 'bar' | 'line'; personal?: boolean; target?: number | null; selectedPeriod?: string; onSelectPeriod?: (id: string) => void }) {
  const titleId = useId();
  const [active, setActive] = useState<number | null>(null);
  const viewport = useRef<HTMLDivElement>(null);
  const [availableWidth, setAvailableWidth] = useState(0);
  useEffect(() => {
    const el = viewport.current;
    if (!el) return;
    const measure = () => setAvailableWidth(Math.floor(el.clientWidth));
    measure();
    if (typeof ResizeObserver === 'undefined') {
      window.addEventListener('resize', measure);
      return () => window.removeEventListener('resize', measure);
    }
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  const values = rows.slice(-12);
  const max = Math.max(100, Math.ceil(Math.max(0, target ?? 0, ...values.map(r => r.value ?? 0)) / 25) * 25);
  const width = Math.max(250, availableWidth, 80 + values.length * 76);
  const x = (i: number) => 54 + (i + .5) * (width - 70) / Math.max(1, values.length);
  const hasPublished = values.some(r => r.value != null);
  const y = (n: number) => 220 - n / max * 180;
  const label = (n: number | null) => n == null ? 'Chưa công bố' : new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 1 }).format(n) + '%';
  const hasTarget = personal && target != null && Number.isFinite(target) && target >= 0;
  return <div className={'perf-chart' + (personal ? ' lp-personal-chart' : '')}>
    {!personal && <div className="perf-chart-legend"><span><i />KPI đã công bố</span><span>Đơn vị: % · {values.length} kỳ</span></div>}
    <div ref={viewport} className="perf-chart-scroll" tabIndex={0} role="region" aria-label="Biểu đồ KPI theo kỳ">
    <svg viewBox={`0 0 ${width} 275`} style={{ minWidth: width }} role={onSelectPeriod ? "group" : "img"} aria-labelledby={titleId}>
      <title id={titleId}>{'KPI theo kỳ. ' + (values.length ? values.map(r => `${r.label}: ${label(r.value)}, ${r.count} người`).join('; ') : 'Chưa có kỳ KPI đã công bố trong khoảng này.')}</title>
      {[0, 1, 2, 3, 4].map(tick => <g key={tick} aria-hidden="true">
        <line x1="52" x2={width - 12} y1={y(max * tick / 4)} y2={y(max * tick / 4)} stroke="#dfe5ec" />
        <text x="43" y={y(max * tick / 4) + 4} textAnchor="end">{max * tick / 4}{personal ? '' : '%'}</text>
      </g>)}
      {hasTarget && <line className="lp-chart-target" aria-hidden="true" x1="52" x2={width-12} y1={y(target!)} y2={y(target!)} stroke="#72829a" strokeDasharray="5 5"/>}
      {mode === 'line' && <g className="ssi-trace">{values.map((r, i) => i > 0 && r.value != null && values[i - 1].value != null ? <line key={r.period_code} x1={x(i - 1)} y1={y(values[i - 1].value!)} x2={x(i)} y2={y(r.value)} stroke="#c8102e" strokeWidth="3" /> : null)}</g>}
      {values.map((r, i) => <g key={r.period_code}>
        {r.value != null && <g tabIndex={0} role={onSelectPeriod ? 'button' : 'img'}
          aria-pressed={onSelectPeriod ? selectedPeriod === r.period_code : undefined}
          onClick={() => onSelectPeriod?.(r.period_code)}
          onKeyDown={e => {
            if (onSelectPeriod && (e.key === 'Enter' || e.key === ' ')) {
              e.preventDefault();
              onSelectPeriod(r.period_code);
            }
          }} aria-label={`${r.label}: ${label(r.value)}, ${r.count} người`} onFocus={() => setActive(i)} onBlur={() => setActive(null)} onMouseEnter={() => setActive(i)} onMouseLeave={() => setActive(null)} className="perf-chart-point">
          <title>{`${r.label}: ${label(r.value)} · ${r.count} người`}</title>
          {personal && <line className="lp-guide" x1={x(i)} x2={x(i)} y1={y(r.value)} y2="220" stroke="#c8102e" strokeDasharray="3 4"/>}
          <rect x={x(i) - 22} y="30" width="44" height="196" fill="transparent" />
          {mode === 'bar' ? <rect className="ssi-bar" x={x(i) - Math.min(22, 170 / values.length)} y={y(r.value)} width={Math.min(44, 340 / values.length)} height={220 - y(r.value)} rx="4" fill={active === i ? '#8f0d25' : '#c8102e'} /> : <circle cx={x(i)} cy={y(r.value)} r={active === i ? 7 : personal ? 6 : 5} fill="#c8102e" stroke="white" strokeWidth="2" />}
          <text x={x(i)} y={Math.max(22, y(r.value) - 12)} textAnchor="middle" className="perf-chart-value">{personal ? label(r.value).replace('%','') : label(r.value)}</text>
        </g>}
        <text x={x(i)} y="247" textAnchor="middle" aria-hidden="true">{r.label.length > (values.length > 2 ? 8 : 14) ? `Kỳ ${i + 1}` : r.label}</text>
      </g>)}
    </svg>
    </div>
    {!hasPublished && <p className="perf-chart-empty">Chưa có KPI công bố trong khoảng ngày đã chọn.</p>}
    {personal && <div className="perf-chart-legend"><span><i/>KPI công bố</span>{hasTarget && <span><i className="lp-target-key"/>Mục tiêu {target}%</span>}</div>}
    {!personal && <details className="perf-chart-data"><summary>Xem số liệu biểu đồ</summary>
      <div role="region" aria-label="Số liệu KPI theo kỳ" tabIndex={0} className="perf-table"><table><thead><tr><th>Kỳ báo cáo</th><th>KPI công bố</th><th>Số người có KPI</th></tr></thead><tbody>{values.map(r => <tr key={r.period_code}><td>{r.label}</td><td>{label(r.value)}</td><td>{r.count}</td></tr>)}</tbody></table></div>
    </details>}
  </div>;
}
