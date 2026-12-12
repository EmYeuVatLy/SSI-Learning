import React, { useState } from "react";
import {
  activeWorkSchedule,
  DEFAULT_WORK_DAYS,
  WORK_DAY_OPTIONS,
  workDaysLabel,
  type WorkScheduleRequest,
} from "../../../shared/work-schedule";
import type { LmsStoreState, UserProfile } from "../../types/lms";
import { apiClient } from "../../services/apiClient";
import { formatVnDate } from "../../utils/lmsHelpers";
import { EmptyState, Modal, Panel, StatusTag } from "./UiPrimitives";

const statusLabels = {
  pending: "Chờ duyệt",
  approved: "Đã duyệt",
  rejected: "Từ chối",
  withdrawn: "Đã rút",
};
const statusTone = {
  pending: "warning",
  approved: "success",
  rejected: "danger",
  withdrawn: "neutral",
} as const;
type Props = {
  state: LmsStoreState;
  actor: UserProfile;
  onRunMutation: (
    fn: () => Promise<unknown>,
    message?: string,
  ) => Promise<boolean>;
};
export function WorkSchedulePanel({ state, actor, onRunMutation }: Props) {
  const learner = actor.role === "learner",
    today = state.serverVnNow.date,
    requests = state.workSchedules || [];
  const mine = requests.filter(
    (r) => r.learnerId === actor.id && r.membershipId === actor.membershipId,
  );
  const active = activeWorkSchedule(mine, actor.id, actor.cohortId, today),
    pending = mine.find((r) => r.status === "pending");
  const [days, setDays] = useState<number[]>([...DEFAULT_WORK_DAYS]),
    [from, setFrom] = useState(today),
    [note, setNote] = useState(""),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const [filter, setFilter] = useState("pending"),
    [target, setTarget] = useState<WorkScheduleRequest | null>(null),
    [decision, setDecision] = useState<"approved" | "rejected">("approved"),
    [reviewNote, setReviewNote] = useState("");
  const userName = (id: string) => {
    const u = state.users.find((u) => u.id === id);
    return u ? `${u.name} · ${u.username}` : "Học viên";
  };
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    if (!days.length) {
      setError("Chọn ít nhất một thứ đi làm.");
      return;
    }
    if (!actor.membershipId) return;
    setBusy(true);
    try {
      const ok = await onRunMutation(
        () =>
          apiClient.requestWorkSchedule({
            membershipId: actor.membershipId!,
            weekdays: days,
            effectiveFrom: from,
            note,
          }),
        "Đã gửi lịch đi làm tới admin/mentor. Lịch chỉ áp dụng sau khi được duyệt.",
      );
      if (ok) setNote("");
    } finally {
      setBusy(false);
    }
  };
  const withdraw = async () => {
    if (!pending) return;
    setBusy(true);
    try {
      await onRunMutation(
        () => apiClient.withdrawWorkSchedule(pending.id, pending.revision),
        "Đã rút đề xuất; bạn có thể đăng ký lịch mới.",
      );
    } finally {
      setBusy(false);
    }
  };
  const review = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!target) return;
    setError("");
    if (decision === "rejected" && reviewNote.trim().length < 3) {
      setError("Vui lòng ghi lý do từ chối ít nhất 3 ký tự.");
      return;
    }
    setBusy(true);
    try {
      const ok = await onRunMutation(
        () =>
          apiClient.reviewWorkSchedule(target.id, {
            expectedRevision: target.revision,
            decision,
            reviewNote,
          }),
        decision === "approved"
          ? "Đã duyệt lịch đi làm."
          : "Đã từ chối đề xuất và thông báo cho học viên.",
      );
      if (ok) setTarget(null);
    } finally {
      setBusy(false);
    }
  };
  const listed = (
    learner
      ? mine
      : requests.filter((r) => filter === "all" || r.status === filter)
  )
    .slice()
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const waiting = requests.filter((r) => r.status === "pending");
  return (
    <Panel className="p-6 space-y-5">
      <div>
        <h2 className="text-lg font-semibold text-[#24334B]">
          {learner ? "Đăng ký lịch đi làm" : "Duyệt lịch đi làm"}
        </h2>
        <p className="text-sm text-[#5B6B84] mt-1">
          Mặc định đi làm từ thứ 2 đến thứ 6. Học viên chọn các thứ cố định hằng
          tuần; admin hoặc mentor phụ trách duyệt trước khi áp dụng.
        </p>
      </div>
      {learner ? (
        <>
          <div className="rounded-xl bg-[#F5F6FA] p-4 text-sm">
            <strong>
              Lịch đang áp dụng:{" "}
              {workDaysLabel(active?.weekdays || DEFAULT_WORK_DAYS)}
            </strong>
            <p className="text-xs text-[#5B6B84] mt-1">
              {active
                ? `Đã được duyệt, áp dụng từ ${formatVnDate(active.approvedFrom!)}`
                : "Lịch mặc định · Chưa có lịch riêng được duyệt."}
            </p>
          </div>
          {pending ? (
            <div className="border border-amber-200 rounded-xl bg-amber-50 p-4 space-y-2 text-sm">
              <div className="font-semibold">Đề xuất đang chờ duyệt</div>
              <p>
                {workDaysLabel(pending.weekdays)} · Đăng ký từ{" "}
                {formatVnDate(pending.effectiveFrom)}
              </p>
              {pending.note && <p>{pending.note}</p>}
              <p className="text-xs text-[#5B6B84]">
                Lịch hiện tại vẫn giữ nguyên cho đến khi được duyệt. Bạn có thể
                rút đề xuất để chọn lại.
              </p>
              <button
                type="button"
                disabled={busy}
                onClick={() => void withdraw()}
                className="rounded-xl border bg-white px-4 py-2 text-sm disabled:opacity-50"
              >
                Rút đề xuất lịch
              </button>
            </div>
          ) : (
            <form onSubmit={(e) => void submit(e)} className="space-y-4">
              <fieldset
                disabled={
                  busy ||
                  !actor.membershipId ||
                  actor.lifecycleStatus !== "Đang tham gia"
                }
              >
                <legend className="text-sm font-semibold mb-2">
                  Chọn các thứ đi làm
                </legend>
                <div className="flex flex-wrap gap-3">
                  {WORK_DAY_OPTIONS.map((d) => (
                    <label
                      key={d.value}
                      className="inline-flex items-center gap-2 rounded-xl border border-[#E4E8F0] px-3 py-2 text-sm"
                    >
                      <input
                        type="checkbox"
                        checked={days.includes(d.value)}
                        onChange={(e) =>
                          setDays((a) =>
                            e.target.checked
                              ? [...a, d.value].sort((x, y) => x - y)
                              : a.filter((x) => x !== d.value),
                          )
                        }
                      />
                      {d.label}
                    </label>
                  ))}
                </div>
              </fieldset>
              <p className="text-xs text-[#5B6B84]">
                Thứ 7 và Chủ nhật chỉ được đi làm khi lịch đề xuất đã được
                duyệt.
              </p>
              <div className="grid md:grid-cols-3 gap-4">
                <label className="text-sm font-medium">
                  Ngày bắt đầu áp dụng
                  <input
                    required
                    type="date"
                    min={today > actor.joinDate ? today : actor.joinDate}
                    max={actor.endDate || state.cohorts.find(c=>c.id===actor.cohortId)?.endDate}
                    value={from}
                    onChange={(e) => setFrom(e.target.value)}
                    className="mt-1 block w-full border rounded-xl p-2"
                  />
                </label>
                <label className="text-sm font-medium md:col-span-2">
                  Ghi chú lịch đi làm
                  <textarea
                    value={note}
                    onChange={(e) => setNote(e.target.value)}
                    maxLength={1000}
                    rows={2}
                    className="mt-1 block w-full border rounded-xl p-2"
                    placeholder="Ví dụ: có lịch học vào thứ 3, thứ 5"
                  />
                </label>
              </div>
              {!actor.membershipId ||
              actor.lifecycleStatus !== "Đang tham gia" ? (
                <p className="text-sm text-amber-700">
                  Bạn cần thuộc một đợt thực tập đang tham gia để đăng ký lịch.
                </p>
              ) : null}
              {error && (
                <p role="alert" className="text-sm text-red-700">
                  {error}
                </p>
              )}
              <button
                disabled={
                  busy ||
                  !actor.membershipId ||
                  actor.lifecycleStatus !== "Đang tham gia"
                }
                type="submit"
                className="rounded-xl bg-[#D7193F] text-white px-4 py-2.5 text-sm font-semibold disabled:opacity-50"
              >
                Gửi lịch để duyệt
              </button>
            </form>
          )}
        </>
      ) : (
        <>
          <div>
            <div className="text-xs text-[#5B6B84] mb-2">
              Số lượt chọn theo thứ trong {waiting.length} đề xuất đang chờ
              duyệt
            </div>
            <div className="grid grid-cols-7 gap-2">
              {WORK_DAY_OPTIONS.map((d) => (
                <div
                  key={d.value}
                  className="rounded-xl border p-2 text-center text-xs text-[#5B6B84]"
                >
                  {d.label}
                  <strong className="block text-lg text-[#24334B] mt-1">
                    {waiting.filter((r) => r.weekdays.includes(d.value)).length}
                  </strong>
                </div>
              ))}
            </div>
          </div>
          <div className="text-sm inline-flex items-center gap-3">
            <label htmlFor="work-schedule-status">Trạng thái lịch</label>
            <select
              id="work-schedule-status"
              value={filter}
              onChange={(e) => setFilter(e.target.value)}
              className="border rounded-xl p-2"
            >
              <option value="pending">Chờ duyệt</option>
              <option value="approved">Đã duyệt</option>
              <option value="rejected">Từ chối</option>
              <option value="withdrawn">Đã rút</option>
              <option value="all">Tất cả</option>
            </select>
          </div>
        </>
      )}
      {listed.length ? (
        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="text-xs text-[#5B6B84] border-b">
              <tr>
                {!learner && (
                  <>
                    <th className="p-3">Học viên</th>
                    <th className="p-3">Đợt thực tập</th>
                  </>
                )}
                <th className="p-3">Các thứ đăng ký</th>
                <th className="p-3">Từ ngày</th>
                <th className="p-3">Trạng thái / Phản hồi</th>
                {!learner && <th className="p-3">Thao tác</th>}
              </tr>
            </thead>
            <tbody>
              {listed.map((r) => (
                <tr key={r.id} className="border-b border-[#E4E8F0]">
                  {!learner && (
                    <>
                      <td className="p-3">{userName(r.learnerId)}</td>
                      <td className="p-3">
                        {state.cohorts.find((c) => c.id === r.intakeId)?.name ||
                          "—"}
                      </td>
                    </>
                  )}
                  <td className="p-3">
                    {workDaysLabel(r.weekdays)}
                    {r.note && (
                      <p className="text-xs text-[#5B6B84] mt-1">{r.note}</p>
                    )}
                  </td>
                  <td className="p-3 whitespace-nowrap">
                    {formatVnDate(r.approvedFrom || r.effectiveFrom)}
                  </td>
                  <td className="p-3">
                    <StatusTag
                      label={statusLabels[r.status]}
                      tone={statusTone[r.status]}
                    />
                    {r.reviewNote && (
                      <p className="text-xs text-[#5B6B84] mt-1">
                        {r.reviewNote}
                      </p>
                    )}
                    {r.reviewedBy && (
                      <p className="text-xs text-[#5B6B84] mt-1">
                        Người duyệt:{" "}
                        {state.users.find((u) => u.id === r.reviewedBy)?.name ||
                          "Admin/Mentor"}
                      </p>
                    )}
                  </td>
                  {!learner && (
                    <td className="p-3">
                      {r.status === "pending" && r.learnerId !== actor.id && (
                        <button
                          type="button"
                          onClick={() => {
                            setTarget(r);
                            setDecision("approved");
                            setReviewNote("");
                            setError("");
                          }}
                          className="rounded-xl border px-3 py-2 text-[#D7193F] font-semibold"
                        >
                          Xem xét lịch
                        </button>
                      )}
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : !learner ? (
        <EmptyState
          title="Không có đề xuất lịch trong trạng thái này"
          description="Học viên gửi lịch trong mục Chấm công. Admin hoặc mentor phụ trách sẽ xem và duyệt tại đây."
        />
      ) : null}
      <p className="text-xs text-[#5B6B84]">
        Nếu duyệt sau ngày đăng ký, lịch bắt đầu từ ngày duyệt, không thay đổi
        các ngày đã qua. Chấm công vẫn cần xác nhận riêng.
      </p>
      {target && (
        <Modal
          open
          title="Duyệt đề xuất lịch đi làm"
          onClose={() => {
            if (!busy) setTarget(null);
          }}
        >
          <form onSubmit={(e) => void review(e)} className="space-y-4">
            <p className="font-semibold">{userName(target.learnerId)}</p>
            <p className="text-sm">
              {workDaysLabel(target.weekdays)} · Đăng ký từ{" "}
              {formatVnDate(target.effectiveFrom)}
            </p>
            {target.note && <p className="text-sm">{target.note}</p>}
            <label className="block text-sm font-semibold">
              Quyết định lịch
              <select
                value={decision}
                onChange={(e) =>
                  setDecision(e.target.value as "approved" | "rejected")
                }
                className="block border rounded-xl p-2 mt-1 w-full"
              >
                <option value="approved">Đồng ý lịch đi làm</option>
                <option value="rejected">Từ chối đề xuất</option>
              </select>
            </label>
            <label className="block text-sm font-semibold">
              Phản hồi lịch đi làm
              <textarea
                rows={3}
                required={decision === "rejected"}
                minLength={decision === "rejected" ? 3 : undefined}
                maxLength={1000}
                value={reviewNote}
                onChange={(e) => setReviewNote(e.target.value)}
                className="block border rounded-xl p-2 mt-1 w-full"
              />
            </label>
            {error && (
              <p role="alert" className="text-sm text-red-700">
                {error}
              </p>
            )}
            <button
              type="submit"
              disabled={busy}
              className="rounded-xl bg-[#D7193F] text-white px-4 py-2.5 font-semibold text-sm disabled:opacity-50"
            >
              Lưu quyết định lịch
            </button>
          </form>
        </Modal>
      )}
    </Panel>
  );
}
