import { resolveNotices } from './utils/activity';
import type { AppNotification } from './types/lms';
import type { SearchTarget } from './components/layout/SystemSearch';
import {InstallBanner, UpdatePrompt} from './components/common/PwaControls';
import React, { useCallback, useEffect, useMemo, useRef, useState, lazy, Suspense } from 'react';
import { AlertCircle, LoaderCircle, RefreshCw } from 'lucide-react';
import type {
  AdminNavKey,
  BackendHealthStatus,
  CourseTabKey,
  LearnerNavKey,
  LmsStoreState,
  UserProfile,
  WorkspaceSpace,
} from './types/lms';
import { ApiError, apiClient } from './services/apiClient';
import {clearDirtyForm,hasDirtyForm} from './services/activity';
import {isNative,nativeIsForeground} from './services/native';
import { mapWorkspacePayload } from './services/workspaceMapper';
import {
  buildAdminPath,
  buildLearnerPath,
  navigateToUrl,
  parsePathname,
} from './utils/router';
import { SsiLogoMark } from './components/common/BrandArtwork';
import { Panel, SkeletonRows, ToastBanner } from './components/common/UiPrimitives';
import { LoginPage } from './components/auth/LoginPage';
import { ProfileSettingsView } from './components/common/ProfileSettingsView';
import { AppShell } from './components/layout/AppShell';
import { LearnerOverview } from './components/learner/LearnerOverview';
import { LearnerCourses } from './components/learner/LearnerCourses';
const loadCourseDetail=()=>import('./components/learner/CourseDetail').then(m=>({default:m.CourseDetail}));
const CourseDetail = lazy(loadCourseDetail);
const AdminCourseDetail = lazy(() => import('./components/admin/AdminCourseDetail').then(m => ({ default: m.AdminCourseDetail })));
import { LearnerAttendance } from './components/learner/LearnerAttendance';
import { LearnerCalendar } from './components/learner/LearnerCalendar';
const LearnerResults = lazy(() => import('./components/learner/LearnerResults').then(m => ({default:m.LearnerResults})));
import { LearnerSupport } from './components/learner/LearnerSupport';
const loadAdminDashboard=()=>import('./components/admin/AdminDashboard').then(m=>({default:m.AdminDashboard}));
const loadAdminCourses=()=>import('./components/admin/AdminCourses').then(m=>({default:m.AdminCourses}));
const AdminDashboard = lazy(loadAdminDashboard);
const AdminCourses = lazy(loadAdminCourses);
const AdminPeople = lazy(() => import('./components/admin/AdminPeople').then(m => ({default:m.AdminPeople})));
const AdminAttendance = lazy(() => import('./components/admin/AdminAttendance').then(m => ({default:m.AdminAttendance})));
const AdminApprovals = lazy(() => import('./components/admin/AdminApprovals').then(m => ({default:m.AdminApprovals})));
const AdminProgram = lazy(() => import('./components/admin/AdminProgram').then(m => ({default:m.AdminProgram})));
const AdminReports = lazy(() => import('./components/admin/AdminReports').then(m => ({default:m.AdminReports})));
const PerformanceDashboard=lazy(()=>import('./components/performance/PerformanceDashboard').then(m=>({default:m.PerformanceDashboard})));
const AdminSettings = lazy(() => import('./components/admin/AdminSettings').then(m => ({default:m.AdminSettings})));

const LEARNER_BREADCRUMB_MAP: Record<LearnerNavKey, string> = {
  performance:'Dashboard hiệu suất',
  overview: 'Tổng quan',
  courses: 'Khóa học & thực tập',
  attendance: 'Chấm công',
  calendar: 'Lịch học',
  results: 'Kết quả học tập',
  support: 'Hỗ trợ',
  profile: 'Hồ sơ & Mật khẩu',
};

const ADMIN_BREADCRUMB_MAP: Record<AdminNavKey, string> = {
  performance:'Dashboard hiệu suất',
  dashboard: 'Tổng quan quản trị',
  courses: 'Khóa học & đợt',
  people: 'Nhân sự & ghi danh',
  calendar: 'Lịch học & hoạt động',
  attendance: 'Bảng công & xác nhận',
  approvals: 'Nhật ký/KPI chờ duyệt',
  program: 'Chương trình',
  reports: 'Báo cáo',
  settings: 'Cấu hình & Audit',
  profile: 'Hồ sơ & Mật khẩu',
};

