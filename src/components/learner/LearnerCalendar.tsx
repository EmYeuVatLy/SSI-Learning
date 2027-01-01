import {ask} from '../common/Feedback';
import React, { useMemo, useState } from 'react';
import {
  Clock,
  MapPin,
  Lock,
  Pin,
  Pencil,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Plus,
  ListChecks,
  FileText,
  Award,
  NotebookText,
  Check,
  ShieldCheck,
} from 'lucide-react';
import { CalendarEntryRow, CourseTabKey, LmsStoreState, UserProfile } from '../../types/lms';
import { apiClient } from '../../services/apiClient';
import { getVnNow } from '../../../shared/time';
import { officialHolidays } from '../../utils/holidays';
import { deriveCalendarEvents, formatVnDate } from '../../utils/lmsHelpers';
import { Modal, Panel } from '../common/UiPrimitives';
import { TrainingRegistrations } from '../common/TrainingRegistrations';

interface LearnerCalendarProps {
  searchDay?: { date: string; entryId?: string };
  state: LmsStoreState;
  actor: UserProfile;
  onOpenCourse: (courseId: string, tab?: CourseTabKey, itemId?: string) => void;
  onRunMutation: (fn: () => Promise<unknown>, message?: string) => Promise<boolean>;
}

const WEEKDAYS = ['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN'];

