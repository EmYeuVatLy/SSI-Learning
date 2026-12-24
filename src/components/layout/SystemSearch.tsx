import { useLayoutEffect, useMemo, useRef, useState, type ComponentType, type KeyboardEvent } from 'react';
import { Award, BookOpen, CalendarDays, ChevronRight, NotebookText, Search, UserRound, X } from 'lucide-react';
import { getVnNow } from '../../../shared/time';
import { deriveCalendarEvents, formatVnDate, getVisibleUsersForActor } from '../../utils/lmsHelpers';
import { visibleCourses, workInfo } from '../../utils/activity';
import type { ActivityTarget, LmsStoreState, UserProfile } from '../../types/lms';
import './SystemSearch.css';

export type SearchTarget = ActivityTarget;

interface Link {
  label: string;
  icon: ComponentType<{ className?: string }>;
  open: () => void;
}
interface Result extends Link {
  key: string;
  sub: string;
  keywords?: string;
}
interface Props {
  actor: UserProfile;
  state: LmsStoreState;
  links: Link[];
  navigate: (target: SearchTarget) => void;
  close: () => void;
}

const normalize = (text: string) => text.toLowerCase().normalize('NFD')
  .replace(/\p{M}/gu, '').replace(/đ/g, 'd').replace(/[^a-z0-9]+/g, ' ').trim();

function searchGroups({ actor, state, links, navigate }: Props) {
  const groups = new Map<string, Result[]>();
  groups.set('Chức năng', links.map(link => ({ ...link, key: link.label, sub: 'Điều hướng' })));
  if (actor.role === 'manager' || actor.mustChangePassword) return groups;

  const staff = actor.role !== 'learner';
  const courses = visibleCourses(state, actor);
  const courseMap = new Map(courses.map(c => [c.id, c]));
  groups.set('Khóa học', courses.map(c => ({
    key: c.id, label: c.name, sub: c.code, icon: BookOpen, keywords: c.cohortName + ' ' + c.mentorName,
    open: () => navigate({ kind: 'course', id: c.id }),
  })));
  const work: Result[] = [], journals: Result[] = [];
  const dates: (Result & { stamp: string })[] = [];
  const addDate = (key: string, label: string, date: string, time: string, keywords: string, entryId?: string) => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return;
    dates.push({ key, label, stamp: date + time, sub: formatVnDate(date) + ' · ' + time, icon: CalendarDays, keywords,
      open: () => navigate({ kind: 'calendar', date, entryId }) });
  };
  for (const event of deriveCalendarEvents(state, actor.id, staff)) {
    const c = courseMap.get(event.courseId);
    if (!c) continue;
    const keywords = c.name + ' ' + c.code;
    const short = c.name.match(/^Module\s+\d+/i)?.[0] || c.name;
    if (event.type !== 'Buổi đào tạo') {
      const kind = event.type === 'Kiểm tra' ? 'quiz' : event.type === 'Bài tập' ? 'assignment' : 'journal';
      const info = workInfo(state, actor, c, kind, event.targetItemId || '');
      const meta = [short, kind !== 'journal' && event.type, info?.status, info?.openTime && 'Mở ' + info.openTime, info?.due && info.due !== '—' && 'Hạn ' + info.due].filter(Boolean);
      const isJournal = event.type === 'Nhật ký KPI';
      const label = isJournal ? event.title.replace('Nhật ký KPI · ', 'Nhật ký ') : event.title;
      (isJournal ? journals : work).push({
        key: event.id, label, sub: meta.join(' · '),
        icon: isJournal ? NotebookText : Award, keywords: [keywords, event.type, info?.openTime, event.title].join(' '),
        open: () => navigate({ kind: 'course', id: c.id, tab: event.targetTab, item: event.targetItemId }),
      });
    }
    const prefix = event.type === 'Buổi đào tạo' ? '' : event.type === 'Bài tập' ? 'Hạn nộp · ' : 'Hạn · ';
    addDate(event.id, prefix + event.title, event.date, event.timeLabel, keywords);
  }
  for (const s of state.trainingSessions) {
    if (!s.registrationEnabled || courseMap.has(s.courseId)) continue;
    const vn = getVnNow(new Date(s.scheduledStart));
    addDate('registration:' + s.id, s.title, vn.date, vn.time, 'Đăng ký đào tạo');
  }
  for (const e of state.calendarEntries) {
    if (e.scheduled === false || (e.visibility === 'personal' && e.ownerId !== actor.id)
      || (e.courseId && !courseMap.has(e.courseId))) continue;
    const vn = getVnNow(new Date(e.startsAt));
    addDate(e.id, e.title, vn.date, vn.time, e.kind, e.id);
  }
  groups.set('Bài tập & kiểm tra', work);
  groups.set('Nhật ký', journals);
  const now = state.serverVnNow.date + state.serverVnNow.time;
  groups.set('Lịch học', dates.sort((a,b) => {
    const pastA = a.stamp < now, pastB = b.stamp < now;
    if (pastA !== pastB) return pastA ? 1 : -1;
    return pastA ? b.stamp.localeCompare(a.stamp) : a.stamp.localeCompare(b.stamp);
  }));
  groups.set('Học liệu', courses.flatMap(c => c.materials.map(m => ({
    key: c.id + '-' + m.id, label: m.title, sub: c.code + ' · ' + m.type, icon: BookOpen,
    keywords: [c.name, m.summary, 'học liệu', m.type].join(' '),
    open: () => navigate({kind:'course', id:c.id, tab:'training', item:m.id}),
  }))));
  if (staff) {
    groups.set('Nhân sự', getVisibleUsersForActor(state, actor).filter(u => !u.archivedAt).map(u => ({
      key: u.id, label: u.name, sub: u.code, keywords: u.email + ' ' + u.username, icon: UserRound,
      open: () => navigate({ kind: 'people', code: u.code }),
    })));
  }
  return groups;
}

