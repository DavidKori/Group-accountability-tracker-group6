import { useEffect, useMemo, useState } from "react";
import {
  LAvatar,
  LBadge,
  LButton,
  LIcon,
  LProgress,
  PageTitle,
} from "../components/LeaderUI.jsx";
import api from "../api/axios.js";
import { useUser } from "../context/userContext.jsx";

const DONE = ["done", "complete", "completed"];
const isDone = (s) => DONE.includes(String(s?.status ?? "").toLowerCase());

const formatStamp = (value) => {
  if (!value) return "—";
  const d = new Date(value);
  return Number.isNaN(d.getTime())
    ? "—"
    : d.toLocaleString("en-US", {
        month: "short",
        day: "numeric",
        year: "numeric",
        hour: "numeric",
        minute: "2-digit",
      });
};

const initialsOf = (name) =>
  name
    ? name
        .split(" ")
        .map((p) => p[0])
        .join("")
        .slice(0, 2)
        .toUpperCase()
    : "?";

const stripHtml = (html) =>
  String(html ?? "")
    .replace(/<[^>]*>/g, " ")
    .replace(/\s+/g, " ")
    .trim();

const statusTone = (status) => {
  if (status === "graded") return "green";
  if (status === "redo-requested") return "amber";
  if (status === "submitted") return "blue";
  return "slate";
};

const statusLabel = (status) => {
  if (status === "graded") return "Graded";
  if (status === "redo-requested") return "Redo requested";
  if (status === "submitted") return "Submitted";
  return status;
};

// Statuses that need the member's attention before we can compile
const BLOCKING_STATUSES = {
  revision: "Revision needed",
  "in-review": "Awaiting your review",
  "in-progress": "In progress",
  todo: "Not started",
};

