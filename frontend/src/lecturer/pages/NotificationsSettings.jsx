import { useEffect, useState } from "react";
import {
  Badge,
  Button,
  Icon,
  SettingsHead,
} from "../../components/LecturerUI.jsx";
import { useNotification } from "../../context/notificationContext.jsx";

// Only events the backend actually emits as Notification.type values.
// The label is what the lecturer sees; the value is what the backend
// stores on `notification.type`.
const EVENT_LABELS = {
  task: "New task assignments",
  submission: "Final submissions awaiting grading",
  deadline: "Deadline reminders",
  group: "Group changes and announcements",
  comment: "Member comments",
  invite: "Invitations and co-lecturer requests",
  general: "General system updates",
};

// Which events are "recommended" to keep enabled — purely a UI hint.
const RECOMMENDED = new Set(["submission", "deadline", "group"]);

export default function NotificationsSettings({ notify }) {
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

  // Load on mount
  useEffect(() => {
    fetchNotifications?.();
    fetchUnreadCount?.();
  }, [fetchNotifications, fetchUnreadCount]);

  const refresh = () =>
    Promise.all([fetchNotifications?.(), fetchUnreadCount?.()]);

  const handleMarkAll = async () => {
    if (acting || unreadCount === 0) return;
    setActing(true);
    setError("");
    try {
      await markAllRead?.();
      await refresh();
      notify?.("All notifications marked as read");
    } catch (err) {
      setError(
        err?.response?.data?.message ||
          "Failed to mark all notifications as read",
      );
    } finally {
      setActing(false);
    }
  };

  const handleMarkOne = async (notice) => {
    if (!notice?._id || notice.read || busyId) return;
    setBusyId(notice._id);
    setError("");
    try {
      await markRead?.(notice._id);
      await refresh();
    } catch (err) {
      setError(
        err?.response?.data?.message || "Failed to mark notification as read",
      );
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (notice) => {
    if (!notice?._id || busyId) return;
    setBusyId(notice._id);
    setError("");
    try {
      await deleteNotification?.(notice._id);
      await refresh();
      notify?.("Notification deleted");
    } catch (err) {
      setError(err?.response?.data?.message || "Failed to delete notification");
    } finally {
      setBusyId(null);
    }
  };

  const list = Array.isArray(notifications) ? notifications : [];

  const shown = list.filter((n) => {
    if (filter === "Unread" && n.read) return false;
    if (filter === "Read" && !n.read) return false;
    if (filter !== "All" && filter !== "Unread" && filter !== "Read") {
      if (n.type !== filter) return false;
    }
    if (search.trim()) {
      const q = search.trim().toLowerCase();
      const haystack = `${n.title ?? ""} ${n.message ?? ""}`.toLowerCase();
      if (!haystack.includes(q)) return false;
    }
    return true;
  });

  const timeAgo = (value) => {
    if (!value) return "";
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return "";
    const minutes = Math.max(
      0,
      Math.round((Date.now() - date.getTime()) / 60000),
    );
    if (minutes < 1) return "just now";
    if (minutes < 60) return `${minutes} min ago`;
    const hours = Math.round(minutes / 60);
    if (hours < 24) return `${hours} h ago`;
    const days = Math.round(hours / 24);
    if (days < 7) return `${days} d ago`;
    return date.toLocaleDateString();
  };

  const filters = ["All", "Unread", "Read", ...Object.keys(EVENT_LABELS)];

  return (
    <>
      <SettingsHead
        title="Notifications"
        text="Manage your notification inbox and see which events reach you."
      />

      {error && <p className="t-error">{error}</p>}

      {/* ── Summary strip ────────────────────────────────────────── */}
      <div className="t-notification-summary">
        <span>
          <Icon name="bell" />
          <b>{unreadCount}</b> unread notification
          {unreadCount === 1 ? "" : "s"}
        </span>
        {unreadCount > 0 && (
          <Button kind="secondary" onClick={handleMarkAll} disabled={acting}>
            <Icon name="check" />
            {acting ? "Marking…" : "Mark all read"}
          </Button>
        )}
      </div>

      {/* ── Event types the backend emits ────────────────────────── */}
      <h4 className="t-section-label">Event types</h4>
      <p
        style={{
          fontSize: 13,
          color: "#6d7886",
          marginTop: 0,
          marginBottom: 12,
        }}
      >
        These are the notification categories the system currently generates.
        Each one lands in your inbox automatically when the triggering event
        happens.
      </p>

      {Object.entries(EVENT_LABELS).map(([type, label]) => {
        const count = list.filter((n) => n.type === type).length;
        const isRecommended = RECOMMENDED.has(type);
        return (
          <div className="t-setting-row" key={type}>
            <span>
              <b>{label}</b>
              <small>
                {isRecommended
                  ? "Recommended — critical for timely assessment."
                  : "General portfolio update."}
              </small>
            </span>
            <Badge tone={count > 0 ? "blue" : "slate"}>{count} received</Badge>
            <Button
              kind="secondary"
              onClick={() => setFilter(type)}
              disabled={count === 0}
            >
              View
            </Button>
          </div>
        );
      })}

      {/* ── Inbox ────────────────────────────────────────────────── */}
      <h4 className="t-section-label" style={{ marginTop: 24 }}>
        Inbox
      </h4>

      {/* Filter tabs + search */}
      <div
        style={{
          display: "flex",
          flexWrap: "wrap",
          gap: 8,
          marginBottom: 12,
          alignItems: "center",
        }}
      >
        <div className="t-submission-tabs" style={{ marginBottom: 0 }}>
          {filters.map((label) => (
            <button
              key={label}
              className={filter === label ? "active" : ""}
              onClick={() => setFilter(label)}
            >
              {label}
            </button>
          ))}
        </div>

        <div
          style={{
            position: "relative",
            flex: 1,
            minWidth: 200,
          }}
        >
          <Icon
            name="search"
            size={14}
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
            placeholder="Search by title or message…"
            style={{
              width: "100%",
              padding: "8px 10px 8px 32px",
              background: "#f4f6f8",
              border: "1px solid transparent",
              borderRadius: 8,
              outline: "none",
              fontSize: 13,
            }}
          />
        </div>

        <Button
          kind="secondary"
          onClick={refresh}
          disabled={loading}
          style={{ flexShrink: 0 }}
        >
          <Icon name="history" /> {loading ? "Refreshing…" : "Refresh"}
        </Button>
      </div>

      {/* Notification rows */}
      {loading && list.length === 0 && (
        <p className="t-member-empty">Loading notifications…</p>
      )}

      {!loading && shown.length === 0 && (
        <p className="t-member-empty">
          {filter === "All"
            ? search
              ? `No notifications matching "${search}".`
              : "No notifications yet."
            : `No notifications in "${filter}".`}
        </p>
      )}

      {shown.map((n) => {
        const busy = busyId === n._id;
        const unread = !n.read;
        return (
          <div
            key={n._id}
            className={`t-setting-row ${unread ? "unread" : ""}`}
            style={{
              alignItems: "flex-start",
              gap: 10,
              paddingTop: 12,
              paddingBottom: 12,
            }}
          >
            <span style={{ flex: 1, minWidth: 0 }}>
              <b
                style={{
                  display: "block",
                  fontSize: 14,
                  marginBottom: 2,
                }}
              >
                {n.title || EVENT_LABELS[n.type] || "Notification"}
              </b>
              <small
                style={{
                  display: "block",
                  color: "#6d7886",
                  fontSize: 13,
                  lineHeight: 1.5,
                  marginBottom: 4,
                }}
              >
                {n.message}
              </small>
              <small
                style={{
                  color: "#9aa6ac",
                  fontSize: 11,
                  display: "flex",
                  gap: 8,
                  flexWrap: "wrap",
                }}
              >
                <span>{timeAgo(n.createdAt)}</span>
                {n.type && (
                  <span
                    style={{
                      padding: "1px 6px",
                      background: "#edf3ff",
                      borderRadius: 4,
                      color: "#2357bb",
                      textTransform: "capitalize",
                    }}
                  >
                    {n.type}
                  </span>
                )}
                {n.link && (
                  <span style={{ color: "#2c63bf" }}>
                    <a
                      href={n.link}
                      style={{
                        color: "inherit",
                        textDecoration: "underline",
                      }}
                    >
                      Open
                    </a>
                  </span>
                )}
              </small>
            </span>

            {unread && <Badge tone="amber">NEW</Badge>}

            <div
              style={{
                display: "flex",
                gap: 4,
                alignItems: "center",
                flexShrink: 0,
              }}
            >
              {unread && (
                <button
                  type="button"
                  onClick={() => handleMarkOne(n)}
                  disabled={busy}
                  aria-label="Mark as read"
                  title="Mark as read"
                  style={iconBtnStyle}
                >
                  <Icon name="check" size={16} />
                </button>
              )}
              <button
                type="button"
                onClick={() => handleDelete(n)}
                disabled={busy}
                aria-label="Delete notification"
                title="Delete"
                style={iconBtnStyle}
              >
                <Icon name="trash" size={16} />
              </button>
            </div>
          </div>
        );
      })}

      {list.length > 0 && (
        <p
          style={{
            fontSize: 12,
            color: "#8b9199",
            textAlign: "center",
            marginTop: 16,
          }}
        >
          Showing {shown.length} of {list.length} notification
          {list.length === 1 ? "" : "s"}
        </p>
      )}
    </>
  );
}

const iconBtnStyle = {
  display: "grid",
  placeItems: "center",
  width: 32,
  height: 32,
  border: "1px solid #e2e7ed",
  borderRadius: 8,
  background: "transparent",
  cursor: "pointer",
  color: "#6d7886",
};
