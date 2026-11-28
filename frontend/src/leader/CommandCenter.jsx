import { useEffect, useMemo, useState } from "react";
import {
  LAvatar,
  LBadge,
  LButton,
  LIcon,
  LProgress,
  PageTitle,
  Stat,
} from "../components/LeaderUI.jsx";
import { useGroup } from "../context/groupContext.jsx";
import { useUser } from "../context/userContext.jsx";
import { useAssessment } from "../context/assesmentContext.jsx";
import api from "../api/axios.js";

const STATUS_LABELS = {
  todo: "To do",
  "in-progress": "In progress",
  "in-review": "In review",
  done: "Complete",
};

const statusTone = {
  todo: "slate",
  "in-progress": "violet",
  "in-review": "amber",
  done: "green",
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

const formatDate = (value) => {
  if (!value) return "";
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? ""
    : date.toLocaleDateString("en-GB", {
        day: "numeric",
        month: "short",
      });
};

export default function CommandCenter({ groupId, setActive, openModal }) {
  const { groups, fetchGroups } = useGroup();
  const { user, students } = useUser();
  const { answers, fetchAssessments } = useAssessment?.() ?? {};

  // Locally fetched group — used as a fallback when the context copy is
  // stale or the group hasn't loaded yet.
  const [freshGroup, setFreshGroup] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    fetchGroups?.();
    fetchAssessments?.();
  }, [fetchGroups, fetchAssessments]);

  // When groupId changes, pull a fresh copy so the counts are live
  useEffect(() => {
    if (!groupId) {
      setFreshGroup(null);
      return;
    }
    let cancelled = false;
    const load = async () => {
      setLoading(true);
      setError("");
      try {
        const response = await api.get(`/groups/${groupId}`);
        if (!cancelled) setFreshGroup(response.data);
      } catch (err) {
        if (!cancelled) {
          setError(
            err.response?.data?.message ||
              err.message ||
              "Failed to load group",
          );
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    };
    load();
    return () => {
      cancelled = true;
    };
  }, [groupId]);

  // Resolve the active group: prefer the fresh fetch, fall back to context.
  const myGroup = useMemo(() => {
    if (freshGroup?._id) return freshGroup;
    const list = Array.isArray(groups) ? groups : [];
    if (groupId) {
      const match = list.find((g) => String(g._id) === String(groupId));
      if (match) return match;
    }
    if (!user?._id) return list[0] ?? null;
    return (
      list.find(
        (g) => String(g.leader?._id ?? g.leader) === String(user._id),
      ) ??
      list.find((g) =>
        (g.groupMembers || []).some(
          (m) => String(m._id ?? m) === String(user._id),
        ),
      ) ??
      null
    );
  }, [freshGroup, groups, groupId, user?._id]);

  const isLeader =
    myGroup?.myRole === "leader" ||
    String(myGroup?.leader?._id ?? myGroup?.leader) === String(user?._id);

  // Subtasks — embedded on the group document
  const subtasks = useMemo(
    () => (Array.isArray(myGroup?.subtasks) ? myGroup.subtasks : []),
    [myGroup],
  );

  // Buckets by status
  const stats = useMemo(() => {
    const total = subtasks.length;
    const done = subtasks.filter((s) => s.status === "done").length;
    const inReview = subtasks.filter((s) => s.status === "in-review").length;
    const inProgress = subtasks.filter(
      (s) => s.status === "in-progress",
    ).length;
    const todo = subtasks.filter((s) => s.status === "todo").length;
    return {
      total,
      done,
      inReview,
      inProgress,
      todo,
      progress: total ? Math.round((done / total) * 100) : 0,
    };
  }, [subtasks]);

  // Members of this group
  const members = useMemo(() => {
    const ids = myGroup?.groupMembers ?? [];
    return ids
      .map((m) => {
        const member =
          typeof m === "object"
            ? m
            : (students || []).find((s) => String(s._id) === String(m));
        return member ?? null;
      })
      .filter(Boolean);
  }, [myGroup, students]);

  // Per-member contribution
  const memberSubtaskStats = (memberId) => {
    const assigned = subtasks.filter(
      (s) => String(s.assignee?._id ?? s.assignee) === String(memberId),
    );
    const done = assigned.filter((s) => s.status === "done").length;
    const inReview = assigned.filter((s) => s.status === "in-review").length;
    return {
      total: assigned.length,
      done,
      inReview,
      contribution: assigned.length
        ? Math.round((done / assigned.length) * 100)
        : 0,
    };
  };

  // Subtasks awaiting leader review
  const reviewQueue = useMemo(
    () =>
      subtasks
        .filter((s) => s.status === "in-review")
        .sort(
          (a, b) => new Date(a.updatedAt ?? 0) - new Date(b.updatedAt ?? 0),
        ),
    [subtasks],
  );

  // Assessment answers awaiting the lecturer (separate concept)
  const pendingAssessments = useMemo(() => {
    const memberIds = members.map((m) => String(m._id));
    return (answers || []).filter(
      (a) =>
        memberIds.includes(String(a.user?._id ?? a.user)) &&
        a.status === "submitted" &&
        !a.assessedAt,
    );
  }, [answers, members]);

  // Nearest upcoming deadline across subtasks
  const nextDeadline = useMemo(() => {
    return subtasks
      .map((s) => s.dueDate)
      .filter(Boolean)
      .sort((a, b) => new Date(a).getTime() - new Date(b).getTime())[0];
  }, [subtasks]);

  const daysLeft = nextDeadline
    ? Math.max(
        0,
        Math.round(
          (new Date(nextDeadline).getTime() - Date.now()) /
            (1000 * 60 * 60 * 24),
        ),
      )
    : null;

  const deadlineLabel = nextDeadline
    ? new Date(nextDeadline).toLocaleDateString("en-GB", {
        day: "numeric",
        month: "long",
        year: "numeric",
      })
    : "No deadline set";

  const milestones = [
    ["To do", stats.todo],
    ["In progress", stats.inProgress],
    ["In review", stats.inReview],
    ["Done", stats.done],
  ];
  const milestoneTotal = Math.max(1, stats.total);

  const myMemberStats = memberSubtaskStats(user?._id);

  return (
    <>
      <PageTitle
        eyebrow={`${isLeader ? "GROUP LEADER" : "GROUP MEMBER"} · ${
          myGroup?.project?.course ?? myGroup?.code ?? "No module"
        }`}
        title="Project command center"
        description={
          isLeader
            ? "Coordinate your team, approve completed work, and prepare the final submission."
            : "Track your group's progress and the work assigned to you."
        }
      >
        {isLeader && (
          <LButton kind="secondary" onClick={() => openModal("invite")}>
            <LIcon name="users" /> Invite member
          </LButton>
        )}
        {isLeader && (
          <LButton onClick={() => openModal("task")}>
            <LIcon name="plus" /> Create task
          </LButton>
        )}
      </PageTitle>

      {error && <p className="form-error">{error}</p>}

      <div className="l-stats">
        <Stat
          icon="chart"
          label="Overall progress"
          value={`${stats.progress}%`}
          meta={`${stats.total} subtask${stats.total === 1 ? "" : "s"} tracked`}
        />
        <Stat
          icon="tasks"
          label="Completed"
          value={`${stats.done} / ${stats.total}`}
          meta={`${stats.inProgress} in progress · ${stats.todo} to do`}
          tone="blue"
        />
        <Stat
          icon="eye"
          label="Awaiting review"
          value={stats.inReview}
          meta={
            stats.inReview > 0
              ? `${stats.inReview} submission${stats.inReview === 1 ? "" : "s"} need${stats.inReview === 1 ? "s" : ""} approval`
              : "Nothing pending"
          }
          tone="amber"
        />
        <Stat
          icon="users"
          label="Team members"
          value={members.length}
          meta={myGroup?.name ?? "No group selected"}
          tone="green"
        />
      </div>

      <div className="l-dashboard-grid">
        <section className="l-card">
          <div className="l-card-head">
            <div>
              <h2>Team workload</h2>
              <p>Contribution and assignment balance</p>
            </div>
            <button onClick={() => setActive("Team members")}>
              {isLeader ? "Manage team" : "View team"}{" "}
              <LIcon name="arrow" size={14} />
            </button>
          </div>
          <div className="l-workload">
            {members.length === 0 && (
              <p className="l-empty-copy">No members in this group yet.</p>
            )}
            {members.slice(0, 5).map((member) => {
              const stat = memberSubtaskStats(member._id);
              const label =
                stat.total === 0
                  ? "No tasks"
                  : stat.contribution >= 60
                    ? "On track"
                    : "Needs support";
              return (
                <button
                  key={member._id}
                  onClick={() => openModal("member", member)}
                >
                  <LAvatar initials={initialsOf(member.name)} />
                  <span>
                    <b>{member.name ?? "Unnamed"}</b>
                    <small>
                      {stat.total === 0
                        ? "No assigned tasks"
                        : `${stat.done}/${stat.total} done${
                            stat.inReview ? ` · ${stat.inReview} in review` : ""
                          }`}
                    </small>
                  </span>
                  <div>
                    <LProgress value={stat.contribution} />
                    <small>{stat.contribution}%</small>
                  </div>
                  <LBadge tone={label === "Needs support" ? "rose" : "green"}>
                    {label}
                  </LBadge>
                </button>
              );
            })}
          </div>
        </section>

        <section className="l-card">
          <div className="l-card-head">
            <div>
              <h2>Review queue</h2>
              <p>Submitted work awaiting your approval</p>
            </div>
            <button onClick={() => setActive("Review queue")}>
              View all <LIcon name="arrow" size={14} />
            </button>
          </div>
          <div className="l-review-preview">
            {reviewQueue.length === 0 && (
              <p className="l-empty-copy">Nothing pending review.</p>
            )}
            {reviewQueue.slice(0, 4).map((s) => {
              const assignee = (students || []).find(
                (x) => String(x._id) === String(s.assignee?._id ?? s.assignee),
              );
              return (
                <button key={s._id} onClick={() => openModal("review", s)}>
                  <span>
                    <LIcon name="file" />
                  </span>
                  <div>
                    <b>{s.title ?? "Untitled task"}</b>
                    <small>
                      {assignee?.name ?? "Unassigned"} ·{" "}
                      {formatDate(s.updatedAt) || "—"}
                    </small>
                  </div>
                  <LIcon name="arrow" size={15} />
                </button>
              );
            })}
            {reviewQueue.length > 0 && pendingAssessments.length > 0 && (
              <p
                className="l-empty-copy"
                style={{ paddingTop: 8, paddingBottom: 0 }}
              >
                {pendingAssessments.length} assessment submission
                {pendingAssessments.length === 1 ? "" : "s"} also awaiting the
                lecturer
              </p>
            )}
          </div>
        </section>
      </div>

      <div className="l-bottom-grid">
        <section className="l-card">
          <div className="l-card-head">
            <div>
              <h2>Task status</h2>
              <p>
                {nextDeadline
                  ? `Next deadline · ${deadlineLabel}`
                  : "No deadline set"}
              </p>
            </div>
            {daysLeft !== null && (
              <LBadge>
                {daysLeft} DAY{daysLeft === 1 ? "" : "S"} LEFT
              </LBadge>
            )}
          </div>
          <div className="l-milestones">
            {milestones.map(([label, count]) => (
              <div key={label}>
                <span>
                  <b>{label}</b>
                  <small>{Math.round((count / milestoneTotal) * 100)}%</small>
                </span>
                <LProgress value={Math.round((count / milestoneTotal) * 100)} />
              </div>
            ))}
          </div>
        </section>

        {isLeader ? (
          <section className="l-card l-submit-card">
            <span>
              <LIcon name="send" />
            </span>
            <div>
              <h2>Ready for final review?</h2>
              <p>
                {stats.done} of {stats.total} subtasks complete
                {stats.inReview > 0
                  ? ` · ${stats.inReview} still need approval`
                  : ""}
              </p>
            </div>
            <LButton
              onClick={() => openModal("submit")}
              disabled={stats.inReview > 0 || stats.total === 0}
            >
              {stats.inReview > 0
                ? "Approve pending first"
                : "Prepare submission"}
            </LButton>
          </section>
        ) : (
          <section className="l-card l-submit-card">
            <span>
              <LIcon name="eye" />
            </span>
            <div>
              <h2>Your contribution</h2>
              <p>
                {myMemberStats.done} of {myMemberStats.total} assigned subtasks
                complete
                {myMemberStats.inReview > 0
                  ? ` · ${myMemberStats.inReview} in review`
                  : ""}
              </p>
            </div>
            <LButton
              kind="secondary"
              onClick={() => setActive("Project tasks")}
            >
              View my tasks
            </LButton>
          </section>
        )}
      </div>
    </>
  );
}
