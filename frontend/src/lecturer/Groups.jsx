import { useMemo, useState } from "react";
import {
  Avatar,
  Badge,
  Button,
  Empty,
  Icon,
  PageTitle,
  Progress,
} from "../components/LecturerUI.jsx";
import { useUser } from "../context/userContext.jsx";

const groupProgress = (group) => {
  const subtasks = Array.isArray(group.subtasks) ? group.subtasks : [];
  if (!subtasks.length) return 0;
  const done = subtasks.filter((s) => s.status === "done").length;
  return Math.round((done / subtasks.length) * 100);
};

const groupStatus = (group) => {
  if (group.active === false) return "Inactive";
  if (group.flagged) return "Needs review";
  const p = groupProgress(group);
  if (p < 30) return "At risk";
  if (p < 70) return "In progress";
  return "On track";
};

const statusTone = (status) =>
  status === "Inactive"
    ? "slate"
    : status === "At risk"
      ? "rose"
      : status === "Needs review"
        ? "amber"
        : "blue";

export default function GroupsPage({ groups, open }) {
  const { students } = useUser();
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState("Active");

  const allGroups = useMemo(
    () => (Array.isArray(groups) ? groups : []),
    [groups],
  );

  // Split by active state
  const activeGroups = useMemo(
    () => allGroups.filter((g) => g.active !== false),
    [allGroups],
  );
  const inactiveGroups = useMemo(
    () => allGroups.filter((g) => g.active === false),
    [allGroups],
  );

  // Apply status filter on top of active/inactive split
  const filteredBase = useMemo(() => {
    if (filter === "Inactive") return inactiveGroups;
    if (filter === "Active") return activeGroups;
    return activeGroups.filter((g) => groupStatus(g) === filter);
  }, [activeGroups, inactiveGroups, filter]);

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return filteredBase;
    return filteredBase.filter((g) => (g.name ?? "").toLowerCase().includes(q));
  }, [filteredBase, query]);

  const leaderName = (group) => {
    if (group.leader && typeof group.leader === "object") {
      return group.leader.name ?? "—";
    }
    const leader = (students || []).find(
      (s) => String(s._id) === String(group.leader),
    );
    return leader?.name ?? "—";
  };

  const leaderInitials = (group) => {
    const name = leaderName(group);
    if (!name || name === "—") return "?";
    return name
      .split(" ")
      .map((p) => p[0])
      .join("")
      .slice(0, 2)
      .toUpperCase();
  };

  const dueLabel = (group) => {
    const raw = group.due ?? group.project?.deadline ?? null;
    if (!raw) return "—";
    const date = new Date(raw);
    if (Number.isNaN(date.getTime())) return String(raw);
    return date.toLocaleDateString("en-GB", {
      day: "numeric",
      month: "short",
    });
  };

  const memberCount = (group) =>
    Array.isArray(group.groupMembers) ? group.groupMembers.length : 0;

  const filters = ["Active", "On track", "Needs review", "At risk", "Inactive"];

  return (
    <>
      <PageTitle
        eyebrow="GROUP ADMINISTRATION"
        title="Student groups"
        description="Create groups, appoint leaders, review access, and monitor each team in context."
      >
        <Button onClick={() => open("group")}>
          <Icon name="plus" /> Create group
        </Button>
      </PageTitle>

      <div className="t-mini-stats">
        <div
          onClick={() => setFilter("Active")}
          style={{ cursor: inactiveGroups.length > 0 ? "pointer" : "default" }}
        >
          <b>{activeGroups.length}</b>
          <span>Active groups</span>
        </div>
        <div>
          <b>{students?.length ?? 0}</b>
          <span>Students</span>
        </div>
        <div
          onClick={() => setFilter("Flagged")}
          style={{ cursor: inactiveGroups.length > 0 ? "pointer" : "default" }}
        >
          <b>{activeGroups.filter((g) => g.flagged).length}</b>
          <span>Flagged</span>
        </div>
        <div
          onClick={() => setFilter("Inactive")}
          style={{ cursor: inactiveGroups.length > 0 ? "pointer" : "default" }}
        >
          <b>{inactiveGroups.length}</b>
          <span>Inactive</span>
        </div>
      </div>

      <section className="t-card">
        <div className="t-toolbar">
          <label>
            <Icon name="search" size={16} />
            <input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Search by group name..."
            />
          </label>
          <div>
            {filters.map((item) => {
              const count =
                item === "Inactive"
                  ? inactiveGroups.length
                  : item === "Active"
                    ? activeGroups.length
                    : activeGroups.filter((g) => groupStatus(g) === item)
                        .length;
              return (
                <button
                  key={item}
                  className={filter === item ? "active" : ""}
                  onClick={() => setFilter(item)}
                  style={{
                    opacity: count === 0 && item === "Inactive" ? 0.5 : 1,
                  }}
                >
                  {item}
                  {count > 0 && (
                    <span
                      style={{
                        marginLeft: 6,
                        fontSize: 11,
                        padding: "1px 6px",
                        background: filter === item ? "#2c63bf" : "#e8edf3",
                        color: filter === item ? "#fff" : "#5a6875",
                        borderRadius: 10,
                        fontWeight: 700,
                      }}
                    >
                      {count}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>

        <div className="t-group-grid">
          {shown.map((group) => {
            const gid = group._id;
            const status = groupStatus(group);
            const progress = groupProgress(group);
            const isInactive = group.active === false;

            return (
              <article
                key={gid}
                style={{
                  opacity: isInactive ? 0.75 : 1,
                  borderColor: isInactive ? "#e8edf3" : undefined,
                }}
              >
                <header>
                  <span
                    className="t-group-mark"
                    style={
                      isInactive
                        ? { background: "#eef1f3", color: "#8894a0" }
                        : undefined
                    }
                  >
                    {(group.name ?? "??").slice(0, 2).toUpperCase()}
                  </span>
                  <Badge tone={statusTone(status)}>{status}</Badge>
                </header>

                <h2>{group.name ?? "Untitled group"}</h2>
                <p>{group.code ?? "—"}</p>

                <div className="t-leader">
                  <Avatar initials={leaderInitials(group)} />
                  <span>
                    <small>GROUP LEADER</small>
                    <b>{leaderName(group)}</b>
                  </span>
                </div>

                <div className="t-group-numbers">
                  <span>
                    <b>{memberCount(group)}</b>
                    <small>Members</small>
                  </span>
                  <span>
                    <b>{progress}%</b>
                    <small>Progress</small>
                  </span>
                  <span>
                    <b>{dueLabel(group)}</b>
                    <small>Due</small>
                  </span>
                </div>

                <Progress value={progress} />

                <footer>
                  <Button
                    kind="secondary"
                    onClick={() => open("groupDetail", group)}
                  >
                    Open group
                  </Button>

                  {isInactive ? (
                    // Archived groups: no edit, no re-archive.
                    // Only the detail view is useful for reference.
                    <button
                      onClick={() => open("groupDetail", group)}
                      aria-label="View archived group"
                      title="View only — this group is archived"
                    >
                      <Icon name="eye" />
                    </button>
                  ) : (
                    <>
                      <button
                        onClick={() => open("group", group)}
                        aria-label="Edit group"
                      >
                        <Icon name="edit" />
                      </button>
                      <button
                        onClick={() => open("archive", group)}
                        aria-label="Archive group"
                      >
                        <Icon name="trash" />
                      </button>
                    </>
                  )}
                </footer>
              </article>
            );
          })}
        </div>

        {shown.length === 0 && (
          <Empty
            title={
              filter === "Inactive"
                ? "No inactive groups"
                : "No groups match this view"
            }
            text={
              query
                ? `No groups match "${query}".`
                : filter === "Inactive"
                  ? "Archived groups will appear here when you archive one."
                  : filter === "Active"
                    ? "No active groups yet. Create one to get started."
                    : `No active groups in "${filter}".`
            }
          />
        )}
      </section>
    </>
  );
}
