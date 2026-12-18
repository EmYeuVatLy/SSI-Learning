import React, { useState } from "react";
import type {
  AttachmentRef,
  Course,
  LmsStoreState,
  RoadmapMilestone,
  UserProfile,
} from "../../types/lms";
import { apiClient } from "../../services/apiClient";
import { Panel, StatusTag } from "../common/UiPrimitives";

export function CourseRoadmap({
  course,
  state,
  actor,
  onRunMutation,
}: {
  course: Course;
  state: LmsStoreState;
  actor: UserProfile;
  onRunMutation: (
    fn: () => Promise<unknown>,
    message?: string,
  ) => Promise<boolean>;
}) {
  const [editing, setEditing] = useState(false),
    [draft, setDraft] = useState<RoadmapMilestone[]>([]);
  const [text, setText] = useState<Record<string, string>>({}),
    [files, setFiles] = useState<Record<string, AttachmentRef[]>>({});
  const [notes, setNotes] = useState<Record<string, string>>({}),
    [uploading, setUploading] = useState<string | null>(null),
    [saving, setSaving] = useState(false);
  const staff = actor.role === "admin" || actor.role === "mentor";
  const download = async (id: string) => {
    try {
    const result = await apiClient.getFileDownloadUrl(id);
    const link = document.createElement("a");
    link.href = result.downloadUrl;
    link.target = "_blank";
    link.rel = "noopener noreferrer";
    link.download = result.originalName;
    document.body.appendChild(link);
    link.click();
    link.remove();
    } catch(error) { await onRunMutation(async()=>{throw error}); }
  };
  return (
    <Panel className="p-6 space-y-4">
      <div className="flex justify-between gap-3">
        <h2 className="text-lg font-semibold">Lộ trình học tập theo tuần</h2>
        {actor.role === "admin" && !editing && (
          <button
            type="button"
            onClick={() => {
              setDraft(course.roadmap.map((p) => ({ ...p })));
              setEditing(true);
            }}
            className="px-3 py-2 border rounded-xl text-xs"
          >
            Chỉnh lộ trình khóa
          </button>
        )}
      </div>
      {editing ? (
        <div className="space-y-3">
          {draft.map((p, i) => (
            <div key={p.id} className="p-4 border rounded-xl space-y-2">
              <div className="grid grid-cols-2 gap-2">
                <label className="text-xs">
                  Tuần / giai đoạn
                  <input
                    aria-label={`Tuần giai đoạn ${i + 1}`}
                    value={p.weekLabel}
                    onChange={(e) =>
                      setDraft((d) =>
                        d.map((x) =>
                          x.id === p.id
                            ? { ...x, weekLabel: e.target.value }
                            : x,
                        ),
                      )
                    }
                    className="w-full border rounded-lg p-2 mt-1"
                  />
                </label>
                <label className="text-xs">
                  Tên giai đoạn
                  <input
                    aria-label={`Tên giai đoạn ${i + 1}`}
                    value={p.title}
                    onChange={(e) =>
                      setDraft((d) =>
                        d.map((x) =>
                          x.id === p.id ? { ...x, title: e.target.value } : x,
                        ),
                      )
                    }
                    className="w-full border rounded-lg p-2 mt-1"
                  />
                </label>
              </div>
              <label className="block text-xs">
                Yêu cầu / bài cần nộp
                <textarea
                  aria-label={`Yêu cầu giai đoạn ${i + 1}`}
                  value={p.targetOutcome}
                  onChange={(e) =>
                    setDraft((d) =>
                      d.map((x) =>
                        x.id === p.id
                          ? { ...x, targetOutcome: e.target.value }
                          : x,
                      ),
                    )
                  }
                  rows={2}
                  className="w-full border rounded-lg p-2 mt-1"
                />
              </label>
              <select
                aria-label={`Trạng thái giai đoạn ${i + 1}`}
                value={p.status}
                onChange={(e) =>
                  setDraft((d) =>
                    d.map((x) =>
                      x.id === p.id
                        ? {
                            ...x,
                            status: e.target
                              .value as RoadmapMilestone["status"],
                          }
                        : x,
                    ),
                  )
                }
                className="border rounded-lg p-2 text-xs"
              >
                <option>Sắp tới</option>
                <option>Đang thực hiện</option>
                <option>Hoàn thành</option>
              </select>
              <button
                type="button"
                disabled={state.roadmapSubmissions.some(
                  (s) => s.courseId === course.id && s.phaseId === p.id,
                )}
                onClick={() => setDraft((d) => d.filter((x) => x.id !== p.id))}
                className="ml-2 text-xs text-[#D7193F] disabled:opacity-40"
              >
                Xóa giai đoạn
              </button>
            </div>
          ))}
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() =>
                setDraft((d) => [
                  ...d,
                  {
                    id: crypto.randomUUID(),
                    weekLabel: "Tuần mới",
                    title: "Giai đoạn mới",
                    targetOutcome: "",
                    status: "Sắp tới",
                  },
                ])
              }
              className="px-3 py-2 border rounded-lg text-xs"
            >
              Thêm giai đoạn
            </button>
            <button
              type="button"
              onClick={() => setEditing(false)}
              className="px-3 py-2 border rounded-lg text-xs"
            >
              Hủy
            </button>
            <button
              type="button"
              disabled={
                saving ||
                !draft.length ||
                draft.some(
                  (p) => !p.weekLabel.trim() || p.title.trim().length < 2,
                )
              }
              onClick={async () => {
                setSaving(true);
                const ok = await onRunMutation(
                  () => apiClient.saveCourseRoadmap(course.id, draft),
                  "Đã lưu lộ trình riêng của khóa.",
                );
                setSaving(false);
                if (ok) setEditing(false);
              }}
              className="px-3 py-2 rounded-lg bg-[#D7193F] text-white text-xs disabled:opacity-50"
            >
              Lưu lộ trình
            </button>
          </div>
        </div>
      ) : (
        <div className="space-y-3">
          {course.roadmap.map((p, i) => {
            const submissions = state.roadmapSubmissions.filter(
              (s) =>
                s.courseId === course.id &&
                s.phaseId === p.id &&
                (staff || s.learnerId === actor.id),
            );
            const own = submissions.find((s) => s.learnerId === actor.id);
            const canSubmit =
              actor.role === "learner" &&
              course.status === "Đang mở" &&
              (!own || own.status === "Yêu cầu sửa");
            return (
              <details
                key={p.id}
                className="border border-[#E4E8F0] rounded-xl"
                open={i === 0}
              >
                <summary className="cursor-pointer p-4 text-sm font-semibold">
                  <span className="text-[#D7193F]">{p.weekLabel}</span> —{" "}
                  {p.title}
                  <span className="ml-2 text-xs font-normal text-[#5B6B84]">
                    {own?.status || p.status}
                  </span>
                </summary>
                <div className="px-4 pb-4 space-y-3">
                  <p className="text-sm whitespace-pre-wrap">
                    {p.targetOutcome ||
                      "Nộp kết quả thực hiện giai đoạn này bằng nội dung hoặc tệp."}
                  </p>
                  {submissions.map((s) => (
                    <div
                      key={s.id}
                      className="rounded-xl bg-[#F5F6FA] p-3 space-y-2"
                    >
                      {staff && (
                        <strong className="text-xs">
                          {state.users.find((u) => u.id === s.learnerId)
                            ?.name || s.learnerId}
                        </strong>
                      )}
                      <StatusTag
                        label={s.status}
                        tone={s.status === "Đã duyệt" ? "success" : "neutral"}
                      />
                      <p className="text-sm whitespace-pre-wrap">{s.content}</p>
                      {s.attachments.map((f) => (
                        <button
                          key={f.fileId}
                          type="button"
                          onClick={() =>
                            void onRunMutation(() => download(f.fileId!))
                          }
                          className="block text-xs text-[#D7193F] underline"
                        >
                          {f.name}
                        </button>
                      ))}
                      {s.feedback && (
                        <p className="text-xs">Nhận xét: {s.feedback}</p>
                      )}
                      {staff && (
                        <div className="space-y-2">
                          <textarea
                            aria-label={`Nhận xét bài lộ trình ${s.id}`}
                            placeholder="Nhận xét cho học viên"
                            value={notes[s.id] || ""}
                            onChange={(e) =>
                              setNotes((n) => ({
                                ...n,
                                [s.id]: e.target.value,
                              }))
                            }
                            rows={2}
                            className="w-full border rounded-lg p-2 text-sm"
                          />
                          <div className="flex gap-2">
                            {(["Đã duyệt", "Yêu cầu sửa"] as const).map(
                              (status) => (
                                <button
                                  key={status}
                                  type="button"
                                  disabled={
                                    (notes[s.id] || "").trim().length < 2
                                  }
                                  onClick={() =>
                                    void onRunMutation(
                                      () =>
                                        apiClient.reviewRoadmap(
                                          s.id,
                                          status,
                                          (notes[s.id] || "").trim(),
                                        ),
                                      "Đã lưu nhận xét bài lộ trình.",
                                    )
                                  }
                                  className="px-3 py-2 rounded-lg border text-xs disabled:opacity-50"
                                >
                                  {status === "Đã duyệt" ? "Duyệt bài" : status}
                                </button>
                              ),
                            )}
                          </div>
                        </div>
                      )}
                    </div>
                  ))}
                  {canSubmit && (
                    <div className="space-y-2">
                      <textarea
                        aria-label={`Bài nộp ${p.title}`}
                        value={
                          text[p.id] ??
                          (own?.status === "Yêu cầu sửa" ? own.content : "")
                        }
                        onChange={(e) =>
                          setText((t) => ({ ...t, [p.id]: e.target.value }))
                        }
                        rows={4}
                        className="w-full border rounded-xl p-3 text-sm"
                        placeholder="Viết kết quả thực hiện hoặc tải tệp bên dưới..."
                      />
                      <label className="block text-xs">
                        Tệp bài nộp (mọi định dạng, tối đa 15 MB/tệp, 10 tệp)
                        <input
                          aria-label={`Tệp bài nộp ${p.title}`}
                          type="file"
                          multiple
                          disabled={uploading !== null}
                          onChange={async (e) => {
                            const selected = Array.from(e.target.files || []);
                            e.target.value = "";
                            setUploading(p.id);
                            await onRunMutation(async () => {
                              const attached = [...(files[p.id] || [])];
                              if (attached.length + selected.length > 10)
                                throw new Error("Tối đa 10 tệp mỗi bài nộp.");
                              for (const file of selected) {
                                const f = await apiClient.uploadPrivateFile(
                                  file,
                                  {
                                    entityType: "roadmap_evidence",
                                    entityId: course.id,
                                    courseId: course.id,
                                  },
                                );
                                attached.push({
                                  fileId: f.fileId,
                                  name: f.name,
                                });
                              }
                              setFiles((all) => ({ ...all, [p.id]: attached }));
                            });
                            setUploading(null);
                          }}
                          className="block mt-2 text-xs"
                        />
                      </label>
                      {(files[p.id] || []).map((f) => (
                        <div key={f.fileId} className="text-xs">
                          {f.name}{" "}
                          <button
                            type="button"
                            onClick={() =>
                              setFiles((all) => ({
                                ...all,
                                [p.id]: (all[p.id] || []).filter(
                                  (x) => x.fileId !== f.fileId,
                                ),
                              }))
                            }
                            className="text-[#D7193F]"
                          >
                            Bỏ tệp
                          </button>
                        </div>
                      ))}
                      <button
                        type="button"
                        disabled={saving || uploading !== null}
                        onClick={async () => {
                          setSaving(true);
                          const ok = await onRunMutation(
                            () =>
                              apiClient.submitRoadmap(course.id, {
                                phaseId: p.id,
                                content:
                                  text[p.id] ??
                                  (own?.status === "Yêu cầu sửa"
                                    ? own.content
                                    : ""),
                                attachments: files[p.id] || [],
                              }),
                            "Đã nộp bài lộ trình.",
                          );
                          setSaving(false);
                          if (ok) {
                            setText((t) => ({ ...t, [p.id]: "" }));
                            setFiles((f) => ({ ...f, [p.id]: [] }));
                          }
                        }}
                        className="px-4 py-2 rounded-lg bg-[#D7193F] text-white text-xs disabled:opacity-50"
                      >
                        {uploading === p.id
                          ? "Đang tải tệp..."
                          : "Nộp bài giai đoạn"}
                      </button>
                    </div>
                  )}
                </div>
              </details>
            );
          })}
        </div>
      )}
    </Panel>
  );
}
