import React, { useState } from "react";
import type {
  AttachmentRef,
  Course,
  LmsStoreState,
  RoadmapMilestone,
  UserProfile,
} from "../../types/lms";
import { apiClient } from "../../services/apiClient";
import { ChevronDown, Paperclip, Pencil, Send, UploadCloud, X } from "lucide-react";
import { StatusTag } from "../common/UiPrimitives";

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
    <section className="lc-card lc-roadmap">
      <div className="lc-between lc-heading flex-wrap">
        <h2>Lộ trình đào tạo</h2>
        {actor.role === "admin" && !editing && (
          <button
            type="button"
            onClick={() => {
              setDraft(course.roadmap.map((p) => ({ ...p })));
              setEditing(true);
            }}
            className="lc-btn"
          >
            <Pencil size={15}/> Chỉnh lộ trình khóa
          </button>
        )}
      </div>
      {editing ? (
        <div className="space-y-3">
          {draft.map((p, i) => (
            <div key={p.id} className="p-4 border rounded-xl space-y-2">
              <div className="grid sm:grid-cols-2 gap-2">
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
          <div className="flex flex-wrap gap-2">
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
        <div className="lc-timeline">
          {!course.roadmap.length && <p>Khóa học chưa có lộ trình đào tạo.</p>}
          {course.roadmap.map((p) => {
            const submissions = state.roadmapSubmissions.filter(
              (s) =>
                s.courseId === course.id &&
                s.phaseId === p.id &&
                (staff || s.learnerId === actor.id),
            );
            const own = submissions.find((s) => s.learnerId === actor.id);
            const response = text[p.id] ?? (own?.status === "Yêu cầu sửa" ? own.content : "");
            const attachedFiles = files[p.id] || [];
            const canSubmit =
              actor.role === "learner" &&
              course.status === "Đang mở" &&
              (!own || own.status === "Yêu cầu sửa");
            return (
              <details key={p.id} className="lc-phase" data-stage={p.status}>
                <summary>
                  <span className="lc-phase-info">
                    <strong>{p.title}</strong>
                    <small>{p.status === "Sắp tới" ? "Tiếp theo" : p.status}</small>
                  </span>
                  <span className="lc-phase-meta">
                    {own && <StatusTag label={own.status} tone={own.status === 'Đã duyệt' ? 'success' : 'warning'}/>}
                    {staff && submissions.length > 0 && <span>{submissions.length} bài nộp</span>}
                    <span>{p.weekLabel}</span>
                  </span>
                  <ChevronDown size={17} aria-hidden="true"/>
                </summary>
                <div className="lc-phase-content space-y-3">
                  <div className="lc-requirement">
                    <strong>Yêu cầu giai đoạn</strong>
                    <p className="whitespace-pre-wrap">{p.targetOutcome ||
                      "Nộp kết quả thực hiện giai đoạn này bằng nội dung hoặc tệp."}
                    </p>
                  </div>
                  {submissions.map((s) => (
                    <div
                      key={s.id}
                      className="lc-response space-y-2"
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
                          <div className="flex flex-wrap gap-2">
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
                                  className={status === "Đã duyệt" ? "lc-btn lc-primary" : "lc-btn"}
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
                    <div className="lc-submit">
                      <label className="lc-result">Kết quả thực hiện
                        <textarea
                          aria-label={`Bài nộp ${p.title}`}
                          value={response}
                          onChange={(e) =>
                            setText((t) => ({ ...t, [p.id]: e.target.value }))
                          }
                          rows={3}
                          className="w-full border rounded-lg p-3 text-sm"
                          placeholder="Mô tả kết quả thực hiện hoặc đính kèm tệp…"
                        />
                      </label>
                      <div className="lc-attachments">
                        <label className="lc-btn lc-upload">
                          <UploadCloud size={17}/> {uploading === p.id ? 'Đang tải…' : 'Chọn tệp'}
                          <input
                            aria-label={`Tệp bài nộp ${p.title}`}
                            type="file"
                            multiple
                            disabled={uploading !== null || saving}
                            onChange={async (e) => {
                              const selected = Array.from(e.target.files || []);
                              e.target.value = "";
                              if (!selected.length) return;
                              setUploading(p.id);
                              await onRunMutation(async () => {
                                const attached = [...(files[p.id] || [])];
                                if (attached.length + selected.length > 10)
                                  throw new Error("Tối đa 10 tệp mỗi bài nộp.");
                                if (selected.some(file => file.size > 15 * 1024 * 1024))
                                  throw new Error("Kích thước tối đa 15 MB mỗi tệp.");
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
                          />
                        </label>
                        <small>Mọi định dạng · Tối đa 10 tệp, 15 MB/tệp</small>
                      </div>
                      {attachedFiles.map((f) => (
                        <div key={f.fileId} className="lc-file">
                          <Paperclip size={15}/><span>{f.name}</span>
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
                            disabled={uploading !== null || saving}
                            aria-label={`Bỏ tệp ${f.name}`}
                          >
                            <X size={16}/>
                          </button>
                        </div>
                      ))}
                      <button
                        type="button"
                        disabled={saving || uploading !== null || (!response.trim() && !attachedFiles.length)}
                        onClick={async () => {
                          setSaving(true);
                          const ok = await onRunMutation(
                            () =>
                              apiClient.submitRoadmap(course.id, {
                                phaseId: p.id,
                                content: response,
                                attachments: attachedFiles,
                              }),
                            "Đã nộp bài lộ trình.",
                          );
                          setSaving(false);
                          if (ok) {
                            setText((t) => ({ ...t, [p.id]: "" }));
                            setFiles((f) => ({ ...f, [p.id]: [] }));
                          }
                        }}
                        className="lc-btn lc-primary"
                      >
                        <Send size={16}/>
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
    </section>
  );
}
