import { useState, type FormEvent } from "react";
import type { WorkDayException } from "../../../shared/work-schedule";
import type { LmsStoreState, UserProfile } from "../../types/lms";
import { apiClient } from "../../services/apiClient";
import { formatVnDate } from "../../utils/lmsHelpers";
import { Panel, Modal, StatusTag } from "./UiPrimitives";
type Props = {
  state: LmsStoreState;
  actor: UserProfile;
  onRunMutation: (
    fn: () => Promise<unknown>,
    message?: string,
  ) => Promise<boolean>;
};
const labels = {
  pending: "Chờ duyệt",
  approved: "Đã duyệt",
  rejected: "Từ chối",
  withdrawn: "Đã rút",
};
export function WorkExceptionPanel({ state, actor, onRunMutation }: Props) {
  const learner = actor.role === "learner",
    today = state.serverVnNow.date;
  const [date, setDate] = useState(today),
    [reason, setReason] = useState(""),
    [busy, setBusy] = useState(false),
    [target, setTarget] = useState<WorkDayException | null>(null),
    [status, setStatus] = useState<"approved" | "rejected">("approved"),
    [note, setNote] = useState("");
  const rows = (state.workExceptions || [])
    .filter((e) => !learner || e.learnerId === actor.id)
    .slice()
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  async function request(e: FormEvent) {
    e.preventDefault();
    if (!actor.membershipId) return;
    setBusy(true);
    try {
      if (
        await onRunMutation(
          () =>
            apiClient.requestWorkException({
              membershipId: actor.membershipId!,
              date,
              reason,
            }),
          "Đã gửi ngoại lệ theo ngày; chưa được phép đi làm cho đến khi duyệt.",
        )
      )
        setReason("");
    } finally {
      setBusy(false);
    }
  }
  async function decide(e: FormEvent) {
    e.preventDefault();
    if (!target) return;
    setBusy(true);
    try {
      if (
        await onRunMutation(
          () =>
            apiClient.decideWorkException(target.id, {
              expectedRevision: target.revision,
              status,
              note,
            }),
          "Đã lưu quyết định ngoại lệ đi làm.",
        )
      )
        setTarget(null);
    } finally {
      setBusy(false);
    }
  }
  return (
    <Panel className="p-6 space-y-4">
      <div>
        <h2 className="text-lg font-semibold">
          {learner ? "Đề xuất đi làm ngày nghỉ" : "Ngoại lệ đi làm theo ngày"}
        </h2>
        <p className="mt-1 text-sm text-[#5B6B84]">
          Ngày nghỉ được ưu tiên hơn lịch tuần. Ngoại lệ chỉ cho phép đúng ngày
          đã được admin/mentor phụ trách duyệt; giờ vào/ra vẫn cần xác nhận
          riêng.
        </p>
      </div>
      {learner && (
        <form onSubmit={(e) => void request(e)} className="space-y-3">
          <div className="grid md:grid-cols-3 gap-4">
            <label className="text-sm font-medium">
              Ngày đi làm ngoại lệ
              <input
                required
                type="date"
                min={today > actor.joinDate ? today : actor.joinDate}
                max={
                  actor.endDate ||
                  state.cohorts.find((c) => c.id === actor.cohortId)?.endDate
                }
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="block w-full border rounded-xl p-2 mt-1"
              />
            </label>
            <label className="md:col-span-2 text-sm font-medium">
              Lý do đi làm ngoại lệ
              <textarea
                required
                minLength={5}
                maxLength={1000}
                rows={2}
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                className="block w-full border rounded-xl p-2 mt-1"
              />
            </label>
          </div>
          <button
            disabled={
              busy ||
              !actor.membershipId ||
              actor.lifecycleStatus !== "Đang tham gia"
            }
            type="submit"
            className="rounded-xl bg-[#D7193F] text-white px-4 py-2.5 text-sm font-semibold disabled:opacity-50"
          >
            Gửi đề xuất ngoại lệ
          </button>
        </form>
      )}
      {rows.length ? (
        <div
          role="region"
          aria-label="Danh sách ngoại lệ đi làm"
          tabIndex={0}
          className="overflow-x-auto rounded-xl border border-[#E4E8F0]"
        >
          <table className="w-full text-sm text-left">
            <thead className="text-xs text-[#5B6B84] border-b">
              <tr>
                {!learner && <th className="p-3">Học viên</th>}
                <th className="p-3">Ngày</th>
                <th className="p-3">Lý do / Phản hồi</th>
                <th className="p-3">Trạng thái</th>
                <th className="p-3">Thao tác</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id} className="border-b border-[#E4E8F0]">
                  {!learner && (
                    <td className="p-3">
                      {state.users.find((u) => u.id === r.learnerId)?.name ||
                        "Học viên"}
                      <p className="text-xs text-[#5B6B84]">
                        {
                          state.users.find((u) => u.id === r.learnerId)
                            ?.username
                        }
                      </p>
                    </td>
                  )}
                  <td className="p-3 whitespace-nowrap">
                    {formatVnDate(r.workDate)}
                  </td>
                  <td className="p-3">
                    <p>{r.reason}</p>
                    {r.reviewNote && (
                      <p className="text-xs text-[#5B6B84] mt-1">
                        {r.reviewNote}
                      </p>
                    )}
                  </td>
                  <td className="p-3">
                    <StatusTag
                      label={labels[r.status]}
                      tone={
                        r.status === "approved"
                          ? "success"
                          : r.status === "pending"
                            ? "warning"
                            : "neutral"
                      }
                    />
                  </td>
                  <td className="p-3">
                    {r.status === "pending" &&
                      (learner ? (
                        <button
                          disabled={busy}
                          type="button"
                          onClick={() =>
                            void onRunMutation(
                              () =>
                                apiClient.decideWorkException(r.id, {
                                  expectedRevision: r.revision,
                                  status: "withdrawn",
                                  note: "",
                                }),
                              "Đã rút đề xuất ngoại lệ.",
                            )
                          }
                          className="border rounded-xl p-2 text-sm"
                        >
                          Rút ngoại lệ
                        </button>
                      ) : (
                        r.learnerId !== actor.id && (
                          <button
                            type="button"
                            onClick={() => {
                              setTarget(r);
                              setStatus("approved");
                              setNote("");
                            }}
                            className="border rounded-xl p-2 text-sm text-[#D7193F]"
                          >
                            Xem xét ngoại lệ
                          </button>
                        )
                      ))}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <p className="text-sm text-[#5B6B84]">
          Chưa có đề xuất ngoại lệ đi làm.
        </p>
      )}
      {target && (
        <Modal
          open
          title="Duyệt ngoại lệ đi làm"
          onClose={() => {
            if (!busy) setTarget(null);
          }}
        >
          <form onSubmit={(e) => void decide(e)} className="space-y-4">
            <p>
              {formatVnDate(target.workDate)} · {target.reason}
            </p>
            <label className="block text-sm font-semibold">
              Quyết định ngoại lệ
              <select
                value={status}
                onChange={(e) =>
                  setStatus(e.target.value as "approved" | "rejected")
                }
                className="block w-full border rounded-xl p-2 mt-1"
              >
                <option value="approved">Đồng ý đúng ngày này</option>
                <option value="rejected">Từ chối</option>
              </select>
            </label>
            <label className="block text-sm font-semibold">
              Phản hồi ngoại lệ
              <textarea
                rows={3}
                maxLength={1000}
                required={status === "rejected"}
                minLength={status === "rejected" ? 3 : undefined}
                value={note}
                onChange={(e) => setNote(e.target.value)}
                className="block w-full border rounded-xl p-2 mt-1"
              />
            </label>
            <button
              disabled={busy}
              type="submit"
              className="rounded-xl bg-[#D7193F] text-white px-4 py-2.5 font-semibold"
            >
              Lưu quyết định ngoại lệ
            </button>
          </form>
        </Modal>
      )}
    </Panel>
  );
}
