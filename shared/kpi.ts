export type KpiTypeKey =
  | 'video'
  | 'livestream'
  | 'avg_duration'
  | 'views'
  | 'end_follower'
  | 'avg_concurrent_viewers'
  | 'end_community_members'
  | 'new_vips'
  | 'new_accounts'
  | 'activity_ratio'
  | 'channel_checklist';

export type KpiAggregationRule = 'flow' | 'stock' | 'weighted_avg' | 'ratio' | 'checklist_ratio';

export interface KpiDefinition {
  key: KpiTypeKey;
  label: string;
  unit: string;
  rule: KpiAggregationRule;
  defaultTarget: number;
  weight: number;
}

export const KPI_DEFINITIONS: KpiDefinition[] = [
  { key: 'video', label: 'Số video ngắn xuất bản', unit: 'video', rule: 'flow', defaultTarget: 5, weight: 1 },
  { key: 'livestream', label: 'Số buổi livestream', unit: 'buổi', rule: 'flow', defaultTarget: 3, weight: 1 },
  { key: 'avg_duration', label: 'Thời lượng livestream TB', unit: 'phút/buổi', rule: 'weighted_avg', defaultTarget: 60, weight: 1 },
  { key: 'views', label: 'Tổng lượt xem nội dung', unit: 'lượt xem', rule: 'flow', defaultTarget: 5000, weight: 1 },
  { key: 'end_follower', label: 'Follower cuối kỳ', unit: 'follower', rule: 'stock', defaultTarget: 1500, weight: 1 },
  { key: 'avg_concurrent_viewers', label: 'Người xem đồng thời TB', unit: 'người', rule: 'weighted_avg', defaultTarget: 40, weight: 1 },
  { key: 'end_community_members', label: 'Thành viên cộng đồng cuối kỳ', unit: 'thành viên', rule: 'stock', defaultTarget: 200, weight: 1 },
  { key: 'new_vips', label: 'Khách hàng VIP mới', unit: 'VIP', rule: 'flow', defaultTarget: 3, weight: 1 },
  { key: 'new_accounts', label: 'Tài khoản mở mới', unit: 'tài khoản', rule: 'flow', defaultTarget: 5, weight: 1 },
  { key: 'activity_ratio', label: 'Tỷ lệ tài khoản hoạt động', unit: '%', rule: 'ratio', defaultTarget: 60, weight: 1 },
  { key: 'channel_checklist', label: 'Checklist xây kênh được duyệt', unit: '%', rule: 'checklist_ratio', defaultTarget: 100, weight: 1 },
];

export interface KpiMetricEntry {
  value?: number | null; // null/undefined = Chưa nhập, 0 = Giá trị thực bằng 0
  notApplicable?: boolean;
  rangeText?: string; // Preserved verbatim e.g. "30–40" without flattening to 35
  // For weighted_avg or ratio metrics:
  weightCount?: number | null; // e.g. livestream count for avg_duration
  numerator?: number | null;
  denominator?: number | null;
}

export type KpiMetricsInput = Partial<Record<KpiTypeKey, KpiMetricEntry>>;

export type KpiClassification = 'Đạt' | 'Cần cải thiện' | 'Cần hỗ trợ' | 'Thiếu dữ liệu' | 'Chờ duyệt';

export interface KpiMetricResult {
  key: KpiTypeKey;
  label: string;
  unit: string;
  rule: KpiAggregationRule;
  target: number;
  rawValue: number | null;
  rawRangeText?: string;
  rawPercent: number | null; // Uncapped (preserves > 100%)
  cappedPercent: number | null; // Capped at 100 for scoring
  status: 'Hợp lệ' | 'Không áp dụng' | 'Thiếu dữ liệu';
  note?: string;
}

export interface KpiEvaluationSummary {
  overallPercent: number | null;
  classification: KpiClassification;
  missingKeys: KpiTypeKey[];
  metrics: KpiMetricResult[];
}

export interface KpiThresholds {
  passPercent: number; // default 90
  improvePercent: number; // default 70
}

export const DEFAULT_KPI_THRESHOLDS: KpiThresholds = {
  passPercent: 90,
  improvePercent: 70,
};