export function SystemSearch(props: Props) {
  const [query, setQuery] = useState('');
  const dialog = useRef<HTMLDialogElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const groups = useMemo(() => searchGroups(props), [props.actor, props.state, props.links, props.navigate]);
  const dateQuery = query.trim().replace(/^(\d{4})-(\d{2})-(\d{2})$/, '$3/$2/$1')
    .replace(/^(\d{1,2})[.\/-](\d{1,2})(?:[.\/-](\d{4}))?$/, (_, day, month, year) =>
      [day.padStart(2, '0'), month.padStart(2, '0'), year].filter(Boolean).join('/'));
  const normalized = normalize(dateQuery);
  const isDate = /^\d{2}\/\d{2}(?:\/\d{4})?$/.test(dateQuery);
  const words = normalized.split(' ').filter(Boolean);
  const sections = Array.from(groups, ([group, rows]) => ({
    group, items: !words.length ? rows.slice(0, 4) : normalized === normalize(group) ? rows : rows.filter(row => {
      const text = normalize([row.label, row.sub, row.keywords].join(' '));
      if (isDate) return text.includes(normalized);
      const compact = text.replaceAll(' ', '');
      return words.every(word => text.includes(word) || compact.includes(word));
    }),
  })).filter(section => section.items.length > 0);

  useLayoutEffect(() => {
    const el = dialog.current!;
    const overflow = document.body.style.overflow;
    el.showModal();
    input.current?.focus();
    document.body.style.overflow = 'hidden';
    return () => {
      el.close();
      document.body.style.overflow = overflow;
    };
  }, []);

  function onKeyDown(e: KeyboardEvent<HTMLDialogElement>) {
    if (e.nativeEvent.isComposing) return;
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      props.close();
      return;
    }
    if (!['Enter', 'ArrowDown', 'ArrowUp'].includes(e.key)) return;
    const buttons = Array.from(list.current?.querySelectorAll('button') ?? []);
    if (e.key === 'Enter' && e.target === input.current) {
      e.preventDefault();
      buttons[0]?.click();
    }
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
    e.preventDefault();
    const index = buttons.indexOf(document.activeElement as HTMLButtonElement);
    const next = index + (e.key === 'ArrowDown' ? 1 : -1);
    if (index === -1 && e.key === 'ArrowUp') buttons.at(-1)?.focus();
    else if (next < 0 || next >= buttons.length) input.current?.focus();
    else buttons[next].focus();
  }

  return (
    <dialog ref={dialog} className="system-search" aria-labelledby="system-search-title"
      onKeyDown={onKeyDown} onCancel={props.close}
      onClick={e => { if (e.target === dialog.current) props.close(); }}>
      <div className="ss-frame">
        <div className="ss-head">
          <h2 id="system-search-title">Tìm kiếm toàn hệ thống</h2>
          <button type="button" aria-label="Đóng tìm kiếm" onClick={props.close}><X size={18}/></button>
        </div>
        <div className="ss-field">
          <Search size={17} aria-hidden="true"/>
          <input ref={input} type="search" aria-label="Tìm kiếm toàn hệ thống" autoComplete="off"
            placeholder={props.actor.role === 'learner' ? 'Tìm khóa học, mã môn, bài tập...' : 'Tìm khóa học, nhân sự, bài tập...'}
            value={query} onChange={e => { setQuery(e.target.value); if (list.current) list.current.scrollTop = 0; }}/>
        </div>
        <div className="ss-list" ref={list}>
          {sections.map(({ group, items }) => (
            <section key={group} aria-label={group}>
              <h3>{group}</h3>
              {items.map(({ key, label, sub, icon: Icon, open }) => (
                <button type="button" key={key} className="ss-row" onClick={() => { props.close(); open(); }}>
                  <span className="ss-icon"><Icon/></span>
                  <span><strong>{label}</strong><small>{sub}</small></span>
                  <ChevronRight size={17} aria-hidden="true"/>
                </button>
              ))}
            </section>
          ))}
          {!sections.length && <p role="status">Không tìm thấy kết quả phù hợp.</p>}
        </div>
        <div className="ss-footer"><button type="button" onClick={props.close}>Đóng</button></div>
      </div>
    </dialog>
  );
}
