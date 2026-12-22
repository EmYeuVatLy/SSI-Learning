import { MetricCard, PanelTitle } from '../v4/Primitives';
import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  FileUp,
  History,
  KeyRound,
  Lock,
  Archive,
  ArchiveRestore,
  Trash2,
  UserMinus,
  Search,
  ShieldCheck,
  Unlock,
  UserPlus,
  Users,
} from 'lucide-react';
import type { LifecycleStatus, LmsStoreState, UserProfile } from '../../types/lms';
import { apiClient } from '../../services/apiClient';
import {
  canViewPrivateProfile,
  formatVnDate,
  getVisibleUsersForActor,
  validateBulkEnrollmentInput,
} from '../../utils/lmsHelpers';
import { EmptyState, Modal, Panel, StatusTag, mapWorkflowTone } from '../common/UiPrimitives';
import { PasswordInput } from '../common/PasswordInput';

interface AdminPeopleProps {
  state: LmsStoreState;
  actor: UserProfile;
  onRunMutation: (fn: () => Promise<unknown>, successMessage?: string) => Promise<boolean>;
}

export const AdminPeople: React.FC<AdminPeopleProps> = ({ state, actor, onRunMutation }) => {
  const [query, setQuery] = useState('');
  const [showArchived, setShowArchived] = useState(false);
  const [roleFilter,setRoleFilter]=useState("all");
  const [deleteTarget, setDeleteTarget] = useState<UserProfile | null>(null);
  const [deleteCode, setDeleteCode] = useState('');
  const [deleteReason, setDeleteReason] = useState('');
  const [deleting, setDeleting] = useState(false);

  const deleteButton = (user: UserProfile) => user.archivedAt && user.id !== actor.id && (
    <button type="button" aria-label={`Xóa vĩnh viễn ${user.name} (${user.code})`}
      onClick={() => { setDeleteTarget(user); setDeleteCode(''); setDeleteReason(''); }}
      className="inline-flex items-center gap-1.5 rounded-lg border border-red-200 px-2.5 py-2 font-semibold text-xs text-red-700 hover:bg-red-50">
      <Trash2 className="w-4 h-4" /> Xóa vĩnh viễn
    </button>
  );

  const confirmDeletion = async () => {
    if (!deleteTarget || deleting) return;
    setDeleting(true);
    try {
      await onRunMutation(async () => {
        await apiClient.deleteUser(deleteTarget.id, deleteCode.trim(), deleteReason.trim());
        setDeleteTarget(null);
      }, 'Đã xóa vĩnh viễn tài khoản. Bạn có thể dùng lại mã nhân sự và tên đăng nhập.');
    } finally {
      setDeleting(false);
    }
  };
  const [roleUser,setRoleUser]=useState<UserProfile|null>(null);
  const [nextRole,setNextRole]=useState<UserProfile['role']>('mentor');
  const [roleReason,setRoleReason]=useState('');
  const [removalUser, setRemovalUser] = useState<UserProfile | null>(null);
  const [removalKind, setRemovalKind] = useState<'archive'|'restore'|'course'>('course');
  const [removalCourseId, setRemovalCourseId] = useState('');
  const [removalReason, setRemovalReason] = useState('');
  const [cohortFilter, setCohortFilter] = useState('all');
  const [lfTargetIntake, setLfTargetIntake] = useState('');

  // Enroll Modal state
  const [enrollModalOpen, setEnrollModalOpen] = useState(false);
  const [enrollTab, setEnrollTab] = useState<'select' | 'bulk'>('select');
  const [targetCourseId, setTargetCourseId] = useState(state.courses[0]?.id || '');
  const [selectedUserIds, setSelectedUserIds] = useState<string[]>([]);
  const [bulkText, setBulkText] = useState('');
  const [isDragging, setIsDragging] = useState(false);

  // Create User Modal
  const [createUserOpen, setCreateUserOpen] = useState(false);
  const [uUsername, setUUsername] = useState('');
  const [uCode, setUCode] = useState('');
  const [uFullName, setUFullName] = useState('');
  const [uEmail, setUEmail] = useState('');
  const [uRole, setURole] = useState<UserProfile['role']>('learner');
  const [uDept, setUDept] = useState('Chi nhánh SSI');
  const [uPassword, setUPassword] = useState('');
  const [uIntakeId, setUIntakeId] = useState(state.cohorts[0]?.id || '');
  const [uInternStart, setUInternStart] = useState(state.serverVnNow.date);
  const [uTrainStart, setUTrainStart] = useState(state.serverVnNow.date);
  const [uRoadStart, setURoadStart] = useState(state.serverVnNow.date);
  const [uGoogleEmail, setUGoogleEmail] = useState('');
  const [uGoogleApproved, setUGoogleApproved] = useState(false);
  const [createErr, setCreateErr] = useState<string | null>(null);

  // Lifecycle Modal state
  const [lifecycleUser, setLifecycleUser] = useState<UserProfile | null>(null);
  const [lfInternDate, setLfInternDate] = useState('');
  const [lfTrainDate, setLfTrainDate] = useState('');
  const [lfRoadDate, setLfRoadDate] = useState('');
  const [lfEndDate, setLfEndDate] = useState('');
  const [lfStatus, setLfStatus] = useState<LifecycleStatus>('Đang tham gia');
  const [lfNote, setLfNote] = useState('');
  const [lfReason, setLfReason] = useState('');

  // Account action modals (Lock / Reset password / Google Allowlist)
  const [actionUser, setActionUser] = useState<{
    user: UserProfile;
    kind: 'lock' | 'reset' | 'google';
  } | null>(null);
  const [actionPassword, setActionPassword] = useState('');
  const [requirePasswordChange, setRequirePasswordChange] = useState(true);
  const [actionGoogleEmail, setActionGoogleEmail] = useState('');
  const [actionGoogleApproved, setActionGoogleApproved] = useState(false);
  const [actionReason, setActionReason] = useState('');

  // Mentor assignment modal
  const [mentorModalOpen, setMentorModalOpen] = useState(false);
  const [mIntakeId, setMIntakeId] = useState(state.cohorts[0]?.id || '');
  const [mMentorId, setMMentorId] = useState(
    state.users.find((u) => ['admin','mentor'].includes(u.role) && u.accountStatus === 'active' && !u.archivedAt)?.id || ''
  );
  const [mAction, setMAction] = useState<'assign' | 'revoke'>('assign');
  const [mReason, setMReason] = useState('');

  // History drawer/modal
  const [historyUser, setHistoryUser] = useState<UserProfile | null>(null);
  const [menuUser,setMenuUser]=useState<UserProfile|null>(null);

  const visibleLearners = useMemo(() => getVisibleUsersForActor(state, actor), [state, actor]);
  const staffAccounts = useMemo(
    () => state.users.filter((u) => u.role !== 'learner' && Boolean(u.archivedAt) === showArchived),
    [state.users, showArchived]
  );
  const showPrivate = canViewPrivateProfile(actor);
  const metricStaff=actor.role==="admin"?state.users.filter(u=>u.role!=="learner"&&!u.archivedAt):[];

  const filteredLearners = useMemo(() => {
    const q = query.trim().toLowerCase();
    return visibleLearners.filter((u) => {
      if (Boolean(u.archivedAt) !== showArchived) return false;
      if (roleFilter==='locked' && u.accountStatus !== 'locked') return false;
      if (roleFilter==='active' && u.accountStatus !== 'active') return false;
      if (cohortFilter !== 'all' && u.cohortId !== cohortFilter && !(u.cohortIds||[]).includes(cohortFilter)) return false;
      if (!q) return true;
      return (
        u.name.toLowerCase().includes(q) ||
        u.code.toLowerCase().includes(q) ||
        u.email.toLowerCase().includes(q) ||
        u.username.toLowerCase().includes(q)
      );
    });
  }, [visibleLearners, cohortFilter, query, showArchived,roleFilter]);

  const targetCourse = useMemo(
    () => state.courses.find((c) => c.id === targetCourseId) || state.courses[0],
    [state.courses, targetCourseId]
  );

  const parsedBulkLines = useMemo(() => {
    if (!targetCourse || !bulkText.trim()) return [];
    return validateBulkEnrollmentInput(bulkText, targetCourse, state.users);
  }, [bulkText, targetCourse, state.users]);

  const bulkHasErrors = parsedBulkLines.some((l) => Boolean(l.error));
  const bulkValidIds = parsedBulkLines
    .filter((l) => !l.error && l.matchedUser)
    .map((l) => l.matchedUser!.id);

  if (actor.role === 'manager') {
    return (
      <div className="p-6 rounded-2xl bg-[#FAFBFD] border border-[#E4E8F0] flex items-center gap-3 text-sm text-[#24334B]">
        <Lock className="w-5 h-5 text-[#D7193F] shrink-0" />
        <span>
          Vai trò <strong>Quản lý tổng hợp</strong> không có quyền truy cập danh bạ hồ sơ cá nhân. Vui lòng xem tại mục Tổng quan hoặc Báo cáo tổng hợp.
        </span>
      </div>
    );
  }

  const handleFileRead = (file: File) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setBulkText(reader.result);
      }
    };
    reader.readAsText(file, 'utf-8');
  };

  const openLifecycleEditor = (user: UserProfile) => {
    setLifecycleUser(user);
    setLfInternDate(user.joinDate);
    setLfTrainDate(user.trainingStartDate || user.joinDate);
    setLfRoadDate(user.roadmapStartDate || user.joinDate);
    setLfEndDate(user.endDate || '');
    setLfStatus(user.lifecycleStatus);
    setLfNote(user.privateNote || '');
    setLfTargetIntake('');
    setLfReason('');
  };

  const handleCreateUserSubmit = async () => {
    if (!uUsername.trim() || !uCode.trim() || !uFullName.trim()) {
      setCreateErr('Vui lòng nhập đầy đủ Tên đăng nhập, Mã nhân sự và Họ tên.');
      return;
    }
    if (uPassword.length < 8) {
      setCreateErr('Mật khẩu khởi tạo phải có ít nhất 8 ký tự.');
      return;
    }
    setCreateErr(null);
    const ok = await onRunMutation(
      () =>
        apiClient.createUser({
          username: uUsername.trim(),
          code: uCode.trim().toUpperCase(),
          fullName: uFullName.trim(),
          displayEmail: uEmail.trim() || null,
          role: uRole,
          department: uDept.trim() || 'Chi nhánh SSI',
          password: uPassword,
          intakeId: uRole === 'learner' && uIntakeId ? uIntakeId : null,
          internshipStartDate: uRole === 'learner' ? uInternStart : undefined,
          trainingStartDate: uRole === 'learner' ? uTrainStart : undefined,
          roadmapStartDate: uRole === 'learner' ? uRoadStart : undefined,
          googleEmail: uGoogleEmail.trim() || null,
          googleApproved: uGoogleApproved,
        }),
      `Đã tạo tài khoản "${uUsername.trim()}".`
    );
    if (ok) {
      setCreateUserOpen(false);
      setUUsername('');
      setUCode('');
      setUFullName('');
      setUEmail('');
      setUPassword('');
      setUGoogleEmail('');
      setUGoogleApproved(false);
    }
  };

  return (
    <div className="v4-page-stack">
      <div className="v4-page-head v4-strict-head">
        <div>
          <h1 className="text-[28px] font-bold tracking-tight text-[#24334B]">
            Nhân sự &amp; ghi danh
          </h1>
          <p className="text-sm text-[#5B6B84] mt-1">
            Quản lý tài khoản, phân quyền và vòng đời thực tập.
          </p>
        </div>

        {actor.role === 'admin' && (
          <div className="v4-strict-actions">
            <button
              type="button"
              onClick={() => setMentorModalOpen(true)}
              className="inline-flex items-center gap-2 px-3.5 py-2.5 rounded-xl border border-[#E4E8F0] bg-white text-[#24334B] text-xs font-semibold hover:border-[#D7193F]"
            >
              <Users className="w-4 h-4 text-[#D7193F]" />
              Phân công mentor
            </button>
            <button
              type="button"
              onClick={() => {
                setCreateErr(null);
                setCreateUserOpen(true);
              }}
              className="inline-flex items-center gap-2 px-3.5 py-2.5 rounded-xl border border-[#E4E8F0] bg-white text-[#24334B] text-xs font-semibold hover:border-[#D7193F]"
            >
              <PlusIconFallback />
              Tạo tài khoản
            </button>
            <button
              type="button"
              onClick={() => {
                setSelectedUserIds([]);
                setBulkText('');
                setEnrollModalOpen(true);
              }}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#D7193F] text-white text-sm font-semibold hover:bg-[#B91335] whitespace-nowrap"
            >
              <UserPlus className="w-4 h-4" />
              Ghi danh
            </button>
          </div>
        )}
      </div>

      {actor.role === 'mentor' && (
        <div className="p-4 rounded-xl bg-[#FAFBFD] border border-[#E4E8F0] flex items-center gap-2.5 text-xs text-[#24334B]">
          <Users className="w-4 h-4 text-[#24334B] shrink-0" />
          <span>
            Vai trò <strong>Mentor</strong> chỉ hiển thị nhân sự thuộc các đợt được phân công ({actor.cohortName}).
          </span>
        </div>
      )}

      <div className="v4-strict-grid4">
        <MetricCard label="Tổng tài khoản" value={visibleLearners.filter(u=>!u.archivedAt).length + metricStaff.length} detail="Trong danh sách quản lý" icon={<Users size={17}/>}/>
        <MetricCard label="Thực tập sinh" value={visibleLearners.filter(u=>!u.archivedAt).length} detail="Đã tạo tài khoản" icon={<Users size={17}/>}/>
        <MetricCard label="Mentor" value={actor.role==='admin'?metricStaff.filter(u=>u.role==='mentor').length:'—'} detail="Hướng dẫn đào tạo" icon={<Users size={17}/>}/>
        <MetricCard label="Tài khoản hoạt động" value={[...visibleLearners,...metricStaff].filter(u=>!u.archivedAt&&u.accountStatus==='active').length} detail="Được phép truy cập" icon={<UserPlus size={17}/>}/>
      </div>
      {/* Search & Filter */}
      <div className="v4-strict-toolbar">
        <div className="relative w-72">
          <Search className="w-4 h-4 text-[#56657A] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            aria-label="Tìm tên, mã, email hoặc username nhân sự"
            placeholder="Tìm tên, mã, email hoặc username..."
            className="w-full pl-9 pr-3 py-2 rounded-xl border border-[#E4E8F0] bg-white text-sm"
          />
        </div>
        <select
          value={cohortFilter}
          onChange={(e) => setCohortFilter(e.target.value)}
          aria-label="Lọc nhân sự theo đợt"
          className="px-3.5 py-2 rounded-xl border border-[#E4E8F0] bg-white text-sm"
        >
          <option value="all">Tất cả các đợt</option>
          {state.cohorts.map((co) => (
            <option key={co.id} value={co.id}>
              {co.code} · {co.name}
            </option>
          ))}
        </select>
        <select aria-label="Trạng thái tài khoản học viên" value={roleFilter} onChange={e=>setRoleFilter(e.target.value)} className="v4-btn"><option value="all">Tất cả trạng thái</option><option value="active">Đang hoạt động</option><option value="locked">Đã khóa</option></select>
        <button className="v4-btn" type="button" onClick={()=>{setRoleFilter('all');setQuery('');setCohortFilter('all');setShowArchived(false)}}>Đặt lại</button>
        {actor.role === 'admin' && <label className="flex items-center gap-2 text-xs text-[#24334B]"><input type="checkbox" checked={showArchived} onChange={e=>setShowArchived(e.target.checked)} />Xem tài khoản đã ẩn</label>}
      </div>

      {/* Learners Directory Table */}
      <Panel className="overflow-hidden">
        <PanelTitle title="Danh sách nhân sự" actions={<span className="v4-muted">{filteredLearners.length} học viên</span>}/>
        {filteredLearners.length === 0 ? (
          <div className="p-6">
            <EmptyState
              title="Không có thực tập sinh phù hợp"
              description="Thử xóa từ khóa tìm kiếm hoặc tạo tài khoản thực tập sinh mới."
            />
          </div>
        ) : (
          <div className="overflow-x-auto ssi-people-scroll" role="region" aria-label="Danh sách nhân sự và ghi danh" tabIndex={0}>
            <table className="ssi-people-table w-full text-left border-collapse text-sm">
              <thead>
                <tr className="bg-[#FAFBFD] border-b border-[#E4E8F0] text-xs font-semibold text-[#5B6B84]">
                  <th className="py-3 px-4">Mã &amp; Tài khoản</th>
                  <th className="py-3 px-4">Họ và tên</th>
                  <th className="py-3 px-4">Đợt tham gia</th>
                  <th className="py-3 px-4">Mốc thực tập</th>
                  <th className="py-3 px-4">Trạng thái</th>
                  <th className="py-3 px-4">Ghi chú riêng Mentor/HR</th>
                  <th className="py-3 px-4 text-right">Thao tác</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EEF1F6]">
                {filteredLearners.map((u) => {
                  const enrolledCount = state.courses.filter((c) =>
                    c.enrolledUserIds.includes(u.id)
                  ).length;
                  return (
                    <tr key={u.id} className="hover:bg-[#FAFBFD]">
                      <td data-label="Mã & Tài khoản" className="py-3.5 px-4">
                        <div className="flex items-center gap-1.5 font-mono-num text-xs font-semibold text-[#24334B]">
                          <span>{u.code}</span>
                          {u.accountStatus === 'locked' && (
                            <StatusTag label="Bị khóa" tone="danger" />
                          )}
                        </div>
                        <div className="font-mono-num text-[11px] text-[#5B6B84]">{u.email}</div>
                      </td>
                      <td data-label="Họ và tên" className="py-3.5 px-4">
                        <div className="font-semibold text-[#24334B]">{u.name}</div>
                        <div className="text-xs text-[#5B6B84]">
                          {u.department} · {enrolledCount} khóa học
                        </div>
                      </td>
                      <td data-label="Đợt tham gia" className="py-3.5 px-4 text-xs text-[#24334B]">{u.cohortName}</td>
                      <td data-label="Mốc thực tập" className="py-3.5 px-4 font-mono-num text-[11px] text-[#5B6B84]">
                        <div>Vào: {formatVnDate(u.joinDate)}</div>
                        <div>Lộ trình: {formatVnDate(u.roadmapStartDate)}</div>
                      </td>
                      <td data-label="Trạng thái" className="py-3.5 px-4">
                        <StatusTag
                          label={u.lifecycleStatus}
                          tone={mapWorkflowTone(u.lifecycleStatus)}
                        />
                      </td>
                      <td data-label="Ghi chú riêng Mentor/HR" className="py-3.5 px-4 max-w-xs text-xs text-[#5B6B84]">
                        {showPrivate ? <span>{u.privateNote || '—'}</span> : '—'}
                      </td>
                      <td data-label="Thao tác" className="py-3.5 px-4 text-right">
                        <div className="ssi-people-actions"><button type="button" className="v4-link" onClick={()=>setHistoryUser(u)}>Hồ sơ</button><button type="button" className="v4-btn v4-people-dots" aria-label={'Thao tác '+u.name} onClick={()=>setMenuUser(u)}>⋯</button></div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Panel>

      {/* Staff Accounts Summary (Admin only) */}
      {actor.role === 'admin' && staffAccounts.length > 0 && (
        <Panel className="overflow-hidden">
          <div className="px-6 py-3.5 border-b border-[#E4E8F0] bg-[#FAFBFD] text-xs font-semibold text-[#24334B]">
            Tài khoản Quản trị / Mentor / Quản lý ({staffAccounts.length})
          </div>
          <div className="divide-y divide-[#EEF1F6] text-xs">
            {staffAccounts.map((st) => (
              <div key={st.id} className="px-6 py-3 flex flex-wrap items-center justify-between gap-4">
                <div>
                  <span className="font-mono-num font-semibold text-[#24334B]">{st.code}</span> ·{' '}
                  <strong className="text-[#24334B]">{st.name}</strong> ·{' '}
                  <span className="text-[#5B6B84]">{st.roleLabel}</span>
                  {st.role === 'mentor' && (
                    <span className="ml-2 text-[#D7193F]">({st.cohortName})</span>
                  )}
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  {st.id!==actor.id&&!st.archivedAt&&<button type="button" onClick={()=>{setRoleUser(st);setNextRole(st.role);setRoleReason('');}} className="px-2.5 py-1 rounded border text-xs">Đổi vai trò</button>}
                  <StatusTag
                    label={st.accountStatus === 'locked' ? 'Bị khóa' : 'Hoạt động'}
                    tone={st.accountStatus === 'locked' ? 'danger' : 'success'}
                  />
                  {st.id !== actor.id && !st.archivedAt && (
                    <button
                      type="button"
                      onClick={() => {
                        setActionUser({ user: st, kind: 'lock' });
                        setActionReason('');
                      }}
                      className="px-2.5 py-1 rounded border border-[#E4E8F0] hover:border-[#D7193F]"
                    >
                      {st.accountStatus === 'locked' ? 'Mở khóa' : 'Khóa'}
                    </button>
                  )}
                  {st.id !== actor.id && <button type="button" onClick={()=>{setRemovalUser(st);setRemovalKind(st.archivedAt?'restore':'archive');setRemovalReason('');}} className="px-2.5 py-1 rounded border border-[#E4E8F0] hover:border-[#D7193F]">{st.archivedAt?'Khôi phục':'Ẩn tài khoản'}</button>}
                  {deleteButton(st)}
                </div>
              </div>
            ))}
          </div>
        </Panel>
      )}

      {/* CREATE USER MODAL */}
      <Modal open={!!menuUser} title={'Thao tác · '+(menuUser?.name||'')} onClose={()=>setMenuUser(null)} maxWidth="max-w-md">
        {menuUser&&[menuUser].map(u=>{const enrolledCount=state.courses.filter(c=>c.enrolledUserIds.includes(u.id)).length;return <div key={u.id}>                        <div className="v4-people-menu" onClick={e=>{if((e.target as HTMLElement).closest("button"))setMenuUser(null)}}>
                          <button
                            type="button"
                            onClick={() => setHistoryUser(u)}
                            className="p-1.5 rounded-lg border border-[#E4E8F0] text-[#5B6B84] hover:text-[#24334B]"
                            title="Lịch sử vòng đời"
                          >
                            <History className="w-4 h-4" /> Lịch sử vòng đời
                          </button>
                          {actor.role === 'admin' && (
                            <>
                              {!u.archivedAt&&<button type="button" onClick={()=>{setRoleUser(u);setNextRole('mentor');setRoleReason('');}} aria-label="Đổi vai trò" title="Đổi vai trò" className="px-2.5 py-1.5 rounded-lg border text-xs">Vai trò</button>}
                              {u.membershipId && (
                                <button
                                  type="button"
                                  onClick={() => openLifecycleEditor(u)}
                                  className="px-2.5 py-1.5 rounded-lg border border-[#E4E8F0] text-xs font-medium text-[#24334B] hover:border-[#D7193F]"
                                >
                                  4 mốc &amp; Đợt
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => {
                                  setActionUser({ user: u, kind: 'reset' });
                                  setActionPassword('');
                                  setRequirePasswordChange(true);
                                  setActionReason('');
                                }}
                                title="Đặt lại mật khẩu"
                                aria-label="Đặt lại mật khẩu"
                                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-[#E4E8F0] text-xs font-medium text-[#5B6B84] hover:text-[#D7193F]"
                              >
                                <KeyRound className="w-4 h-4" />
                                Mật khẩu
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setActionUser({ user: u, kind: 'google' });
                                  setActionGoogleEmail('');
                                  setActionGoogleApproved(true);
                                  setActionReason('');
                                }}
                                title="Liên kết Google Allowlist"
                                className="p-1.5 rounded-lg border border-[#E4E8F0] text-[#5B6B84] hover:text-[#24334B]"
                              >
                                <ShieldCheck className="w-4 h-4" /> Liên kết Google
                              </button>
                              {!u.archivedAt && <button
                                type="button"
                                onClick={() => {
                                  setActionUser({ user: u, kind: 'lock' });
                                  setActionReason('');
                                }}
                                title={u.accountStatus === 'locked' ? 'Mở khóa tài khoản' : 'Khóa tài khoản'}
                                className="p-1.5 rounded-lg border border-[#E4E8F0] text-[#5B6B84] hover:text-[#D7193F]"
                              >
                                {u.accountStatus === 'locked' ? (
                                  <Unlock className="w-4 h-4 text-emerald-700" />
                                ) : (
                                  <Lock className="w-4 h-4" />
                                )} {u.accountStatus==="locked"?"Mở khóa tài khoản":"Khóa tài khoản"}
                              </button>}
                              {enrolledCount > 0 && !u.archivedAt && <button type="button" onClick={()=>{setRemovalUser(u);setRemovalKind('course');setRemovalCourseId(state.courses.find(c=>c.enrolledUserIds.includes(u.id))?.id||'');setRemovalReason('');}} title="Gỡ khỏi một khóa học" aria-label={`Gỡ ${u.name} khỏi khóa học`} className="p-1.5 rounded-lg border border-[#E4E8F0] text-[#5B6B84] hover:text-[#D7193F]"><UserMinus className="w-4 h-4" /> Gỡ khỏi khóa học</button>}
                              <button type="button" onClick={()=>{setRemovalUser(u);setRemovalKind(u.archivedAt?'restore':'archive');setRemovalReason('');}} title={u.archivedAt?'Khôi phục tài khoản đã ẩn':'Ẩn tài khoản và khóa đăng nhập'} aria-label={`${u.archivedAt?'Khôi phục':'Ẩn'} tài khoản ${u.name}`} className="p-1.5 rounded-lg border border-[#E4E8F0] text-[#5B6B84] hover:text-[#D7193F]"><Trash2 className="w-4 h-4" /> {u.archivedAt?"Khôi phục tài khoản":"Ẩn tài khoản"}</button>
                              {deleteButton(u)}
                            </>
                          )}
                        </div>
</div>})}
      </Modal>
      <Modal
        open={createUserOpen}
        onClose={() => setCreateUserOpen(false)}
        title="Tạo tài khoản nhân sự mới"
        subtitle="Người dùng mới sẽ được yêu cầu đổi mật khẩu trong lần đăng nhập đầu tiên."
        maxWidth="max-w-xl"
      >
        <div className="space-y-3.5">
          {createErr && (
            <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-800 font-medium">
              {createErr}
            </div>
          )}
          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-semibold text-[#24334B] mb-1">
                Tên đăng nhập *
              </label>
              <input
                type="text"
                value={uUsername}
                onChange={(e) => setUUsername(e.target.value)}
                placeholder="vd: minhlv.intern@ssi"
                className="w-full px-3 py-2 rounded-xl border border-[#E4E8F0] text-xs font-mono-num"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#24334B] mb-1">
                Mã nhân sự *
              </label>
              <input
                type="text"
                value={uCode}
                onChange={(e) => setUCode(e.target.value)}
                placeholder="SSI-TTS-010"
                className="w-full px-3 py-2 rounded-xl border border-[#E4E8F0] text-xs font-mono-num uppercase"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#24334B] mb-1">Vai trò *</label>
              <select
                value={uRole}
                onChange={(e) => setURole(e.target.value as UserProfile['role'])}
                className="w-full px-3 py-2 rounded-xl border border-[#E4E8F0] text-xs bg-white"
              >
                <option value="learner">Thực tập sinh / Học việc</option>
                <option value="mentor">Mentor</option>
                <option value="manager">Quản lý tổng hợp</option>
                <option value="admin">Quản trị đào tạo</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-[#24334B] mb-1">Họ và tên *</label>
              <input
                type="text"
                value={uFullName}
                onChange={(e) => setUFullName(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-[#E4E8F0] text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#24334B] mb-1">
                Mật khẩu tạm (≥ 8 ký tự) *
              </label>
              <PasswordInput
                autoComplete="new-password"
                value={uPassword}
                onChange={(e) => setUPassword(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-[#E4E8F0] text-sm"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-[#24334B] mb-1">
                Email hiển thị (tùy chọn)
              </label>
              <input
                type="email"
                value={uEmail}
                onChange={(e) => setUEmail(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-[#E4E8F0] text-xs"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#24334B] mb-1">Bộ phận</label>
              <input
                type="text"
                value={uDept}
                onChange={(e) => setUDept(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-[#E4E8F0] text-xs"
              />
            </div>
          </div>

          {uRole === 'learner' && (
            <div className="p-3.5 rounded-xl bg-[#FAFBFD] border border-[#E4E8F0] space-y-2.5">
              <div>
                <label className="block text-xs font-semibold text-[#24334B] mb-1">
                  Đợt thực tập tham gia
                </label>
                <select
                  value={uIntakeId}
                  onChange={(e) => setUIntakeId(e.target.value)}
                  className="w-full px-3 py-1.5 rounded-lg border border-[#E4E8F0] text-xs bg-white"
                >
                  <option value="">-- Chưa xếp đợt --</option>
                  {state.cohorts.map((co) => (
                    <option key={co.id} value={co.id}>
                      {co.code} · {co.name}
                    </option>
                  ))}
                </select>
              </div>
              <div className="grid grid-cols-3 gap-2 text-xs">
                <div>
                  <label className="block text-[11px] text-[#5B6B84] mb-0.5">Ngày nhận việc</label>
                  <input
                    type="date"
                    value={uInternStart}
                    onChange={(e) => setUInternStart(e.target.value)}
                    className="w-full px-2 py-1 rounded border border-[#E4E8F0] font-mono-num"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-[#5B6B84] mb-0.5">Bắt đầu đào tạo</label>
                  <input
                    type="date"
                    value={uTrainStart}
                    onChange={(e) => setUTrainStart(e.target.value)}
                    className="w-full px-2 py-1 rounded border border-[#E4E8F0] font-mono-num"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-[#5B6B84] mb-0.5">Bắt đầu lộ trình</label>
                  <input
                    type="date"
                    value={uRoadStart}
                    onChange={(e) => setURoadStart(e.target.value)}
                    className="w-full px-2 py-1 rounded border border-[#E4E8F0] font-mono-num"
                  />
                </div>
              </div>
            </div>
          )}

          <div className="grid grid-cols-2 gap-3 items-center pt-1">
            <input
              type="email"
              value={uGoogleEmail}
              onChange={(e) => setUGoogleEmail(e.target.value)}
              placeholder="Google Email liên kết allowlist (tùy chọn)"
              className="px-3 py-1.5 rounded-lg border border-[#E4E8F0] text-xs"
            />
            <label className="flex items-center gap-2 text-xs text-[#24334B]">
              <input
                type="checkbox"
                checked={uGoogleApproved}
                onChange={(e) => setUGoogleApproved(e.target.checked)}
                className="accent-[#D7193F]"
              />
              Phê duyệt đăng nhập Google cho email này
            </label>
          </div>

          <div className="flex justify-end gap-2 pt-2 border-t border-[#E4E8F0]">
            <button
              type="button"
              onClick={() => setCreateUserOpen(false)}
              className="px-4 py-2 rounded-xl border border-[#E4E8F0] text-sm font-medium"
            >
              Hủy
            </button>
            <button
              type="button"
              onClick={() => void handleCreateUserSubmit()}
              className="px-4 py-2 rounded-xl bg-[#D7193F] text-white text-sm font-semibold hover:bg-[#B91335]"
            >
              Tạo tài khoản
            </button>
          </div>
        </div>
      </Modal>

      <Modal open={Boolean(deleteTarget)} title="Xóa vĩnh viễn tài khoản" maxWidth="max-w-md"
        onClose={() => { if (!deleting) setDeleteTarget(null); }}>
        {deleteTarget && <div className="space-y-4 text-sm text-[#24334B]">
          <div className="break-words">
            <strong>{deleteTarget.name}</strong> · {deleteTarget.roleLabel}
            <p>Tên đăng nhập <strong>{deleteTarget.username}</strong></p>
          </div>
          <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-red-800">
            <strong>Không thể hoàn tác.</strong> Hồ sơ, thông tin đăng nhập, lịch sử học tập và chấm công cá nhân sẽ bị xóa.
            Nhật ký quản trị vẫn được giữ. Tài khoản tạo lại sẽ có mã định danh mới.
          </div>
          <div>
            <label htmlFor="delete-code" className="block mb-1">Nhập mã nhân sự <strong>{deleteTarget.code}</strong> để xác nhận</label>
            <input id="delete-code" autoComplete="off" value={deleteCode} disabled={deleting}
              onChange={e => setDeleteCode(e.target.value)} className="w-full rounded-xl border border-[#E4E8F0] px-3 py-2" />
          </div>
          <div>
            <label htmlFor="delete-reason" className="block mb-1">Lý do xóa (3–500 ký tự)</label>
            <textarea id="delete-reason" rows={2} maxLength={500} value={deleteReason} disabled={deleting}
              onChange={e => setDeleteReason(e.target.value)} className="w-full rounded-xl border border-[#E4E8F0] px-3 py-2" />
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" disabled={deleting} onClick={() => setDeleteTarget(null)} className="rounded-xl border px-4 py-2">Hủy</button>
            <button type="button" disabled={deleting || deleteCode.trim() !== deleteTarget.code || deleteReason.trim().length < 3}
              onClick={() => void confirmDeletion()} className="rounded-xl bg-[#D7193F] px-4 py-2 font-semibold text-white disabled:opacity-50">
              {deleting ? 'Đang xóa…' : 'Xóa vĩnh viễn'}
            </button>
          </div>
        </div>}
      </Modal>

      <Modal open={Boolean(removalUser)} onClose={()=>setRemovalUser(null)} title={removalKind==='course'?'Gỡ học viên khỏi khóa học':removalKind==='archive'?'Ẩn tài khoản':'Khôi phục tài khoản'} subtitle={removalUser?.name} maxWidth="max-w-md">
        {removalUser && <div className="space-y-3">
          <p className="text-xs text-[#5B6B84]">{removalKind==='course'?'Học viên sẽ mất quyền truy cập khóa này. Bài nộp, điểm và lịch sử vẫn được giữ.':removalKind==='archive'?'Tài khoản sẽ bị khóa đăng nhập và ẩn khỏi danh sách đang dùng. Lịch sử học tập và chấm công được giữ.':'Tài khoản trở lại danh sách nhưng vẫn bị khóa đăng nhập; dùng nút mở khóa riêng khi cần.'}</p>
          {removalKind==='course' && <div><label htmlFor="remove-course" className="block text-xs font-semibold mb-1">Khóa học *</label><select id="remove-course" value={removalCourseId} onChange={e=>setRemovalCourseId(e.target.value)} className="w-full px-3 py-2 rounded-xl border border-[#E4E8F0] text-sm">{state.courses.filter(c=>c.enrolledUserIds.includes(removalUser.id)).map(c=><option key={c.id} value={c.id}>{c.code} · {c.name}</option>)}</select></div>}
          <div><label htmlFor="remove-reason" className="block text-xs font-semibold mb-1">Lý do *</label><textarea id="remove-reason" rows={2} value={removalReason} onChange={e=>setRemovalReason(e.target.value)} className="w-full px-3 py-2 rounded-xl border border-[#E4E8F0] text-sm" /></div>
          <div className="flex justify-end gap-2 pt-3 border-t border-[#E4E8F0]"><button type="button" onClick={()=>setRemovalUser(null)} className="px-4 py-2 rounded-xl border text-sm">Hủy</button><button type="button" disabled={removalReason.trim().length<3 || (removalKind==='course'&&!removalCourseId)} onClick={()=>void onRunMutation(async()=>{
            if(removalKind==='course')await apiClient.removeLearnerFromCourse(removalCourseId,removalUser.id,removalReason.trim());
            else if(removalKind==='archive')await apiClient.archiveUser(removalUser.id,removalReason.trim());
            else await apiClient.restoreUser(removalUser.id,removalReason.trim());
            setRemovalUser(null);
          },'Đã lưu thay đổi tài khoản/ghi danh.')} className="px-4 py-2 rounded-xl bg-[#D7193F] text-white text-sm font-semibold disabled:opacity-50">Xác nhận</button></div>
        </div>}
      </Modal>

      {/* BULK ENROLLMENT MODAL */}
      <Modal
        open={enrollModalOpen}
        onClose={() => setEnrollModalOpen(false)}
        title="Ghi danh nhân sự vào khóa học"
        subtitle="Import có dòng sai bị từ chối toàn bộ lô (nguyên tử), tuyệt đối không ghi một phần."
        maxWidth="max-w-3xl"
      >
        <div className="space-y-4">
          <div>
            <label htmlFor="enroll-target-course" className="block text-xs font-semibold text-[#24334B] mb-1">
              Chọn khóa học đích
            </label>
            <select
              id="enroll-target-course"
              value={targetCourseId}
              onChange={(e) => setTargetCourseId(e.target.value)}
              className="w-full px-3.5 py-2 rounded-xl border border-[#E4E8F0] text-sm bg-white"
            >
              {state.courses.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.code} · {c.name} ({c.enrolledUserIds.length} đang học)
                </option>
              ))}
            </select>
          </div>

          <div className="flex items-center gap-2 border-b border-[#E4E8F0] pb-2">
            <button
              type="button"
              onClick={() => setEnrollTab('select')}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold ${
                enrollTab === 'select' ? 'bg-[#24334B] text-white' : 'text-[#5B6B84] hover:bg-[#F5F6FA]'
              }`}
            >
              Chọn nhiều từ danh sách
            </button>
            <button
              type="button"
              onClick={() => setEnrollTab('bulk')}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold ${
                enrollTab === 'bulk' ? 'bg-[#24334B] text-white' : 'text-[#5B6B84] hover:bg-[#F5F6FA]'
              }`}
            >
              Dán mã / username hoặc kéo-thả CSV/TXT
            </button>
          </div>

          {enrollTab === 'select' && targetCourse && (
            <div className="space-y-3">
              <div className="max-h-64 overflow-y-auto border border-[#E4E8F0] rounded-xl divide-y divide-[#EEF1F6]">
                {state.users
                  .filter((u) => u.role === 'learner' && u.accountStatus === 'active' && !u.archivedAt)
                  .map((u) => {
                    const already = targetCourse.enrolledUserIds.includes(u.id);
                    const checked = selectedUserIds.includes(u.id);
                    return (
                      <label
                        key={u.id}
                        className={`flex items-center justify-between px-4 py-2.5 text-xs ${
                          already ? 'bg-[#FAFBFD] opacity-60' : 'hover:bg-[#F5F6FA]'
                        }`}
                      >
                        <div className="flex items-center gap-3">
                          <input
                            type="checkbox"
                            disabled={already}
                            checked={checked}
                            onChange={(e) => {
                              if (e.target.checked) {
                                setSelectedUserIds([...selectedUserIds, u.id]);
                              } else {
                                setSelectedUserIds(selectedUserIds.filter((id) => id !== u.id));
                              }
                            }}
                            className="accent-[#D7193F]"
                          />
                          <div>
                            <span className="font-semibold text-[#24334B]">{u.name}</span>{' '}
                            <span className="font-mono-num text-[#5B6B84]">({u.code})</span>
                          </div>
                        </div>
                        <span className="text-[#5B6B84]">
                          {already ? 'Đã ghi danh' : u.cohortName}
                        </span>
                      </label>
                    );
                  })}
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setEnrollModalOpen(false)}
                  className="px-4 py-2 rounded-xl border border-[#E4E8F0] text-sm font-medium"
                >
                  Hủy
                </button>
                <button
                  type="button"
                  disabled={selectedUserIds.length === 0}
                  onClick={() => {
                    void onRunMutation(
                      () => apiClient.enrollBulk(targetCourse.id, { userIds: selectedUserIds }),
                      `Đã ghi danh ${selectedUserIds.length} học viên vào khóa học.`
                    ).then((ok) => {
                      if (ok) setEnrollModalOpen(false);
                    });
                  }}
                  className="px-4 py-2 rounded-xl bg-[#D7193F] text-white text-sm font-semibold hover:bg-[#B91335] disabled:opacity-50"
                >
                  Xác nhận ghi danh ({selectedUserIds.length} người)
                </button>
              </div>
            </div>
          )}

          {enrollTab === 'bulk' && targetCourse && (
            <div className="space-y-3">
              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  setIsDragging(true);
                }}
                onDragLeave={() => setIsDragging(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setIsDragging(false);
                  const file = e.dataTransfer.files?.[0];
                  if (file) handleFileRead(file);
                }}
                className={`p-4 rounded-xl border-2 border-dashed transition-colors ${
                  isDragging ? 'border-[#D7193F] bg-[#FDF2F4]/50' : 'border-[#D6DCE8] bg-[#FAFBFD]'
                }`}
              >
                <div className="flex items-center justify-between mb-2">
                  <span className="text-xs font-medium text-[#24334B] flex items-center gap-1.5">
                    <FileUp className="w-4 h-4 text-[#D7193F]" />
                    Dán mỗi dòng 01 mã nhân sự hoặc username, hoặc kéo-thả tệp .CSV / .TXT
                  </span>
                  <label className="text-[11px] font-semibold text-[#24334B] underline cursor-pointer">
                    Chọn tệp
                    <input
                      type="file"
                      accept=".csv,.txt"
                      className="hidden"
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        if (f) handleFileRead(f);
                      }}
                    />
                  </label>
                </div>
                <textarea
                  rows={4}
                  value={bulkText}
                  onChange={(e) => setBulkText(e.target.value)}
                  aria-label="Dán danh sách mã hoặc username để ghi danh hàng loạt"
                  placeholder={'hocvien.qa@example.invalid\nSSI-TTS-002'}
                  className="w-full px-3 py-2 rounded-lg border border-[#E4E8F0] bg-white text-xs font-mono-num"
                />
              </div>

              {parsedBulkLines.length > 0 && (
                <div className="border border-[#E4E8F0] rounded-xl overflow-hidden">
                  <div className="px-4 py-2 bg-[#FAFBFD] border-b border-[#E4E8F0] flex items-center justify-between text-xs">
                    <span className="font-semibold text-[#24334B]">
                      Kiểm tra trước ({parsedBulkLines.length} dòng)
                    </span>
                    {bulkHasErrors ? (
                      <span className="text-[#D7193F] font-semibold">
                        Có lỗi — máy chủ sẽ từ chối cả lô
                      </span>
                    ) : (
                      <span className="text-emerald-700 font-semibold">
                        Hợp lệ ({bulkValidIds.length} người sẵn sàng)
                      </span>
                    )}
                  </div>
                  <div className="max-h-44 overflow-y-auto divide-y divide-[#EEF1F6] text-xs">
                    {parsedBulkLines.map((line) => (
                      <div
                        key={`${line.lineNumber}-${line.raw}`}
                        className={`px-4 py-2 flex items-center justify-between gap-3 ${
                          line.error ? 'bg-rose-50/70' : 'bg-white'
                        }`}
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="font-mono-num text-[#56657A]">#{line.lineNumber}</span>
                          <span className="font-mono-num font-medium text-[#24334B] truncate">
                            {line.identifier || line.raw}
                          </span>
                          {line.matchedUser && (
                            <span className="text-[#5B6B84] truncate">
                              → {line.matchedUser.name}
                            </span>
                          )}
                        </div>
                        {line.error ? (
                          <span className="inline-flex items-center gap-1 text-rose-700 font-medium shrink-0">
                            <AlertCircle className="w-3.5 h-3.5" />
                            {line.error}
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-emerald-700 font-medium shrink-0">
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            Hợp lệ
                          </span>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setEnrollModalOpen(false)}
                  className="px-4 py-2 rounded-xl border border-[#E4E8F0] text-sm font-medium"
                >
                  Hủy
                </button>
                <button
                  type="button"
                  disabled={!bulkText.trim()}
                  onClick={() => {
                    void onRunMutation(
                      () => apiClient.enrollBulk(targetCourse.id, { importText: bulkText }),
                      'Đã ghi danh thành công toàn bộ danh sách import.'
                    ).then((ok) => {
                      if (ok) setEnrollModalOpen(false);
                    });
                  }}
                  className="px-4 py-2 rounded-xl bg-[#D7193F] text-white text-sm font-semibold hover:bg-[#B91335] disabled:opacity-50"
                >
                  Gửi máy chủ ghi danh hàng loạt
                </button>
              </div>
            </div>
          )}
        </div>
      </Modal>

      {/* LIFECYCLE / 4 DATES MODAL */}
      <Modal
        open={Boolean(lifecycleUser)}
        onClose={() => setLifecycleUser(null)}
        title={`4 mốc thực tập & Trạng thái: ${lifecycleUser?.name || ''}`}
        subtitle="Tạm dừng hoặc Rút khỏi đợt sẽ tự động khóa quyền học các khóa trong đợt."
        maxWidth="max-w-lg"
      >
        <div className="space-y-3.5">
          <div className="text-xs p-3 rounded-xl bg-[#FAFBFD] border border-[#E4E8F0]">
            <label htmlFor="lf-transfer-target" className="block font-semibold mb-1">Chuyển đợt (nếu cần)</label>
            <select id="lf-transfer-target" className="w-full p-2 border rounded-lg" value={lfTargetIntake} onChange={e=>setLfTargetIntake(e.target.value)}>
              <option value="">Giữ đợt hiện tại</option>{state.cohorts.filter(i=>i.id!==lifecycleUser?.cohortId && i.status!=='Đã kết thúc').map(i=><option key={i.id} value={i.id}>{i.name}</option>)}
            </select>
            {lfTargetIntake && <p className="mt-2 text-[#5B6B84]">Các mốc bên dưới áp dụng cho hồ sơ mới. Hồ sơ, điểm và nhật ký của đợt cũ được giữ nguyên; hãy ghi danh khóa học mới sau khi chuyển.</p>}
          </div>
          <div className="grid grid-cols-2 gap-3 text-xs">
            <div>
              <label className="block font-semibold text-[#24334B] mb-1">Ngày nhận việc</label>
              <input
                type="date"
                value={lfInternDate}
                onChange={(e) => setLfInternDate(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-[#E4E8F0] font-mono-num"
              />
            </div>
            <div>
              <label className="block font-semibold text-[#24334B] mb-1">Ngày bắt đầu đào tạo</label>
              <input
                type="date"
                value={lfTrainDate}
                onChange={(e) => setLfTrainDate(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-[#E4E8F0] font-mono-num"
              />
            </div>
            <div>
              <label className="block font-semibold text-[#24334B] mb-1">Ngày bắt đầu lộ trình</label>
              <input
                type="date"
                value={lfRoadDate}
                onChange={(e) => setLfRoadDate(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-[#E4E8F0] font-mono-num"
              />
            </div>
            <div>
              <label className="block font-semibold text-[#24334B] mb-1">Ngày kết thúc</label>
              <input
                type="date"
                value={lfEndDate}
                onChange={(e) => setLfEndDate(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-[#E4E8F0] font-mono-num"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-[#24334B] mb-1">
              Trạng thái tham gia đợt
            </label>
            <select
              value={lfStatus}
              onChange={(e) => setLfStatus(e.target.value as LifecycleStatus)}
              className="w-full px-3 py-2 rounded-xl border border-[#E4E8F0] text-sm bg-white"
            >
              <option value="Đang tham gia">Đang tham gia</option>
              <option value="Tạm dừng">Tạm dừng</option>
              <option value="Hoàn thành">Hoàn thành</option>
              <option value="Rút khỏi đợt">Rút khỏi đợt</option>
            </select>
          </div>

          {showPrivate && (
            <div>
              <label className="block text-xs font-semibold text-[#24334B] mb-1">
                Ghi chú riêng HR / Mentor (ẩn với Người học &amp; Quản lý tổng hợp)
              </label>
              <textarea
                rows={2}
                value={lfNote}
                onChange={(e) => setLfNote(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-[#E4E8F0] text-xs"
              />
            </div>
          )}

          <div>
            <label className="block text-xs font-semibold text-[#24334B] mb-1">
              Lý do cập nhật (bắt buộc) *
            </label>
            <input
              type="text"
              value={lfReason}
              onChange={(e) => setLfReason(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-[#E4E8F0] text-sm"
            />
          </div>

          <div className="flex justify-end gap-2 pt-2 border-t border-[#E4E8F0]">
            <button
              type="button"
              onClick={() => setLifecycleUser(null)}
              className="px-4 py-2 rounded-xl border border-[#E4E8F0] text-sm font-medium"
            >
              Hủy
            </button>
            <button
              type="button"
              disabled={!lfReason.trim() || !lifecycleUser?.membershipId}
              onClick={() => {
                if (!lifecycleUser?.membershipId) return;
                void onRunMutation(
                  () =>
                    lfTargetIntake ? apiClient.transferMembership(lifecycleUser.membershipId!, {
                      expectedRevision:lifecycleUser.membershipRevision || 1,intakeId:lfTargetIntake,
                      internshipStartDate:lfInternDate,trainingStartDate:lfTrainDate,roadmapStartDate:lfRoadDate,
                      endDate:lfEndDate || null,reason:lfReason.trim(),
                    }) : apiClient.updateMembership(lifecycleUser.membershipId!, {
                      expectedRevision: lifecycleUser.membershipRevision || 1,
                      status: lfStatus,
                      internshipStartDate: lfInternDate || undefined,
                      trainingStartDate: lfTrainDate || undefined,
                      roadmapStartDate: lfRoadDate || undefined,
                      endDate: lfEndDate || null,
                      privateNote: showPrivate ? lfNote : undefined,
                      reason: lfReason.trim(),
                    }),
                  `Đã cập nhật hồ sơ vòng đời cho ${lifecycleUser.name}.`
                ).then((ok) => {
                  if (ok) setLifecycleUser(null);
                });
              }}
              className="px-4 py-2 rounded-xl bg-[#D7193F] text-white text-sm font-semibold hover:bg-[#B91335] disabled:opacity-50"
            >
              Lưu thay đổi
            </button>
          </div>
        </div>
      </Modal>

      {/* ACCOUNT SECURITY ACTION MODAL (Lock / Reset Password / Google Allowlist) */}
      <Modal open={Boolean(roleUser)} onClose={()=>setRoleUser(null)} title={`Đổi vai trò: ${roleUser?.name||''}`} maxWidth="max-w-md"><div className="space-y-3"><p className="text-xs text-[#5B6B84]">Lịch sử học tập và chấm công được giữ. Sau khi đổi, người dùng đăng nhập lại; phân công đợt riêng nếu chuyển sang Mentor.</p><label className="block text-xs">Vai trò mới<select aria-label="Vai trò mới" value={nextRole} onChange={e=>setNextRole(e.target.value as UserProfile['role'])} className="w-full border rounded-lg p-2 mt-1"><option value="learner">Học viên</option><option value="mentor">Mentor</option><option value="manager">Quản lý tổng hợp</option><option value="admin">Quản trị viên</option></select></label><label className="block text-xs">Lý do đổi vai trò<textarea aria-label="Lý do đổi vai trò" value={roleReason} onChange={e=>setRoleReason(e.target.value)} rows={3} className="w-full border rounded-lg p-2 mt-1"/></label><button type="button" disabled={roleReason.trim().length<3||nextRole===roleUser?.role} onClick={()=>{if(roleUser)void onRunMutation(()=>apiClient.changeUserRole(roleUser.id,nextRole,roleReason.trim()),'Đã đổi vai trò; người dùng cần đăng nhập lại.').then(ok=>{if(ok)setRoleUser(null);});}} className="px-3 py-2 rounded-lg bg-[#D7193F] text-white text-xs disabled:opacity-50">Lưu vai trò</button></div></Modal>
      <Modal
        open={Boolean(actionUser)}
        onClose={() => setActionUser(null)}
        title={
          actionUser?.kind === 'lock'
            ? `${actionUser.user.accountStatus === 'locked' ? 'Mở khóa' : 'Khóa'} tài khoản: ${actionUser.user.name}`
            : actionUser?.kind === 'reset'
              ? `Đặt lại mật khẩu: ${actionUser?.user.name}`
              : `Liên kết Google Allowlist: ${actionUser?.user.name || ''}`
        }
        maxWidth="max-w-md"
      >
        {actionUser && (
          <div className="space-y-3.5">
            {actionUser.kind === 'reset' && (
              <div>
                <label htmlFor="reset-password" className="block text-xs font-semibold text-[#24334B] mb-1">
                  Mật khẩu mới (tối thiểu 8 ký tự) *
                </label>
                <PasswordInput
                  id="reset-password"
                  autoComplete="new-password"
                  value={actionPassword}
                  onChange={(e) => setActionPassword(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-[#E4E8F0] text-sm"
                />
                <label className="mt-3 flex items-start gap-2 text-sm text-[#24334B]">
                  <input type="checkbox" checked={requirePasswordChange} onChange={e=>setRequirePasswordChange(e.target.checked)} className="mt-0.5 accent-[#D7193F]" />
                  Yêu cầu học viên đổi mật khẩu sau khi đăng nhập
                </label>
                <p className="mt-2 text-xs text-[#5B6B84]">{requirePasswordChange ? 'Học viên đăng nhập bằng mật khẩu vừa cấp, sau đó phải đổi mật khẩu trước khi tiếp tục.' : 'Học viên dùng được ngay mật khẩu vừa cấp và có thể tự đổi trong Hồ sơ & Mật khẩu.'}</p>
              </div>
            )}

            {actionUser.kind === 'google' && (
              <div className="space-y-2.5">
                <div>
                  <label className="block text-xs font-semibold text-[#24334B] mb-1">
                    Email Google được phép đăng nhập (để trống để gỡ liên kết)
                  </label>
                  <input
                    type="email"
                    value={actionGoogleEmail}
                    onChange={(e) => setActionGoogleEmail(e.target.value)}
                    placeholder="name@ssi.com.vn"
                    className="w-full px-3 py-2 rounded-xl border border-[#E4E8F0] text-sm"
                  />
                </div>
                <label className="flex items-center gap-2 text-xs text-[#24334B]">
                  <input
                    type="checkbox"
                    checked={actionGoogleApproved}
                    onChange={(e) => setActionGoogleApproved(e.target.checked)}
                    className="accent-[#D7193F]"
                  />
                  Cho phép đăng nhập bằng Google với email này
                </label>
              </div>
            )}

            <div>
              <label className="block text-xs font-semibold text-[#24334B] mb-1">
                Lý do thực hiện (lưu Audit) *
              </label>
              <input
                type="text"
                value={actionReason}
                onChange={(e) => setActionReason(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-[#E4E8F0] text-sm"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2 border-t border-[#E4E8F0]">
              <button
                type="button"
                onClick={() => setActionUser(null)}
                className="px-4 py-2 rounded-xl border border-[#E4E8F0] text-sm"
              >
                Hủy
              </button>
              <button
                type="button"
                disabled={
                  !actionReason.trim() ||
                  (actionUser.kind === 'reset' && actionPassword.length < 8)
                }
                onClick={() => {
                  const target = actionUser;
                  void onRunMutation(async () => {
                    if (target.kind === 'lock') {
                      const nextSt =
                        target.user.accountStatus === 'locked' ? 'active' : 'locked';
                      await apiClient.toggleUserStatus(
                        target.user.id,
                        nextSt,
                        actionReason.trim()
                      );
                    } else if (target.kind === 'reset') {
                      await apiClient.resetUserPassword(
                        target.user.id,
                        actionPassword,
                        actionReason.trim(),
                        requirePasswordChange
                      );
                    } else {
                      await apiClient.updateUserGoogleLink(target.user.id, {
                        googleEmail: actionGoogleEmail.trim() || null,
                        googleApproved: actionGoogleApproved,
                        reason: actionReason.trim(),
                      });
                    }
                  }, 'Đã cập nhật trạng thái bảo mật tài khoản.').then((ok) => {
                    if (ok) setActionUser(null);
                  });
                }}
                className="px-4 py-2 rounded-xl bg-[#D7193F] text-white text-sm font-semibold disabled:opacity-50"
              >
                Xác nhận
              </button>
            </div>
          </div>
        )}
      </Modal>

      {/* MENTOR ASSIGNMENT MODAL */}
      <Modal
        open={mentorModalOpen}
        onClose={() => setMentorModalOpen(false)}
        title="Phân công / Thu hồi Mentor theo đợt"
        maxWidth="max-w-md"
      >
        <div className="space-y-3.5">
          <div>
            <label className="block text-xs font-semibold text-[#24334B] mb-1">Đợt thực tập</label>
            <select
              value={mIntakeId}
              onChange={(e) => setMIntakeId(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-[#E4E8F0] text-sm bg-white"
            >
              {state.cohorts.map((co) => (
                <option key={co.id} value={co.id}>
                  {co.code} · {co.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold text-[#24334B] mb-1">Mentor</label>
            <select
              value={mMentorId}
              onChange={(e) => setMMentorId(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-[#E4E8F0] text-sm bg-white"
            >
              <option value="">Chọn Mentor</option>
              {state.users
                .filter((u) => ['admin','mentor'].includes(u.role) && u.accountStatus === 'active' && !u.archivedAt)
                .map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name} ({m.code})
                  </option>
                ))}
            </select>
            {state.users.filter(u=>['admin','mentor'].includes(u.role)&&u.accountStatus==='active'&&!u.archivedAt).length===0&&<button type="button" onClick={()=>{setMentorModalOpen(false);setURole('mentor');setCreateUserOpen(true);}} className="mt-2 text-xs font-semibold text-[#D7193F] underline">Chưa có Mentor · Tạo tài khoản Mentor</button>}
          </div>
          <div className="grid grid-cols-2 gap-2">
            {(['assign', 'revoke'] as const).map((act) => (
              <button
                key={act}
                type="button"
                onClick={() => setMAction(act)}
                className={`py-2 rounded-xl border text-xs font-semibold ${
                  mAction === act
                    ? 'border-[#D7193F] bg-[#FDF2F4] text-[#D7193F]'
                    : 'border-[#E4E8F0] text-[#5B6B84]'
                }`}
              >
                {act === 'assign' ? 'Phân công đợt này' : 'Thu hồi quyền mentor'}
              </button>
            ))}
          </div>
          <div>
            <label className="block text-xs font-semibold text-[#24334B] mb-1">Lý do *</label>
            <input
              type="text"
              value={mReason}
              onChange={(e) => setMReason(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-[#E4E8F0] text-sm"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2 border-t border-[#E4E8F0]">
            <button
              type="button"
              onClick={() => setMentorModalOpen(false)}
              className="px-4 py-2 rounded-xl border border-[#E4E8F0] text-sm"
            >
              Hủy
            </button>
            <button
              type="button"
              disabled={!mIntakeId || !mMentorId || !mReason.trim()}
              onClick={() => {
                void onRunMutation(
                  () =>
                    apiClient.manageIntakeMentor(mIntakeId, {
                      mentorId: mMentorId,
                      action: mAction,
                      reason: mReason.trim(),
                    }),
                  mAction === 'assign' ? 'Đã phân công Mentor cho đợt.' : 'Đã thu hồi phân công Mentor.'
                ).then((ok) => {
                  if (ok) setMentorModalOpen(false);
                });
              }}
              className="px-4 py-2 rounded-xl bg-[#D7193F] text-white text-sm font-semibold disabled:opacity-50"
            >
              Lưu phân công
            </button>
          </div>
        </div>
      </Modal>

      {/* LIFECYCLE HISTORY MODAL */}
      <Modal
        open={Boolean(historyUser)}
        onClose={() => setHistoryUser(null)}
        title={`Lịch sử hồ sơ: ${historyUser?.name || ''}`}
      >
        {historyUser && (() => {
          const entries = state.lifecycleHistory.filter((h) => h.userId === historyUser.id);
          return entries.length === 0 ? (
            <p className="text-sm text-[#5B6B84]">
              Chưa có biến động chuyển đợt hoặc thay đổi trạng thái.
            </p>
          ) : (
            <div className="divide-y divide-[#EEF1F6]">
              {entries.map((e) => (
                <div key={e.id} className="py-3 first:pt-0 last:pb-0 text-sm">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-[#24334B]">{e.action}</span>
                    <span className="font-mono-num text-xs text-[#5B6B84]">
                      {formatVnDate(e.date)}
                    </span>
                  </div>
                  <div className="text-xs text-[#5B6B84] mt-0.5">
                    {e.fromCohort ? `${e.fromCohort} → ` : ''}
                    <strong className="text-[#24334B]">{e.toCohort}</strong> · Trạng thái:{' '}
                    <strong className="text-[#24334B]">{e.toStatus}</strong>
                  </div>
                  <div className="text-xs text-[#5B6B84] mt-0.5">
                    Lý do: {e.reason} · Thực hiện: {e.actor}
                  </div>
                </div>
              ))}
            </div>
          );
        })()}
      </Modal>
    </div>
  );
};

const PlusIconFallback: React.FC = () => <UserPlus className="w-4 h-4 text-[#24334B]" />;
