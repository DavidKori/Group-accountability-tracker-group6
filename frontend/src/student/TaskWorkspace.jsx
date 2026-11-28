import { useEffect, useRef, useState } from "react";
import { Avatar, Badge, Button, Icon, Modal } from "../components/AppUI.jsx";
import api from "../api/axios.js";
import { useUser } from "../context/userContext.jsx";

const initialsOf = (name) =>
  name
    ? name
        .split(" ")
        .map((part) => part[0])
        .join("")
        .slice(0, 2)
        .toUpperCase()
    : "?";

const formatStamp = (value) => {
  const date = new Date(value);
  return value && !Number.isNaN(date.getTime())
    ? date.toLocaleString("en-US", {
        month: "short",
        day: "numeric",
        hour: "numeric",
        minute: "2-digit",
      })
    : "";
};

const draftKey = (task) => `contribu:draft:${task._id}`;
const readDraft = (task) => {
  try {
    return window.localStorage.getItem(draftKey(task)) ?? task.content ?? "";
  } catch {
    return task.content ?? "";
  }
};
const writeDraft = (task, value) => {
  try {
    window.localStorage.setItem(draftKey(task), value);
  } catch {
    /* storage unavailable */
  }
};
const clearDraft = (task) => {
  try {
    window.localStorage.removeItem(draftKey(task));
  } catch {
    /* noop */
  }
};

const toUiStatus = (status) =>
  ({
    todo: "Todo",
    "in-progress": "In progress",
    "in-review": "In review",
    done: "Complete",
    revision: "Revision needed",
  })[status] ?? "Todo";

const statusTone = (status) =>
  ({
    todo: "slate",
    "in-progress": "violet",
    "in-review": "amber",
    done: "teal",
    revision: "rose",
  })[status] ?? "slate";

