export interface GradeComponentInput {
  id: string;
  title: string;
  type: 'assignment' | 'quiz' | 'manual';
  maxScore: number;
  passThreshold: number;
  weight: number; // % within this single course (sum <= 100%)
  score: number | null; // null = Chưa chấm, 0 = 0 điểm thực tế
  isHiddenScore: boolean;
  feedback?: string;
}

export interface RedactedGradeComponent {
  id: string;
  title: string;
  type: 'assignment' | 'quiz' | 'manual';
  maxScore: number;
  passThreshold: number;
  weight: number;
  isHidden: boolean;
  score: number | null; // Always null if hidden to learner
  normalizedPercent: number | null; // Always null if hidden or ungraded
  statusLabel: 'Đã chấm' | 'Chưa chấm' | 'Đang ẩn điểm';
  passed: boolean | null;
  feedback: string | null;
}

export interface CourseGradeSummary {
  courseId: string;
  coursePassScore: number;
  components: RedactedGradeComponent[];
  visibleWeightedPercent: number | null;
  totalConfiguredWeight: number;
  gradedVisibleWeight: number;
  hasHiddenComponents: boolean;
  isProvisional: boolean; // True when any component is ungraded OR hidden
  provisionalLabel: 'Chính thức' | 'Tạm tính' | 'Đang ẩn điểm thành phần';
  passedAcademic: boolean | null;
}

/**
 * Evaluates a single course's academic grades independently.
 * - Normalizes differing maxScore scales (e.g. /10, /100) to 0..100%.
 * - Distinguishes 0 from null (Chưa chấm).
 * - Prevents hidden scores from leaking via overall total!
 */
export function evaluateCourseGrades(params: {
  courseId: string;
  coursePassScore: number;
  components: GradeComponentInput[];
  viewerRole: 'learner' | 'admin' | 'mentor' | 'manager';
}): CourseGradeSummary {
  const isStaff = params.viewerRole === 'admin' || params.viewerRole === 'mentor';
  let hasHidden = false;
  let hasUngradedVisible = false;
  let totalConfiguredWeight = 0;
  let gradedVisibleWeight = 0;
  let weightedPercentSum = 0;

  const redacted: RedactedGradeComponent[] = params.components.map((comp) => {
    totalConfiguredWeight += comp.weight;

    if (comp.isHiddenScore && !isStaff) {
      hasHidden = true;
      return {
        id: comp.id,
        title: comp.title,
        type: comp.type,
        maxScore: comp.maxScore,
        passThreshold: comp.passThreshold,
        weight: comp.weight,
        isHidden: true,
        score: null,
        normalizedPercent: null,
        statusLabel: 'Đang ẩn điểm',
        passed: null,
        feedback: null,
      };
    }

    if (comp.score === null || comp.score === undefined) {
      hasUngradedVisible = true;
      return {
        id: comp.id,
        title: comp.title,
        type: comp.type,
        maxScore: comp.maxScore,
        passThreshold: comp.passThreshold,
        weight: comp.weight,
        isHidden: comp.isHiddenScore,
        score: null,
        normalizedPercent: null,
        statusLabel: 'Chưa chấm',
        passed: null,
        feedback: comp.feedback ?? null,
      };
    }

    const normalizedPercent = comp.maxScore > 0 ? Number(((comp.score / comp.maxScore) * 100).toFixed(2)) : 0;
    const passed = comp.score >= comp.passThreshold;

    if (comp.weight > 0) {
      gradedVisibleWeight += comp.weight;
      weightedPercentSum += normalizedPercent * comp.weight;
    }

    return {
      id: comp.id,
      title: comp.title,
      type: comp.type,
      maxScore: comp.maxScore,
      passThreshold: comp.passThreshold,
      weight: comp.weight,
      isHidden: comp.isHiddenScore,
      score: comp.score,
      normalizedPercent,
      statusLabel: 'Đã chấm',
      passed,
      feedback: comp.feedback ?? null,
    };
  });

  // CRITICAL: If any component is hidden from learner, do NOT include hidden score in total,
  // AND mark total as provisional/partial from visible components only so hidden score cannot be deduced!
  const visibleWeightedPercent =
    gradedVisibleWeight > 0 ? Number((weightedPercentSum / gradedVisibleWeight).toFixed(2)) : null;

  const isProvisional = hasHidden || hasUngradedVisible || gradedVisibleWeight < totalConfiguredWeight;
  let provisionalLabel: CourseGradeSummary['provisionalLabel'] = 'Chính thức';
  if (hasHidden) {
    provisionalLabel = 'Đang ẩn điểm thành phần';
  } else if (isProvisional) {
    provisionalLabel = 'Tạm tính';
  }

  const passedAcademic =
    !isProvisional && visibleWeightedPercent !== null
      ? visibleWeightedPercent >= params.coursePassScore
      : null;

  return {
    courseId: params.courseId,
    coursePassScore: params.coursePassScore,
    components: redacted,
    visibleWeightedPercent,
    totalConfiguredWeight: Number(totalConfiguredWeight.toFixed(2)),
    gradedVisibleWeight: Number(gradedVisibleWeight.toFixed(2)),
    hasHiddenComponents: hasHidden,
    isProvisional,
    provisionalLabel,
    passedAcademic,
  };
}

