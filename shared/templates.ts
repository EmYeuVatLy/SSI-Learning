import type {KpiTypeKey} from './kpi.ts';
// Defaults mirror local_ssi/classes/local/policy.php. They remain a pilot policy
// requiring owner approval, not automatic employment decisions.
export interface TemplateSession {order:number;title:string;durationMinutes:number;description:string;week:number;day:number}
export interface TemplateRoadmapPhase {order:number;weekLabel:string;title:string;targetOutcome:string;weekFrom:number;weekTo:number;targets:Partial<Record<KpiTypeKey,number>>}
export interface TemplateChecklistItem {order:number;phaseLabel:string;dueWeekLabel:string;title:string}
export const TEMPLATE_TRAINING_SESSIONS:TemplateSession[]=[
  {
    "order": 1,
    "title": "Hội nhập SSI",
    "week": 1,
    "day": 0,
    "durationMinutes": 90,
    "description": "Buổi đào tạo mẫu theo chương trình tham chiếu; người phụ trách chốt lịch trước khi áp dụng."
  },
  {
    "order": 2,
    "title": "Kinh tế vĩ mô",
    "week": 2,
    "day": 0,
    "durationMinutes": 90,
    "description": "Buổi đào tạo mẫu theo chương trình tham chiếu; người phụ trách chốt lịch trước khi áp dụng."
  },
  {
    "order": 3,
    "title": "Đầu tư và đầu cơ",
    "week": 2,
    "day": 2,
    "durationMinutes": 90,
    "description": "Buổi đào tạo mẫu theo chương trình tham chiếu; người phụ trách chốt lịch trước khi áp dụng."
  },
  {
    "order": 4,
    "title": "Phân tích kỹ thuật 1",
    "week": 3,
    "day": 0,
    "durationMinutes": 90,
    "description": "Buổi đào tạo mẫu theo chương trình tham chiếu; người phụ trách chốt lịch trước khi áp dụng."
  },
  {
    "order": 5,
    "title": "Phân tích kỹ thuật 2",
    "week": 4,
    "day": 0,
    "durationMinutes": 90,
    "description": "Buổi đào tạo mẫu theo chương trình tham chiếu; người phụ trách chốt lịch trước khi áp dụng."
  },
  {
    "order": 6,
    "title": "Sản phẩm SSI",
    "week": 4,
    "day": 2,
    "durationMinutes": 90,
    "description": "Buổi đào tạo mẫu theo chương trình tham chiếu; người phụ trách chốt lịch trước khi áp dụng."
  },
  {
    "order": 7,
    "title": "Khởi động livestream",
    "week": 5,
    "day": 0,
    "durationMinutes": 90,
    "description": "Buổi đào tạo mẫu theo chương trình tham chiếu; người phụ trách chốt lịch trước khi áp dụng."
  }
];
export const TEMPLATE_ROADMAP_PHASES:TemplateRoadmapPhase[]=[
  {
    "order": 1,
    "title": "Xây kênh",
    "weekFrom": 1,
    "weekTo": 2,
    "targets": {
      "video": 5,
      "end_follower": 50,
      "channel_checklist": 100
    },
    "weekLabel": "Tuần 1–2",
    "targetOutcome": "Theo dõi riêng tiến độ theo lịch và kết quả thực hành được mentor xác nhận."
  },
  {
    "order": 2,
    "title": "Sản xuất video",
    "weekFrom": 3,
    "weekTo": 4,
    "targets": {
      "video": 5
    },
    "weekLabel": "Tuần 3–4",
    "targetOutcome": "Theo dõi riêng tiến độ theo lịch và kết quả thực hành được mentor xác nhận."
  },
  {
    "order": 3,
    "title": "Livestream 1",
    "weekFrom": 5,
    "weekTo": 6,
    "targets": {
      "video": 3,
      "livestream": 3,
      "avg_duration": 60,
      "views": 300
    },
    "weekLabel": "Tuần 5–6",
    "targetOutcome": "Theo dõi riêng tiến độ theo lịch và kết quả thực hành được mentor xác nhận."
  },
  {
    "order": 4,
    "title": "Livestream 2",
    "weekFrom": 7,
    "weekTo": 10,
    "targets": {
      "video": 3,
      "livestream": 5,
      "avg_duration": 90,
      "views": 700
    },
    "weekLabel": "Tuần 7–10",
    "targetOutcome": "Theo dõi riêng tiến độ theo lịch và kết quả thực hành được mentor xác nhận."
  },
  {
    "order": 5,
    "title": "Cộng đồng",
    "weekFrom": 11,
    "weekTo": 14,
    "targets": {
      "video": 3,
      "livestream": 5,
      "avg_duration": 90,
      "views": 1000,
      "avg_concurrent_viewers": 20,
      "end_community_members": 200
    },
    "weekLabel": "Tuần 11–14",
    "targetOutcome": "Theo dõi riêng tiến độ theo lịch và kết quả thực hành được mentor xác nhận."
  },
  {
    "order": 6,
    "title": "Nhóm VIP",
    "weekFrom": 15,
    "weekTo": 18,
    "targets": {
      "livestream": 5,
      "avg_duration": 90,
      "new_vips": 10
    },
    "weekLabel": "Tuần 15–18",
    "targetOutcome": "Theo dõi riêng tiến độ theo lịch và kết quả thực hành được mentor xác nhận."
  },
  {
    "order": 7,
    "title": "Chuyển đổi",
    "weekFrom": 19,
    "weekTo": 22,
    "targets": {
      "livestream": 5,
      "avg_duration": 90,
      "new_accounts": 10
    },
    "weekLabel": "Tuần 19–22",
    "targetOutcome": "Theo dõi riêng tiến độ theo lịch và kết quả thực hành được mentor xác nhận."
  },
  {
    "order": 8,
    "title": "Fans & tư vấn",
    "weekFrom": 23,
    "weekTo": 26,
    "targets": {
      "livestream": 5,
      "avg_duration": 90,
      "activity_ratio": 50
    },
    "weekLabel": "Tuần 23–26",
    "targetOutcome": "Theo dõi riêng tiến độ theo lịch và kết quả thực hành được mentor xác nhận."
  },
  {
    "order": 9,
    "title": "Duy trì",
    "weekFrom": 27,
    "weekTo": 5200,
    "targets": {
      "livestream": 5,
      "avg_duration": 90,
      "activity_ratio": 50
    },
    "weekLabel": "Sau tuần 26",
    "targetOutcome": "Theo dõi riêng tiến độ theo lịch và kết quả thực hành được mentor xác nhận."
  }
];
export const TEMPLATE_CHECKLIST_ITEMS:TemplateChecklistItem[]=[
  {
    "order": 1,
    "title": "Đặt tên và mục tiêu kênh",
    "phaseLabel": "Xây kênh",
    "dueWeekLabel": "Tuần 2"
  },
  {
    "order": 2,
    "title": "Hoàn thiện ảnh đại diện và giới thiệu",
    "phaseLabel": "Xây kênh",
    "dueWeekLabel": "Tuần 2"
  },
  {
    "order": 3,
    "title": "Xác định nhóm nội dung",
    "phaseLabel": "Xây kênh",
    "dueWeekLabel": "Tuần 2"
  },
  {
    "order": 4,
    "title": "Lập lịch nội dung",
    "phaseLabel": "Xây kênh",
    "dueWeekLabel": "Tuần 2"
  },
  {
    "order": 5,
    "title": "Rà soát thông tin liên hệ công khai",
    "phaseLabel": "Xây kênh",
    "dueWeekLabel": "Tuần 2"
  },
  {
    "order": 6,
    "title": "Mentor kiểm tra kênh",
    "phaseLabel": "Xây kênh",
    "dueWeekLabel": "Tuần 2"
  },
  {
    "order": 7,
    "title": "Viết kịch bản video",
    "phaseLabel": "Thực hành",
    "dueWeekLabel": "Tuần 4"
  },
  {
    "order": 8,
    "title": "Quay video thử",
    "phaseLabel": "Thực hành",
    "dueWeekLabel": "Tuần 4"
  },
  {
    "order": 9,
    "title": "Rà soát nội dung chuyên môn",
    "phaseLabel": "Thực hành",
    "dueWeekLabel": "Tuần 4"
  },
  {
    "order": 10,
    "title": "Đăng video đã duyệt",
    "phaseLabel": "Thực hành",
    "dueWeekLabel": "Tuần 4"
  },
  {
    "order": 11,
    "title": "Chuẩn bị buổi live",
    "phaseLabel": "Thực hành",
    "dueWeekLabel": "Tuần 10"
  },
  {
    "order": 12,
    "title": "Kiểm tra âm thanh và hình ảnh",
    "phaseLabel": "Thực hành",
    "dueWeekLabel": "Tuần 10"
  },
  {
    "order": 13,
    "title": "Thực hành trình bày",
    "phaseLabel": "Thực hành",
    "dueWeekLabel": "Tuần 10"
  },
  {
    "order": 14,
    "title": "Tổng kết phản hồi buổi live",
    "phaseLabel": "Thực hành",
    "dueWeekLabel": "Tuần 10"
  },
  {
    "order": 15,
    "title": "Xây nội quy cộng đồng",
    "phaseLabel": "Thực hành",
    "dueWeekLabel": "Tuần 14"
  },
  {
    "order": 16,
    "title": "Kế hoạch chăm sóc cộng đồng",
    "phaseLabel": "Thực hành",
    "dueWeekLabel": "Tuần 14"
  },
  {
    "order": 17,
    "title": "Quy tắc bảo mật thông tin",
    "phaseLabel": "Thực hành",
    "dueWeekLabel": "Tuần 14"
  },
  {
    "order": 18,
    "title": "Kế hoạch nhóm VIP",
    "phaseLabel": "Thực hành",
    "dueWeekLabel": "Tuần 14"
  },
  {
    "order": 19,
    "title": "Theo dõi chuyển đổi bằng số tổng hợp",
    "phaseLabel": "Thực hành",
    "dueWeekLabel": "Tuần 14"
  },
  {
    "order": 20,
    "title": "Tự đánh giá và kế hoạch duy trì",
    "phaseLabel": "Thực hành",
    "dueWeekLabel": "Tuần 14"
  }
];
export const DEFAULT_PROGRAM_CONFIG = {
  academic: {
    passScore: 70,
    quizWeight: 30,
    assignmentWeight: 40,
    finalExamWeight: 30,
  },
  attendance: {
    shiftName: 'Ca hành chính chi nhánh',
    shiftStart: '08:00',
    shiftEnd: '17:00',
    lateThreshold: '08:05',
    minAttendancePercent: 85,
  },
  kpi: {
    journalDeadlineDay: 'Chủ nhật',
    journalDeadlineTime: '20:00',
    requireMentorApprovalBeforePublish: true,
    allowRangeEvaluation: true,
    passPercent: 90,
    improvePercent: 70,
  },
  visibility: {
    hidePendingComponentScores: true,
    allowProvisionalTotal: true,
  },
  templates: {
    trainingSessions: TEMPLATE_TRAINING_SESSIONS,
    roadmapPhases: TEMPLATE_ROADMAP_PHASES,
    checklistItems: TEMPLATE_CHECKLIST_ITEMS,
  },
};
