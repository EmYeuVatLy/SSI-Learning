export const VN_TIMEZONE = 'Asia/Ho_Chi_Minh';

export const DEFAULT_SHIFT_CONFIG = {
  shiftName: 'Ca hành chính chi nhánh',
  shiftStart: '08:00',
  shiftEnd: '17:00',
  lateThreshold: '08:05',
  minAttendancePercent: 85,
} as const;

export interface VnNowParts {
  date: string; // YYYY-MM-DD
  time: string; // HH:mm
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  dayOfWeek: number; // 0 = Sun ... 6 = Sat
  isoUtc: string;
}

export function getVnNow(now: Date = new Date()): VnNowParts {
  const dtf = new Intl.DateTimeFormat('en-GB', {
    timeZone: VN_TIMEZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
    weekday: 'short',
  });
  const parts = dtf.formatToParts(now);
  const map: Record<string, string> = {};
  for (const p of parts) {
    if (p.type !== 'literal') map[p.type] = p.value;
  }

  const year = Number(map.year);
  const month = Number(map.month);
  const day = Number(map.day);
  let hour = Number(map.hour);
  if (hour === 24) hour = 0;
  const minute = Number(map.minute);

  const weekdayMap: Record<string, number> = {
    Sun: 0,
    Mon: 1,
    Tue: 2,
    Wed: 3,
    Thu: 4,
    Fri: 5,
    Sat: 6,
  };

  return {
    date: `${map.year}-${map.month}-${map.day}`,
    time: `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`,
    year,
    month,
    day,
    hour,
    minute,
    dayOfWeek: weekdayMap[map.weekday] ?? 0,
    isoUtc: now.toISOString(),
  };
}

export function parseTimeToMinutes(hhmm: string): number {
  const match = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(hhmm.trim());
  if (!match) {
    throw new Error(`Định dạng giờ không hợp lệ (${hhmm}). Cần theo dạng HH:mm.`);
  }
  return Number(match[1]) * 60 + Number(match[2]);
}

export function computeLateMinutes(clockInTime: string, lateThreshold: string = DEFAULT_SHIFT_CONFIG.lateThreshold): number {
  const inMin = parseTimeToMinutes(clockInTime);
  const thresholdMin = parseTimeToMinutes(lateThreshold);
  return Math.max(0, inMin - thresholdMin);
}

export function validateClockVerificationInput(params: {
  workDate: string;
  checkInStatus: string;
  checkOutStatus: string;
  verifiedIn?: string | null;
  verifiedOut?: string | null;
  now?: Date;
}): { ok: true } | { ok: false; error: string } {
  const vnNow = getVnNow(params.now);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(params.workDate)) {
    return { ok: false, error: 'Ngày chấm công không đúng định dạng YYYY-MM-DD.' };
  }
  if (params.workDate > vnNow.date) {
    return { ok: false, error: 'Không được chấm hoặc xác nhận ngày trong tương lai.' };
  }

  const cleanIn = params.verifiedIn?.trim() || null;
  const cleanOut = params.verifiedOut?.trim() || null;

  if (params.checkInStatus === 'Đã xác nhận' && !cleanIn) {
    return { ok: false, error: 'Cần nhập giờ vào thực tế khi xác nhận giờ vào.' };
  }
  if (params.checkOutStatus === 'Đã xác nhận' && !cleanOut) {
    return { ok: false, error: 'Không được tự xác nhận giờ ra khi chưa có giờ ra thực tế.' };
  }

  try {
    const inMin = cleanIn ? parseTimeToMinutes(cleanIn) : null;
    const outMin = cleanOut ? parseTimeToMinutes(cleanOut) : null;
    const nowMin = parseTimeToMinutes(vnNow.time);

    if (params.workDate === vnNow.date) {
      if (inMin !== null && inMin > nowMin) {
        return { ok: false, error: `Giờ vào thực tế (${cleanIn}) không được lớn hơn giờ Việt Nam hiện tại (${vnNow.time}).` };
      }
      if (outMin !== null && outMin > nowMin) {
        return { ok: false, error: `Giờ ra thực tế (${cleanOut}) không được lớn hơn giờ Việt Nam hiện tại (${vnNow.time}).` };
      }
    }

    if (inMin !== null && outMin !== null && outMin < inMin) {
      return { ok: false, error: 'Giờ ra thực tế không được trước giờ vào thực tế.' };
    }
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Định dạng giờ không hợp lệ.' };
  }

  return { ok: true };
}

export function formatVnDateLabel(yyyyMmDd: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(yyyyMmDd);
  if (!match) return yyyyMmDd;
  return `${match[3]}/${match[2]}/${match[1]}`;
}

export function getVnSundayDeadlineIso(weekSundayDate: string, hour = 20, minute = 0): string {
  const hh = String(hour).padStart(2, '0');
  const mm = String(minute).padStart(2, '0');
  // Asia/Ho_Chi_Minh is fixed UTC+07:00
  return new Date(`${weekSundayDate}T${hh}:${mm}:00+07:00`).toISOString();
}

export function computeRoadmapWeekInfo(roadmapStartDate: string, targetDate: string): {
  roadmapWeekIndex: number;
  isPartialFirstWeek: boolean;
  calendarWeekCode: string;
} {
  const start = new Date(`${roadmapStartDate}T00:00:00+07:00`);
  const target = new Date(`${targetDate}T00:00:00+07:00`);

  // Find Monday of start's calendar week (VN Mon=1..Sun=0)
  const startDay = start.getUTCDay(); // since +07 shifted into UTC day approx; compute safely via date parts
  const sParts = roadmapStartDate.split('-').map(Number);
  const startUtc = new Date(Date.UTC(sParts[0], sParts[1] - 1, sParts[2]));
  const dow = startUtc.getUTCDay(); // 0=Sun..6=Sat
  const offsetToMonday = dow === 0 ? -6 : 1 - dow;
  const week1Monday = new Date(startUtc.getTime() + offsetToMonday * 86400000);

  const tParts = targetDate.split('-').map(Number);
  const targetUtc = new Date(Date.UTC(tParts[0], tParts[1] - 1, tParts[2]));
  const diffDays = Math.floor((targetUtc.getTime() - week1Monday.getTime()) / 86400000);
  const weekIndex = Math.max(1, Math.floor(diffDays / 7) + 1);

  const isPartialFirstWeek = dow !== 1 && weekIndex === 1;

  // ISO week code YYYY-Www
  const d = new Date(Date.UTC(tParts[0], tParts[1] - 1, tParts[2]));
  const dayNum = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
  const weekNo = Math.ceil(((d.getTime() - yearStart.getTime()) / 86400000 + 1) / 7);
  const calendarWeekCode = `${d.getUTCFullYear()}-W${String(weekNo).padStart(2, '0')}`;

  void start;
  void target;
  void startDay;

  return {
    roadmapWeekIndex: weekIndex,
    isPartialFirstWeek,
    calendarWeekCode,
  };
}