function sanitizeAdminNavForRole(nav: AdminNavKey, role: UserProfile['role']): AdminNavKey {
  if (role === 'manager') {
    if (nav === 'dashboard' || nav === 'reports' || nav === 'profile') return nav;
    return 'dashboard';
  }
  if (role === 'mentor') {
    if (nav === 'program' || nav === 'settings') return 'dashboard';
    return nav;
  }
  return nav;
}

export default function App() {
  const endingSession=useRef(false);
  const [loggingOut,setLoggingOut]=useState(false);
  const workspaceRefreshedAt=useRef(0);
  const workspaceSyncToken=useRef('');
  const workspaceRevision=useRef(0);
  const mutationRefreshIssued=useRef(0);
  const mutationRefreshApplied=useRef(0);
  const refreshActor=useRef<string|null>(null);
  const toastTimer=useRef<number|undefined>(undefined);
  const [sessionNotice,setSessionNotice]=useState(false);
  const [health, setHealth] = useState<BackendHealthStatus | null>(null);
  const [actor, setActor] = useState<UserProfile | null>(null);
  const currentActorId=useRef<string|null>(null);
  currentActorId.current=actor?.id||null;
  const [workspace, setState] = useState<LmsStoreState | null>(null);
  const state = useMemo(() => workspace && actor
    ? { ...workspace, notifications: resolveNotices(workspace, actor) }
    : workspace, [workspace, actor]);
  const [bootLoading, setBootLoading] = useState(true);
  const [bootError, setBootError] = useState<string | null>(null);

  const [learnerNav, setLearnerNav] = useState<LearnerNavKey>('overview');
  const [adminNav, setAdminNav] = useState<AdminNavKey>('dashboard');
  const [searchTarget, setSearchTarget] = useState<SearchTarget>();
  const [searchVersion, setSearchVersion] = useState(0);
  const [activeCourseId, setActiveCourseId] = useState<string | null>(null);
  const [activeCourseTab, setActiveCourseTab] = useState<CourseTabKey>('overview');
  const [activeCourseItemId, setActiveCourseItemId] = useState<string | undefined>(undefined);

  const [toast, setToast] = useState<{
    type: 'success' | 'error' | 'info';
    message: string;
    position?:'left'|'right';
  } | null>(null);

  const showToast = useCallback(
    (type: 'success' | 'error' | 'info', message: string,position:'left'|'right'='right') => {
      setToast({ type, message,position });
      window.clearTimeout(toastTimer.current);
      toastTimer.current=window.setTimeout(() => {
        setToast(null);
      }, 5000);
    },
    []
  );

  const endSession=useCallback(async()=>{
    if(endingSession.current)return;
    endingSession.current=true;setSessionNotice(true);
    showToast('error','Phiên đăng nhập kết thúc, hãy đăng nhập lại!','left');
    await new Promise(resolve=>window.setTimeout(resolve,5000));
    setActor(null);setState(null);setActiveCourseId(null);setSessionNotice(false);window.history.replaceState(null,'','/login');
    endingSession.current=false;
  },[showToast]);
  const onPasswordChanged=useCallback(async()=>{
    endingSession.current=true;setSessionNotice(true);
    showToast('success','Mật khẩu đã được thay đổi thành công!','left');
    await new Promise(resolve=>window.setTimeout(resolve,5000));
    endingSession.current=false;
    await endSession();
  },[showToast,endSession]);

  const syncRouteFromLocation = useCallback((currentActor: UserProfile | null) => {
    if (typeof window === 'undefined' || !currentActor) return;
    const parsed = parsePathname(window.location.pathname, currentActor.role);

    if (currentActor.mustChangePassword) {
      setLearnerNav('profile');
      setAdminNav('profile');
      setActiveCourseId(null);
      if (window.location.pathname !== '/doi-mat-khau') {
        navigateToUrl('/doi-mat-khau', true);
      }
      return;
    }

    if (currentActor.role === 'learner') {
      if (parsed.space !== 'learner') {
        const defaultPath = buildLearnerPath('overview');
        setLearnerNav('overview');
        setActiveCourseId(null);
        navigateToUrl(defaultPath, true);
        return;
      }
      setLearnerNav(parsed.learnerNav);
      setActiveCourseId(parsed.learnerNav === 'courses' ? parsed.courseId : null);
      if (window.location.pathname === '/' || window.location.pathname === '/login') {
        navigateToUrl(buildLearnerPath('overview'), true);
      }
      return;
    }

    // Admin / Mentor / Manager
    if (parsed.space === 'learner' && parsed.courseId && currentActor.role !== 'manager') {
      setAdminNav('courses');
      setActiveCourseId(parsed.courseId);
      return;
    }

    if (parsed.space !== 'admin') {
      const defaultPath = buildAdminPath('dashboard');
      setAdminNav('dashboard');
      setActiveCourseId(null);
      navigateToUrl(defaultPath, true);
      return;
    }

    const safeNav = sanitizeAdminNavForRole(parsed.adminNav, currentActor.role);
    setAdminNav(safeNav);
    setActiveCourseId(safeNav==='courses'?parsed.courseId:null);
    if (safeNav !== parsed.adminNav || window.location.pathname === '/' || window.location.pathname === '/login') {
      navigateToUrl(buildAdminPath(safeNav), true);
    }
  }, []);

  const loadWorkspace = useCallback(async () => {
    setBootError(null);
    try {
      if(!isNative()&&(window.location.pathname==='/'||window.location.pathname==='/login')&&!document.cookie.split(';').some(c=>c.trim().startsWith('ssi_csrf='))){
        setHealth(await apiClient.getHealth());setActor(null);setState(null);return;
      }
      const raw = await apiClient.getWorkspace();
      workspaceSyncToken.current=String(raw.syncToken||'');
      setHealth((raw.backendStatus as BackendHealthStatus) || await apiClient.getHealth());
      workspaceRefreshedAt.current=Date.now();
      const mapped = mapWorkspacePayload(raw);
      setActor(mapped.actor);
      setState(mapped.state);
      syncRouteFromLocation(mapped.actor);
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        setHealth(await apiClient.getHealth().catch(()=>null));
        setActor(null);
        setState(null);
        if (typeof window !== 'undefined' && window.location.pathname !== '/login') {
          window.history.replaceState(null,'','/login');
        }
        return;
      }
      setBootError(
        err instanceof ApiError
          ? err.message
          : 'Không thể kết nối máy chủ SSI Training. Vui lòng thử lại.'
      );
    } finally {
      setBootLoading(false);
    }
  }, [syncRouteFromLocation]);

  useEffect(() => {
    const path=window.location.pathname;
    if(/\/khoa-hoc\/[^/]+/.test(path))void loadCourseDetail();
    else if(path.startsWith('/quan-tri/khoa-hoc'))void loadAdminCourses();
    else if(path==='/quan-tri')void loadAdminDashboard();
    void loadWorkspace();
  }, [loadWorkspace]);

  // Refresh notifications and cross-account changes on navigation and every 15s.
  // Preserve open forms; the server still checks revisions before every write.
  useEffect(() => {
    if (!actor?.id){refreshActor.current=null;return;}
    const justLoadedSession=refreshActor.current!==actor.id;
    refreshActor.current=actor.id;
    let stopped=false, busy=false,failures=0;
    const refresh = async (navigation=false) => {
      if (busy || endingSession.current || !navigator.onLine || !nativeIsForeground() || document.visibilityState !== 'visible' || document.querySelector('[role="dialog"]')) return;
      busy=true;const revision=workspaceRevision.current;
      try {
        if(!navigation&&Date.now()-workspaceRefreshedAt.current<10000){await apiClient.getMe();return;}
        if(workspaceSyncToken.current){const updates=await apiClient.getWorkspaceUpdates(workspaceSyncToken.current);failures=0;if(!updates.changed){if(!stopped)setState(s=>s?{...s,serverVnNow:updates.serverVnNow}:s);return;}}
        const raw=await apiClient.getWorkspace();const mapped=mapWorkspacePayload(raw);
        failures=0;
        if(!stopped&&!endingSession.current&&revision===workspaceRevision.current){workspaceSyncToken.current=String(raw.syncToken||'');workspaceRefreshedAt.current=Date.now();setState(mapped.state);setActor(mapped.actor);}
      } catch(error) {
        failures=Math.min(4,failures+1);
        if(!stopped && error instanceof ApiError && (error.status===401||error.status===403&&error.code==='ACCOUNT_LOCKED'))void endSession();
      } finally {busy=false;}
    };
    if(!justLoadedSession)void refresh(true);
    let timer:ReturnType<typeof setTimeout>;const schedule=()=>{timer=setTimeout(async()=>{await refresh();if(!stopped)schedule();},15000*2**failures+Math.random()*1500);};schedule();
    const focus=()=>void refresh();window.addEventListener('focus',focus);
    const visible=()=>{if(document.visibilityState==='visible')void refresh();};document.addEventListener('visibilitychange',visible);window.addEventListener('online',focus);
    return ()=>{stopped=true;clearTimeout(timer);window.removeEventListener('focus',focus);window.removeEventListener('online',focus);document.removeEventListener('visibilitychange',visible);};
  }, [actor?.id, learnerNav, adminNav,endSession]);

  useEffect(() => {
    const onPopState = () => {
      syncRouteFromLocation(actor);
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, [actor, syncRouteFromLocation]);

  const runMutation = useCallback(
    async (fn: () => Promise<unknown>, successMessage?: string): Promise<boolean> => {
      const initiatedBy=currentActorId.current;
      if(endingSession.current||!initiatedBy)return false;
      workspaceRevision.current+=1;
      try {
        await fn();
        workspaceRevision.current+=1;
        const refreshNumber=++mutationRefreshIssued.current;
        const raw = await apiClient.getWorkspace(true);
        const mapped = mapWorkspacePayload(raw);
        if(endingSession.current||currentActorId.current!==initiatedBy||mapped.actor.id!==initiatedBy)return false;
        if(refreshNumber>mutationRefreshApplied.current){
          mutationRefreshApplied.current=refreshNumber;
          workspaceSyncToken.current=String(raw.syncToken||'');
          workspaceRefreshedAt.current=Date.now();
          clearDirtyForm();
          setActor(mapped.actor);
          setState(mapped.state);
        }
        if (successMessage) {
          showToast('success', successMessage);
        }
        return true;
      } catch (err) {
        if (err instanceof ApiError && err.status === 401) {
          void endSession();
          return false;
        }
        const msg =
          err instanceof Error
            ? err.message
            : 'Thao tác thất bại. Vui lòng kiểm tra kết nối và thử lại.';
        showToast('error', msg);
        return false;
      }
    },
    [showToast,endSession]
  );

  const space: WorkspaceSpace = actor?.role === 'learner' ? 'learner' : 'admin';

  const activeCourse = useMemo(
    () => (state && activeCourseId ? state.courses.find((c) => c.id === activeCourseId) || null : null),
    [state, activeCourseId]
  );

  const handleSelectLearnerNav = useCallback(
    (nav: LearnerNavKey) => {
      if(hasDirtyForm()&&!window.confirm('Có nội dung chưa lưu. Rời trang và bỏ phần chưa lưu?'))return;clearDirtyForm();
      if (actor?.mustChangePassword && nav !== 'profile') {
        showToast('info', 'Vui lòng hoàn tất đổi mật khẩu bắt buộc trước khi truy cập mục khác.');
        return;
      }
      setLearnerNav(nav);
      if (nav !== 'courses') {
        setActiveCourseId(null);
        setActiveCourseItemId(undefined);
      }
      navigateToUrl(buildLearnerPath(nav, nav === 'courses' ? null : undefined));
    },
    [actor?.mustChangePassword, showToast]
  );

  const handleSelectAdminNav = useCallback(
    (nav: AdminNavKey) => {
      if(hasDirtyForm()&&!window.confirm('Có nội dung chưa lưu. Rời trang và bỏ phần chưa lưu?'))return;clearDirtyForm();
      if (!actor) return;
      if (actor.mustChangePassword && nav !== 'profile') {
        showToast('info', 'Vui lòng hoàn tất đổi mật khẩu bắt buộc trước khi truy cập mục khác.');
        return;
      }
      const safeNav = sanitizeAdminNavForRole(nav, actor.role);
      setAdminNav(safeNav);
      if (safeNav !== 'courses') {
        setActiveCourseId(null);
        setActiveCourseItemId(undefined);
      }
      navigateToUrl(buildAdminPath(safeNav));
    },
    [actor, showToast]
  );

  const handleOpenCourse = useCallback(
    (courseId: string, tab: CourseTabKey = 'overview', itemId?: string) => {
      if (!actor) return;
      if (actor.mustChangePassword) {
        showToast('info', 'Vui lòng đổi mật khẩu trước khi mở khóa học.');
        return;
      }
      setActiveCourseId(courseId);
      setActiveCourseTab(tab);
      setActiveCourseItemId(itemId);
      if (actor.role === 'learner') {
        setLearnerNav('courses');
        navigateToUrl(buildLearnerPath('courses', courseId));
      } else if (actor.role !== 'manager') {
        setAdminNav('courses');
        navigateToUrl(buildAdminPath('courses',courseId));
      }
    },
    [actor, showToast]
  );

  const handleSearchTarget = (target: SearchTarget) => {
    if (!actor || actor.mustChangePassword || actor.role === 'manager') return;
    if (hasDirtyForm() && !window.confirm('Có nội dung chưa lưu. Rời trang và bỏ phần chưa lưu?')) return;
    clearDirtyForm();
    setSearchTarget(target);
    setSearchVersion(v => v + 1);
    if (target.kind === 'course') handleOpenCourse(target.id, target.tab, target.item);
    else if (target.kind === 'people') handleSelectAdminNav('people');
    else if (space === 'learner') handleSelectLearnerNav(target.kind);
    else handleSelectAdminNav(target.kind);
  };

  useEffect(() => {
    const nav = space === 'learner' ? learnerNav : adminNav;
    if (searchTarget && searchTarget.kind !== 'course' && searchTarget.kind !== nav) setSearchTarget(undefined);
  }, [space, learnerNav, adminNav, searchTarget]);

  const handleOpenProfile = useCallback(() => {
    if (!actor) return;
    if (actor.role === 'learner') {
      handleSelectLearnerNav('profile');
    } else {
      handleSelectAdminNav('profile');
    }
  }, [actor, handleSelectLearnerNav, handleSelectAdminNav]);

  const handleLogout = useCallback(async () => {
    if(endingSession.current)return;
    endingSession.current=true;
    setLoggingOut(true);
    setToast(null);
    try {
      await apiClient.logout();
    } catch(error) {
      if(!(error instanceof ApiError && error.status===401)){
        setLoggingOut(false);endingSession.current=false;
        showToast('error','Máy chủ chưa xác nhận đăng xuất. Hãy kiểm tra mạng và thử lại.','left');
        return;
      }
    }
    setActor(null);setState(null);setActiveCourseId(null);
    window.history.replaceState(null,'','/login');
    endingSession.current=false;setLoggingOut(false);
    showToast('error','Tài khoản đã được đăng xuất.','left');
  }, [showToast]);

  const openNotification = (notice: AppNotification) => {
    if (notice.targetSpace !== space) return;
    if (!notice.read) void runMutation(() => apiClient.markNotificationRead(notice.id));
    if (notice.target) return handleSearchTarget(notice.target);
    const link = notice.linkTo;
    if (link?.courseId) return handleOpenCourse(link.courseId);
    if (link?.space === 'learner') return handleSelectLearnerNav(link.nav as LearnerNavKey);
    if (link?.space === 'admin') return handleSelectAdminNav(link.nav as AdminNavKey);
    if (notice.linkPath?.startsWith(space === 'learner' ? '/hoc-vien/' : '/quan-tri/')) {
      window.history.pushState({}, '', notice.linkPath);
      window.dispatchEvent(new PopStateEvent('popstate'));
    }
  };

  const handleMarkAllRead = useCallback(() => {
    void runMutation(() => apiClient.markAllNotificationsRead(), 'Đã đánh dấu tất cả thông báo là đã đọc.');
  }, [runMutation]);

  const breadcrumbs = useMemo(() => {
    const root = space === 'learner' ? 'SSI Training · Người học' : 'SSI Training · Quản trị';
    if (space === 'learner') {
      if (learnerNav === 'courses' && activeCourse) {
        return [root, 'Khóa học & thực tập', activeCourse.code];
      }
      return [root, LEARNER_BREADCRUMB_MAP[learnerNav]];
    }
    if (adminNav === 'courses' && activeCourse) {
      return [root, 'Khóa học & đợt', activeCourse.code];
    }
    return [root, ADMIN_BREADCRUMB_MAP[adminNav]];
  }, [space, learnerNav, adminNav, activeCourse]);

  const reminded=useRef(new Set<string>());
  useEffect(()=>{
    if(!state||!actor)return;
    const check=()=>{
      if(document.hidden||!nativeIsForeground()||endingSession.current||document.querySelector('[role="dialog"]'))return;
      const due=state.calendarEntries.filter(e=>{
        const remaining=Date.parse(e.startsAt)-Date.now();
        return e.visibility==='personal'&&e.ownerId===actor.id&&e.scheduled&&e.remindMinutes&&!e.completed&&remaining>0&&remaining<=e.remindMinutes*60000&&!reminded.current.has(e.id+e.startsAt+e.remindMinutes);
      });
      if(due.length){
        const e=due[0];reminded.current.add(e.id+e.startsAt+e.remindMinutes);
        showToast('info','Sắp đến giờ · '+e.title+' · '+new Date(e.startsAt).toLocaleTimeString('vi-VN',{timeZone:'Asia/Ho_Chi_Minh',hour:'2-digit',minute:'2-digit'}));
      }
    };
    check();const timer=setInterval(check,20000);window.addEventListener('focus',check);
    return()=>{clearInterval(timer);window.removeEventListener('focus',check)};
  },[actor,state,showToast]);
  if (bootLoading || loggingOut) {
    return (
      <div className="min-h-screen bg-[#F5F6FA] flex items-center justify-center p-6">
        <Panel className="w-full max-w-xs p-5">
          <div role="status" className="flex items-center gap-4 text-sm font-semibold text-[#24334B]">
            <SsiLogoMark className="w-11 h-11 shrink-0" />
            {loggingOut?'Đang đăng xuất…':'Đang đăng nhập…'}
            <LoaderCircle className="ml-auto w-5 h-5 text-[#D7193F] motion-safe:animate-spin" aria-hidden="true" />
          </div>
        </Panel>
      </div>
    );
  }

  if (bootError) {
    return (
      <div className="min-h-screen bg-[#F5F6FA] flex items-center justify-center p-6 text-[#24334B]">
        <Panel className="w-full max-w-md p-7 space-y-4">
          <div className="flex items-center gap-3">
            <AlertCircle className="w-6 h-6 text-[#D7193F] shrink-0" />
            <div>
              <h1 className="text-base font-bold text-[#24334B]">Không thể tải không gian làm việc</h1>
              <p className="text-xs text-[#5B6B84] mt-0.5">{bootError}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              setBootLoading(true);
              void loadWorkspace();
            }}
            className="w-full py-2.5 px-4 rounded-xl bg-[#D7193F] text-white text-sm font-semibold hover:bg-[#B91335] inline-flex items-center justify-center gap-2"
          >
            <RefreshCw className="w-4 h-4" />
            Thử kết nối lại
          </button>
        </Panel>
        <ToastBanner toast={toast} onDismiss={() => setToast(null)} />
      </div>
    );
  }

  if (!actor || !state) {
    return (
      <>
        <UpdatePrompt release={health?.androidRelease} />
        <LoginPage
          health={health}
          onLoggedIn={async () => {
            setBootLoading(true);
            await loadWorkspace();
          }}
        />
        <ToastBanner toast={toast} onDismiss={() => setToast(null)} />
      </>
    );
  }

  return (
    <>
      <InstallBanner />
      <UpdatePrompt release={health?.androidRelease} />
      <AppShell
        state={state}
        actor={actor}
        space={space}
        learnerNav={learnerNav}
        adminNav={adminNav}
        breadcrumbs={breadcrumbs}
        onSelectLearnerNav={handleSelectLearnerNav}
        onSelectAdminNav={handleSelectAdminNav}
        onSearchTarget={handleSearchTarget}
        onSelectBreadcrumb={(index) => {
          if (index === 0) {
            if (space === 'learner') handleSelectLearnerNav('overview');
            else handleSelectAdminNav('dashboard');
          } else if (index === 1 && activeCourse) {
            setActiveCourseId(null);
            setActiveCourseItemId(undefined);
            if (space === 'learner') handleSelectLearnerNav('courses');
            else handleSelectAdminNav('courses');
          }
        }}
        onOpenNotification={openNotification}
        onMarkAllRead={handleMarkAllRead}
        onRunInboxMutation={runMutation}
        onOpenProfile={handleOpenProfile}
        onLogout={() => void handleLogout()}
      >
        <Suspense fallback={<SkeletonRows rows={4} />} >
        {actor.mustChangePassword ? (
          <ProfileSettingsView actor={actor} onPasswordChanged={onPasswordChanged} onNotify={(type,message)=>showToast(type,message,'left')} />
        ) : space === 'learner' ? (
          <>
            {learnerNav==='performance'&&<PerformanceDashboard key={actor.id+':'+actor.role} actor={actor} sync={workspaceSyncToken.current} learnerWorkspace={state} onOpenLearnerCourse={handleOpenCourse} onLearnerNavigate={handleSelectLearnerNav}/>}
            {learnerNav === 'overview' && (
              <LearnerOverview onOpenNotification={openNotification}
                state={state}
                actor={actor}
                onOpenCourse={handleOpenCourse}
                onNavigate={handleSelectLearnerNav}
              />
            )}
            {learnerNav === 'courses' && !activeCourse && (
              <LearnerCourses
                state={state}
                actor={actor}
                onOpenCourse={handleOpenCourse}
              />
            )}
            {learnerNav === 'courses' && activeCourse && (
              <CourseDetail key={searchVersion}
                state={state}
                actor={actor}
                course={activeCourse}
                initialTab={activeCourseTab}
                initialItemId={activeCourseItemId}
                onBack={() => {
                  setActiveCourseId(null);
                  setActiveCourseItemId(undefined);
                  navigateToUrl(buildLearnerPath('courses'));
                }}
                onRunMutation={runMutation}
              />
            )}
            {learnerNav === 'attendance' && (
              <LearnerAttendance key={searchVersion} recordId={searchTarget?.kind === 'attendance' ? searchTarget.id : undefined}
                state={state}
                actor={actor}
                onRunMutation={runMutation}
                onClockIn={async () => {
                  return await runMutation(
                    () => apiClient.clockIn(),
                    'Đã ghi nhận Bắt đầu ca (Trạng thái: Chờ duyệt).'
                  );
                }}
                onClockOut={async () => {
                  return await runMutation(
                    () => apiClient.clockOut(),
                    'Đã ghi nhận Kết thúc ca (Trạng thái: Chờ duyệt).'
                  );
                }}
                onRequestAdjustment={async (recordId, payload) => {
                  return await runMutation(
                    () => apiClient.requestCorrection(recordId, payload),
                    'Đã gửi đề nghị điều chỉnh chấm công tới Quản trị.'
                  );
                }}
              />
            )}
            {learnerNav === 'calendar' && (
              <LearnerCalendar key={searchVersion} searchDay={searchTarget?.kind === 'calendar' ? searchTarget : undefined}
                state={state}
                actor={actor}
                onOpenCourse={handleOpenCourse}
                onRunMutation={runMutation}
              />
            )}
            {learnerNav === 'results' && (
              <LearnerResults
                state={state}
                actor={actor}
                onOpenCourse={(courseId) => handleOpenCourse(courseId)}
              />
            )}
            {learnerNav === 'support' && (
              <LearnerSupport
                state={state}
                actor={actor}
                onCreateTicket={async (category, subject, message) => {
                  return runMutation(
                    () => apiClient.createSupportTicket({ category, subject, message }),
                    'Đã gửi yêu cầu hỗ trợ tới Quản trị đào tạo.'
                  );
                }}
              />
            )}
            {learnerNav === 'profile' && (
              <ProfileSettingsView actor={actor} onPasswordChanged={onPasswordChanged} onNotify={(type,message)=>showToast(type,message,'left')} />
            )}
          </>
        ) : (
          <>
            {adminNav==='performance'&&actor.role!=='manager'&&<PerformanceDashboard key={actor.id+':'+actor.role} actor={actor} sync={workspaceSyncToken.current}/>}
            {adminNav === 'dashboard' && (
              <AdminDashboard
                state={state}
                actor={actor}
                onNavigate={handleSelectAdminNav}
                onRunMutation={runMutation}
              />
            )}
            {adminNav === 'courses' && activeCourse && actor.role !== 'manager' && (
              <AdminCourseDetail
                key={activeCourse.id + ':' + searchVersion}
                state={state}
                actor={actor}
                course={activeCourse}
                initialTab={activeCourseTab}
                initialItemId={activeCourseItemId}
                onBack={() => {
                  setActiveCourseId(null);
                  setActiveCourseItemId(undefined);
                  handleSelectAdminNav('courses');
                }}
                onRunMutation={runMutation}
              />
            )}
            {adminNav === 'courses' && !activeCourse && (
              <AdminCourses
                state={state}
                actor={actor}
                onOpenCourse={(courseId) => handleOpenCourse(courseId)}
                onRunMutation={runMutation}
              />
            )}
            {adminNav === 'people' && (
              <AdminPeople key={searchVersion} initialQuery={searchTarget?.kind === 'people' ? searchTarget.code : undefined}
                state={state}
                actor={actor}
                onRunMutation={runMutation}
              />
            )}
            {adminNav==='calendar'&&actor.role!=='manager'&&<LearnerCalendar key={searchVersion} searchDay={searchTarget?.kind === 'calendar' ? searchTarget : undefined} state={state} actor={actor} onOpenCourse={handleOpenCourse} onRunMutation={runMutation}/>}
            {adminNav === 'attendance' && (
              <AdminAttendance key={searchVersion} recordId={searchTarget?.kind === 'attendance' ? searchTarget.id : undefined}
                state={state}
                actor={actor}
                onRunMutation={runMutation}
              />
            )}
            {adminNav === 'approvals' && (
              <AdminApprovals
                state={state}
                actor={actor}
                onRunMutation={runMutation}
              />
            )}
            {adminNav === 'program' && (
              <AdminProgram
                state={state}
                actor={actor}
                onRunMutation={runMutation}
              />
            )}
            {adminNav === 'reports' && (
              <AdminReports
                state={state}
                actor={actor}
                onShowToast={showToast}
              />
            )}
            {adminNav === 'settings' && (
              <AdminSettings
                state={state}
                health={health}
                onUpdateSetting={async (key, value) => {
                  return runMutation(
                    () => apiClient.updateSystemSetting(key, value),
                    'Đã lưu cấu hình hệ thống.'
                  );
                }}
                onManagerScopeChange={(intakeId, managerId, isActive) => runMutation(() => apiClient.manageIntakeManager(intakeId, managerId, isActive), isActive ? 'Đã cấp quyền báo cáo.' : 'Đã thu hồi quyền báo cáo.')}
                onRunReminders={async () => {
                  await runMutation(async () => {
                    const res = await apiClient.runReminders();
                    showToast(
                      'success',
                      `Đã kiểm tra và gửi ${res.remindersCreated} nhắc hạn mới.`
                    );
                    return res;
                  });
                }}
              />
            )}
            {adminNav === 'profile' && (
              <ProfileSettingsView actor={actor} onPasswordChanged={onPasswordChanged} onNotify={(type,message)=>showToast(type,message,'left')} />
            )}
          </>
        )}
        </Suspense>
      </AppShell>

      {sessionNotice&&<div className="fixed inset-0 z-[90] bg-white/20" role="presentation"/>}
      <ToastBanner toast={toast} onDismiss={() => setToast(null)} />
    </>
  );
}
