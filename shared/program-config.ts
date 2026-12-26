import {z} from 'zod';
import {DEFAULT_PROGRAM_CONFIG} from './templates.ts';
import {WEEK_DAYS} from './internship-policy.ts';
const percentage=z.number().finite().min(0).max(100);
export const clockTime=z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);
export const shiftSchema=z.object({shiftName:z.string().trim().min(1).max(100).default('Ca hành chính chi nhánh'),shiftStart:clockTime,shiftEnd:clockTime,lateThreshold:clockTime,minAttendancePercent:percentage.default(85)}).refine(x=>x.shiftStart<x.shiftEnd&&x.lateThreshold>=x.shiftStart&&x.lateThreshold<x.shiftEnd,{message:'Giờ ca và ngưỡng trễ phải nằm trong cùng một ca hợp lệ.'});
export const journalDeadlineSchema=z.object({dayOfWeek:z.enum(WEEK_DAYS),hour:z.number().int().min(0).max(23),minute:z.number().int().min(0).max(59)});
export const trainingSettingsSchema = z.object({
  attendance_shift: shiftSchema.optional(),
  journal_deadline: journalDeadlineSchema.optional(),
}).strict().refine(settings => settings.attendance_shift || settings.journal_deadline, {
  message: 'Chọn ít nhất một cấu hình cần lưu.',
});
export type TrainingSettings = z.infer<typeof trainingSettingsSchema>;
const metricKeys=z.enum(['video','livestream','avg_duration','views','end_follower','avg_concurrent_viewers','end_community_members','new_vips','new_accounts','activity_ratio','channel_checklist']);
export const kpiInputSchema=z.partialRecord(metricKeys,z.object({value:z.number().finite().min(0).max(1e12).nullable().optional(),notApplicable:z.boolean().optional(),rangeText:z.string().max(100).optional(),weightCount:z.number().finite().min(0).max(1e12).nullable().optional(),numerator:z.number().finite().min(0).max(1e12).nullable().optional(),denominator:z.number().finite().min(0).max(1e12).nullable().optional()}).strict()).superRefine((x,ctx)=>{
 const r=x.activity_ratio;if(r?.numerator!=null&&r.denominator!=null&&r.numerator>r.denominator)ctx.addIssue({code:'custom',message:'Tử số tỷ lệ hoạt động không vượt mẫu số.',path:['activity_ratio']});
 for(const key of ['video','livestream','views','end_follower','end_community_members','new_vips','new_accounts'] as const){const n=x[key]?.value;if(n!=null&&!Number.isInteger(n))ctx.addIssue({code:'custom',message:'Số đếm cần là số nguyên.',path:[key]});}
});
const phaseSchema=z.object({order:z.number().int().positive(),weekLabel:z.string(),title:z.string().min(1),targetOutcome:z.string(),weekFrom:z.number().int().positive(),weekTo:z.number().int().positive(),targets:z.partialRecord(metricKeys,z.number().finite().positive())}).refine(x=>x.weekTo>=x.weekFrom);
const configSchema=z.object({
 academic:z.object({passScore:percentage,quizWeight:percentage,assignmentWeight:percentage,finalExamWeight:percentage}).refine(x=>Math.abs(x.quizWeight+x.assignmentWeight+x.finalExamWeight-100)<0.001,{message:'Trọng số học tập phải bằng 100%.'}),
 attendance:shiftSchema,
 kpi:z.object({journalDeadlineDay:z.enum(WEEK_DAYS),journalDeadlineTime:clockTime,requireMentorApprovalBeforePublish:z.literal(true),allowRangeEvaluation:z.boolean(),passPercent:percentage,improvePercent:percentage}).passthrough().refine(x=>x.passPercent>x.improvePercent,{message:'Ngưỡng đạt phải lớn hơn ngưỡng cần cải thiện.'}),
 visibility:z.object({hidePendingComponentScores:z.boolean(),allowProvisionalTotal:z.boolean()}),
 templates:z.object({trainingSessions:z.array(z.object({order:z.number().int().positive(),title:z.string().min(1),week:z.number().int().positive(),day:z.number().int().min(0).max(6),durationMinutes:z.number().int().min(1).max(480),description:z.string()})).max(100),roadmapPhases:z.array(phaseSchema).min(1).max(30).refine(phases=>phases[0].weekFrom===1&&phases.every((p,i)=>i===0||p.weekFrom===phases[i-1].weekTo+1),{message:'Các giai đoạn phải liên tục từ tuần 1.'}),checklistItems:z.array(z.object({order:z.number().int().positive(),title:z.string().min(1),phaseLabel:z.string(),dueWeekLabel:z.string()})).max(200)})
});
export function parseProgramConfig(raw:Record<string,unknown>={}){
 const group=(key:keyof typeof DEFAULT_PROGRAM_CONFIG)=>typeof raw[key]==='object'&&raw[key]!==null?raw[key] as Record<string,unknown>:{};
 return configSchema.parse({academic:{...DEFAULT_PROGRAM_CONFIG.academic,...group('academic')},attendance:{...DEFAULT_PROGRAM_CONFIG.attendance,...group('attendance')},kpi:{...DEFAULT_PROGRAM_CONFIG.kpi,...group('kpi')},visibility:{...DEFAULT_PROGRAM_CONFIG.visibility,...group('visibility')},templates:{...DEFAULT_PROGRAM_CONFIG.templates,...group('templates')}});
}
