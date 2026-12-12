export const DEFAULT_WORK_DAYS = [1, 2, 3, 4, 5];
export interface WorkDayException {id:string;membershipId:string;learnerId:string;intakeId:string;workDate:string;reason:string;status:'pending'|'approved'|'rejected'|'withdrawn';reviewedBy:string|null;reviewedAt:string|null;reviewNote:string;revision:number;createdAt:string;}
export const WORK_DAY_OPTIONS = [
  { value: 1, label: "Thứ 2" },
  { value: 2, label: "Thứ 3" },
  { value: 3, label: "Thứ 4" },
  { value: 4, label: "Thứ 5" },
  { value: 5, label: "Thứ 6" },
  { value: 6, label: "Thứ 7" },
  { value: 7, label: "Chủ nhật" },
];
export interface WorkScheduleRequest {
  id: string;
  membershipId: string;
  learnerId: string;
  intakeId: string;
  weekdays: number[];
  effectiveFrom: string;
  note: string;
  status: "pending" | "approved" | "rejected" | "withdrawn";
  approvedFrom: string | null;
  reviewedBy: string | null;
  reviewedAt: string | null;
  reviewNote: string;
  revision: number;
  createdAt: string;
}
export function activeWorkSchedule(
  requests: WorkScheduleRequest[],
  userId: string,
  intakeId: string,
  date: string,
) {
  return requests
    .filter(
      (r) =>
        r.learnerId === userId &&
        r.intakeId === intakeId &&
        r.status === "approved" &&
        r.approvedFrom &&
        r.approvedFrom <= date,
    )
    .sort(
      (a, b) =>
        b.approvedFrom!.localeCompare(a.approvedFrom!) ||
        (b.reviewedAt || "").localeCompare(a.reviewedAt || "") ||
        b.id.localeCompare(a.id),
    )[0];
}
export function isScheduledWorkday(
  requests: WorkScheduleRequest[],
  userId: string,
  intakeId: string,
  date: string,
  holidays:Array<{startsOn:string;endsOn:string}>=[],
  exceptions:WorkDayException[]=[],
) {
  if(exceptions.some(e=>e.learnerId===userId&&e.intakeId===intakeId&&e.workDate===date&&e.status==='approved'))return true;
  if(holidays.some(h=>date>=h.startsOn&&date<=h.endsOn))return false;
  const day = new Date(date + "T00:00:00Z").getUTCDay() || 7;
  return (
    activeWorkSchedule(requests, userId, intakeId, date)?.weekdays ||
    DEFAULT_WORK_DAYS
  ).includes(day);
}
export function workDaysLabel(days: number[]) {
  return WORK_DAY_OPTIONS.filter((d) => days.includes(d.value))
    .map((d) => d.label)
    .join(", ");
}
