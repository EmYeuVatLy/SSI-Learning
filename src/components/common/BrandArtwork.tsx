import { BookOpen } from 'lucide-react';
import React, { useState } from 'react';
import { Course } from '../../types/lms';

export const SsiLogoMark: React.FC<{ className?: string }> = ({ className = 'w-8 h-8' }) => (
  <svg viewBox="0 0 64 64" role="img" aria-label="SSI" className={className}>
    <rect width="64" height="64" rx="15" fill="#D7193F" />
    <text x="32" y="41" textAnchor="middle" fill="white" fontFamily="Arial, sans-serif" fontSize="29" fontWeight="900" letterSpacing="-1.5">SSI</text>
  </svg>
);

export const CourseArtworkBanner: React.FC<{variant:Course['artworkVariant'];code:string}> = ({code}) => (
  <div className="h-28 px-5 flex items-center justify-between bg-[#F3F5F8] border-b border-[#E3E7ED] select-none">
    <div><div className="text-[10px] uppercase tracking-[.15em] font-semibold text-[#777F8E] mb-2">SSI Training</div><span className="text-sm font-semibold text-[#A5112D]">{code}</span></div>
    <div className="w-14 h-14 grid place-items-center rounded-xl bg-white text-[#D7193F] border border-[#E3E7ED]"><BookOpen className="w-7 h-7" strokeWidth={1.5}/></div>
  </div>
);

export interface StatusChartBucket {
  key: string;
  label: string;
  count: number;
  percent: number;
  color: string;
  hint: string;
}

export const InteractiveStatusChart: React.FC<{
  buckets: StatusChartBucket[];
  activeKey: string | null;
  onSelectBucket: (key: string | null) => void;
}> = ({ buckets, activeKey, onSelectBucket }) => {
  const [hoveredKey, setHoveredKey] = useState<string | null>(null);
  const maxCount = Math.max(...buckets.map((b) => b.count), 1);

  if (buckets.every((b) => b.count === 0)) {
    return (
      <div className="py-10 text-center text-sm text-[#5B6B84]">
        Chưa có dữ liệu trạng thái học viên để dựng biểu đồ.
      </div>
    );
  }

  const hovered = buckets.find((b) => b.key === hoveredKey);

  return (
    <div className="relative">
      <div className="space-y-3">
        {buckets.map((bucket) => {
          const widthPct = Math.max((bucket.count / maxCount) * 100, bucket.count > 0 ? 8 : 0);
          const isSelected = activeKey === bucket.key;
          const isDimmed = activeKey !== null && !isSelected;

          return (
            <button
              key={bucket.key}
              type="button"
              onClick={() => onSelectBucket(isSelected ? null : bucket.key)}
              onMouseEnter={() => setHoveredKey(bucket.key)}
              onMouseLeave={() => setHoveredKey(null)}
              className={`w-full text-left rounded-lg px-2.5 py-2 transition-all border ${
                isSelected
                  ? 'border-[#D7193F] bg-[#FDF2F4]/60'
                  : 'border-transparent hover:bg-[#F5F6FA]'
              } ${isDimmed ? 'opacity-55' : 'opacity-100'}`}
            >
              <div className="flex items-center justify-between text-xs mb-1.5">
                <span className="font-medium text-[#24334B]">{bucket.label}</span>
                <span className="font-mono-num text-[#5B6B84]">
                  {bucket.count} nhân sự · {bucket.percent}%
                </span>
              </div>
              <div className="h-2.5 w-full rounded-full bg-[#EEF1F6] overflow-hidden">
                <div
                  className="h-full rounded-full transition-all duration-300"
                  style={{ width: `${widthPct}%`, backgroundColor: bucket.color }}
                />
              </div>
            </button>
          );
        })}
      </div>

      {hovered && (
        <div className="mt-3 px-3 py-2 rounded-lg bg-[#24334B] text-white text-xs flex items-center justify-between gap-3">
          <span>
            <strong className="font-semibold">{hovered.label}:</strong> {hovered.hint}
          </span>
          <span className="font-mono-num whitespace-nowrap">{hovered.count} người</span>
        </div>
      )}
    </div>
  );
};

export interface WeeklyKpiBar {
  key: string;
  weekLabel: string;
  phaseLabel: string;
  approvedCount: number;
  pendingCount: number;
  revisionCount: number;
}

