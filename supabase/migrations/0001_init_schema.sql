-- SSI Training Fullstack — Migration 0001: Core Schema, Constraints, Indexes
-- Compatible with Supabase PostgreSQL 15+

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- ============================================================
-- 1. PROFILES, PRIVATE LOGIN ALIASES & AUTH RATE LIMIT
-- ============================================================

CREATE TABLE IF NOT EXISTS public.profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  code TEXT NOT NULL UNIQUE,
  full_name TEXT NOT NULL,
  display_email TEXT, -- Nullable; never populated with fake Gmail for @ssi usernames
  role TEXT NOT NULL CHECK (role IN ('admin', 'mentor', 'manager', 'learner')),
  account_status TEXT NOT NULL DEFAULT 'active' CHECK (account_status IN ('active', 'locked')),
  must_change_password BOOLEAN NOT NULL DEFAULT TRUE,
  department TEXT NOT NULL DEFAULT 'Chi nhánh SSI',
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

-- Private username -> Supabase Auth technical identity mapping.
-- Never exposed to frontend or non-service-role queries.
CREATE TABLE IF NOT EXISTS public.auth_login_aliases (
  username TEXT PRIMARY KEY,
  user_id UUID NOT NULL UNIQUE REFERENCES public.profiles(id) ON DELETE CASCADE,
  technical_email TEXT NOT NULL UNIQUE,
  google_email TEXT UNIQUE,
  google_sub TEXT UNIQUE,
  google_approved BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

CREATE TABLE IF NOT EXISTS public.auth_rate_limits (
  rate_key TEXT PRIMARY KEY,
  attempt_count INTEGER NOT NULL DEFAULT 0,
  window_start TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  locked_until TIMESTAMPTZ
);

-- ============================================================
-- 2. PROGRAMS & IMMUTABLE PROGRAM VERSIONS
-- ============================================================

CREATE TABLE IF NOT EXISTS public.programs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  created_by UUID REFERENCES public.profiles(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

CREATE TABLE IF NOT EXISTS public.program_versions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  program_id UUID NOT NULL REFERENCES public.programs(id) ON DELETE RESTRICT,
  version_code TEXT NOT NULL,
  title TEXT NOT NULL,
  effective_from DATE NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('Bản nháp', 'Đang áp dụng', 'Hiệu lực tương lai', 'Đã lưu trữ')),
  is_locked BOOLEAN NOT NULL DEFAULT FALSE,
  approved_by UUID REFERENCES public.profiles(id),
  approved_at TIMESTAMPTZ,
  created_by UUID REFERENCES public.profiles(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  note TEXT NOT NULL DEFAULT '',
  -- Academic, attendance, KPI, visibility, templates (7 sessions, 9 phases, 20 checklist items)
  config JSONB NOT NULL,
  UNIQUE (program_id, version_code)
);

-- Prevent mutating locked/historical program version configs
CREATE OR REPLACE FUNCTION public.prevent_locked_program_version_update()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
  IF OLD.is_locked = TRUE AND (NEW.config IS DISTINCT FROM OLD.config OR NEW.effective_from IS DISTINCT FROM OLD.effective_from) THEN
    RAISE EXCEPTION 'Phiên bản chương trình đã khóa (%) không được sửa cấu hình lịch sử.', OLD.version_code;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_program_versions_immutable ON public.program_versions;
CREATE TRIGGER trg_program_versions_immutable
BEFORE UPDATE ON public.program_versions
FOR EACH ROW EXECUTE FUNCTION public.prevent_locked_program_version_update();

-- ============================================================
-- 3. INTAKES (COHORTS), MEMBERSHIPS, MENTORS & LIFECYCLE
-- ============================================================

CREATE TABLE IF NOT EXISTS public.intakes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  program_version_id UUID NOT NULL REFERENCES public.program_versions(id) ON DELETE RESTRICT,
  start_date DATE NOT NULL,
  end_date DATE NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('Sắp khai giảng', 'Đang diễn ra', 'Đã kết thúc')),
  created_by UUID REFERENCES public.profiles(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  CHECK (end_date >= start_date)
);