export interface CourseCompletionEval {
  isCompleted: boolean;
  materialPercent: number;
  sessionAttendancePercent: number;
  checklistApprovedCount: number;
  checklistTotalCount: number;
  blockers: string[];
}

export function evaluateCourseCompletion(params: {
  materialCompleted: number;
  materialRequiredTotal: number;
  minMaterialPercent: number;
  sessionsAttendedOrMakeup: number;
  sessionsTotal: number;
  minAttendancePercent: number;
  checklistApprovedCount: number;
  checklistTotalCount: number;
  requireChecklistApproved: boolean;
  gradeSummary: CourseGradeSummary;
}): CourseCompletionEval {
  const materialPercent =
    params.materialRequiredTotal > 0
      ? Math.round((params.materialCompleted / params.materialRequiredTotal) * 100)
      : 100;
  const sessionAttendancePercent =
    params.sessionsTotal > 0
      ? Math.round((params.sessionsAttendedOrMakeup / params.sessionsTotal) * 100)
      : 100;

  const blockers: string[] = [];

  if (materialPercent < params.minMaterialPercent) {
    blockers.push(`Học liệu đạt ${materialPercent}% (cần tối thiểu ${params.minMaterialPercent}%).`);
  }
  if (sessionAttendancePercent < params.minAttendancePercent) {
    blockers.push(`Tham gia buổi học đạt ${sessionAttendancePercent}% (cần tối thiểu ${params.minAttendancePercent}%).`);
  }
  if (params.requireChecklistApproved && params.checklistTotalCount > 0 && params.checklistApprovedCount < params.checklistTotalCount) {
    blockers.push(`Checklist mới duyệt ${params.checklistApprovedCount}/${params.checklistTotalCount} mục.`);
  }
  if (params.gradeSummary.totalConfiguredWeight <= 0 || params.gradeSummary.visibleWeightedPercent === null) {
    blockers.push('Chưa có điểm học tập được chốt để xét hoàn thành.');
  } else if (params.gradeSummary.isProvisional) {
    blockers.push('Điểm học tập chưa chốt đủ thành phần.');
  } else if (params.gradeSummary.passedAcademic === false) {
    blockers.push(`Điểm tổng kết (${params.gradeSummary.visibleWeightedPercent}%) chưa đạt ngưỡng ${params.gradeSummary.coursePassScore}%.`);
  }

  return {
    isCompleted: blockers.length === 0,
    materialPercent,
    sessionAttendancePercent,
    checklistApprovedCount: params.checklistApprovedCount,
    checklistTotalCount: params.checklistTotalCount,
    blockers,
  };
}