export const InteractiveWeeklyKpiChart: React.FC<{
  bars: WeeklyKpiBar[];
  activeWeekKey: string | null;
  onSelectWeek: (key: string | null) => void;
}> = ({ bars, activeWeekKey, onSelectWeek }) => {
  const [hovered, setHovered] = useState<WeeklyKpiBar | null>(null);
  const maxTotal = Math.max(
    ...bars.map((b) => b.approvedCount + b.pendingCount + b.revisionCount),
    1
  );

  if (bars.length === 0) {
    return (
      <div className="py-10 text-center text-sm text-[#5B6B84]">
        Chưa ghi nhận nhật ký KPI theo tuần trong phạm vi lọc.
      </div>
    );
  }

  return (
    <div>
      <div className="flex items-end justify-between gap-4 h-44 pt-4 pb-2 px-2 border-b border-[#E4E8F0]">
        {bars.map((bar) => {
          const total = bar.approvedCount + bar.pendingCount + bar.revisionCount;
          const approvedH = Math.round((bar.approvedCount / maxTotal) * 112);
          const pendingH = Math.round((bar.pendingCount / maxTotal) * 112);
          const revH = Math.round((bar.revisionCount / maxTotal) * 112);
          const isSelected = activeWeekKey === bar.key;
          const isDimmed = activeWeekKey !== null && !isSelected;

          return (
            <button
              key={bar.key}
              type="button"
              onClick={() => onSelectWeek(isSelected ? null : bar.key)}
              onMouseEnter={() => setHovered(bar)}
              onMouseLeave={() => setHovered(null)}
              className={`flex-1 flex flex-col items-center justify-end gap-1.5 rounded-lg p-1.5 transition-all ${
                isSelected ? 'bg-[#FDF2F4] ring-1 ring-[#D7193F]' : 'hover:bg-[#F5F6FA]'
              } ${isDimmed ? 'opacity-50' : 'opacity-100'}`}
            >
              <span className="font-mono-num text-[11px] text-[#5B6B84]">
                {total > 0 ? total : '0'}
              </span>
              <div className="w-10 flex flex-col-reverse gap-0.5 items-stretch">
                {bar.approvedCount > 0 && (
                  <div
                    className="rounded-sm bg-[#24334B]"
                    style={{ height: `${Math.max(approvedH, 6)}px` }}
                    title={`Đã duyệt: ${bar.approvedCount}`}
                  />
                )}
                {bar.pendingCount > 0 && (
                  <div
                    className="rounded-sm bg-[#D7193F]"
                    style={{ height: `${Math.max(pendingH, 6)}px` }}
                    title={`Chờ duyệt: ${bar.pendingCount}`}
                  />
                )}
                {bar.revisionCount > 0 && (
                  <div
                    className="rounded-sm bg-[#D97706]"
                    style={{ height: `${Math.max(revH, 6)}px` }}
                    title={`Yêu cầu sửa / Nháp: ${bar.revisionCount}`}
                  />
                )}
                {total === 0 && <div className="h-1.5 rounded-sm bg-[#E4E8F0]" />}
              </div>
            </button>
          );
        })}
      </div>

      <div className="flex items-start justify-between gap-4 pt-2 px-2">
        {bars.map((bar) => (
          <div key={bar.key} className="flex-1 text-center">
            <div className="text-xs font-semibold text-[#24334B]">{bar.weekLabel}</div>
            <div className="text-[11px] text-[#5B6B84] truncate">{bar.phaseLabel}</div>
          </div>
        ))}
      </div>

      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs text-[#5B6B84]">
        <div className="flex items-center gap-4">
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-sm bg-[#24334B]" /> Đã duyệt
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-sm bg-[#D7193F]" /> Chờ duyệt
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-sm bg-[#D97706]" /> Cần sửa / Nháp
          </span>
        </div>
        {hovered ? (
          <span className="font-mono-num text-[#24334B] font-medium">
            {hovered.weekLabel}: {hovered.approvedCount} duyệt · {hovered.pendingCount} chờ · {hovered.revisionCount} sửa
          </span>
        ) : (
          <span>Bấm vào cột tuần để lọc danh sách bên dưới</span>
        )}
      </div>
    </div>
  );
};