export const LearnerCalendar: React.FC<LearnerCalendarProps> = ({ state, actor, onOpenCourse, onRunMutation, searchDay }) => {
  const serverToday = state.serverVnNow.date;
  const initialDay = searchDay?.date || serverToday;
  const initYear = Number(initialDay.slice(0, 4)) || new Date().getFullYear();
  const initMonth = (Number(initialDay.slice(5, 7)) || new Date().getMonth() + 1) - 1;

  const [selectedCourseId, setSelectedCourseId] = useState<string>('all');
  const [year, setYear] = useState<number>(initYear);
  const [month, setMonth] = useState<number>(initMonth);
  const [selectedDay, setSelectedDay] = useState<string | null>(initialDay);
  const [holidayForm, setHolidayForm] = useState(false),
    [holidayTitle, setHolidayTitle] = useState(''),
    [holidayStart, setHolidayStart] = useState(serverToday),
    [holidayEnd, setHolidayEnd] = useState(serverToday),
    [holidayNote, setHolidayNote] = useState('');
  const [selectedHoliday, setSelectedHoliday] = useState<LmsStoreState['calendarHolidays'][number] | null>(null);
  const holidays = useMemo(
    () => [
      ...(state.calendarHolidays || []),
      ...officialHolidays(year).filter(
        (h) => !state.calendarHolidays?.some((d) => d.startsOn <= h.startsOn && d.endsOn >= h.endsOn),
      ),
    ],
    [state.calendarHolidays, year],
  );
  const staff = actor.role === 'admin' || actor.role === 'mentor';
  const [formOpen, setFormOpen] = useState(false),
    [entryTitle, setEntryTitle] = useState(''),
    [entryContent, setEntryContent] = useState(''),
    [entryLocation, setEntryLocation] = useState('');
  const [entryCourse, setEntryCourse] = useState(''),
    [entryDate, setEntryDate] = useState(`${serverToday}T09:00`);
  const [entryKind, setEntryKind] = useState<CalendarEntryRow['kind']>('Ghi chú'),
    [entryVisibility, setEntryVisibility] = useState<'personal' | 'course'>(staff ? 'course' : 'personal');
  const [selectedEntry, setSelectedEntry] = useState<CalendarEntryRow | null>(() =>
    state.calendarEntries.find(e => e.id === searchDay?.entryId && (e.visibility !== 'personal' || e.ownerId === actor.id)) ?? null),
    [saving, setSaving] = useState(false);

  const [editId, setEditId] = useState<string | null>(null);
  const [scheduled, setScheduled] = useState(true),
    [pinned, setPinned] = useState(false),
    [completed, setCompleted] = useState(false);
  const [category, setCategory] = useState('Ghi chú'),
    [remind, setRemind] = useState(0);
  const [expanded, expand] = useState(false);
  const [expandedDay, setExpandedDay] = useState(false);
  const [jumpOpen, setJumpOpen] = useState(false);
  const [highlightedRegistrationId, setHighlightedRegistrationId] = useState<string | null>(null);
  React.useEffect(() => {
    if (searchDay && !searchDay.entryId) {
      document.querySelector('[data-calendar-panel="day"]')?.scrollIntoView({ block: 'center' });
    }
  }, [searchDay]);
  const personal = entryVisibility === 'personal';
  const [date, time] = entryDate.split('T');
  function editNote(e: CalendarEntryRow) {
    const vn = getVnNow(new Date(e.startsAt));
    setEditId(e.id);
    setEntryTitle(e.title);
    setEntryContent(e.content);
    setEntryLocation(e.location);
    setEntryCourse(e.courseId || '');
    setEntryDate(vn.date + 'T' + vn.time.slice(0,5));
    setEntryVisibility('personal');
    setEntryKind('Ghi chú');
    setScheduled(e.scheduled !== false);
    setCategory(e.category || 'Ghi chú');
    setRemind(e.remindMinutes || 0);
    setPinned(!!e.pinned);
    setCompleted(!!e.completed);
    setSelectedEntry(null);
    setFormOpen(true);
  }
  const enrolledCourses = useMemo(
    () => state.courses.filter((c) => staff || c.enrolledUserIds.includes(actor.id)),
    [state.courses, actor.id, staff],
  );

  const allEvents = useMemo(
    () =>
      [
        ...holidays.flatMap((h) => {
          const result = [];
          for (let d = Date.parse(h.startsOn); d <= Date.parse(h.endsOn); d += 86400000)
            result.push({
              id: `holiday:${h.id}:${new Date(d).toISOString().slice(0, 10)}`,
              courseId: '',
              courseName: 'Ngày nghỉ',
              title: h.title,
              date: new Date(d).toISOString().slice(0, 10),
              timeLabel: 'Cả ngày',
              type: 'Ngày nghỉ',
              targetTab: 'overview' as const,
            });
          return result;
        }),
        ...deriveCalendarEvents(state, actor.id, staff).filter(event =>
          // A session with an independent registration has one calendar entry,
          // whose destination is the actual registration card, not a duplicate course row.
          !state.trainingSessions.some(session => session.registrationEnabled && event.id === 'cal-s-' + session.id)),
        ...state.trainingSessions.filter(session => session.registrationEnabled).map(session => {
          const date = getVnNow(new Date(session.scheduledStart));
          return {
            id: 'registration:' + session.id, courseId: session.courseId || '',
            courseName: state.cohorts.find(intake => intake.id === session.intakeId)?.name || '',
            title: session.title, date: date.date, timeLabel: date.time,
            type: session.eventKind === 'talkshow' ? 'Talkshow' : 'Training',
            targetTab: 'training' as const, targetItemId: session.id,
          };
        }),
        ...state.calendarEntries
          .filter((e) => e.scheduled !== false && (e.visibility !== 'personal' || e.ownerId === actor.id))
          .map((e) => {
            const vn = getVnNow(new Date(e.startsAt));
            return {
              id: e.id,
              courseId: e.courseId || '',
              courseName:
                e.visibility === 'personal'
                  ? [
                      state.courses.find((c) => c.id === e.courseId)?.name,
                      e.pinned ? 'Đã ghim' : '',
                      e.completed ? 'Đã hoàn thành' : 'Riêng tư',
                    ]
                      .filter(Boolean)
                      .join(' · ')
                  : state.courses.find((c) => c.id === e.courseId)?.name || '',
              title: e.title,
              date: vn.date,
              timeLabel: vn.time,
              pinned: e.pinned,
              type: e.visibility === 'personal' ? 'Ghi chú' : e.kind,
              targetTab: 'overview' as const,
            };
          }),
      ].sort(
        (a, b) =>
          Number('pinned' in b && !!b.pinned) - Number('pinned' in a && !!a.pinned) ||
          (a.date + a.timeLabel).localeCompare(b.date + b.timeLabel),
      ),
    [state, actor.id, staff, enrolledCourses, holidays],
  );

  const monthKey = `${year}-${String(month + 1).padStart(2, '0')}`;

  React.useEffect(() => {
    expand(false);
    setExpandedDay(false);
  }, [monthKey, selectedCourseId, selectedDay]);
  const undated = state.calendarEntries
    .filter(e => e.scheduled === false && e.ownerId === actor.id &&
      (selectedCourseId === 'all' || e.courseId === selectedCourseId))
    .sort((a,b) => Number(b.pinned) - Number(a.pinned) || b.startsAt.localeCompare(a.startsAt));

  const monthGridDays = useMemo(() => {
    const first = new Date(year, month, 1);
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const jsDay = first.getDay();
    const startOffset = jsDay === 0 ? 6 : jsDay - 1;
    const cells: Array<{ dateStr: string | null; dayNum: number | null }> = [];
    for (let i = 0; i < startOffset; i++) cells.push({ dateStr: null, dayNum: new Date(year,month,1-startOffset+i).getDate() });
    for (let d = 1; d <= daysInMonth; d++) {
      cells.push({
        dateStr: `${monthKey}-${String(d).padStart(2, '0')}`,
        dayNum: d,
      });
    }
    for(let d=1;cells.length%7!==0;d++)cells.push({dateStr:null,dayNum:d});
    return cells;
  }, [year, month, monthKey]);

  const [calendarView,setCalendarView]=useState<"month"|"week"|"list">("month");
  const weekAnchor=selectedDay||(serverToday.startsWith(monthKey)?serverToday:monthKey+'-01');
  const weekStart=new Date(weekAnchor+'T12:00:00Z');
  weekStart.setUTCDate(weekStart.getUTCDate()-((weekStart.getUTCDay()+6)%7));
  const weekCells=Array.from({length:7},(_,i)=>{const day=new Date(weekStart);day.setUTCDate(day.getUTCDate()+i);return {dateStr:day.toISOString().slice(0,10),dayNum:day.getUTCDate()};});
  const visibleDays = calendarView === 'week' ? weekCells : monthGridDays;
  const dayFocus = selectedDay || (serverToday.startsWith(monthKey) ? serverToday : monthKey+'-01');
  const matchingEvents = allEvents.filter(ev => selectedCourseId==='all' || ev.courseId===selectedCourseId || ev.type==='Ngày nghỉ');
  const dayEventsList = matchingEvents.filter(ev => ev.date===dayFocus);
  const upcomingEvents = matchingEvents.filter(ev => ev.date > serverToday ||
    (ev.date === serverToday && ev.timeLabel !== 'Cả ngày' && ev.timeLabel >= state.serverVnNow.time.slice(0,5)))
    .sort((a,b) => (a.date+a.timeLabel).localeCompare(b.date+b.timeLabel));
  const monthEvents = matchingEvents.filter(ev=>ev.date.startsWith(monthKey))
    .sort((a,b) => (a.date+a.timeLabel).localeCompare(b.date+b.timeLabel));
  const listGroups = Array.from(new Set(monthEvents.map(ev=>ev.date))).map(date=>({date,events:monthEvents.filter(ev=>ev.date===date)}));
  const navCalendar = (delta:number) => {
    const d = calendarView === 'week' ? new Date(weekAnchor+'T12:00:00Z') : new Date(Date.UTC(year,month+delta,1,12));
    if (calendarView === 'week') d.setUTCDate(d.getUTCDate()+7*delta);
    setYear(d.getUTCFullYear()); setMonth(d.getUTCMonth()); setSelectedDay(d.toISOString().slice(0,10));
    setJumpOpen(false);
  };
  const focusDay = (date:string) => {
    setSelectedDay(date); setYear(Number(date.slice(0,4))); setMonth(Number(date.slice(5,7))-1);
  };
  const eventTone = (type:string) => type.includes('Kiểm tra')?'red':type.includes('Bài tập')?'amber':type.includes('KPI')?'purple':
    type.includes('đào tạo')||['Training','Talkshow','Lịch học','Hoạt động'].includes(type)?'blue':type==='Ngày nghỉ'?'neutral':'green';
  const eventIcon = (type:string) => type.includes('Kiểm tra') ? <Award size={17}/> :
    type.includes('Bài tập') ? <FileText size={17}/> : type.includes('KPI') || type === 'Ghi chú' ? <NotebookText size={17}/> : <CalendarDays size={17}/>;
  type DisplayEvent = (typeof allEvents)[number];
  const openEvent = (ev:DisplayEvent) => {
    focusDay(ev.date);
    if (ev.id.startsWith('registration:')) {
      const registrationId = ev.id.slice('registration:'.length);
      setHighlightedRegistrationId(registrationId);
      requestAnimationFrame(() => {
        const card = document.getElementById('training-registration-' + registrationId);
        card?.focus({preventScroll:true});
        card?.scrollIntoView({block:'center',behavior:'auto'});
      });
      return;
    }
    if (ev.type==='Ngày nghỉ') {
      const holiday=holidays.find(h=>ev.id===`holiday:${h.id}:${ev.date}`);
      if(holiday)setSelectedHoliday(holiday);
      return;
    }
    const entry=state.calendarEntries.find(e=>e.id===ev.id);
    if(entry)setSelectedEntry(entry);
    else onOpenCourse(ev.courseId,ev.targetTab,'targetItemId' in ev?ev.targetItemId:undefined);
  };
  const openNewNote = (onDate=dayFocus, privateNote=!staff) => {
    setEditId(null); setScheduled(true); setEntryVisibility(privateNote?'personal':'course');
    setEntryKind(privateNote?'Ghi chú':'Lịch học'); setCategory('Ghi chú');
    setPinned(false);setCompleted(false);setRemind(0);
    setEntryCourse(selectedCourseId==='all'?(privateNote?'':enrolledCourses[0]?.id||''):selectedCourseId);
    setEntryDate(onDate+(privateNote?'T18:00':'T09:00'));
    setEntryTitle('');setEntryContent('');setEntryLocation('');setFormOpen(true);
  };
  const legend = <div className="v4-calendar-legend">{[['blue','Buổi đào tạo'],['red','Kiểm tra'],['amber','Bài tập'],['purple','Nhật ký KPI'],['green','Ghi chú']].map(([tone,label])=><span key={tone} data-tone={tone}>{label}</span>)}</div>;
  const eventRow = (ev:DisplayEvent) => <button key={ev.id} type="button" className="v4-calendar-side-row" onClick={()=>openEvent(ev)}>
    <i data-tone={eventTone(ev.type)} aria-hidden="true">{eventIcon(ev.type)}</i>
    <span><strong>{ev.title}</strong><small>{formatVnDate(ev.date)} · {ev.timeLabel}</small></span>
  </button>;

  return (
    <div className="v4-page-stack v4-calendar-page">
      <div className="v4-page-head v4-strict-head">
        <div><h1>{staff ? 'Lịch học & hoạt động' : 'Lịch học'}</h1></div>
        <div className="v4-strict-actions">
          {actor.role==='admin' && <button type="button" className="v4-btn" onClick={()=>{
            setHolidayStart(dayFocus);setHolidayEnd(dayFocus);setHolidayTitle('');setHolidayNote('');setHolidayForm(true);
          }}><Plus size={16}/> Thêm ngày nghỉ</button>}
          <button type="button" className="v4-btn primary v4-calendar-add" onClick={()=>openNewNote()}>
            <Plus size={17}/> {staff?'Thêm lịch / hoạt động':'Ghi chú cá nhân'}
          </button>
        </div>
      </div>
      <Panel className="v4-calendar-toolbar">
        <label className="v4-calendar-filter">
          <span>Khóa học</span>
          <select data-report-filter value={selectedCourseId} onChange={e=>setSelectedCourseId(e.target.value)} aria-label="Lọc theo khóa học">
            <option value="all">Tất cả khóa học</option>
            {enrolledCourses.map(c=><option key={c.id} value={c.id}>{c.code} · {c.name}</option>)}
          </select>
        </label>
        <div className="ssi-v4-segmented v4-calendar-segment" role="group" aria-label="Chế độ lịch">
          {([['month','Tháng'],['week','Tuần'],['list','Danh sách']] as const).map(([key,label])=>
            <button type="button" key={key} aria-pressed={calendarView===key} onClick={()=>{setCalendarView(key);setJumpOpen(false);}}>{label}</button>)}
        </div>
      </Panel>
      <div className="v4-grid-main v4-calendar-main">
        <Panel className="v4-card v4-calendar-board" data-view={calendarView}>
          <div className="v4-calendar-nav">
            <div className="v4-calendar-nav-left">
              <button type="button" className="v4-btn v4-calendar-arrow" onClick={()=>navCalendar(-1)} aria-label={calendarView==='week'?'Tuần trước':'Tháng trước'}><ChevronLeft size={17}/></button>
              <div className="v4-calendar-jump">
                <h2><button type="button" className="v4-calendar-month-label" aria-label="Chọn tháng và năm" aria-expanded={jumpOpen} onClick={()=>setJumpOpen(v=>!v)}>Tháng {month+1} / {year}</button></h2>
                {jumpOpen&&<div className="v4-calendar-jump-popover">
                  <label>Tháng<select data-report-filter aria-label="Chọn tháng" value={month} onChange={e=>{setMonth(Number(e.target.value));setSelectedDay(null);}}>
                    {Array.from({length:12},(_,m)=><option key={m} value={m}>Tháng {m+1}</option>)}
                  </select></label>
                  <label>Năm<select data-report-filter aria-label="Chọn năm" value={year} onChange={e=>{setYear(Number(e.target.value));setSelectedDay(null);}}>
                    {Array.from({length:21},(_,i)=>year+i-10).map(y=><option key={y}>{y}</option>)}
                  </select></label>
                  <button type="button" className="v4-btn" onClick={()=>setJumpOpen(false)}>Xong</button>
                </div>}
              </div>
              <button type="button" className="v4-btn v4-calendar-arrow" onClick={()=>navCalendar(1)} aria-label={calendarView==='week'?'Tuần sau':'Tháng sau'}><ChevronRight size={17}/></button>
            </div>
            <button type="button" className="v4-btn v4-calendar-today" onClick={()=>{focusDay(serverToday);setJumpOpen(false);}}><CalendarDays size={17}/> Hôm nay</button>
          </div>

          {calendarView==='list'?(
            <div className="v4-calendar-agenda">
              {listGroups.length?listGroups.map(group=><div className="v4-calendar-agenda-group" key={group.date}>
                <button type="button" className="v4-calendar-date-card" aria-label={'Xem ngày '+formatVnDate(group.date)} onClick={()=>focusDay(group.date)}>
                  <strong>{Number(group.date.slice(8,10))}</strong><small>Tháng</small><span>{Number(group.date.slice(5,7))}</span>
                </button>
                <div className="v4-calendar-agenda-events">
                  {group.events.map(ev=><button key={ev.id} type="button" className="v4-calendar-agenda-event" data-tone={eventTone(ev.type)} onClick={()=>openEvent(ev)}>
                    <i aria-hidden="true"/><strong>{ev.title}</strong><time>{ev.timeLabel}</time>
                  </button>)}
                </div>
              </div>):<div className="v4-calendar-empty"><CalendarDays size={25}/><strong>Không có sự kiện trong tháng</strong></div>}
            </div>
          ):(
            <>
              <div className="v4-calendar-weekdays grid grid-cols-7">{WEEKDAYS.map(w=><div key={w}>{w}</div>)}</div>
              <div className="v4-calendar-cells grid grid-cols-7">
                {visibleDays.map((cell,idx)=>{
                  if(!cell.dateStr||!cell.dayNum)return <div key={'empty-'+idx} className="v4-calendar-blank">{cell.dayNum}</div>;
                  const dayEvents=matchingEvents.filter(ev=>ev.date===cell.dateStr&&ev.type!=='Ngày nghỉ');
                  const isSelected=dayFocus===cell.dateStr, isToday=cell.dateStr===serverToday;
                  const dayHolidays=holidays.filter(h=>cell.dateStr!>=h.startsOn&&cell.dateStr!<=h.endsOn);
                  const holidayLabel=dayHolidays.filter(h=>!h.id.startsWith('official-')).map(h=>h.title).join(', ')||dayHolidays[0]?.title;
                  const dateLabel=formatVnDate(cell.dateStr)+(holidayLabel?' · '+holidayLabel:'');
                  return <div key={cell.dateStr} className="v4-calendar-day" data-date={cell.dateStr}
                    data-today={isToday?'true':undefined} data-selected={isSelected?'true':undefined}
                    data-holiday={dayHolidays.length?'true':undefined}>
                    <button type="button" className="v4-calendar-day-select" aria-label={dateLabel}
                      aria-pressed={isSelected} aria-current={isToday?'date':undefined} onClick={()=>focusDay(cell.dateStr!)}>
                      <span className="v4-calendar-day-number">{cell.dayNum}</span>
                    </button>
                    {!!dayHolidays.length&&<button type="button" className="ssi-holiday v4-calendar-holiday" title={holidayLabel}
                      onClick={()=>{focusDay(cell.dateStr!);setSelectedHoliday(dayHolidays[0]);}}>{holidayLabel}</button>}
                    {!!dayEvents.length&&<div className="v4-calendar-events">
                      {dayEvents.slice(0,calendarView==='week'?5:2).map(ev=><button type="button" className="v4-calendar-event-chip"
                        data-tone={eventTone(ev.type)} data-calendar-event-id={ev.id} key={ev.id} title={ev.timeLabel+' '+ev.title}
                        aria-label={ev.timeLabel+' '+ev.title} onClick={()=>openEvent(ev)}>{ev.timeLabel} {ev.title}</button>)}
                      {dayEvents.length>(calendarView==='week'?5:2)&&<button type="button" className="v4-calendar-event-more"
                        aria-label={'Xem thêm '+(dayEvents.length-(calendarView==='week'?5:2))+' sự kiện ngày '+formatVnDate(cell.dateStr!)}
                        onClick={()=>focusDay(cell.dateStr!)}>+{dayEvents.length-(calendarView==='week'?5:2)} sự kiện</button>}
                    </div>}
                  </div>;
                })}
              </div>
            </>
          )}
          {legend}
        </Panel>
        <div className="v4-strict-calendar-side">
          <Panel key={dayFocus + selectedCourseId} className="v4-card v4-calendar-side-card" data-calendar-panel="day">
            <div className="v4-card-head"><h2>Ngày {formatVnDate(dayFocus)}</h2>
              {!staff&&<button type="button" className="v4-btn" onClick={()=>openNewNote(dayFocus,true)}><Plus size={16}/> Ghi chú</button>}
            </div>
            {!dayEventsList.length?<div className="v4-calendar-empty"><ListChecks size={24}/><strong>Không có sự kiện trong ngày</strong></div>:
              <div>{(expandedDay?dayEventsList:dayEventsList.slice(0,5)).map(eventRow)}
              {dayEventsList.length>5&&<button type="button" className="v4-link" aria-expanded={expandedDay} onClick={()=>setExpandedDay(!expandedDay)}>{expandedDay?'Thu gọn':'Xem thêm '+(dayEventsList.length-5)+' sự kiện'}</button>}</div>}
          </Panel>
          <Panel className="v4-card v4-calendar-side-card" data-calendar-panel="upcoming">
            <div className="v4-card-head"><h2>Sắp tới</h2></div>
            {upcomingEvents.length?<div>{(expanded?upcomingEvents:upcomingEvents.slice(0,4)).map(eventRow)}
              {upcomingEvents.length>4&&<button type="button" className="v4-link v4-calendar-more" aria-expanded={expanded} onClick={()=>expand(!expanded)}>{expanded?'Thu gọn':'Xem thêm '+(upcomingEvents.length-4)+' sự kiện'}</button>}</div>:
              <div className="v4-calendar-empty"><CalendarDays size={24}/><strong>Không có sự kiện sắp tới</strong></div>}
          </Panel>
        </div>
      </div>
      <TrainingRegistrations state={state} actor={actor} onRunMutation={onRunMutation} highlightedSessionId={highlightedRegistrationId} />
      {!!undated.length && (
        <Panel className="p-5">
          <h2 className="font-semibold">Ghi chú chưa đặt lịch</h2>
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3 mt-3">
            {undated.map((e) => (
              <button
                key={e.id}
                className="border p-4 rounded-xl text-left break-words"
                onClick={() => setSelectedEntry(e)}
              >
                <span className="text-xs text-slate-600">
                  {e.pinned ? '📌 ' : ''}
                  {e.category} · {state.courses.find((c) => c.id === e.courseId)?.name || 'Riêng tư'}
                </span>
                <strong className="block">{e.title}</strong>
                <span className="text-sm text-slate-600">{e.completed ? 'Đã hoàn thành' : 'Chưa hoàn thành'}</span>
              </button>
            ))}
          </div>
        </Panel>
      )}
      <Modal open={holidayForm} onClose={() => setHolidayForm(false)} title="Thêm ngày nghỉ" maxWidth="max-w-lg">
        <div className="space-y-3">
          <p className="text-xs text-[#5B6B84]">
            Khoảng nghỉ do quản trị cấu hình sẽ hiện cho mọi tài khoản. Nhập lịch nghỉ đã được đơn vị chốt.
          </p>
          <label className="block text-xs">
            Tên ngày nghỉ
            <input
              aria-label="Tên ngày nghỉ"
              value={holidayTitle}
              onChange={(e) => setHolidayTitle(e.target.value)}
              className="w-full border rounded-lg p-2 mt-1"
            />
          </label>
          <div className="grid grid-cols-2 gap-3">
            <label className="text-xs">
              Từ ngày
              <input
                aria-label="Ngày bắt đầu nghỉ"
                type="date"
                value={holidayStart}
                onChange={(e) => setHolidayStart(e.target.value)}
                className="w-full border rounded-lg p-2 mt-1"
              />
            </label>
            <label className="text-xs">
              Đến ngày
              <input
                aria-label="Ngày kết thúc nghỉ"
                type="date"
                min={holidayStart}
                value={holidayEnd}
                onChange={(e) => setHolidayEnd(e.target.value)}
                className="w-full border rounded-lg p-2 mt-1"
              />
            </label>
          </div>
          <label className="block text-xs">
            Ghi chú
            <textarea
              aria-label="Ghi chú ngày nghỉ"
              value={holidayNote}
              onChange={(e) => setHolidayNote(e.target.value)}
              rows={3}
              className="w-full border rounded-lg p-2 mt-1"
            />
          </label>
          <button
            type="button"
            disabled={
              saving || holidayTitle.trim().length < 2 || !holidayStart || !holidayEnd || holidayEnd < holidayStart
            }
            onClick={async () => {
              setSaving(true);
              const ok = await onRunMutation(
                () =>
                  apiClient.createHoliday({
                    title: holidayTitle.trim(),
                    startsOn: holidayStart,
                    endsOn: holidayEnd,
                    note: holidayNote.trim(),
                  }),
                'Đã lưu lịch ngày nghỉ.',
              );
              setSaving(false);
              if (ok) setHolidayForm(false);
            }}
            className="px-4 py-2 rounded-lg bg-[#D7193F] text-white text-sm disabled:opacity-50"
          >
            Lưu ngày nghỉ
          </button>
        </div>
      </Modal>
      <Modal
        open={Boolean(selectedHoliday)}
        onClose={() => setSelectedHoliday(null)}
        title={selectedHoliday?.title || 'Ngày nghỉ'}
        maxWidth="max-w-lg"
      >
        {selectedHoliday && (
          <div className="space-y-3 text-sm">
            <p>
              {formatVnDate(selectedHoliday.startsOn)} – {formatVnDate(selectedHoliday.endsOn)} · Cả ngày
            </p>
            <p className="whitespace-pre-wrap">{selectedHoliday.note}</p>
            {actor.role === 'admin' && !selectedHoliday.id.startsWith('official-') && (
              <button
                type="button"
                onClick={() =>
                  void onRunMutation(() => apiClient.deleteHoliday(selectedHoliday.id), 'Đã xóa lịch nghỉ.').then(
                    (ok) => {
                      if (ok) setSelectedHoliday(null);
                    },
                  )
                }
                className="border rounded-lg p-2 text-xs text-[#D7193F]"
              >
                Xóa ngày nghỉ
              </button>
            )}
          </div>
        )}
      </Modal>
      <Modal open={formOpen} onClose={()=>setFormOpen(false)}
        title={editId?'Chỉnh sửa ghi chú':personal?'Thêm ghi chú cá nhân':'Thêm lịch học / hoạt động'} maxWidth="max-w-lg">
        <div className="v4-calendar-entry-form">
          {staff&&!editId&&<label>Phạm vi<select aria-label="Phạm vi lịch" value={entryVisibility} onChange={e=>setEntryVisibility(e.target.value as 'course'|'personal')}>
            <option value="course">Công bố cho học viên trong khóa</option><option value="personal">Ghi chú riêng của tôi</option>
          </select></label>}
          {!personal&&<>
            <label>Khóa học<select aria-label="Khóa học của sự kiện" value={entryCourse} onChange={e=>setEntryCourse(e.target.value)}><option value="">Chọn khóa học</option>{enrolledCourses.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
            <label>Loại sự kiện<select aria-label="Loại sự kiện" value={entryKind} onChange={e=>setEntryKind(e.target.value as CalendarEntryRow['kind'])}><option>Lịch học</option><option>Hoạt động</option><option>Ghi chú</option></select></label>
          </>}
          <label>{personal?'Tiêu đề':'Tên sự kiện'}
            <input aria-label={personal?'Tiêu đề ghi chú':'Tên sự kiện'} required maxLength={160} value={entryTitle}
              placeholder={personal?'Ví dụ: Ôn bài vĩ mô':'Tên sự kiện'} onChange={e=>setEntryTitle(e.target.value)}/>
          </label>
          {personal?scheduled?<><label>Ngày<input aria-label="Ngày" type="date" value={date} onChange={e=>setEntryDate(e.target.value+'T'+time)}/></label>
              <label>Thời gian<input aria-label="Thời gian" type="time" value={time} onChange={e=>setEntryDate(date+'T'+e.target.value)}/></label></>:null:
            <label>Ngày giờ (Việt Nam)<input type="datetime-local" aria-label="Ngày giờ sự kiện" value={entryDate} onChange={e=>setEntryDate(e.target.value)}/></label>}
          <label>Nội dung (không bắt buộc)<textarea rows={4} maxLength={10000} aria-label={personal?'Nội dung ghi chú':'Nội dung sự kiện'}
            value={entryContent} placeholder={personal?'Nội dung ghi chú':'Nội dung sự kiện'} onChange={e=>setEntryContent(e.target.value)}/></label>
          {personal?<details className="v4-calendar-note-options">
            <summary>Tùy chọn nâng cao</summary>
            <div>
              <label>Khóa học<select aria-label="Khóa học của sự kiện" value={entryCourse} onChange={e=>setEntryCourse(e.target.value)}><option value="">Không gắn khóa</option>{enrolledCourses.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
              <label>Phân loại ghi chú<select aria-label="Phân loại ghi chú" value={category} onChange={e=>setCategory(e.target.value)}>{['Ghi chú','Lịch học','Bài tập','Lịch thi'].map(x=><option key={x}>{x}</option>)}</select></label>
              <div className="v4-calendar-note-checks">
                <label><input type="checkbox" checked={scheduled} onChange={e=>setScheduled(e.target.checked)}/> Đặt lịch cho ghi chú</label>
                <label><input type="checkbox" checked={pinned} onChange={e=>setPinned(e.target.checked)}/> Ghim</label>
                <label><input type="checkbox" checked={completed} onChange={e=>setCompleted(e.target.checked)}/> Đã hoàn thành</label>
              </div>
              {scheduled&&<>
                <label>Địa điểm hoặc liên kết (không bắt buộc)<input aria-label="Địa điểm hoặc liên kết" value={entryLocation} maxLength={500} placeholder="Nhập địa điểm hoặc URL…" onChange={e=>setEntryLocation(e.target.value)}/></label>
                <label>Nhắc khi đang mở SSI Training<select value={remind} onChange={e=>setRemind(Number(e.target.value))}><option value={0}>Không nhắc</option>{[5,15,30,60].map(n=><option key={n} value={n}>Trước {n} phút</option>)}</select></label>
              </>}
            </div>
          </details>:<label>Địa điểm hoặc liên kết (không bắt buộc)<input aria-label="Địa điểm hoặc liên kết" value={entryLocation} maxLength={500} placeholder="Nhập địa điểm hoặc URL…" onChange={e=>setEntryLocation(e.target.value)}/></label>}
          {personal&&<p className="v4-calendar-note-privacy"><ShieldCheck size={17}/> Chỉ bạn có thể xem ghi chú này.</p>}
          <div className="v4-calendar-form-footer">
            <button type="button" disabled={saving} className="v4-btn" onClick={()=>setFormOpen(false)}>Hủy</button>
            <button type="button" className="v4-btn primary" disabled={saving||entryTitle.trim().length<2||((!personal||scheduled)&&(!date||!time||!Number.isFinite(Date.parse(entryDate+':00+07:00'))))||(!personal&&!entryCourse)}
              onClick={async()=>{
                setSaving(true);
                const hasTime=!personal||scheduled;
                const ok=await onRunMutation(()=>apiClient.saveNote(editId,{
                  courseId:entryCourse||null,visibility:entryVisibility,kind:personal?'Ghi chú':entryKind,title:entryTitle.trim(),
                  content:entryContent.trim(),location:hasTime?entryLocation.trim():'',startsAt:hasTime?new Date(entryDate+':00+07:00').toISOString():null,
                  pinned,completed,category,remindMinutes:hasTime?(remind||null):null,
                }),personal?'Đã lưu ghi chú.':'Đã lưu sự kiện vào lịch.');
                setSaving(false);
                if(ok){setFormOpen(false);setSelectedCourseId(entryCourse||'all');if(hasTime)focusDay(date);}
              }}>
              <Check size={18}/> {saving?'Đang lưu…':personal?'Lưu ghi chú':'Lưu sự kiện'}
            </button>
          </div>
        </div>
      </Modal>
      <Modal
        open={!!selectedEntry}
        onClose={() => setSelectedEntry(null)}
        title={selectedEntry?.visibility === 'personal' ? 'Ghi chú cá nhân' : 'Chi tiết sự kiện'}
        maxWidth="max-w-lg"
      >
        {selectedEntry &&
          (() => {
            const e = selectedEntry,
              isNote = e.visibility === 'personal',
              vn = getVnNow(new Date(e.startsAt));
            const course = state.courses.find((c) => c.id === e.courseId);
            let href = '';
            try {
              const url = new URL(e.location);
              if (['https:', 'http:'].includes(url.protocol) && !url.username && !url.password) href = url.href;
            } catch {}
            return (
              <div className="space-y-4 text-sm break-words">
                <div className="flex gap-2 items-center flex-wrap">
                  {course && (
                    <span className="bg-indigo-50 text-indigo-800 px-3 py-1 rounded-full">{course.name}</span>
                  )}
                  {isNote && (
                    <span>
                      {e.category} · {e.completed ? 'Đã hoàn thành' : 'Chưa hoàn thành'}
                    </span>
                  )}
                  {e.pinned && <Pin size={16} />}
                </div>
                <h2 className="text-2xl font-semibold">{e.title}</h2>
                {e.scheduled !== false && (
                  <p className="flex gap-2 items-center">
                    <Clock size={16} />
                    {formatVnDate(vn.date)} · {vn.time}
                  </p>
                )}
                {e.location && (
                  <div className="flex gap-2 items-center">
                    <MapPin className="shrink-0" size={16} />
                    {href ? (
                      <a
                        className="break-all underline text-indigo-800"
                        href={href}
                        target="_blank"
                        rel="noopener noreferrer"
                      >
                        {e.location}
                      </a>
                    ) : (
                      e.location
                    )}
                  </div>
                )}
                <div className="bg-slate-50 p-4 rounded-xl whitespace-pre-wrap">
                  <strong className="block mb-2">Nội dung</strong>
                  <p>{e.content || 'Chưa có nội dung.'}</p>
                </div>
                {isNote && (
                  <p className="flex items-center gap-2 text-slate-600 text-xs">
                    <Lock size={14} />
                    Ghi chú riêng tư{e.remindMinutes ? ' · Nhắc trước ' + e.remindMinutes + ' phút' : ''}
                  </p>
                )}
                {(e.ownerId === actor.id || (!isNote && staff)) && (
                  <div className="flex justify-between flex-wrap gap-2">
                    <button
                      className="px-3 py-2 border rounded-lg text-[#B91335]"
                      onClick={async () => {
                        if (!await ask({
                          title:isNote ? 'Xóa ghi chú khỏi lịch?' : 'Xóa sự kiện khỏi lịch?',
                          message:e.visibility==='personal' ? 'Nội dung này sẽ không còn hiển thị trên lịch cá nhân của bạn.' : 'Sự kiện này sẽ bị xóa khỏi lịch của những người liên quan.',
                          context:e.title, tone:'error', confirmLabel:isNote ? 'Xóa ghi chú' : 'Xóa sự kiện'
                        })) return;
                        if (
                          await onRunMutation(
                            () => apiClient.deleteCalendarEntry(e.id),
                            isNote ? 'Đã xóa ghi chú.' : 'Đã xóa sự kiện.',
                          )
                        )
                          setSelectedEntry(null);
                      }}
                    >
                      {isNote ? 'Xóa ghi chú' : 'Xóa sự kiện'}
                    </button>
                    {isNote && (
                      <button
                        className="flex gap-2 items-center px-3 py-2 rounded-lg bg-[#D7193F] text-white"
                        onClick={() => editNote(e)}
                      >
                        <Pencil size={15} />
                        Chỉnh sửa ghi chú
                      </button>
                    )}
                  </div>
                )}
              </div>
            );
          })()}
      </Modal>
    </div>
  );
};