export function evaluateSingleWeekKpi(params: {
  input: KpiMetricsInput;
  checklistApprovedCount: number;
  checklistTotalApplicable: number;
  targets?: Partial<Record<KpiTypeKey, number>>;
  approvedByMentor: boolean;
  thresholds?: KpiThresholds;
}): KpiEvaluationSummary {
  const thresholds = params.thresholds ?? DEFAULT_KPI_THRESHOLDS;
  const results: KpiMetricResult[] = [];
  const missingKeys: KpiTypeKey[] = [];

  let weightedScoreSum = 0;
  let applicableWeightSum = 0;

  for (const def of KPI_DEFINITIONS) {
    const target = params.targets?.[def.key] ?? def.defaultTarget;
    const entry = params.input[def.key];

    if (entry?.notApplicable) {
      results.push({
        key: def.key,
        label: def.label,
        unit: def.unit,
        rule: def.rule,
        target,
        rawValue: null,
        rawRangeText: entry.rangeText,
        rawPercent: null,
        cappedPercent: null,
        status: 'Không áp dụng',
        note: 'Không áp dụng trong kỳ/giai đoạn này',
      });
      continue;
    }

    let rawValue: number | null = null;
    let note: string | undefined;

    if (def.rule === 'checklist_ratio') {
      if (params.checklistTotalApplicable <= 0) {
        missingKeys.push(def.key);
        results.push({
          key: def.key,
          label: def.label,
          unit: def.unit,
          rule: def.rule,
          target,
          rawValue: null,
          rawPercent: null,
          cappedPercent: null,
          status: 'Thiếu dữ liệu',
          note: 'Chưa có mục checklist áp dụng',
        });
        continue;
      }
      rawValue = Number(((params.checklistApprovedCount / params.checklistTotalApplicable) * 100).toFixed(2));
      note = `${params.checklistApprovedCount}/${params.checklistTotalApplicable} mục đã mentor duyệt`;
    } else if (def.rule === 'ratio') {
      const num = entry?.numerator;
      const den = entry?.denominator;
      if (num === undefined || num === null || den === undefined || den === null) {
        if (entry?.value !== undefined && entry?.value !== null) {
          rawValue = entry.value;
        } else {
          missingKeys.push(def.key);
          results.push({
            key: def.key,
            label: def.label,
            unit: def.unit,
            rule: def.rule,
            target,
            rawValue: null,
            rawRangeText: entry?.rangeText,
            rawPercent: null,
            cappedPercent: null,
            status: 'Thiếu dữ liệu',
            note: 'Thiếu tử số hoặc mẫu số',
          });
          continue;
        }
      } else if (den === 0) {
        missingKeys.push(def.key);
        results.push({
          key: def.key,
          label: def.label,
          unit: def.unit,
          rule: def.rule,
          target,
          rawValue: null,
          rawRangeText: entry?.rangeText,
          rawPercent: null,
          cappedPercent: null,
          status: 'Thiếu dữ liệu',
          note: 'Mẫu số bằng 0 — chưa thể tính tỷ lệ',
        });
        continue;
      } else {
        rawValue = Number(((num / den) * 100).toFixed(2));
        note = `${num}/${den}`;
      }
    } else {
      if (entry?.value === undefined || entry?.value === null) {
        missingKeys.push(def.key);
        results.push({
          key: def.key,
          label: def.label,
          unit: def.unit,
          rule: def.rule,
          target,
          rawValue: null,
          rawRangeText: entry?.rangeText,
          rawPercent: null,
          cappedPercent: null,
          status: 'Thiếu dữ liệu',
          note: entry?.rangeText ? `Chỉ có khoảng tham chiếu (${entry.rangeText}), chưa chốt số đo` : 'Chưa nhập số liệu',
        });
        continue;
      }
      rawValue = entry.value;
    }

    const rawPercent = target > 0 ? Number(((rawValue / target) * 100).toFixed(2)) : 0;
    const cappedPercent = Math.min(100, Math.max(0, rawPercent));

    weightedScoreSum += cappedPercent * def.weight;
    applicableWeightSum += def.weight;

    results.push({
      key: def.key,
      label: def.label,
      unit: def.unit,
      rule: def.rule,
      target,
      rawValue,
      rawRangeText: entry?.rangeText,
      rawPercent,
      cappedPercent,
      status: 'Hợp lệ',
      note,
    });
  }

  let overallPercent: number | null = null;
  if (missingKeys.length === 0 && applicableWeightSum > 0) {
    overallPercent = Number((weightedScoreSum / applicableWeightSum).toFixed(2));
  }

  let classification: KpiClassification;
  if (missingKeys.length > 0 || overallPercent === null) {
    classification = 'Thiếu dữ liệu';
  } else if (!params.approvedByMentor) {
    classification = 'Chờ duyệt';
  } else if (overallPercent >= thresholds.passPercent) {
    classification = 'Đạt';
  } else if (overallPercent >= thresholds.improvePercent) {
    classification = 'Cần cải thiện';
  } else {
    classification = 'Cần hỗ trợ';
  }

  return {
    overallPercent,
    classification,
    missingKeys,
    metrics: results,
  };
}

