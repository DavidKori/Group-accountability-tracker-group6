import { useState } from "react";
import { LBadge, LButton, LIcon, Modal } from "../components/LeaderUI.jsx";
import api from "../api/axios.js";

const formatDate = (value) => {
  if (!value) return "—";
  const d = new Date(value);
  return Number.isNaN(d.getTime())
    ? "—"
    : d.toLocaleDateString("en-GB", {
        day: "numeric",
        month: "short",
        year: "numeric",
      });
};

const formatStamp = (value) => {
  if (!value) return "—";
  const d = new Date(value);
  return Number.isNaN(d.getTime())
    ? "—"
    : d.toLocaleString("en-US", {
        month: "short",
        day: "numeric",
        hour: "numeric",
        minute: "2-digit",
      });
};

const stripHtml = (html) =>
  String(html ?? "")
    .replace(/<[^>]*>/g, " ")
    .replace(/\s+/g, " ")
    .trim();

const STATUS_LABEL = {
  todo: "To do",
  "in-progress": "In progress",
  "in-review": "In review",
  done: "Complete",
};

const STATUS_TONE = {
  todo: "slate",
  "in-progress": "violet",
  "in-review": "amber",
  done: "green",
};

const errorText = (err, fallback) =>
  err?.response?.data?.message ?? err?.message ?? fallback;

export default function ReviewModal({ review, close, notify, onRefresh }) {
  const [feedback, setFeedback] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  if (!review) return null;

  const assignee = review.assignee;
  const assigneeName =
    typeof assignee === "object"
      ? (assignee.name ?? "Unassigned")
      : (review.member ?? "Unassigned");

  const status = review.status;
  const content = stripHtml(review.content);
  const description = stripHtml(review.description);
  const isPending = status === "in-review";

  const callUpdate = async (payload, successMsg) => {
    setBusy(true);
    setError("");
    try {
      await api.put(`/subtasks/${review._id}`, payload);
      notify?.(successMsg);
      if (onRefresh) await onRefresh();
      close();
    } catch (err) {
      setError(errorText(err, "Update failed"));
    } finally {
      setBusy(false);
    }
  };

  const approve = () =>
    callUpdate({ status: "done" }, `Approved "${review.title}"`);

  const requestChanges = () => {
    if (!feedback.trim()) {
      setError("Add feedback before requesting changes.");
      return;
    }
    return callUpdate(
      { status: "in-progress", comment: feedback.trim() },
      `Sent "${review.title}" back for revision`,
    );
  };

  return (
    <Modal
      wide
      title={review.title ?? "Review submission"}
      subtitle={`${assigneeName} · ${
        STATUS_LABEL[status] ?? status
      } · Due ${formatDate(review.dueDate)}`}
      close={close}
      footer={
        isPending ? (
          <>
            <LButton kind="secondary" onClick={close} disabled={busy}>
              Close
            </LButton>
            <LButton kind="secondary" onClick={requestChanges} disabled={busy}>
              <LIcon name="edit" /> Request changes
            </LButton>
            <LButton onClick={approve} disabled={busy}>
              <LIcon name="check" /> {busy ? "Working…" : "Approve & complete"}
            </LButton>
          </>
        ) : (
          <LButton kind="secondary" onClick={close}>
            Close
          </LButton>
        )
      }
    >
      {error && <p className="form-error">{error}</p>}

      <div className="l-detail-hero">
        <div>
          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: 8,
              marginBottom: 6,
            }}
          >
            <LBadge tone={STATUS_TONE[status] ?? "slate"}>
              {STATUS_LABEL[status] ?? status}
            </LBadge>
            <LBadge tone="slate">
              {(review.priority ?? "medium").toUpperCase()} PRIORITY
            </LBadge>
          </div>
          <h3 style={{ margin: "0 0 6px" }}>
            {description || "No description provided."}
          </h3>
          <p style={{ margin: 0 }}>
            Submitted by <strong>{assigneeName}</strong> ·{" "}
            {formatStamp(review.updatedAt ?? review.createdAt)}
          </p>
        </div>
        <span>
          <b>
            {status === "done"
              ? "100%"
              : status === "in-review"
                ? "75%"
                : status === "in-progress"
                  ? "40%"
                  : "0%"}
          </b>
          <small>progress</small>
        </span>
      </div>

      <div className="l-detail-stats">
        <div>
          <LIcon name="calendar" />
          <span>
            <small>Due</small>
            <b>{formatDate(review.dueDate)}</b>
          </span>
        </div>
        <div>
          <LIcon name="clock" />
          <span>
            <small>Last update</small>
            <b>{formatStamp(review.updatedAt ?? review.createdAt)}</b>
          </span>
        </div>
        <div>
          <LIcon name="check" />
          <span>
            <small>Completed</small>
            <b>{review.completedAt ? formatDate(review.completedAt) : "—"}</b>
          </span>
        </div>
      </div>

      <h3 className="l-section-label">Submitted work</h3>
      <div
        className="l-card"
        style={{
          padding: 16,
          background: "#fafbfd",
          lineHeight: 1.6,
          fontSize: 14,
          maxHeight: 260,
          overflowY: "auto",
          whiteSpace: "pre-wrap",
        }}
      >
        {content || (
          <span style={{ color: "#8793a0" }}>
            The member has not written any content yet.
          </span>
        )}
      </div>

      {review.comment && (
        <>
          <h3 className="l-section-label">Member notes</h3>
          <div
            className="l-card"
            style={{
              padding: 12,
              background: "#fff9e6",
              fontSize: 13,
              whiteSpace: "pre-wrap",
            }}
          >
            {review.comment}
          </div>
        </>
      )}

      {isPending && (
        <>
          <h3 className="l-section-label">
            Feedback to member (required for revision)
          </h3>
          <textarea
            value={feedback}
            onChange={(e) => setFeedback(e.target.value)}
            placeholder="What needs to change? Be specific so the member can act on it."
            style={{
              width: "100%",
              minHeight: 100,
              padding: 12,
              border: "1px solid #d9e0e7",
              borderRadius: 8,
              fontSize: 14,
              fontFamily: "inherit",
              resize: "vertical",
            }}
          />

          <div className="l-info" style={{ marginTop: 12 }}>
            <LIcon name="shield" size={14} /> Approving marks the subtask
            complete and locks it for the member. Requesting changes sends it
            back to their work area with your feedback.
          </div>
        </>
      )}
    </Modal>
  );
}
