import { useMemo, useState } from "react";
import {
  LAvatar,
  LBadge,
  LButton,
  LIcon,
  PageTitle,
} from "../components/LeaderUI.jsx";
import api from "../api/axios.js";

const initialsOf = (name) =>
  name
    ? name
        .split(" ")
        .map((part) => part[0])
        .join("")
        .slice(0, 2)
        .toUpperCase()
    : "?";

const timeAgo = (value) => {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return String(value);
  const minutes = Math.max(
    0,
    Math.round((Date.now() - date.getTime()) / 60000),
  );
  if (minutes < 1) return "Just now";
  if (minutes < 60) return `${minutes} minute${minutes === 1 ? "" : "s"} ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours} hour${hours === 1 ? "" : "s"} ago`;
  const days = Math.round(hours / 24);
  if (days === 1) return "Yesterday";
  if (days < 7) return `${days} days ago`;
  return date.toLocaleDateString();
};

const reviewStatusOf = (subtask) =>
  subtask.status === "done"
    ? "Accepted"
    : subtask.status === "todo" || subtask.status === "in-progress"
      ? "In progress"
      : "Pending";

const normalizeSubtask = (subtask) => {
  const member = subtask.assignee?.name ?? subtask.assigneeName ?? "Unassigned";
  return {
    ...subtask,
    id: subtask._id,
    title: subtask.title ?? "Untitled task",
    member,
    initials: initialsOf(member),
    submitted: timeAgo(subtask.updatedAt ?? subtask.createdAt),
    note:
      subtask.description ??
      (subtask.content
        ? String(subtask.content)
            .replace(/<[^>]*>/g, "")
            .slice(0, 240)
        : "No submission note."),
    status: reviewStatusOf(subtask),
    priority: subtask.priority ?? "medium",
    dueDate: subtask.dueDate,
    completedAt: subtask.completedAt,
    rawStatus: subtask.status,
  };
};

const errorText = (err, fallback) =>
  err?.response?.data?.message ?? err?.message ?? fallback;

