import {usePhoneAlerts} from './usePhoneAlerts';
import {InboxActions,InboxFilter,inboxState} from '../common/InboxActions';
import {upcomingHolidays} from '../../utils/holidays';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Award,
  Bell,
  BookOpen,
  CalendarDays,
  ChartNoAxesCombined,
  ChevronDown,
  ChevronRight,
  ClipboardCheck,
  Clock,
  FileSpreadsheet,
  LayoutDashboard,
  CircleHelp,
  LogOut,
  PanelLeftClose,
  PanelLeftOpen,
  Search,
  Settings,
  SlidersHorizontal,
  User as UserIcon,
  Users,
  Menu,
  X,
} from 'lucide-react';
import {
  AdminNavKey,
  AppNotification,
  LearnerNavKey,
  LmsStoreState,
  UserProfile,
  WorkspaceSpace,
} from '../../types/lms';
import { SsiLogoMark } from '../common/BrandArtwork';
import { buildAdminPath, buildLearnerPath } from '../../utils/router';

interface AppShellProps {
  state: LmsStoreState;
  actor: UserProfile;
  space: WorkspaceSpace;
  learnerNav: LearnerNavKey;
  adminNav: AdminNavKey;
  breadcrumbs: string[];
  onSelectLearnerNav: (nav: LearnerNavKey) => void;
  onSelectAdminNav: (nav: AdminNavKey) => void;
  onSelectBreadcrumb: (index: number) => void;
  onOpenCourse: (courseId: string) => void;
  onMarkNotificationRead: (notiId: string) => void;
  onMarkAllRead: () => void;
  onRunInboxMutation: (fn:()=>Promise<unknown>,message?:string)=>Promise<boolean>;
  onOpenProfile: () => void;
  onLogout: () => void;
  children: React.ReactNode;
}

const LEARNER_GROUPS: Record<number,string> = {0:'Theo dõi',2:'Học tập & thực tập',6:'Trợ giúp'};
const ADMIN_GROUPS: Partial<Record<AdminNavKey,string>> = {
  performance:'Điều hành', courses:'Vận hành đào tạo', program:'Quản trị hệ thống',
};

const LEARNER_MENU: Array<{
  key: LearnerNavKey;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  {key:'performance',label:'Dashboard hiệu suất',icon:ChartNoAxesCombined},
  { key: 'overview', label: 'Tổng quan', icon: LayoutDashboard },
  { key: 'courses', label: 'Khóa học & thực tập', icon: BookOpen },
  { key: 'attendance', label: 'Chấm công', icon: Clock },
  { key: 'calendar', label: 'Lịch học', icon: CalendarDays },
  { key: 'results', label: 'Kết quả học tập', icon: Award },
  { key: 'support', label: 'Hỗ trợ', icon: CircleHelp },
];

const ADMIN_MENU: Array<{
  key: AdminNavKey;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  {key:'performance',label:'Dashboard hiệu suất',icon:ChartNoAxesCombined},
  { key: 'dashboard', label: 'Tổng quan quản trị', icon: LayoutDashboard },
  { key: 'courses', label: 'Khóa học & đợt', icon: BookOpen },
  { key: 'people', label: 'Nhân sự & ghi danh', icon: Users },
  { key: 'calendar', label: 'Lịch học & hoạt động', icon: CalendarDays },
  { key: 'attendance', label: 'Bảng công & xác nhận', icon: Clock },
  { key: 'approvals', label: 'Nhật ký/KPI chờ duyệt', icon: ClipboardCheck },
  { key: 'program', label: 'Chương trình', icon: SlidersHorizontal },
  { key: 'reports', label: 'Báo cáo', icon: FileSpreadsheet },
  { key: 'settings', label: 'Cấu hình & Audit', icon: Settings },
];