CREATE TABLE IF NOT EXISTS public.intake_mentors (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  intake_id UUID NOT NULL REFERENCES public.intakes(id) ON DELETE CASCADE,
  mentor_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  assigned_by UUID REFERENCES public.profiles(id),
  assigned_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  revoked_at TIMESTAMPTZ,
  is_active BOOLEAN NOT NULL DEFAULT TRUE
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_intake_mentor_active
  ON public.intake_mentors (intake_id, mentor_id)
  WHERE is_active = TRUE;

CREATE TABLE IF NOT EXISTS public.intake_memberships (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  intake_id UUID NOT NULL REFERENCES public.intakes(id) ON DELETE RESTRICT,
  program_version_id UUID NOT NULL REFERENCES public.program_versions(id) ON DELETE RESTRICT,
  internship_start_date DATE NOT NULL,
  training_start_date DATE NOT NULL,
  roadmap_start_date DATE NOT NULL,
  end_date DATE,
  status TEXT NOT NULL DEFAULT 'Đang tham gia'
    CHECK (status IN ('Đang tham gia', 'Tạm dừng', 'Hoàn thành', 'Rút khỏi đợt')),
  private_note TEXT NOT NULL DEFAULT '', -- Hidden from learners and general managers
  is_current BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  UNIQUE (user_id, intake_id)
);

CREATE INDEX IF NOT EXISTS idx_memberships_intake ON public.intake_memberships(intake_id, status);
CREATE INDEX IF NOT EXISTS idx_memberships_user ON public.intake_memberships(user_id, is_current);

CREATE TABLE IF NOT EXISTS public.lifecycle_history (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  membership_id UUID REFERENCES public.intake_memberships(id) ON DELETE SET NULL,
  event_date DATE NOT NULL DEFAULT (timezone('Asia/Ho_Chi_Minh', now()))::date,
  action TEXT NOT NULL,
  from_intake_id UUID REFERENCES public.intakes(id),
  to_intake_id UUID REFERENCES public.intakes(id),
  from_status TEXT,
  to_status TEXT NOT NULL,
  actor_id UUID NOT NULL REFERENCES public.profiles(id),
  reason TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

-- ============================================================
-- 4. COURSES, SECTIONS, MATERIALS, ENROLLMENTS
-- ============================================================

CREATE TABLE IF NOT EXISTS public.courses (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  intake_id UUID NOT NULL REFERENCES public.intakes(id) ON DELETE RESTRICT,
  description TEXT NOT NULL DEFAULT '',
  cover_image_path TEXT,
  start_date DATE NOT NULL,
  end_date DATE NOT NULL,
  status TEXT NOT NULL DEFAULT 'Đang mở' CHECK (status IN ('Nháp', 'Đang mở', 'Đã đóng', 'Lưu trữ')),
  pass_score NUMERIC(5,2) NOT NULL DEFAULT 70 CHECK (pass_score > 0 AND pass_score <= 100),
  completion_criteria JSONB NOT NULL DEFAULT '{"minMaterialPercent": 80, "minAttendancePercent": 85, "requireChecklistApproved": true, "requireAllMandatorySubmitted": true}'::jsonb,
  artwork_variant TEXT NOT NULL DEFAULT 'crimson-grid',
  created_by UUID REFERENCES public.profiles(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  CHECK (end_date >= start_date)
);

CREATE INDEX IF NOT EXISTS idx_courses_intake ON public.courses(intake_id);

CREATE TABLE IF NOT EXISTS public.course_sections (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  course_id UUID NOT NULL REFERENCES public.courses(id) ON DELETE CASCADE,
  group_key TEXT NOT NULL CHECK (group_key IN ('hoc_lieu', 'thuc_hanh', 'bai_tap', 'kem_cap')),
  title TEXT NOT NULL,
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

CREATE TABLE IF NOT EXISTS public.learning_materials (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  course_id UUID NOT NULL REFERENCES public.courses(id) ON DELETE CASCADE,
  section_id UUID REFERENCES public.course_sections(id) ON DELETE SET NULL,
  group_key TEXT NOT NULL CHECK (group_key IN ('hoc_lieu', 'thuc_hanh', 'bai_tap', 'kem_cap')),
  title TEXT NOT NULL,
  material_type TEXT NOT NULL CHECK (material_type IN ('Tài liệu PDF', 'Bài giảng video', 'Quy trình nội bộ', 'Hướng dẫn thực hành', 'Liên kết')),
  content_markdown TEXT NOT NULL DEFAULT '',
  external_url TEXT,
  file_object_id UUID,
  duration_label TEXT NOT NULL DEFAULT '15 phút',
  is_required_for_completion BOOLEAN NOT NULL DEFAULT TRUE,
  sort_order INTEGER NOT NULL DEFAULT 0,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

CREATE TABLE IF NOT EXISTS public.course_enrollments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  course_id UUID NOT NULL REFERENCES public.courses(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  membership_id UUID REFERENCES public.intake_memberships(id) ON DELETE SET NULL,
  enrolled_by UUID REFERENCES public.profiles(id),
  enrolled_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'suspended', 'completed', 'withdrawn')),
  UNIQUE (course_id, user_id)
);

CREATE INDEX IF NOT EXISTS idx_enrollments_user ON public.course_enrollments(user_id, status);

CREATE TABLE IF NOT EXISTS public.material_progress (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  material_id UUID NOT NULL REFERENCES public.learning_materials(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  completed_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  UNIQUE (material_id, user_id)
);

-- ============================================================
-- 5. PRIVATE STORAGE FILE METADATA
-- ============================================================

CREATE TABLE IF NOT EXISTS public.file_objects (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  bucket_name TEXT NOT NULL DEFAULT 'ssi-private-files',
  storage_path TEXT NOT NULL UNIQUE,
  original_name TEXT NOT NULL,
  mime_type TEXT NOT NULL,
  size_bytes BIGINT NOT NULL CHECK (size_bytes > 0 AND size_bytes <= 15728640), -- 15 MB max
  entity_type TEXT NOT NULL CHECK (entity_type IN ('material', 'assignment_prompt', 'assignment_submission', 'checklist_evidence', 'journal_evidence', 'task_evidence')),
  entity_id UUID NOT NULL,
  course_id UUID REFERENCES public.courses(id) ON DELETE CASCADE,
  owner_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

CREATE INDEX IF NOT EXISTS idx_file_objects_entity ON public.file_objects(entity_type, entity_id);

-- ============================================================
-- 6. ASSIGNMENTS, SUBMISSIONS & REVISIONS
-- ============================================================

CREATE TABLE IF NOT EXISTS public.assignments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  course_id UUID NOT NULL REFERENCES public.courses(id) ON DELETE CASCADE,
  group_key TEXT NOT NULL DEFAULT 'bai_tap',
  title TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  instructions TEXT NOT NULL DEFAULT '',
  due_at TIMESTAMPTZ NOT NULL,
  lock_at TIMESTAMPTZ,
  allow_late BOOLEAN NOT NULL DEFAULT TRUE,
  max_score NUMERIC(6,2) NOT NULL DEFAULT 100 CHECK (max_score > 0),
  pass_threshold NUMERIC(6,2) NOT NULL DEFAULT 70 CHECK (pass_threshold >= 0),
  weight NUMERIC(5,2) NOT NULL DEFAULT 20 CHECK (weight >= 0 AND weight <= 100),
  is_hidden_score BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

CREATE TABLE IF NOT EXISTS public.assignment_submissions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  assignment_id UUID NOT NULL REFERENCES public.assignments(id) ON DELETE CASCADE,
  learner_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  status TEXT NOT NULL DEFAULT 'Nháp' CHECK (status IN ('Nháp', 'Đã nộp', 'Đã chấm', 'Yêu cầu nộp lại')),
  latest_text TEXT NOT NULL DEFAULT '',
  latest_attachments JSONB NOT NULL DEFAULT '[]'::jsonb,
  submitted_at TIMESTAMPTZ,
  is_late BOOLEAN NOT NULL DEFAULT FALSE,
  score NUMERIC(6,2), -- NULL = Chưa chấm, 0 = 0 điểm
  feedback TEXT NOT NULL DEFAULT '',
  graded_by UUID REFERENCES public.profiles(id),
  graded_at TIMESTAMPTZ,
  revision INTEGER NOT NULL DEFAULT 1,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  UNIQUE (assignment_id, learner_id)
);

CREATE TABLE IF NOT EXISTS public.assignment_submission_revisions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  submission_id UUID NOT NULL REFERENCES public.assignment_submissions(id) ON DELETE CASCADE,
  revision_number INTEGER NOT NULL,
  action TEXT NOT NULL,
  text_content TEXT NOT NULL DEFAULT '',
  attachments JSONB NOT NULL DEFAULT '[]'::jsonb,
  score NUMERIC(6,2),
  feedback TEXT NOT NULL DEFAULT '',
  actor_id UUID NOT NULL REFERENCES public.profiles(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

-- ============================================================
-- 7. QUIZZES, PRIVATE ANSWER KEYS & SERVER-SIDE ATTEMPTS
-- ============================================================

CREATE TABLE IF NOT EXISTS public.quizzes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  course_id UUID NOT NULL REFERENCES public.courses(id) ON DELETE CASCADE,
  group_key TEXT NOT NULL DEFAULT 'bai_tap',
  title TEXT NOT NULL,
  due_at TIMESTAMPTZ NOT NULL,
  duration_minutes INTEGER NOT NULL DEFAULT 15 CHECK (duration_minutes >= 1),
  max_attempts INTEGER NOT NULL DEFAULT 1 CHECK (max_attempts >= 1),
  shuffle_questions BOOLEAN NOT NULL DEFAULT FALSE,
  allow_review_answers BOOLEAN NOT NULL DEFAULT FALSE,
  max_score NUMERIC(6,2) NOT NULL DEFAULT 100 CHECK (max_score > 0),
  pass_threshold NUMERIC(6,2) NOT NULL DEFAULT 70,
  weight NUMERIC(5,2) NOT NULL DEFAULT 20 CHECK (weight >= 0 AND weight <= 100),
  is_hidden_score BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

CREATE TABLE IF NOT EXISTS public.quiz_questions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  quiz_id UUID NOT NULL REFERENCES public.quizzes(id) ON DELETE CASCADE,
  question_type TEXT NOT NULL DEFAULT 'single_choice'
    CHECK (question_type IN ('single_choice', 'multi_choice', 'true_false', 'essay')),
  prompt TEXT NOT NULL,
  options JSONB NOT NULL DEFAULT '[]'::jsonb,
  points NUMERIC(6,2) NOT NULL DEFAULT 10 CHECK (points > 0),
  sort_order INTEGER NOT NULL DEFAULT 0
);

-- STRICTLY PRIVATE: learners cannot read answer keys while attempting!
CREATE TABLE IF NOT EXISTS public.quiz_answer_keys (
  question_id UUID PRIMARY KEY REFERENCES public.quiz_questions(id) ON DELETE CASCADE,
  correct_indices JSONB NOT NULL DEFAULT '[]'::jsonb,
  rubric_note TEXT NOT NULL DEFAULT ''
);

CREATE TABLE IF NOT EXISTS public.quiz_attempts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  quiz_id UUID NOT NULL REFERENCES public.quizzes(id) ON DELETE CASCADE,
  learner_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  attempt_number INTEGER NOT NULL DEFAULT 1,
  started_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  expires_at TIMESTAMPTZ NOT NULL,
  submitted_at TIMESTAMPTZ,
  status TEXT NOT NULL DEFAULT 'Đang làm' CHECK (status IN ('Đang làm', 'Đã nộp', 'Hết giờ tự chốt')),
  objective_score NUMERIC(6,2),
  essay_score NUMERIC(6,2),
  total_score NUMERIC(6,2), -- NULL while ungraded essay pending
  graded_by UUID REFERENCES public.profiles(id),
  feedback TEXT NOT NULL DEFAULT '',
  revision INTEGER NOT NULL DEFAULT 1,
  UNIQUE (quiz_id, learner_id, attempt_number)
);

CREATE TABLE IF NOT EXISTS public.quiz_answers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  attempt_id UUID NOT NULL REFERENCES public.quiz_attempts(id) ON DELETE CASCADE,
  question_id UUID NOT NULL REFERENCES public.quiz_questions(id) ON DELETE CASCADE,
  selected_indices JSONB NOT NULL DEFAULT '[]'::jsonb,
  essay_text TEXT NOT NULL DEFAULT '',
  awarded_points NUMERIC(6,2),
  grader_feedback TEXT NOT NULL DEFAULT '',
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  UNIQUE (attempt_id, question_id)
);

-- ============================================================
-- 8. GRADE ITEMS, GRADES & GRADE HISTORY
-- ============================================================

CREATE TABLE IF NOT EXISTS public.grade_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  course_id UUID NOT NULL REFERENCES public.courses(id) ON DELETE CASCADE,
  item_type TEXT NOT NULL CHECK (item_type IN ('assignment', 'quiz', 'manual')),
  source_id UUID,
  title TEXT NOT NULL,
  max_score NUMERIC(6,2) NOT NULL DEFAULT 100,
  pass_threshold NUMERIC(6,2) NOT NULL DEFAULT 70,
  weight NUMERIC(5,2) NOT NULL DEFAULT 0,
  is_hidden BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

CREATE TABLE IF NOT EXISTS public.grades (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  grade_item_id UUID NOT NULL REFERENCES public.grade_items(id) ON DELETE CASCADE,
  learner_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  score NUMERIC(6,2), -- NULL = ungraded
  feedback TEXT NOT NULL DEFAULT '',
  updated_by UUID REFERENCES public.profiles(id),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  UNIQUE (grade_item_id, learner_id)
);

CREATE TABLE IF NOT EXISTS public.grade_history (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  grade_id UUID NOT NULL REFERENCES public.grades(id) ON DELETE CASCADE,
  before_score NUMERIC(6,2),
  after_score NUMERIC(6,2),
  actor_id UUID NOT NULL REFERENCES public.profiles(id),
  reason TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

-- ============================================================
-- 9. TRAINING SESSIONS, ATTENDANCE & MAKEUP LINKS
-- ============================================================

CREATE TABLE IF NOT EXISTS public.training_sessions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  course_id UUID NOT NULL REFERENCES public.courses(id) ON DELETE CASCADE,
  intake_id UUID NOT NULL REFERENCES public.intakes(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  session_order INTEGER NOT NULL DEFAULT 1,
  scheduled_start TIMESTAMPTZ NOT NULL,
  scheduled_end TIMESTAMPTZ NOT NULL,
  location_or_link TEXT NOT NULL DEFAULT '',
  instructor_id UUID REFERENCES public.profiles(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

CREATE TABLE IF NOT EXISTS public.session_attendance (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id UUID NOT NULL REFERENCES public.training_sessions(id) ON DELETE CASCADE,
  learner_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  status TEXT NOT NULL DEFAULT 'Chưa điểm danh'
    CHECK (status IN ('Chưa điểm danh', 'Có mặt', 'Đi muộn', 'Vắng', 'Có phép', 'Học bù')),
  verified_by UUID REFERENCES public.profiles(id),
  verified_at TIMESTAMPTZ,
  note TEXT NOT NULL DEFAULT '',
  UNIQUE (session_id, learner_id)
);

CREATE TABLE IF NOT EXISTS public.makeup_links (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  missed_attendance_id UUID NOT NULL UNIQUE REFERENCES public.session_attendance(id) ON DELETE CASCADE,
  makeup_session_id UUID REFERENCES public.training_sessions(id) ON DELETE SET NULL,
  evidence_note TEXT NOT NULL DEFAULT '',
  evidence_file_id UUID REFERENCES public.file_objects(id),
  status TEXT NOT NULL DEFAULT 'Đã gửi' CHECK (status IN ('Đã gửi', 'Đã duyệt', 'Yêu cầu sửa')),
  reviewed_by UUID REFERENCES public.profiles(id),
  reviewed_at TIMESTAMPTZ,
  review_reason TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

-- ============================================================
-- 10. CLOCK ATTENDANCE (VN TIME), SEPARATE VERIFY, ARCHIVE, AUDIT
-- ============================================================

CREATE TABLE IF NOT EXISTS public.attendance_records (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  intake_id UUID NOT NULL REFERENCES public.intakes(id) ON DELETE RESTRICT,
  work_date DATE NOT NULL,
  shift_name TEXT NOT NULL DEFAULT 'Ca hành chính chi nhánh',
  shift_start TEXT NOT NULL DEFAULT '08:00',
  shift_end TEXT NOT NULL DEFAULT '17:00',
  late_threshold TEXT NOT NULL DEFAULT '08:05',
  self_clock_in TEXT,
  self_clock_out TEXT,
  verified_clock_in TEXT,
  verified_clock_out TEXT,
  check_in_status TEXT NOT NULL DEFAULT 'Chờ duyệt'
    CHECK (check_in_status IN ('Chờ duyệt', 'Đã xác nhận', 'Từ chối', 'Chưa bấm')),
  check_out_status TEXT NOT NULL DEFAULT 'Chưa bấm'
    CHECK (check_out_status IN ('Chờ duyệt', 'Đã xác nhận', 'Từ chối', 'Chưa bấm')),
  check_in_verified_by UUID REFERENCES public.profiles(id),
  check_in_verified_at TIMESTAMPTZ,
  check_out_verified_by UUID REFERENCES public.profiles(id),
  check_out_verified_at TIMESTAMPTZ,
  check_in_conclusion_mode TEXT NOT NULL DEFAULT 'schedule'
    CHECK (check_in_conclusion_mode IN ('schedule', 'admin_ontime', 'admin_late')),
  conclusion TEXT NOT NULL DEFAULT 'Chưa xác nhận'
    CHECK (conclusion IN ('Đúng giờ', 'Trễ', 'Chưa xác nhận', 'Vắng mặt')),
  late_minutes INTEGER NOT NULL DEFAULT 0 CHECK (late_minutes >= 0),
  evidence TEXT NOT NULL DEFAULT '',
  decision_reason TEXT NOT NULL DEFAULT '',
  archived BOOLEAN NOT NULL DEFAULT FALSE,
  archived_at TIMESTAMPTZ,
  archived_by UUID REFERENCES public.profiles(id),
  revision INTEGER NOT NULL DEFAULT 1,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

-- Only 1 active (non-archived) clock record per learner per Vietnam work_date
CREATE UNIQUE INDEX IF NOT EXISTS uq_attendance_active_per_day
  ON public.attendance_records (user_id, work_date)
  WHERE archived = FALSE;

CREATE INDEX IF NOT EXISTS idx_attendance_intake_date ON public.attendance_records(intake_id, work_date);

CREATE TABLE IF NOT EXISTS public.attendance_correction_requests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  attendance_id UUID NOT NULL REFERENCES public.attendance_records(id) ON DELETE CASCADE,
  requester_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  requested_in TEXT,
  requested_out TEXT,
  reason TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'Chờ xử lý' CHECK (status IN ('Chờ xử lý', 'Đã xử lý', 'Từ chối')),
  handled_by UUID REFERENCES public.profiles(id),
  handled_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

CREATE TABLE IF NOT EXISTS public.attendance_audit_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  attendance_id UUID NOT NULL REFERENCES public.attendance_records(id) ON DELETE CASCADE,
  actor_id UUID NOT NULL REFERENCES public.profiles(id),
  actor_name TEXT NOT NULL,
  action TEXT NOT NULL,
  before_state TEXT NOT NULL,
  after_state TEXT NOT NULL,
  reason TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

-- ============================================================
-- 11. WEEKLY JOURNALS, 11-TYPE KPI SNAPSHOTS, CHECKLIST, MENTORING, BASELINES
-- ============================================================

CREATE TABLE IF NOT EXISTS public.weekly_journals (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  membership_id UUID NOT NULL REFERENCES public.intake_memberships(id) ON DELETE CASCADE,
  course_id UUID NOT NULL REFERENCES public.courses(id) ON DELETE CASCADE,
  learner_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  period_code TEXT NOT NULL, -- e.g. '2026-W50'
  period_label TEXT NOT NULL,
  roadmap_phase TEXT NOT NULL DEFAULT '',
  due_at TIMESTAMPTZ NOT NULL,
  status TEXT NOT NULL DEFAULT 'Nháp'
    CHECK (status IN ('Nháp', 'Đã gửi', 'Chờ duyệt', 'Yêu cầu sửa', 'Đã duyệt', 'Mở lại')),
  work_summary TEXT NOT NULL DEFAULT '',
  results_summary TEXT NOT NULL DEFAULT '',
  blockers_summary TEXT NOT NULL DEFAULT '',
  next_plan TEXT NOT NULL DEFAULT '',
  evidence_links JSONB NOT NULL DEFAULT '[]'::jsonb,
  kpi_metrics JSONB NOT NULL DEFAULT '{}'::jsonb, -- Stores structured 11 KPI raw values & missing/na flags
  kpi_summary JSONB NOT NULL DEFAULT '{}'::jsonb, -- Server-computed KPI evaluation
  kpi_published BOOLEAN NOT NULL DEFAULT FALSE,
  revision INTEGER NOT NULL DEFAULT 1,
  reviewed_by UUID REFERENCES public.profiles(id),
  reviewed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  UNIQUE (membership_id, period_code)
);

CREATE TABLE IF NOT EXISTS public.weekly_journal_revisions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  journal_id UUID NOT NULL REFERENCES public.weekly_journals(id) ON DELETE CASCADE,
  revision_number INTEGER NOT NULL,
  status TEXT NOT NULL,
  snapshot JSONB NOT NULL,
  actor_id UUID NOT NULL REFERENCES public.profiles(id),
  reason TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

CREATE TABLE IF NOT EXISTS public.kpi_snapshots (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  journal_id UUID NOT NULL REFERENCES public.weekly_journals(id) ON DELETE CASCADE,
  program_version_id UUID NOT NULL REFERENCES public.program_versions(id),
  learner_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  period_code TEXT NOT NULL,
  overall_percent NUMERIC(6,2),
  classification TEXT NOT NULL CHECK (classification IN ('Đạt', 'Cần cải thiện', 'Cần hỗ trợ', 'Thiếu dữ liệu', 'Chờ duyệt')),
  breakdown JSONB NOT NULL,
  published BOOLEAN NOT NULL DEFAULT FALSE,
  frozen_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

CREATE TABLE IF NOT EXISTS public.checklist_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  membership_id UUID NOT NULL REFERENCES public.intake_memberships(id) ON DELETE CASCADE,
  course_id UUID NOT NULL REFERENCES public.courses(id) ON DELETE CASCADE,
  learner_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  item_order INTEGER NOT NULL,
  title TEXT NOT NULL,
  phase_label TEXT NOT NULL DEFAULT '',
  due_week_label TEXT NOT NULL DEFAULT '',
  owner_id UUID REFERENCES public.profiles(id),
  status TEXT NOT NULL DEFAULT 'Nháp'
    CHECK (status IN ('Nháp', 'Đã gửi', 'Yêu cầu sửa', 'Đã duyệt')),
  evidence_text TEXT NOT NULL DEFAULT '',
  evidence_file_id UUID REFERENCES public.file_objects(id),
  reviewed_by UUID REFERENCES public.profiles(id),
  reviewed_at TIMESTAMPTZ,
  review_note TEXT NOT NULL DEFAULT '',
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  UNIQUE (membership_id, item_order)
);

CREATE TABLE IF NOT EXISTS public.checklist_history (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  checklist_item_id UUID NOT NULL REFERENCES public.checklist_items(id) ON DELETE CASCADE,
  status TEXT NOT NULL,
  evidence_text TEXT NOT NULL DEFAULT '',
  actor_id UUID NOT NULL REFERENCES public.profiles(id),
  reason TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

CREATE TABLE IF NOT EXISTS public.mentoring_meetings (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  intake_id UUID NOT NULL REFERENCES public.intakes(id) ON DELETE CASCADE,
  course_id UUID REFERENCES public.courses(id) ON DELETE SET NULL,
  learner_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  mentor_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  meeting_at TIMESTAMPTZ NOT NULL,
  title TEXT NOT NULL,
  shared_summary TEXT NOT NULL DEFAULT '',
  next_actions TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

-- STRICTLY PRIVATE: Never readable by learners or general managers!
CREATE TABLE IF NOT EXISTS public.mentoring_private_notes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  meeting_id UUID NOT NULL REFERENCES public.mentoring_meetings(id) ON DELETE CASCADE,
  author_id UUID NOT NULL REFERENCES public.profiles(id),
  note TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

CREATE TABLE IF NOT EXISTS public.mentoring_tasks (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  intake_id UUID NOT NULL REFERENCES public.intakes(id) ON DELETE CASCADE,
  course_id UUID REFERENCES public.courses(id) ON DELETE SET NULL,
  learner_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  owner_id UUID NOT NULL REFERENCES public.profiles(id),
  title TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  due_at TIMESTAMPTZ NOT NULL,
  status TEXT NOT NULL DEFAULT 'Chưa nộp'
    CHECK (status IN ('Chưa nộp', 'Đã gửi', 'Yêu cầu sửa', 'Đã duyệt')),
  evidence_text TEXT NOT NULL DEFAULT '',
  evidence_file_id UUID REFERENCES public.file_objects(id),
  feedback TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

CREATE TABLE IF NOT EXISTS public.baseline_snapshots (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  membership_id UUID NOT NULL REFERENCES public.intake_memberships(id) ON DELETE CASCADE,
  course_id UUID REFERENCES public.courses(id) ON DELETE SET NULL,
  learner_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  dimension TEXT NOT NULL,
  captured_date DATE NOT NULL,
  source TEXT NOT NULL,
  raw_text TEXT NOT NULL,
  unit TEXT NOT NULL DEFAULT '',
  normalization_note TEXT NOT NULL DEFAULT '',
  recorded_by UUID NOT NULL REFERENCES public.profiles(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

-- ============================================================
-- 12. NOTIFICATIONS, DELIVERY LEDGER, DISCUSSIONS, SUPPORT, AUDIT
-- ============================================================

CREATE TABLE IF NOT EXISTS public.notifications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  recipient_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  target_space TEXT NOT NULL CHECK (target_space IN ('learner', 'admin')),
  event_key TEXT, -- Idempotency key preventing duplicate notifications
  title TEXT NOT NULL,
  detail TEXT NOT NULL,
  link_path TEXT NOT NULL DEFAULT '/',
  read_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_notifications_recipient_event
  ON public.notifications (recipient_id, event_key)
  WHERE event_key IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_notifications_recipient_unread
  ON public.notifications(recipient_id, read_at, created_at DESC);

CREATE TABLE IF NOT EXISTS public.notification_delivery_ledger (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  job_key TEXT NOT NULL UNIQUE,
  processed_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

CREATE TABLE IF NOT EXISTS public.discussion_threads (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  course_id UUID NOT NULL REFERENCES public.courses(id) ON DELETE CASCADE,
  author_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

CREATE TABLE IF NOT EXISTS public.discussion_posts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  thread_id UUID NOT NULL REFERENCES public.discussion_threads(id) ON DELETE CASCADE,
  author_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  body TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

CREATE TABLE IF NOT EXISTS public.support_tickets (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  category TEXT NOT NULL,
  subject TEXT NOT NULL,
  message TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'Đã tiếp nhận' CHECK (status IN ('Đã tiếp nhận', 'Đang xử lý', 'Đã đóng')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

-- Append-only system audit log (no update/delete for ordinary users)
CREATE TABLE IF NOT EXISTS public.audit_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_id UUID REFERENCES public.profiles(id),
  action TEXT NOT NULL,
  entity_type TEXT NOT NULL,
  entity_id TEXT NOT NULL,
  before_data JSONB,
  after_data JSONB,
  reason TEXT NOT NULL DEFAULT '',
  server_time TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

CREATE INDEX IF NOT EXISTS idx_audit_logs_entity ON public.audit_logs(entity_type, entity_id, server_time DESC);
