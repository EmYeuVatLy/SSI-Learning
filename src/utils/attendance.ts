import type { AttendanceRecord } from '../types/lms';

export function needsAttendanceReview(record: AttendanceRecord) {
  return record.checkInStatus === 'Chờ duyệt' || record.checkOutStatus === 'Chờ duyệt'
    || record.adjustmentRequest?.status === 'Chờ xử lý';
}

export function hasConfirmedAttendance(record: AttendanceRecord) {
  return record.checkInStatus === 'Đã xác nhận' && record.checkOutStatus === 'Đã xác nhận';
}