export const AppShell: React.FC<AppShellProps> = ({
  state,
  actor,
  space,
  learnerNav,
  adminNav,
  breadcrumbs,
  onSelectLearnerNav,
  onSelectAdminNav,
  onSelectBreadcrumb,
  onOpenCourse,
  onMarkNotificationRead,
  onMarkAllRead,
  onRunInboxMutation,
  onOpenProfile,
  onLogout,
  children,
}) => {
  const [sidebarCollapsed,setSidebarCollapsed]=useState(()=>localStorage.getItem('ssi-sidebar-collapsed')==='true');
  const [mobileMenuOpen,setMobileMenuOpen]=useState(false);
  const [mobileSearchOpen,setMobileSearchOpen]=useState(false);
  const isCollapsed=sidebarCollapsed&&!mobileMenuOpen;
  useEffect(()=>{setMobileMenuOpen(false);setMobileSearchOpen(false);},[learnerNav,adminNav]);
  useEffect(()=>{
    if(!mobileMenuOpen)return;const previous=document.activeElement as HTMLElement|null,oldOverflow=document.body.style.overflow;
    const drawer=document.getElementById('ssi-primary-sidebar');const items=()=>Array.from(drawer?.querySelectorAll<HTMLElement>('button,a[href]')||[]).filter(e=>e.getClientRects().length);
    document.body.style.overflow='hidden';items()[0]?.focus();
    const close=(e:KeyboardEvent)=>{if(e.key==='Escape')setMobileMenuOpen(false);if(e.key==='Tab'){const links=items();if(e.shiftKey&&document.activeElement===links[0]){e.preventDefault();links.at(-1)?.focus();}else if(!e.shiftKey&&document.activeElement===links.at(-1)){e.preventDefault();links[0]?.focus();}}};
    const wide=window.matchMedia('(min-width:1024px)'),resize=()=>{if(wide.matches)setMobileMenuOpen(false);};wide.addEventListener('change',resize);document.addEventListener('keydown',close);
    return()=>{wide.removeEventListener('change',resize);document.removeEventListener('keydown',close);document.body.style.overflow=oldOverflow;if(previous?.isConnected)previous.focus();};
  },[mobileMenuOpen]);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchFocused, setSearchFocused] = useState(false);
  const [bellOpen, setBellOpen] = useState(false);
  const [avatarOpen, setAvatarOpen] = useState(false);

  const bellRef = useRef<HTMLDivElement>(null);
  const avatarRef = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLDivElement>(null);
  const contentRef=useRef<HTMLElement>(null);
  useEffect(()=>{
    const openSearch=(event:KeyboardEvent)=>{
      if (!(event.ctrlKey||event.metaKey)||event.key.toLowerCase()!=='k'||document.querySelector('.ssi-exam-room'))return;
      event.preventDefault();
      setMobileSearchOpen(true);
      window.requestAnimationFrame(()=>searchRef.current?.querySelector('input')?.focus());
    };
    window.addEventListener('keydown',openSearch);
    return()=>window.removeEventListener('keydown',openSearch);
  },[]);
  useEffect(()=>{
    const root=contentRef.current;if(!root)return;
    const labelRegions=()=>root.querySelectorAll<HTMLElement>('.overflow-x-auto').forEach(el=>{if(!el.hasAttribute('tabindex'))el.tabIndex=0;if(!el.hasAttribute('role'))el.setAttribute('role','region');if(!el.hasAttribute('aria-label'))el.setAttribute('aria-label','Bảng dữ liệu cuộn ngang');});
    labelRegions();const observer=new MutationObserver(labelRegions);observer.observe(root,{subtree:true,childList:true});return()=>observer.disconnect();
  },[]);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      const target = e.target as Node;
      if (bellRef.current && !bellRef.current.contains(target)) setBellOpen(false);
      if (avatarRef.current && !avatarRef.current.contains(target)) setAvatarOpen(false);
      if (searchRef.current && !searchRef.current.contains(target)) setSearchFocused(false);
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const visibleAdminMenu = useMemo(() => {
    if (actor.role === 'manager') {
      return ADMIN_MENU.filter((m) => m.key === 'dashboard' || m.key === 'reports');
    }
    if (actor.role === 'mentor') {
      return ADMIN_MENU.filter((m) => m.key !== 'program' && m.key !== 'settings');
    }
    return ADMIN_MENU;
  }, [actor.role]);

  const [inboxFilter,setInboxFilter]=useState<import("../../types/lms").InboxState>("active");
  const openPhoneInbox=React.useCallback(()=>{
    setMobileMenuOpen(false);
    setMobileSearchOpen(false);
    setAvatarOpen(false);
    setInboxFilter('active');
    setBellOpen(true);
  },[]);
  const phone=usePhoneAlerts(actor,state,openPhoneInbox);
  const reminders=upcomingHolidays(state.serverVnNow.date);
  const spaceNotifications = useMemo(
    () => state.notifications.filter((n) => n.targetSpace === space && inboxState(state,"notification",n.id)===inboxFilter),
    [state.notifications, space, state.inboxStates,inboxFilter]
  );
  const unreadCount = useMemo(
    () => state.notifications.filter((n) => n.targetSpace===space && !n.read && inboxState(state,"notification",n.id)==="active").length,
    [spaceNotifications,state.inboxStates,space,state.notifications]
  );

  const searchResults = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return [];
    const items: Array<{ id: string; category: string; label: string; sub: string; action: () => void }> = [];

    for (const c of state.courses) {
      if (space === 'learner' && !c.enrolledUserIds.includes(actor.id)) continue;
      if (c.name.toLowerCase().includes(q) || c.code.toLowerCase().includes(q)) {
        items.push({
          id: `sr-c-${c.id}`,
          category: 'Khóa học',
          label: c.name,
          sub: `${c.code} · ${c.cohortName}`,
          action: () => {
            if (space === 'learner') {
              onOpenCourse(c.id);
            } else if (actor.role !== 'manager') {
              onSelectAdminNav('courses');
            }
          },
        });
      }
    }

    if (space === 'admin' && actor.role !== 'manager') {
      for (const u of state.users) {
        if (u.role !== 'learner') continue;
        if (actor.role === 'mentor' && !(actor.assignedCohortIds || []).includes(u.cohortId)) {
          continue;
        }
        if (
          u.name.toLowerCase().includes(q) ||
          u.code.toLowerCase().includes(q) ||
          u.email.toLowerCase().includes(q)
        ) {
          items.push({
            id: `sr-u-${u.id}`,
            category: 'Nhân sự',
            label: u.name,
            sub: `${u.code} · ${u.cohortName}`,
            action: () => onSelectAdminNav('people'),
          });
        }
      }
    }

    return items.slice(0, 6);
  }, [searchQuery, state.courses, state.users, space, actor, onOpenCourse, onSelectAdminNav]);

  const handleNotificationClick = (noti: AppNotification) => {
    onMarkNotificationRead(noti.id);
    setBellOpen(false);
    if (noti.linkTo) {
      if (noti.linkTo.space === 'learner') {
        if (noti.linkTo.courseId) {
          onOpenCourse(noti.linkTo.courseId);
        } else {
          onSelectLearnerNav(noti.linkTo.nav as LearnerNavKey);
        }
      } else {
        onSelectAdminNav(noti.linkTo.nav as AdminNavKey);
      }
      return;
    }
    if (noti.linkPath && typeof window !== 'undefined') {
      window.history.pushState({}, '', noti.linkPath);
      window.dispatchEvent(new PopStateEvent('popstate'));
    }
  };

  const initials = actor.name
    .split(' ')
    .slice(-2)
    .map((p) => p[0])
    .join('')
    .toUpperCase();

  return (
    <div className="ssi-shell ssi-v4 min-h-screen flex bg-[#F5F6FA] text-[#24334B]">
      {mobileMenuOpen&&<button type="button" className="ssi-menu-backdrop" onClick={()=>setMobileMenuOpen(false)} aria-label="Đóng menu điều hướng"/>}
      {/* Fixed desktop sidebar */}
      <aside id="ssi-primary-sidebar" role={mobileMenuOpen?'dialog':undefined} aria-modal={mobileMenuOpen?true:undefined} aria-label={mobileMenuOpen?'Menu điều hướng':undefined} className={`ssi-sidebar ${mobileMenuOpen?'is-open':''} ${isCollapsed?'w-[76px]':'w-[248px]'} transition-[width] duration-200 shrink-0 bg-white border-r border-[#E4E8F0] flex flex-col sticky top-0 h-screen`}>
        {mobileMenuOpen&&<button type="button" className="ssi-mobile-close p-3" aria-label="Đóng menu" onClick={()=>setMobileMenuOpen(false)}><X className="w-5 h-5"/></button>}
        <div className={`ssi-v4-brand ${isCollapsed?'px-4':'px-5'} flex items-center gap-3`}>
          <SsiLogoMark className="w-11 h-11 shrink-0" />
          <div className={`min-w-0 ${isCollapsed?'hidden':''}`}>
            <div className="text-[17px] font-bold tracking-tight text-[#24334B] whitespace-nowrap">
              SSI Training
            </div>
            <div className="text-[11px] text-[#5B6B84] whitespace-nowrap truncate">
              {space === 'learner' ? 'Cổng người học' : 'Cổng quản trị đào tạo'}
            </div>
          </div>
        </div>

        <nav className="flex-1 px-3 py-4 space-y-1 overflow-y-auto" aria-label="Điều hướng chính">
          {space === 'learner'
            ? LEARNER_MENU.map((item, index) => {
                const group = LEARNER_GROUPS[index];
                const Icon = item.icon;
                const active = learnerNav === item.key;
                return (
                  <React.Fragment key={item.key}>
                    {group && !isCollapsed && <p className="ssi-nav-group">{group}</p>}
                    <a
                    key={item.key}
                    href={buildLearnerPath(item.key)}
                    role="button"
                    aria-label={item.label}
                    aria-current={active ? 'page' : undefined}
                    title={isCollapsed?item.label:undefined}
                    onClick={(event) => {
                      if (event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
                      event.preventDefault();
                      onSelectLearnerNav(item.key);
                    }}
                    className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-[14px] font-medium transition-colors whitespace-nowrap ${
                      active
                        ? 'bg-[#FDF2F4] text-[#D7193F] font-semibold'
                        : 'text-[#5B6B84] hover:text-[#24334B] hover:bg-[#F5F6FA]'
                    }`}
                  >
                    <Icon className={`w-[18px] h-[18px] shrink-0 ${active ? 'text-[#D7193F]' : ''}`} />
                    <span className={`truncate ${isCollapsed?'hidden':''}`}>{item.label}</span>
                  </a></React.Fragment>
                );
              })
            : visibleAdminMenu.map((item) => {
                const group = ADMIN_GROUPS[item.key];
                const Icon = item.icon;
                const active = adminNav === item.key;
                let badgeCount = 0;
                if (item.key === 'attendance') {
                  badgeCount = state.attendance.filter(
                    (a) =>
                      !a.archived &&
                      (a.checkInStatus === 'Chờ duyệt' || a.checkOutStatus === 'Chờ duyệt')
                  ).length + (state.workSchedules||[]).filter(r=>r.status==='pending').length;
                } else if (item.key === 'approvals') {
                  badgeCount = state.approvals.filter(
                    (a) => inboxState(state,a.sourceKind,a.id)==="active" && (a.status === "Chờ duyệt" || a.status === "Đã gửi")
                  ).length;
                }

                return (
                  <React.Fragment key={item.key}>
                    {group && !isCollapsed && <p className="ssi-nav-group">{group}</p>}
                    <a
                    key={item.key}
                    href={buildAdminPath(item.key)}
                    role="button"
                    aria-label={item.label}
                    aria-current={active ? 'page' : undefined}
                    title={isCollapsed?item.label:undefined}
                    onClick={(event) => {
                      if (event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
                      event.preventDefault();
                      onSelectAdminNav(item.key);
                    }}
                    className={`w-full flex items-center justify-between gap-2 px-3 py-2.5 rounded-xl text-[14px] font-medium transition-colors whitespace-nowrap ${
                      active
                        ? 'bg-[#FDF2F4] text-[#D7193F] font-semibold'
                        : 'text-[#5B6B84] hover:text-[#24334B] hover:bg-[#F5F6FA]'
                    }`}
                  >
                    <span className="flex items-center gap-3 min-w-0">
                      <Icon
                        className={`w-[18px] h-[18px] shrink-0 ${active ? 'text-[#D7193F]' : ''}`}
                      />
                      <span className={`truncate ${isCollapsed?'hidden':''}`}>{item.label}</span>
                    </span>
                    {badgeCount > 0 && !isCollapsed && (
                      <span className="font-mono-num text-[11px] font-semibold px-1.5 py-0.5 rounded bg-[#24334B]/10 text-[#24334B]">
                        {badgeCount}
                      </span>
                    )}
                  </a></React.Fragment>
                );
              })}
        </nav>

        <div className="p-3 border-t border-[#E4E8F0]">
          <button type="button" aria-label={isCollapsed?'Mở rộng thanh bên':'Thu gọn thanh bên'} aria-expanded={!isCollapsed} onClick={()=>mobileMenuOpen?setMobileMenuOpen(false):setSidebarCollapsed(value=>{localStorage.setItem('ssi-sidebar-collapsed',String(!value));return !value;})} className="w-full flex items-center justify-center gap-2 rounded-xl border p-2 text-xs text-[#5B6B84] hover:text-[#D7193F]">
            {isCollapsed?<PanelLeftOpen className="w-5 h-5"/>:<><PanelLeftClose className="w-5 h-5"/>Thu gọn thanh bên</>}
          </button>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="ssi-topbar h-16 bg-white border-b border-[#E4E8F0] px-7 flex items-center justify-between gap-6 sticky top-0 z-30">
          <button type="button" className="ssi-mobile-toggle p-2 rounded-xl border" aria-label="Mở menu điều hướng" aria-expanded={mobileMenuOpen} aria-controls="ssi-primary-sidebar" onClick={()=>setMobileMenuOpen(true)}><Menu className="w-5 h-5"/></button>
          <span className="ssi-mobile-title font-semibold text-sm">SSI Training</span>
          <nav aria-label="Breadcrumb" className="ssi-breadcrumb flex items-center gap-2 text-sm min-w-0">
            {breadcrumbs.map((crumb, idx) => {
              const isLast = idx === breadcrumbs.length - 1;
              const canNavigate = !isLast && !actor.mustChangePassword;
              return (
                <React.Fragment key={`${crumb}-${idx}`}>
                  {idx > 0 && <ChevronRight className="w-4 h-4 text-[#9AA6B8] shrink-0" />}
                  {canNavigate ? (
                    <button
                      type="button"
                      onClick={() => onSelectBreadcrumb(idx)}
                      className="truncate text-left text-[#5B6B84] hover:text-[#D7193F] hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#D7193F] rounded-sm"
                      title={`Quay về ${crumb}`}
                    >
                      {crumb}
                    </button>
                  ) : (
                    <span className={`truncate ${isLast ? 'font-semibold text-[#24334B]' : 'text-[#5B6B84]'}`} aria-current={isLast ? 'page' : undefined}>
                      {crumb}
                    </span>
                  )}
                </React.Fragment>
              );
            })}
          </nav>

          <div className="flex items-center gap-3 shrink-0">
            <button type="button" className="ssi-mobile-toggle p-2 rounded-xl border" aria-label="Tìm kiếm trên điện thoại" aria-expanded={mobileSearchOpen} onClick={()=>setMobileSearchOpen(v=>!v)}><Search className="w-5 h-5"/></button>
            <div ref={searchRef} className={`ssi-search ${mobileSearchOpen?'is-open':''} relative w-72`}>
              <Search className="w-4 h-4 text-[#56657A] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="search"
                value={searchQuery}
                onFocus={() => setSearchFocused(true)}
                onChange={(e) => {
                  setSearchQuery(e.target.value);
                  setSearchFocused(true);
                }}
                aria-label={
                  space === 'learner' ? 'Tìm khóa học, mã môn' : 'Tìm khóa học, nhân sự, mã'
                }
                placeholder="Tìm kiếm"
                className="w-full pl-9 pr-3 py-1.5 rounded-xl border border-[#E4E8F0] bg-[#F5F6FA] focus:bg-white text-sm text-[#24334B] placeholder:text-[#56657A] transition-colors"
              />
              <kbd className="ssi-v4-search-shortcut" aria-hidden="true">Ctrl K</kbd>
              {searchFocused && searchQuery.trim().length > 0 && (
                <div className="absolute left-0 right-0 mt-1.5 bg-white border border-[#E4E8F0] rounded-xl shadow-lg py-1.5 z-40">
                  {searchResults.length === 0 ? (
                    <div className="px-3.5 py-2.5 text-xs text-[#5B6B84]">
                      Không tìm thấy kết quả phù hợp &quot;{searchQuery}&quot;.
                    </div>
                  ) : (
                    searchResults.map((res) => (
                      <button
                        key={res.id}
                        type="button"
                        onClick={() => {
                          res.action();
                          setSearchFocused(false);
                          setSearchQuery('');
                        }}
                        className="w-full px-3.5 py-2 text-left hover:bg-[#F5F6FA] flex flex-col gap-0.5"
                      >
                        <span className="text-[11px] font-medium text-[#D7193F]">{res.category}</span>
                        <span className="text-xs font-semibold text-[#24334B] truncate">
                          {res.label}
                        </span>
                        <span className="text-[11px] text-[#5B6B84] truncate">{res.sub}</span>
                      </button>
                    ))
                  )}
                </div>
              )}
            </div>

            <div ref={bellRef} className="relative">
              <button
                type="button"
                onClick={() => {
                  setBellOpen((o) => !o);
                  setAvatarOpen(false);
                }}
                className="relative p-2 rounded-xl border border-[#E4E8F0] bg-white text-[#24334B] hover:bg-[#F5F6FA] transition-colors"
                aria-label="Thông báo"
              >
                <Bell className="w-[18px] h-[18px]" />
                {unreadCount + reminders.length > 0 && (
                  <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-[#D7193F] text-white text-[10px] font-mono-num font-semibold flex items-center justify-center">
                    {unreadCount + reminders.length}
                  </span>
                )}
              </button>

              {bellOpen && (
                <div style={phone.settings?{maxHeight:"calc(100dvh - 90px)",overflowY:"auto"}:undefined} className="ssi-popover absolute right-0 mt-2 w-96 bg-white border border-[#E4E8F0] rounded-2xl shadow-xl overflow-hidden z-40">
                  <div className="px-4 py-3 border-b border-[#E4E8F0] flex items-center justify-between">
                    <span className="text-sm font-semibold text-[#24334B]">
                      Thông báo
                    </span>
                    {unreadCount > 0 && (
                      <button
                        type="button"
                        onClick={onMarkAllRead}
                        className="text-xs font-medium text-[#D7193F] hover:underline"
                      >
                        Đánh dấu đã đọc hết
                      </button>
                    )}
                  </div>
                  {phone.settings}
                  <div className="px-4 py-2"><InboxFilter value={inboxFilter} onChange={setInboxFilter}/></div>
                  <div className="max-h-80 overflow-y-auto divide-y divide-[#EEF1F6]">
                    {reminders.map(h=><div key={h.id} className="px-4 py-3 bg-rose-50 text-xs"><strong>Sắp đến {h.title}</strong><p>Từ {h.startsOn.split('-').reverse().join('/')} · Xem lịch nghỉ của đơn vị.</p></div>)}
                    {spaceNotifications.length === 0 && reminders.length===0 ? (
                      <div className="p-6 text-center text-xs text-[#5B6B84]">
                        Chưa có thông báo nào trong không gian này.
                      </div>
                    ) : (
                      spaceNotifications.map((noti) => (
                        <div key={noti.id}><button
                          type="button"
                          onClick={() => handleNotificationClick(noti)}
                          className={`w-full text-left px-4 py-3 hover:bg-[#F5F6FA] transition-colors ${
                            noti.read ? 'bg-white' : 'bg-[#FDF2F4]/45'
                          }`}
                        >
                          <div className="flex items-start justify-between gap-2">
                            <span className="text-xs font-semibold text-[#24334B]">
                              {noti.title}
                            </span>
                            {!noti.read && (
                              <span className="text-[10px] font-semibold text-[#D7193F] shrink-0">
                                Mới
                              </span>
                            )}
                          </div>
                          <p className="text-xs text-[#5B6B84] mt-0.5 leading-snug">{noti.detail.replace(/\s*\(giờ (Việt Nam|VN)\)/gi,'')}</p>
                          <div className="text-[11px] font-mono-num text-[#56657A] mt-1">
                            {noti.createdAt}
                          </div>
                        </button><div className="px-4 pb-3"><InboxActions kind="notification" id={noti.id} value={inboxFilter} run={onRunInboxMutation}/></div></div>
                      ))
                    )}
                  </div>
                </div>
              )}
            </div>

            <div ref={avatarRef} className="relative">
              <button
                type="button"
                onClick={() => {
                  setAvatarOpen((o) => !o);
                  setBellOpen(false);
                }}
                aria-label="Tài khoản"
                aria-expanded={avatarOpen}
                className="ssi-v4-account flex items-center gap-2.5 pl-1.5 pr-2.5 py-1 rounded-xl border border-[#E4E8F0] bg-white hover:bg-[#F5F6FA] transition-colors"
              >
                <div className="w-8 h-8 rounded-lg bg-[#24334B] text-white text-xs font-semibold flex items-center justify-center">
                  {initials}
                </div>
                <div className="text-left hidden xl:block">
                  <div className="text-xs font-semibold text-[#24334B] leading-tight whitespace-nowrap">
                    {actor.name}
                  </div>
                  <div className="text-[11px] text-[#5B6B84] leading-tight whitespace-nowrap">
                    {actor.roleLabel}
                  </div>
                </div>
                <ChevronDown className="w-4 h-4 text-[#5B6B84]" />
              </button>

              {avatarOpen && (
                <div className="ssi-popover absolute right-0 mt-2 w-72 bg-white border border-[#E4E8F0] rounded-2xl shadow-xl py-2 z-40">
                  <div className="px-4 py-2.5 border-b border-[#E4E8F0]">
                    <div className="text-sm font-semibold text-[#24334B]">{actor.name}</div>
                    <div className="text-xs text-[#5B6B84]">{actor.roleLabel}</div>
                    <div className="text-[11px] font-mono-num text-[#56657A] mt-0.5">
                      {actor.email}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setAvatarOpen(false);
                      onOpenProfile();
                    }}
                    className="w-full px-4 py-2.5 text-left text-sm text-[#24334B] hover:bg-[#F5F6FA] flex items-center gap-2.5"
                  >
                    <UserIcon className="w-4 h-4 text-[#5B6B84]" />
                    Hồ sơ cá nhân &amp; Đổi mật khẩu
                  </button>
                  <div className="my-1 border-t border-[#E4E8F0]" />
                  <button
                    type="button"
                    onClick={() => {
                      setAvatarOpen(false);
                      onLogout();
                    }}
                    className="w-full px-4 py-2.5 text-left text-sm text-[#D7193F] hover:bg-[#FDF2F4] flex items-center gap-2.5 font-medium"
                  >
                    <LogOut className="w-4 h-4" />
                    Đăng xuất
                  </button>
                </div>
              )}
            </div>
          </div>
        </header>

        <main ref={contentRef} className="ssi-main flex-1 px-7 py-6 max-w-[1660px] w-full mx-auto">{phone.prompt}{children}</main>
      </div>
    </div>
  );
};
