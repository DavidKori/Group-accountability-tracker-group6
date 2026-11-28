import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { LBadge, LButton, LIcon, PageTitle } from "../components/LeaderUI.jsx";
import { useNotification } from "../context/notificationContext.jsx";

const FILTERS = ["All", "Unread", "Tasks", "Groups", "Reviews"];

const isUnread = (n) => n.read === false;

const timeAgo = (value) => {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  const minutes = Math.max(
    0,
    Math.round((Date.now() - date.getTime()) / 60000),
  );
  if (minutes < 1) return "Just now";
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours} h ago`;
  const days = Math.round(hours / 24);
  if (days === 1) return "Yesterday";
  if (days < 7) return `${days} d ago`;
  return date.toLocaleDateString();
};

const iconFor = (type) =>
  ({
    task: "tasks",
    submission: "edit",
    comment: "message",
    deadline: "calendar",
    invite: "users",
    group: "users",
    general: "bell",
  })[type] ?? "bell";

const toneFor = (type) =>
  ({
    task: "blue",
    submission: "violet",
    deadline: "amber",
    group: "green",
    general: "slate",
    comment: "violet",
    invite: "blue",
  })[type] ?? "slate";

const matchesFilter = (notice, filter) => {
  if (filter === "Unread") return isUnread(notice);
  if (filter === "Tasks") return ["task", "deadline"].includes(notice.type);
  if (filter === "Groups") return notice.type === "group";
  if (filter === "Reviews") return notice.type === "submission";
  return true;
};

export default function LeaderNotifications({ notify }) {
  const navigate = useNavigate();
  const {
    notifications,
    unreadCount,
    loading,
    fetchNotifications,
    fetchUnreadCount,
    markRead,
    markAllRead,
    deleteNotification,
  } = useNotification();

  const [filter, setFilter] = useState("All");
  const [search, setSearch] = useState("");
  const [busyId, setBusyId] = useState(null);
  const [acting, setActing] = useState(false);
  const [error, setError] = useState("");
  const [openDetail, setOpenDetail] = useState(null);

  // Fetch on mount
  useEffect(() => {
    fetchNotifications?.();
    fetchUnreadCount?.();
  }, [fetchNotifications, fetchUnreadCount]);

  const list = Array.isArray(notifications) ? notifications : [];

  const shown = useMemo(() => {
    const q = search.trim().toLowerCase();
    return list
      .filter((n) => matchesFilter(n, filter))
      .filter(
        (n) =>
          !q ||
          (n.title ?? "").toLowerCase().includes(q) ||
          (n.message ?? "").toLowerCase().includes(q),
      );
  }, [list, filter, search]);

  const counts = useMemo(() => {
    const unread = list.filter(isUnread).length;
    return {
      all: list.length,
      unread,
      tasks: list.filter((n) => ["task", "deadline"].includes(n.type)).length,
      groups: list.filter((n) => n.type === "group").length,
      reviews: list.filter((n) => n.type === "submission").length,
    };
  }, [list]);

  const refresh = () =>
    Promise.all([fetchNotifications?.(), fetchUnreadCount?.()]);

  const handleMarkAll = async () => {
    if (acting || counts.unread === 0) return;
    setActing(true);
    setError("");
    try {
      await markAllRead?.();
      await refresh();
      notify?.("All notifications marked as read");
    } catch (err) {
      setError(err?.response?.data?.message ?? "Failed to mark all as read");
    } finally {
      setActing(false);
    }
  };

  const handleOpen = async (notice) => {
    setOpenDetail(notice);
    if (!isUnread(notice) || !notice._id || busyId) return;
    setBusyId(notice._id);
    try {
      await markRead?.(notice._id);
      await refresh();
    } catch {
      /* silent — detail is already open */
    } finally {
      setBusyId(null);
    }
  };

  const handleMarkOne = async (notice) => {
    if (!isUnread(notice) || !notice._id || busyId) return;
    setBusyId(notice._id);
    try {
      await markRead?.(notice._id);
      await refresh();
      notify?.("Marked as read");
    } catch (err) {
      setError(err?.response?.data?.message ?? "Failed to mark as read");
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (notice, event) => {
    event?.stopPropagation();
    if (!notice._id) return;
    setBusyId(notice._id);
    try {
      await deleteNotification?.(notice._id);
      if (openDetail?._id === notice._id) setOpenDetail(null);
      await refresh();
      notify?.("Notification deleted");
    } catch (err) {
      setError(err?.response?.data?.message ?? "Failed to delete");
    } finally {
      setBusyId(null);
    }
  };

  const openLink = (notice) => {
    if (!notice?.link) return;
    setOpenDetail(null);
    navigate(notice.link);
  };

  return (
    <>
      <PageTitle
        eyebrow="INBOX"
        title="Notifications"
        description="Task updates, review requests, and group announcements."
      >
        <LButton
          kind="secondary"
          onClick={handleMarkAll}
          disabled={acting || counts.unread === 0}
        >
          <LIcon name="check" /> {acting ? "Marking..." : "Mark all as read"}
        </LButton>
      </PageTitle>

      {error && <p className="form-error">{error}</p>}

      {/* Summary cards */}
      <div className="l-review-stats">
        {[
          ["All", counts.all, "slate", "bell"],
          ["Unread", counts.unread, "amber", "eye"],
          ["Tasks", counts.tasks, "blue", "tasks"],
          ["Groups", counts.groups, "green", "users"],
          ["Reviews", counts.reviews, "violet", "edit"],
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
          <div
            style={{
              position: "relative",
              flex: 1,
              maxWidth: 320,
            }}
          >
            <LIcon
              name="search"
              size={16}
              style={{
                position: "absolute",
                left: 10,
                top: "50%",
                transform: "translateY(-50%)",
                color: "#8b9199",
              }}
            />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search notifications..."
              style={{
                width: "100%",
                padding: "10px 12px 10px 34px",
                background: "#f7f6f9",
                border: "1px solid transparent",
                borderRadius: 9,
                outline: "none",
                fontSize: 13,
              }}
            />
          </div>
          <button onClick={refresh} disabled={loading}>
            <LIcon name="history" size={16} />{" "}
            {loading ? "Refreshing..." : "Refresh"}
          </button>
        </div>

        <div className="l-submission-list">
          {loading && list.length === 0 && (
            <p className="l-empty-copy" style={{ padding: 18 }}>
              Loading notifications...
            </p>
          )}

          {!loading && shown.length === 0 && (
            <p className="l-empty-copy" style={{ padding: 18 }}>
              {filter === "Unread"
                ? "You are all caught up."
                : search
                  ? `No notifications matching "${search}".`
                  : "No notifications yet."}
            </p>
          )}

          {shown.map((notice) => {
            const busy = busyId === notice._id;
            const unread = isUnread(notice);
            return (
              <article
                key={notice._id}
                onClick={() => handleOpen(notice)}
                style={{
                  cursor: "pointer",
                  background: unread ? "#f8fcfb" : "#fff",
                  position: "relative",
                }}
              >
                {unread && (
                  <span
                    style={{
                      position: "absolute",
                      left: 0,
                      top: 0,
                      bottom: 0,
                      width: 3,
                      background: "#22a897",
                    }}
                  />
                )}

                <span className="l-file-icon">
                  <LIcon name={iconFor(notice.type)} />
                </span>

                <div className="l-submission-main">
                  <div>
                    <LBadge tone={toneFor(notice.type)}>
                      {(notice.type ?? "general").toUpperCase()}
                    </LBadge>
                    {unread && <LBadge tone="amber">NEW</LBadge>}
                  </div>
                  <h2>{notice.title || "Notification"}</h2>
                  <p>{notice.message}</p>
                  <footer>
                    <span>
                      <LIcon name="clock" size={14} />
                      {timeAgo(notice.createdAt)}
                    </span>
                    {notice.meta?.group && (
                      <span>
                        <LIcon name="users" size={14} />
                        {notice.meta.group.name ?? "Group"}
                      </span>
                    )}
                  </footer>
                </div>

                <div
                  style={{
                    display: "flex",
                    flexDirection: "column",
                    gap: 6,
                    minWidth: 140,
                  }}
                  onClick={(e) => e.stopPropagation()}
                >
                  {notice.link && (
                    <LButton kind="secondary" onClick={() => openLink(notice)}>
                      Open <LIcon name="arrow" />
                    </LButton>
                  )}
                  {unread && (
                    <LButton
                      kind="secondary"
                      onClick={() => handleMarkOne(notice)}
                      disabled={busy}
                    >
                      <LIcon name="check" /> {busy ? "..." : "Mark read"}
                    </LButton>
                  )}
                  <LButton
                    kind="secondary"
                    onClick={(e) => handleDelete(notice, e)}
                    disabled={busy}
                  >
                    <LIcon name="trash" /> Delete
                  </LButton>
                </div>
              </article>
            );
          })}
        </div>
      </section>

      {/* Detail modal */}
      {openDetail && (
        <NotificationDetail
          notice={openDetail}
          close={() => setOpenDetail(null)}
          onOpenLink={() => openLink(openDetail)}
          onDelete={(e) => handleDelete(openDetail, e)}
        />
      )}
    </>
  );
}

function NotificationDetail({ notice, close, onOpenLink, onDelete }) {
  return (
    <div className="l-modal-backdrop" onMouseDown={close}>
      <section className="l-modal" onMouseDown={(e) => e.stopPropagation()}>
        <header>
          <div>
            <h2>{notice.title || "Notification"}</h2>
            <p>
              {(notice.type ?? "general").toUpperCase()} ·{" "}
              {timeAgo(notice.createdAt)}
            </p>
          </div>
          <button onClick={close}>
            <LIcon name="close" />
          </button>
        </header>
        <div className="l-modal-body">
          <p style={{ lineHeight: 1.6, whiteSpace: "pre-wrap" }}>
            {notice.message}
          </p>

          {notice.meta?.actor?.name && (
            <p style={{ marginTop: 12, color: "#6d7886", fontSize: 13 }}>
              From <strong>{notice.meta.actor.name}</strong>
            </p>
          )}

          {notice.meta?.group && (
            <p style={{ color: "#6d7886", fontSize: 13 }}>
              Group: <strong>{notice.meta.group.name ?? "—"}</strong>
            </p>
          )}

          {notice.read && notice.readAt && (
            <p style={{ color: "#6d7886", fontSize: 13 }}>
              Read {new Date(notice.readAt).toLocaleString()}
            </p>
          )}
        </div>
        <footer>
          <LButton kind="secondary" onClick={close}>
            Close
          </LButton>
          <LButton kind="danger" onClick={onDelete}>
            <LIcon name="trash" /> Delete
          </LButton>
          {notice.link && (
            <LButton onClick={onOpenLink}>
              Open <LIcon name="arrow" />
            </LButton>
          )}
        </footer>
      </section>
    </div>
  );
}