export default function TaskWorkspace({ task, close, notify, onUpdated }) {
  const { user } = useUser();
  const [tab, setTab] = useState("Work area");
  const [draft, setDraft] = useState(() => readDraft(task));
  const [status, setStatus] = useState(task.status ?? "todo");
  const [revisionNote, setRevisionNote] = useState(task.revisionNote ?? "");
  const [error, setError] = useState("");
  const [comment, setComment] = useState("");
  const [comments, setComments] = useState([]);
  const [saving, setSaving] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const editorRef = useRef(null);

  const isDone = status === "done";
  const isInReview = status === "in-review";
  const isRevision = status === "revision";
  const canEditContent = !isDone && !isInReview;

  const subtaskRef = task._id;

  // ── Sync from task prop changes (e.g. after a redo request) ────
  useEffect(() => {
    setStatus(task.status ?? "todo");
    setRevisionNote(task.revisionNote ?? "");
    setDraft(readDraft(task));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [task._id, task.status, task.revisionNote]);

  // ── Comments ────────────────────────────────────────────────────
  const loadComments = async () => {
    if (!subtaskRef) return;
    try {
      const { data } = await api.get(`/comments/task/${subtaskRef}`);
      const list = Array.isArray(data)
        ? data
        : (data?.comments ?? data?.data ?? []);
      setComments(Array.isArray(list) ? list : []);
    } catch {
      setComments([]);
    }
  };

  useEffect(() => {
    loadComments();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [task._id]);

  const postComment = async () => {
    if (!comment.trim() || !subtaskRef) return;
    try {
      await api.post("/comments", {
        task: subtaskRef,
        text: comment.trim(),
      });
      setComment("");
      await loadComments();
      notify("Comment posted");
    } catch {
      notify("Failed to post comment");
    }
  };

  // ── API helpers ─────────────────────────────────────────────────
  const patchSubtask = async (payload) => {
    if (!task._id) {
      throw new Error("Task has no id.");
    }
    const response = await api.put(`/subtasks/${task._id}`, payload);
    return response.data;
  };

  const saveDraft = async () => {
    const value = editorRef.current?.innerHTML ?? draft;
    if (!canEditContent) {
      setError("This task is locked while in review or complete.");
      return;
    }
    setSaving(true);
    setError("");
    try {
      const updated = await patchSubtask({
        content: value,
        // Keep "revision" until the member explicitly submits — saving
        // a draft on a revised task shouldn't silently promote it.
        status:
          status === "todo"
            ? "in-progress"
            : status === "revision"
              ? "revision"
              : status,
      });
      writeDraft(task, value);
      setDraft(value);
      setStatus(updated.status);
      if (updated.revisionNote !== undefined) {
        setRevisionNote(updated.revisionNote ?? "");
      }
      notify("Draft saved");
      onUpdated?.(updated);
    } catch (err) {
      setError(
        err.response?.data?.message || err.message || "Failed to save draft",
      );
    } finally {
      setSaving(false);
    }
  };

  const submit = async () => {
    const value = editorRef.current?.innerHTML ?? draft;
    if (!value || value.replace(/<[^>]*>/g, "").trim().length === 0) {
      setError("Add work in the editor before submitting.");
      return;
    }
    if (!canEditContent) {
      setError("This task is already submitted or complete.");
      return;
    }
    setSubmitting(true);
    setError("");
    try {
      const updated = await patchSubtask({
        content: value,
        status: "in-review",
      });
      writeDraft(task, value);
      clearDraft(task);
      setStatus(updated.status);
      // The backend clears revisionNote when the leader approves it,
      // but keep it in view until then so the member knows what was
      // asked of them.
      notify(
        isRevision
          ? "Revision submitted to your group leader"
          : "Work submitted to your group leader",
      );
      onUpdated?.(updated);
      close();
    } catch (err) {
      setError(
        err.response?.data?.message || err.message || "Failed to submit",
      );
    } finally {
      setSubmitting(false);
    }
  };

  const acceptTask = async () => {
    setError("");
    try {
      const updated = await patchSubtask({ status: "in-progress" });
      setStatus(updated.status);
      notify("Task accepted. Your work is now being tracked.");
      onUpdated?.(updated);
    } catch (err) {
      setError(
        err.response?.data?.message || err.message || "Failed to accept task",
      );
    }
  };

  // ── History ─────────────────────────────────────────────────────
  const history = [];
  if (task.createdAt)
    history.push([
      "Task assigned to you",
      `${task.createdBy?.name ?? "Group leader"} · ${formatStamp(task.createdAt)}`,
    ]);
  if (isRevision && revisionNote)
    history.push(["Revision requested by lecturer", revisionNote]);
  if (status === "in-review")
    history.push(["Submitted for review", formatStamp(task.updatedAt)]);
  if (status === "done")
    history.push([
      "Approved and completed",
      formatStamp(task.completedAt ?? task.updatedAt),
    ]);
  if (status === "in-progress" || status === "todo" || isRevision)
    history.push([
      `Current status: ${toUiStatus(status)}`,
      task.updatedAt ? formatStamp(task.updatedAt) : "Now",
    ]);

  // ── Render ──────────────────────────────────────────────────────
  return (
    <Modal
      title={task.title}
      subtitle={`${task.groupName ?? "Group"}${
        task.dueDate ? ` · Due ${formatStamp(task.dueDate)}` : ""
      }`}
      close={close}
      wide
    >
      {status === "todo" ? (
        <div className="assignment-accept">
          <span>
            <Icon name="tasks" size={30} />
          </span>
          <h3>You have been assigned this task</h3>
          <p>
            Review the requirements before accepting. Once accepted, activity
            and time spent will become part of your contribution record.
          </p>
          <div className="brief-box">
            <b>Task brief</b>
            <p>{task.description}</p>
            <div>
              <span>
                Assigned by{" "}
                <strong>{task.createdBy?.name ?? "your group leader"}</strong>
              </span>
              <span>
                Priority <strong>{task.priority}</strong>
              </span>
            </div>
          </div>
          {error && <p className="form-error">{error}</p>}
          <div className="accept-actions">
            <Button variant="secondary" onClick={close}>
              Decline with reason
            </Button>
            <Button onClick={acceptTask}>
              <Icon name="check" /> Accept task
            </Button>
          </div>
        </div>
      ) : (
        <div className="task-workspace">
          {/* ── Revision banner (only when in revision) ──────────── */}
          {isRevision && (
            <div
              className="info-callout"
              style={{
                background: "#fff9e6",
                borderColor: "#f0e2b6",
                color: "#5f5024",
                marginBottom: 12,
              }}
            >
              <Icon name="alert" />
              <div style={{ flex: 1 }}>
                <b style={{ display: "block", marginBottom: 4 }}>
                  Revision requested
                </b>
                <p style={{ margin: 0 }}>
                  {revisionNote ||
                    "The lecturer asked for changes to this submission."}
                </p>
                <p
                  style={{
                    margin: "6px 0 0",
                    fontSize: 12,
                    color: "#8a6f2c",
                  }}
                >
                  Edit your work below, then click{" "}
                  <strong>Submit for review</strong> to send it back to your
                  group leader.
                </p>
              </div>
            </div>
          )}

          <div className="modal-tabs">
            {["Work area", "Comments", "History"].map((item) => (
              <button
                key={item}
                className={tab === item ? "active" : ""}
                onClick={() => setTab(item)}
              >
                {item}
              </button>
            ))}
          </div>

          {tab === "Work area" && (
            <div className="work-area">
              <div className="task-brief-inline">
                <Badge tone={statusTone(status)}>{toUiStatus(status)}</Badge>
                <p>{task.description}</p>
              </div>

              {canEditContent ? (
                <>
                  <label className="field-label">
                    {isRevision
                      ? "Revise your work for the requested changes"
                      : "Write your work directly in this task"}
                  </label>
                  <div className="editor-shell">
                    <div className="editor-toolbar">
                      <button
                        onMouseDown={(e) => {
                          e.preventDefault();
                          document.execCommand("bold");
                        }}
                      >
                        <b>B</b>
                      </button>
                      <button
                        onMouseDown={(e) => {
                          e.preventDefault();
                          document.execCommand("italic");
                        }}
                      >
                        <i>I</i>
                      </button>
                      <button
                        onMouseDown={(e) => {
                          e.preventDefault();
                          document.execCommand("underline");
                        }}
                      >
                        <u>U</u>
                      </button>
                      <span />
                      <button
                        onMouseDown={(e) => {
                          e.preventDefault();
                          document.execCommand("insertUnorderedList");
                        }}
                      >
                        • List
                      </button>
                      <button
                        onMouseDown={(e) => {
                          e.preventDefault();
                          document.execCommand("insertOrderedList");
                        }}
                      >
                        1. List
                      </button>
                    </div>
                    <div
                      ref={editorRef}
                      className="rich-editor"
                      contentEditable
                      suppressContentEditableWarning
                      dangerouslySetInnerHTML={{ __html: draft }}
                      data-placeholder="Start writing your response, notes, analysis, or final work here..."
                    />
                  </div>
                  <p className="editor-note">
                    <Icon name="shield" size={14} />{" "}
                    {isRevision
                      ? "Changes are tracked. Submit again when done."
                      : "Drafts are private to you until you submit. Autosaved locally."}
                  </p>
                  {error && <p className="form-error">{error}</p>}
                  <div className="task-actions">
                    <Button
                      variant="secondary"
                      onClick={saveDraft}
                      disabled={saving}
                    >
                      {saving ? "Saving..." : "Save draft"}
                    </Button>
                    <Button onClick={submit} disabled={submitting}>
                      <Icon name="send" />
                      {submitting
                        ? "Submitting..."
                        : isRevision
                          ? "Submit revision"
                          : "Submit for review"}
                    </Button>
                  </div>
                </>
              ) : (
                <>
                  <div className="info-callout">
                    <Icon name="shield" />
                    <p>
                      {status === "in-review"
                        ? "Your work is under review by the group leader."
                        : "This task has been completed and is locked."}
                    </p>
                  </div>
                  <div
                    className="rich-editor"
                    style={{ background: "#f9fafb", marginTop: 12 }}
                    dangerouslySetInnerHTML={{ __html: draft }}
                  />
                </>
              )}
            </div>
          )}

          {tab === "Comments" && (
            <div className="comments-panel">
              {comments.map((item) => {
                const mine =
                  String(item.user?._id ?? item.user) === String(user?._id);
                const author = mine
                  ? "You"
                  : (item.user?.name ?? "Team member");
                return (
                  <div className="comment" key={item._id}>
                    <Avatar
                      initials={initialsOf(item.user?.name ?? user?.name)}
                      color={mine ? undefined : "indigo"}
                    />
                    <div>
                      <b>{author}</b>
                      <p>{item.text ?? item.body ?? item.content}</p>
                      <time>{formatStamp(item.createdAt)}</time>
                    </div>
                  </div>
                );
              })}
              {!comments.length && (
                <div className="empty-state">
                  <Icon name="message" size={30} />
                  <h3>No comments yet</h3>
                  <p>Ask a question or share an update with your group.</p>
                </div>
              )}
              <div className="comment-box">
                <textarea
                  value={comment}
                  onChange={(event) => setComment(event.target.value)}
                  placeholder="Ask a question or share an update..."
                />
                <Button onClick={postComment} disabled={!comment.trim()}>
                  <Icon name="send" /> Comment
                </Button>
              </div>
            </div>
          )}

          {tab === "History" && (
            <div className="history-list">
              {history.map((item, index) => (
                <div key={`${item[0]}-${index}`}>
                  <i
                    className={index === history.length - 1 ? "current" : ""}
                  />
                  <span>
                    <b>{item[0]}</b>
                    <small>{item[1]}</small>
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </Modal>
  );
}