export default function ReviewsPage({
  groupId,
  reviews: rawReviews,
  openModal,
  onRefresh,
  notify,
}) {
  const [filter, setFilter] = useState("Pending");
  const [busyId, setBusyId] = useState(null);
  const [error, setError] = useState("");
  const [refreshing, setRefreshing] = useState(false);

  const reviews = useMemo(
    () =>
      (Array.isArray(rawReviews) ? rawReviews : [])
        .map(normalizeSubtask)
        .sort(
          (a, b) => new Date(b.updatedAt ?? 0) - new Date(a.updatedAt ?? 0),
        ),
    [rawReviews],
  );

  const counts = useMemo(() => {
    const pending = reviews.filter((r) => r.status === "Pending").length;
    const accepted = reviews.filter((r) => r.status === "Accepted").length;
    const inProgress = reviews.filter((r) => r.status === "In progress").length;
    return { pending, accepted, inProgress };
  }, [reviews]);

  const shown = useMemo(
    () =>
      filter === "All"
        ? reviews
        : reviews.filter((review) => review.status === filter),
    [reviews, filter],
  );

  const refreshQueue = async () => {
    if (!onRefresh) return;
    setRefreshing(true);
    setError("");
    try {
      await onRefresh();
    } catch (err) {
      setError(errorText(err, "Failed to refresh the review queue"));
    } finally {
      setRefreshing(false);
    }
  };

  const approve = async (subtask) => {
    if (busyId) return;
    setBusyId(subtask.id);
    setError("");
    try {
      await api.put(`/subtasks/${subtask.id}`, { status: "done" });
      notify?.(`Approved "${subtask.title}"`);
      await refreshQueue();
    } catch (err) {
      setError(errorText(err, "Failed to approve"));
    } finally {
      setBusyId(null);
    }
  };

  const requestChanges = async (subtask) => {
    if (busyId) return;
    setBusyId(subtask.id);
    setError("");
    try {
      await api.put(`/subtasks/${subtask.id}`, {
        status: "in-progress",
      });
      notify?.(`Sent "${subtask.title}" back for revision`);
      await refreshQueue();
    } catch (err) {
      setError(errorText(err, "Failed to request changes"));
    } finally {
      setBusyId(null);
    }
  };

  return (
    <>
      <PageTitle
        eyebrow="QUALITY CONTROL"
        title="Review queue"
        description="Inspect submitted work, give useful feedback, and approve before lecturer submission."
      >
        <LButton
          kind="secondary"
          onClick={refreshQueue}
          disabled={refreshing || !onRefresh}
        >
          <LIcon name="history" />{" "}
          {refreshing ? "Refreshing…" : "Refresh queue"}
        </LButton>
      </PageTitle>

      {error && <p className="form-error">{error}</p>}

      <div className="l-review-stats">
        {[
          ["Pending", counts.pending, "amber", "eye"],
          ["Accepted", counts.accepted, "green", "check"],
          ["In progress", counts.inProgress, "violet", "edit"],
        ].map(([label, value, tone, icon]) => (
          <button
            key={label}
            className={filter === label ? "active" : ""}
            onClick={() => setFilter(label)}
          >
            <span className={`tone-${tone}`}>
              <LIcon name={icon} />
            </span>
            <b>{value}</b>
            <small>{label}</small>
          </button>
        ))}
      </div>

      <section className="l-card">
        <div className="l-toolbar">
          <div className="l-filter-tabs">
            <button
              className={filter === "All" ? "active" : ""}
              onClick={() => setFilter("All")}
            >
              All submissions
            </button>
            <button
              className={filter === "Pending" ? "active" : ""}
              onClick={() => setFilter("Pending")}
            >
              Pending review
            </button>
            <button
              className={filter === "Accepted" ? "active" : ""}
              onClick={() => setFilter("Accepted")}
            >
              Accepted
            </button>
          </div>
          <button onClick={refreshQueue} disabled={!onRefresh}>
            <LIcon name="history" size={16} />{" "}
            {refreshing ? "Refreshing…" : "Newest first"}
          </button>
        </div>

        <div className="l-submission-list">
          {shown.length === 0 && (
            <p className="l-empty-copy" style={{ padding: 18 }}>
              {filter === "All"
                ? "No submissions yet."
                : `No submissions in "${filter}".`}
            </p>
          )}

          {shown.map((review) => {
            const busy = busyId === review.id;
            const canReview = review.status === "Pending";
            return (
              <article key={review.id}>
                <span className="l-file-icon">
                  <LIcon name="file" />
                </span>

                <div className="l-submission-main">
                  <div>
                    <LBadge
                      tone={
                        review.status === "Accepted"
                          ? "green"
                          : review.status === "In progress"
                            ? "blue"
                            : "amber"
                      }
                    >
                      {review.status}
                    </LBadge>
                    <small>{review.priority?.toUpperCase()} PRIORITY</small>
                  </div>
                  <h2>{review.title}</h2>
                  <p>{review.note}</p>
                  <footer>
                    <span>
                      <LAvatar initials={review.initials} />
                      {review.member}
                    </span>
                    <span>
                      <LIcon name="calendar" size={14} />
                      {review.submitted}
                    </span>
                    {review.dueDate && (
                      <span>
                        <LIcon name="clock" size={14} />
                        Due {new Date(review.dueDate).toLocaleDateString()}
                      </span>
                    )}
                  </footer>
                </div>

                <div
                  style={{
                    display: "flex",
                    flexDirection: "column",
                    gap: 6,
                    minWidth: 160,
                  }}
                >
                  {canReview ? (
                    <>
                      <LButton onClick={() => approve(review)} disabled={busy}>
                        <LIcon name="check" /> {busy ? "Approving…" : "Approve"}
                      </LButton>
                      <LButton
                        kind="secondary"
                        onClick={() => requestChanges(review)}
                        disabled={busy}
                      >
                        <LIcon name="edit" /> Request changes
                      </LButton>
                    </>
                  ) : (
                    <LButton
                      kind="secondary"
                      onClick={() => openModal("review", review)}
                    >
                      View decision <LIcon name="arrow" />
                    </LButton>
                  )}
                  <LButton
                    kind="secondary"
                    onClick={() => openModal("review", review)}
                  >
                    Open details
                  </LButton>
                </div>
              </article>
            );
          })}
        </div>
      </section>
    </>
  );
}
