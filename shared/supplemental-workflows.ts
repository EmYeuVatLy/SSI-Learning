export type SupplementalStatus = 'Chưa nộp' | 'Đã gửi' | 'Yêu cầu sửa' | 'Đã duyệt' | 'Đã hủy';
export type SupplementalAction = 'submit' | 'approve' | 'return' | 'cancel';
export interface SupplementalItem {
 id:string; course_id:string; learner_id:string; created_by:string|null; title:string;
 instructions:string; due_on:string|null; status:SupplementalStatus; evidence:string; review_note:string;
 evidence_file_id?:string|null; evidence_file_name?:string|null; rule_id?:string|null;
 revision:number; created_at:string; updated_at:string; reviewed_by?:string|null; reviewed_at?:string|null;
}
export interface SupplementalRule {id:string;course_id:string;created_by:string|null;title:string;instructions:string;due_on:string|null;enabled:boolean;created_at:string;stopped_at:string|null}
export interface SupplementalChecklist {items:SupplementalItem[];rules:SupplementalRule[]}
export interface SupplementalCreate {learnerIds:string[];title:string;instructions:string;dueOn:string|null;autoAssign?:boolean}
export interface SupplementalTransition {expectedRevision:number;action:SupplementalAction;note:string;evidenceFileId?:string|null}
export type SupportStatus = 'Đã tiếp nhận'|'Đang xử lý'|'Đã đóng';
export type SupportUpdateStatus = Exclude<SupportStatus,'Đã tiếp nhận'>;
export interface SupportTicketRecord {id:string;user_id:string;category:string;subject:string;message:string;status:SupportStatus;created_at:string;revision:number}
export interface SupportEvent {id:string;ticket_id:string;actor_id:string|null;from_status:SupportStatus;to_status:SupportStatus;message:string;revision:number;created_at:string}
export interface SupportDetail {ticket:SupportTicketRecord;events:SupportEvent[]}
export interface SupportTransition {expectedRevision:number;status:SupportUpdateStatus;message:string}