/**
 * Aggregates multiple sequential weeks (e.g., for a stage or cohort report)
 * obeying flow (sum), stock (last period value), weighted_avg (sum(val*w)/sum(w)), ratio (sum(num)/sum(den)).
 */
export function aggregateMultiPeriodKpi(periods: KpiMetricsInput[]): KpiMetricsInput {
  const aggregated: KpiMetricsInput = {};

  for (const def of KPI_DEFINITIONS) {
    // A missing observation is not an observation of zero. In particular,
    // never carry an earlier stock snapshot forward as the end of this period.
    if (def.rule === 'stock') {
      const last = periods.at(-1)?.[def.key];
      aggregated[def.key] = last?.notApplicable
        ? { notApplicable: true }
        : { value: last?.value ?? null, rangeText: last?.rangeText };
      continue;
    }
    const incomplete = periods.some((period) => {
      const entry = period[def.key];
      if (entry?.notApplicable) return false;
      if (!entry) return true;
      if (def.rule === 'flow') return entry.value == null || !Number.isFinite(entry.value);
      if (def.rule === 'weighted_avg') {
        const weight = entry.weightCount ?? period.livestream?.value;
        return entry.value == null || !Number.isFinite(entry.value) || weight == null || weight <= 0;
      }
      if (def.rule === 'ratio') return entry.numerator == null || entry.denominator == null;
      return false;
    });
    if (incomplete) {
      aggregated[def.key] = { value: null };
      continue;
    }
    if (def.rule === 'flow') {
      let hasAny = false;
      let allNa = true;
      let sum = 0;
      for (const p of periods) {
        const entry = p[def.key];
        if (!entry) {
          allNa = false;
          continue;
        }
        if (entry.notApplicable) continue;
        allNa = false;
        if (entry.value !== undefined && entry.value !== null) {
          hasAny = true;
          sum += entry.value;
        }
      }
      if (allNa && periods.length > 0) {
        aggregated[def.key] = { notApplicable: true };
      } else {
        aggregated[def.key] = { value: hasAny ? sum : null };
      }
    } else if (def.rule === 'weighted_avg') {
      let weightedSum = 0;
      let totalWeight = 0;
      let allNa = true;
      for (const p of periods) {
        const entry = p[def.key];
        if (!entry) {
          allNa = false;
          continue;
        }
        if (entry.notApplicable) continue;
        allNa = false;
        const w = entry.weightCount ?? p.livestream?.value ?? null;
        if (entry.value !== undefined && entry.value !== null && w !== null && w > 0) {
          weightedSum += entry.value * w;
          totalWeight += w;
        }
      }
      if (allNa && periods.length > 0) {
        aggregated[def.key] = { notApplicable: true };
      } else {
        aggregated[def.key] = {
          value: totalWeight > 0 ? Number((weightedSum / totalWeight).toFixed(2)) : null,
          weightCount: totalWeight,
        };
      }
    } else if (def.rule === 'ratio') {
      let numSum = 0;
      let denSum = 0;
      let hasData = false;
      let allNa = true;
      for (const p of periods) {
        const entry = p[def.key];
        if (!entry) {
          allNa = false;
          continue;
        }
        if (entry.notApplicable) continue;
        allNa = false;
        if (entry.numerator !== undefined && entry.numerator !== null && entry.denominator !== undefined && entry.denominator !== null) {
          numSum += entry.numerator;
          denSum += entry.denominator;
          hasData = true;
        }
      }
      if (allNa && periods.length > 0) {
        aggregated[def.key] = { notApplicable: true };
      } else {
        aggregated[def.key] = hasData ? { numerator: numSum, denominator: denSum } : { value: null };
      }
    }
  }

  return aggregated;
}