export default function FinalSubmissionPage({
  groupId,
  group,
  notify,
  onRefresh,
}) {
  const { user } = useUser();

  const [submission, setSubmission] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  // Compile form state
  const [showCompile, setShowCompile] = useState(false);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [selectedIds, setSelectedIds] = useState([]);
  const [order, setOrder] = useState([]);
  const [itemComments, setItemComments] = useState({});

  // ── Subtask breakdown ──────────────────────────────────────────
  const allSubtasks = useMemo(
    () => (Array.isArray(group?.subtasks) ? group.subtasks : []),
    [group?.subtasks],
  );

  const doneSubtasks = useMemo(() => allSubtasks.filter(isDone), [allSubtasks]);

  // What's still blocking a resubmission (only relevant when redo requested)
  const blockingSubtasks = useMemo(() => {
    return allSubtasks.filter((s) => !isDone(s));
  }, [allSubtasks]);

  // Subtasks that were in the previous submission — used to tell the
  // leader exactly which ones the lecturer asked to redo.
  const wasCompiledInLastSubmission = useMemo(() => {
    if (!submission?.compiledItems) return new Set();
    return new Set(
      submission.compiledItems.map((item) => String(item.subtaskId)),
    );
  }, [submission]);

  // Are all previously-compiled subtasks back to "done"?
  const resubmissionReady = useMemo(() => {
    if (!submission?.redoRequested) return false;
    if (wasCompiledInLastSubmission.size === 0) return false;
    // All subtasks that were in the last submission must be done now
    return [...wasCompiledInLastSubmission].every((id) => {
      const s = allSubtasks.find((x) => String(x._id) === id);
      return s && isDone(s);
    });
  }, [submission, wasCompiledInLastSubmission, allSubtasks]);

  // ── Load existing submission ────────────────────────────────────
  const loadSubmission = async () => {
    if (!groupId) {
      setSubmission(null);
      setLoading(false);
      return;
    }
    setLoading(true);
    setError("");
    try {
      const response = await api.get(`/final-submissions?group=${groupId}`);
      const list = Array.isArray(response.data)
        ? response.data
        : (response.data?.submissions ?? []);
      setSubmission(
        list.sort(
          (a, b) => new Date(b.submittedAt) - new Date(a.submittedAt),
        )[0] ?? null,
      );
    } catch (err) {
      setError(
        err.response?.data?.message ||
          err.message ||
          "Failed to load submission",
      );
      setSubmission(null);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadSubmission();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [groupId]);

  // ── Compile form ────────────────────────────────────────────────
  const openCompile = () => {
    setTitle(
      submission?.title ?? `${group?.name ?? "Group"} — Final submission`,
    );
    setDescription(submission?.description ?? "");
    const allIds = doneSubtasks.map((s) => String(s._id));
    setSelectedIds(allIds);
    setOrder(allIds);
    setItemComments({});
    setError("");
    setShowCompile(true);
  };

  const toggleItem = (id) => {
    const sid = String(id);
    setSelectedIds((prev) =>
      prev.includes(sid) ? prev.filter((x) => x !== sid) : [...prev, sid],
    );
    setOrder((prev) => (prev.includes(sid) ? prev : [...prev, sid]));
  };

  const moveItem = (id, direction) => {
    setOrder((prev) => {
      const idx = prev.indexOf(id);
      if (idx === -1) return prev;
      const next = [...prev];
      const target = direction === "up" ? idx - 1 : idx + 1;
      if (target < 0 || target >= next.length) return prev;
      [next[idx], next[target]] = [next[target], next[idx]];
      return next;
    });
  };

  const setComment = (id, value) =>
    setItemComments((prev) => ({ ...prev, [id]: value }));

  const submitFinal = async () => {
    if (!groupId) return;
    const chosen = order.filter((id) => selectedIds.includes(id));
    if (chosen.length === 0) {
      setError("Select at least one completed subtask to compile.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      const payload = {
        groupId,
        title: title.trim(),
        description: description.trim(),
        compiledOrder: "custom",
        compiledItems: chosen.map((subtaskId, index) => ({
          subtaskId,
          order: index,
          comments: itemComments[subtaskId] ?? "",
        })),
      };
      await api.post("/final-submissions", payload);
      await loadSubmission();
      await onRefresh?.();
      setShowCompile(false);
      notify?.(
        submission?.redoRequested
          ? "Revision submitted to the lecturer"
          : "Final submission sent to the lecturer",
      );
    } catch (err) {
      setError(
        err.response?.data?.message || err.message || "Failed to submit",
      );
    } finally {
      setBusy(false);
    }
  };

  // ── Gate for submitting ─────────────────────────────────────────
  const isRedoRequested = submission?.redoRequested === true;
  const hasSubmission = Boolean(submission);

  // First submission: allowed if there's no submission yet and something
  // is done.
  const canSubmitFirst = !hasSubmission && doneSubtasks.length > 0;

  // Resubmission: allowed only after redo AND all previously compiled
  // subtasks are back to "done".
  const canResubmit = isRedoRequested && resubmissionReady;

  const canOpenCompile = canSubmitFirst || canResubmit;

  const completionPercent = allSubtasks.length
    ? Math.round((doneSubtasks.length / allSubtasks.length) * 100)
    : 0;

  return (
    <>
      <PageTitle
        eyebrow="FINAL DELIVERABLE"
        title="Final submission"
        description="Compile the group's completed work into one document for the lecturer to grade."
      >
        {canOpenCompile && (
          <LButton onClick={openCompile} disabled={busy || loading}>
            <LIcon name="send" />{" "}
            {isRedoRequested ? "Resubmit" : "Compile & submit"}
          </LButton>
        )}
      </PageTitle>

      {error && <p className="form-error">{error}</p>}

      {/* ── Submission status card ──────────────────────────────── */}
      {loading ? (
        <p className="l-empty-copy">Loading…</p>
      ) : submission ? (
        <section className="l-card" style={{ marginBottom: 16 }}>
          <div className="l-card-head">
            <div>
              <h2>Current submission</h2>
              <p>
                {statusLabel(submission.status)} ·{" "}
                {formatStamp(submission.submittedAt)}
                {submission.resubmittedAt && (
                  <>
                    {" · "}
                    <span style={{ color: "#94600e" }}>
                      Resubmitted {formatStamp(submission.resubmittedAt)}
                    </span>
                  </>
                )}
              </p>
            </div>
            <LBadge tone={statusTone(submission.status)}>
              {statusLabel(submission.status).toUpperCase()}
            </LBadge>
          </div>

          <div style={{ padding: 16 }}>
            <h3 style={{ margin: "0 0 6px", fontSize: 15 }}>
              {submission.title}
            </h3>
            {submission.description && (
              <p
                style={{
                  color: "#6d7886",
                  fontSize: 13,
                  marginBottom: 12,
                }}
              >
                {submission.description}
              </p>
            )}

            <div
              style={{
                display: "grid",
                gridTemplateColumns: "repeat(3, 1fr)",
                gap: 10,
                marginBottom: 14,
              }}
            >
              <div
                style={{
                  padding: 10,
                  background: "#fafbfd",
                  borderRadius: 8,
                }}
              >
                <small style={{ color: "#6d7886", fontSize: 11 }}>
                  COMPILED ITEMS
                </small>
                <b style={{ display: "block", fontSize: 18, marginTop: 2 }}>
                  {submission.compiledItems?.length ?? 0}
                </b>
              </div>
              <div
                style={{
                  padding: 10,
                  background: "#fafbfd",
                  borderRadius: 8,
                }}
              >
                <small style={{ color: "#6d7886", fontSize: 11 }}>MARKS</small>
                <b style={{ display: "block", fontSize: 18, marginTop: 2 }}>
                  {submission.marks ?? "—"}
                  {submission.marks != null ? " / 100" : ""}
                </b>
              </div>
              <div
                style={{
                  padding: 10,
                  background: "#fafbfd",
                  borderRadius: 8,
                }}
              >
                <small style={{ color: "#6d7886", fontSize: 11 }}>GRADE</small>
                <b style={{ display: "block", fontSize: 18, marginTop: 2 }}>
                  {submission.grade || "—"}
                </b>
              </div>
            </div>

            {submission.lecturerFeedback && (
              <div
                className="l-info"
                style={{ marginTop: 8, marginBottom: 10 }}
              >
                <LIcon name="message" size={14} />
                <span>
                  <b>Lecturer feedback:</b> {submission.lecturerFeedback}
                </span>
              </div>
            )}

            {/* ── Redo feedback prominently shown ─────────────── */}
            {isRedoRequested && submission.redoFeedback && (
              <div
                className="l-info"
                style={{
                  background: "#fff9e6",
                  borderColor: "#f0e2b6",
                  color: "#5f5024",
                  marginBottom: 10,
                  padding: "12px 14px",
                }}
              >
                <LIcon name="alert" size={16} />
                <span>
                  <b style={{ display: "block", marginBottom: 4 }}>
                    Redo requested by lecturer
                  </b>
                  {submission.redoFeedback}
                </span>
              </div>
            )}

            {/* ── Redo progress tracker ───────────────────────── */}
            {isRedoRequested && (
              <div
                style={{
                  padding: 12,
                  background: resubmissionReady ? "#eaf8f1" : "#fff5f6",
                  border: `1px solid ${
                    resubmissionReady ? "#b3e2c8" : "#f0c9d1"
                  }`,
                  borderRadius: 8,
                  marginBottom: 12,
                }}
              >
                <b
                  style={{
                    display: "block",
                    fontSize: 13,
                    marginBottom: 6,
                    color: resubmissionReady ? "#17855d" : "#ac3c4e",
                  }}
                >
                  {resubmissionReady
                    ? "Ready to resubmit"
                    : "Waiting for revisions"}
                </b>
                <p
                  style={{
                    margin: 0,
                    fontSize: 12,
                    color: resubmissionReady ? "#0d6748" : "#8a3a4c",
                  }}
                >
                  {resubmissionReady
                    ? `All ${wasCompiledInLastSubmission.size} previously compiled subtask${
                        wasCompiledInLastSubmission.size === 1 ? "" : "s"
                      } ${wasCompiledInLastSubmission.size === 1 ? "is" : "are"} back in "done" state. You can compile and resubmit now.`
                    : `${blockingSubtasks.length} subtask${
                        blockingSubtasks.length === 1 ? "" : "s"
                      } still need work before resubmission is possible.`}
                </p>
              </div>
            )}

            <h4
              style={{
                marginTop: 18,
                marginBottom: 8,
                fontSize: 13,
                color: "#6d7886",
                textTransform: "uppercase",
              }}
            >
              Compiled items ({submission.compiledItems?.length ?? 0})
            </h4>
            {submission.compiledItems?.map((item, idx) => {
              const wasReverted = wasCompiledInLastSubmission.has(
                String(item.subtaskId),
              );
              return (
                <div
                  key={`${item.subtaskId}-${idx}`}
                  style={{
                    padding: 10,
                    border: "1px solid #e0e8f2",
                    borderRadius: 8,
                    marginBottom: 6,
                    background:
                      wasReverted && !resubmissionReady ? "#fafbfd" : "#fff",
                  }}
                >
                  <b style={{ display: "block", fontSize: 13 }}>
                    {idx + 1}. {item.title}
                  </b>
                  <small style={{ color: "#6d7886" }}>
                    {item.assigneeName || "Unassigned"} ·{" "}
                    {stripHtml(item.content).length} chars
                    {item.comments ? ` · Note: ${item.comments}` : ""}
                  </small>
                </div>
              );
            })}
          </div>
        </section>
      ) : (
        <p className="l-empty-copy">No submission yet for this group.</p>
      )}

      {/* ── Blocking subtasks (only when redo active) ───────────── */}
      {isRedoRequested && blockingSubtasks.length > 0 && (
        <section className="l-card" style={{ marginBottom: 16 }}>
          <div className="l-card-head">
            <div>
              <h2>Subtasks needing work</h2>
              <p>
                These must be approved back to "done" before you can resubmit.
              </p>
            </div>
            <LBadge tone="rose">{blockingSubtasks.length} BLOCKING</LBadge>
          </div>
          <div style={{ padding: 16 }}>
            {blockingSubtasks.map((s) => {
              const assignee =
                typeof s.assignee === "object"
                  ? s.assignee?.name
                  : group?.groupMembers?.find(
                      (m) => String(m._id) === String(s.assignee),
                    )?.name;
              const label =
                BLOCKING_STATUSES[s.status] ?? s.status ?? "Pending";
              const tone =
                s.status === "revision"
                  ? "rose"
                  : s.status === "in-review"
                    ? "amber"
                    : "slate";
              return (
                <div
                  key={s._id}
                  className="l-mini-task"
                  style={{ alignItems: "flex-start", gap: 10 }}
                >
                  <LAvatar initials={initialsOf(assignee)} />
                  <span style={{ flex: 1, minWidth: 0 }}>
                    <b>{s.title}</b>
                    <small>
                      {assignee || "Unassigned"}
                      {s.revisionNote
                        ? ` · ${s.revisionNote.slice(0, 80)}${s.revisionNote.length > 80 ? "…" : ""}`
                        : ""}
                    </small>
                  </span>
                  <LBadge tone={tone}>{label.toUpperCase()}</LBadge>
                </div>
              );
            })}
            <div style={{ marginTop: 12 }}>
              <LButton
                kind="secondary"
                onClick={() => window.location.assign("/leader/reviews")}
              >
                <LIcon name="eye" /> Review submissions
              </LButton>
            </div>
          </div>
        </section>
      )}

      {/* ── Readiness / completion card ─────────────────────────── */}
      <section className="l-card" style={{ marginBottom: 16 }}>
        <div className="l-card-head">
          <div>
            <h2>Compilation readiness</h2>
            <p>
              {doneSubtasks.length} of {allSubtasks.length} subtasks complete
            </p>
          </div>
          <LBadge
            tone={
              completionPercent === 100
                ? "green"
                : completionPercent >= 50
                  ? "amber"
                  : "slate"
            }
          >
            {completionPercent}%
          </LBadge>
        </div>
        <div style={{ padding: 16 }}>
          <LProgress value={completionPercent} />

          {doneSubtasks.length === 0 && (
            <p
              className="l-empty-copy"
              style={{ marginTop: 10, marginBottom: 0 }}
            >
              Nothing is ready to compile yet. Approve subtask reviews in the
              Review Queue.
            </p>
          )}

          {doneSubtasks.length > 0 && (
            <div style={{ marginTop: 12 }}>
              {doneSubtasks.map((s) => {
                const assignee =
                  typeof s.assignee === "object"
                    ? s.assignee?.name
                    : group?.groupMembers?.find(
                        (m) => String(m._id) === String(s.assignee),
                      )?.name;
                const inPrevious = wasCompiledInLastSubmission.has(
                  String(s._id),
                );
                return (
                  <div
                    key={s._id}
                    className="l-mini-task"
                    style={{ alignItems: "flex-start", gap: 10 }}
                  >
                    <LAvatar initials={initialsOf(assignee)} />
                    <span style={{ flex: 1, minWidth: 0 }}>
                      <b>{s.title}</b>
                      <small>
                        {assignee || "Unassigned"} · Done{" "}
                        {formatStamp(s.completedAt ?? s.updatedAt)}
                      </small>
                    </span>
                    {inPrevious && isRedoRequested && (
                      <LBadge tone="amber">REVISED</LBadge>
                    )}
                    <LBadge tone="green">DONE</LBadge>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </section>

      {/* ── Compile modal ───────────────────────────────────────── */}
      {showCompile && (
        <CompileModal
          title={title}
          setTitle={setTitle}
          description={description}
          setDescription={setDescription}
          items={doneSubtasks}
          selectedIds={selectedIds}
          order={order}
          itemComments={itemComments}
          onToggle={toggleItem}
          onMove={moveItem}
          onComment={setComment}
          onClose={() => (busy ? null : setShowCompile(false))}
          onSubmit={submitFinal}
          busy={busy}
          isResubmission={isRedoRequested}
        />
      )}
    </>
  );
}

function CompileModal({
  title,
  setTitle,
  description,
  setDescription,
  items,
  selectedIds,
  order,
  itemComments,
  onToggle,
  onMove,
  onComment,
  onClose,
  onSubmit,
  busy,
  isResubmission,
}) {
  const selectedItems = order
    .filter((id) => selectedIds.includes(id))
    .map((id) => items.find((s) => String(s._id) === id))
    .filter(Boolean);

  return (
    <div className="l-modal-backdrop" onMouseDown={onClose}>
      <section
        className="l-modal wide"
        onMouseDown={(e) => e.stopPropagation()}
        style={{
          maxHeight: "90vh",
          display: "flex",
          flexDirection: "column",
        }}
      >
        <header>
          <div>
            <h2>
              {isResubmission
                ? "Resubmit after revision"
                : "Compile final submission"}
            </h2>
            <p>
              {isResubmission
                ? "Select the revised subtasks and arrange them in the order the lecturer should read them."
                : "Choose the completed subtasks and arrange them in the order the lecturer should read them."}
            </p>
          </div>
          <button onClick={onClose}>
            <LIcon name="close" />
          </button>
        </header>

        <div className="l-modal-body" style={{ overflowY: "auto", flex: 1 }}>
          <label className="l-field">
            <span>Submission title</span>
            <input
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. Sustainable Campus — Final Report"
            />
          </label>

          <label className="l-field">
            <span>Introduction for the lecturer</span>
            <textarea
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Give the lecturer context about the submission: what was delivered, any known limitations, etc."
            />
          </label>

          <h3 className="l-section-label" style={{ marginTop: 16 }}>
            {selectedItems.length} of {items.length} subtasks selected
          </h3>

          {items.length === 0 && (
            <p className="l-empty-copy">No completed subtasks yet.</p>
          )}

          <div>
            {order
              .map((id) => items.find((s) => String(s._id) === id))
              .filter(Boolean)
              .map((item, index) => {
                const id = String(item._id);
                const checked = selectedIds.includes(id);
                const assignee =
                  typeof item.assignee === "object"
                    ? item.assignee?.name
                    : null;
                const hasRevisionNote = Boolean(item.revisionNote);
                return (
                  <div
                    key={id}
                    style={{
                      display: "flex",
                      gap: 8,
                      alignItems: "flex-start",
                      padding: 10,
                      border: "1px solid #e0e8f2",
                      borderRadius: 8,
                      marginBottom: 8,
                      background: checked ? "#f6f9fd" : "#fff",
                    }}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => onToggle(id)}
                      style={{ marginTop: 4 }}
                    />
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <b style={{ display: "block", fontSize: 13 }}>
                        {item.title}
                      </b>
                      <small style={{ color: "#6d7886" }}>
                        {assignee || "Unassigned"} ·{" "}
                        {stripHtml(item.content).length} chars
                      </small>
                      {hasRevisionNote && (
                        <div
                          style={{
                            marginTop: 6,
                            padding: 6,
                            background: "#fff9e6",
                            border: "1px solid #f0e2b6",
                            borderRadius: 4,
                            fontSize: 11,
                            color: "#5f5024",
                          }}
                        >
                          <b>Revision note:</b> {item.revisionNote}
                        </div>
                      )}
                      <textarea
                        value={itemComments[id] ?? ""}
                        onChange={(e) => onComment(id, e.target.value)}
                        placeholder="Optional note about this item (visible to the lecturer)"
                        style={{
                          width: "100%",
                          marginTop: 6,
                          minHeight: 48,
                          padding: 8,
                          border: "1px solid #d9e0e7",
                          borderRadius: 6,
                          fontSize: 12,
                          fontFamily: "inherit",
                          resize: "vertical",
                        }}
                        disabled={!checked}
                      />
                    </div>
                    <div
                      style={{
                        display: "flex",
                        flexDirection: "column",
                        gap: 4,
                      }}
                    >
                      <button
                        type="button"
                        onClick={() => onMove(id, "up")}
                        disabled={index === 0}
                        style={btnStyle}
                        title="Move up"
                      >
                        ▲
                      </button>
                      <button
                        type="button"
                        onClick={() => onMove(id, "down")}
                        disabled={index === order.length - 1}
                        style={btnStyle}
                        title="Move down"
                      >
                        ▼
                      </button>
                    </div>
                  </div>
                );
              })}
          </div>
        </div>

        <footer>
          <LButton kind="secondary" onClick={onClose} disabled={busy}>
            Cancel
          </LButton>
          <LButton
            onClick={onSubmit}
            disabled={busy || selectedItems.length === 0 || !title.trim()}
          >
            <LIcon name="send" />
            {busy
              ? "Submitting…"
              : isResubmission
                ? "Resubmit to lecturer"
                : "Submit to lecturer"}
          </LButton>
        </footer>
      </section>
    </div>
  );
}

const btnStyle = {
  width: 28,
  height: 24,
  border: "1px solid #d9e0e7",
  borderRadius: 4,
  background: "#fff",
  cursor: "pointer",
  fontSize: 11,
  padding: 0,
};
