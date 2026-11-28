import { useEffect, useMemo, useState } from "react";
import {
  Avatar,
  Badge,
  Button,
  Icon,
  PageTitle,
  Progress,
} from "../components/LecturerUI.jsx";
import api from "../api/axios.js";
import { useGroup } from "../context/groupContext.jsx";

const unwrap = (data, key) => {
  const value = Array.isArray(data)
    ? data
    : (data?.[key] ?? data?.data ?? data?.items);
  return Array.isArray(value) ? value : [];
};

const initials = (name) =>
  name
    ? name
        .split(" ")
        .map((p) => p[0])
        .join("")
        .slice(0, 2)
        .toUpperCase()
    : "??";

// Backend has no `progress` field — compute from subtasks
const groupProgress = (group) => {
  const subtasks = Array.isArray(group.subtasks) ? group.subtasks : [];
  if (!subtasks.length) return 0;
  const done = subtasks.filter((s) => s.status === "done").length;
  return Math.round((done / subtasks.length) * 100);
};

const groupMemberCount = (group) => {
  const members = group.groupMembers ?? [];
  return members.length;
};

const leaderNameFor = (group) => {
  if (group.leader && typeof group.leader === "object") {
    return group.leader.name ?? "—";
  }
  return "—";
};

export default function ReportsPage({ open, exportReport }) {
  const { groups, setGroups, setGroup, setSelectedGroup } = useGroup();
  const [finalSubmissions, setFinalSubmissions] = useState([]);
  const [loadingSubmissions, setLoadingSubmissions] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  const refreshAll = async () => {
    setRefreshing(true);
    try {
      await Promise.all([
        // Re-fetch final submissions with current statuses
        api.get("/final-submissions").then((r) => {
          setFinalSubmissions(unwrap(r.data, "submissions"));
        }),
        // Re-fetch groups so progress + flags are current
        api.get("/groups").then((r) => {
          setGroups(unwrap(r.data, "groups"));
        }),
      ]);
    } catch (err) {
      console.error("refresh:", err);
    } finally {
      setRefreshing(false);
    }
  };
  // Load final submissions so we can show grading stats
  useEffect(() => {
    let cancelled = false;
    setLoadingSubmissions(true);
    api
      .get("/final-submissions")
      .then((r) => {
        if (!cancelled) {
          setFinalSubmissions(unwrap(r.data, "submissions"));
        }
      })
      .catch((err) => {
        console.error("final submissions:", err);
        if (!cancelled) setFinalSubmissions([]);
      })
      .finally(() => {
        if (!cancelled) setLoadingSubmissions(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const groupsList = useMemo(
    () =>
      Array.isArray(groups) ? groups.filter((g) => g.active !== false) : [],
    [groups],
  );

  // Aggregate stats
  const stats = useMemo(() => {
    let totalSubtasks = 0;
    let doneSubtasks = 0;
    let totalMembers = 0;

    for (const g of groupsList) {
      const subtasks = Array.isArray(g.subtasks) ? g.subtasks : [];
      totalSubtasks += subtasks.length;
      doneSubtasks += subtasks.filter((s) => s.status === "done").length;
      totalMembers += (g.groupMembers ?? []).length;
    }

    const avgProgress = groupsList.length
      ? Math.round(
          groupsList.reduce((sum, g) => sum + groupProgress(g), 0) /
            groupsList.length,
        )
      : 0;

    return {
      totalSubtasks,
      doneSubtasks,
      totalMembers,
      avgProgress,
      overallCompletion: totalSubtasks
        ? Math.round((doneSubtasks / totalSubtasks) * 100)
        : 0,
    };
  }, [groupsList]);

  // Submission stats
  const submissionStats = useMemo(() => {
    const total = finalSubmissions.length;
    const graded = finalSubmissions.filter((s) => s.status === "graded");
    const submitted = finalSubmissions.filter((s) => s.status === "submitted");
    const redo = finalSubmissions.filter((s) => s.status === "redo-requested");
    const avgMark = graded.length
      ? Math.round(
          graded.reduce((sum, s) => sum + (s.marks ?? 0), 0) / graded.length,
        )
      : 0;
    return {
      total,
      graded: graded.length,
      submitted: submitted.length,
      redo: redo.length,
      avgMark,
    };
  }, [finalSubmissions]);

  // Counts for the "needs attention" flag
  const flaggedCount = groupsList.filter((g) => g.flagged).length;

  return (
    <>
      <PageTitle
        eyebrow="EVIDENCE-BASED OVERSIGHT"
        title="Contribution reports"
        description="Compare progress across groups and monitor submission grading status."
      >
        <Button kind="secondary" onClick={refreshAll} disabled={refreshing}>
          <Icon name="history" />{" "}
          {refreshing ? "Refreshing…" : "Refresh report"}
        </Button>
      </PageTitle>

      {/* Hero */}
      <section className="t-report-hero">
        <div>
          <small>PORTFOLIO COMPLETION</small>
          <b>{stats.avgProgress}%</b>
          <p>
            Average progress across {groupsList.length} active group
            {groupsList.length === 1 ? "" : "s"}
          </p>
        </div>
        <div className="t-report-kpis">
          <span>
            <b>{stats.totalMembers}</b>
            <small>Students enrolled</small>
          </span>
          <span>
            <b>
              {stats.doneSubtasks}/{stats.totalSubtasks}
            </b>
            <small>Subtasks complete</small>
          </span>
          <span>
            <b>{submissionStats.graded}</b>
            <small>Submissions graded</small>
          </span>
        </div>
        <div
          className="t-ring"
          style={{ "--score": `${stats.avgProgress * 3.6}deg` }}
        >
          <span>
            <b>{stats.avgProgress}</b>
            <small>PORTFOLIO</small>
          </span>
        </div>
      </section>

      <div className="t-report-grid">
        {/* Group progress chart */}
        <section className="t-card">
          <div className="t-card-head">
            <div>
              <h2>Group progress</h2>
              <p>Completion rate per group</p>
            </div>
            <Badge>LIVE DATA</Badge>
          </div>
          <div className="t-student-chart">
            {groupsList.length === 0 && (
              <p className="t-empty-copy">No groups yet.</p>
            )}
            {groupsList.map((group) => {
              const progress = groupProgress(group);
              const subtasks = Array.isArray(group.subtasks)
                ? group.subtasks
                : [];
              const done = subtasks.filter((s) => s.status === "done").length;
              return (
                <button
                  key={group._id}
                  onClick={() => {
                    setSelectedGroup(group);
                    setGroup(group);
                    open("groupDetail", group);
                  }}
                >
                  <Avatar initials={initials(group.name)} />
                  <span>
                    <b>{group.name ?? "Untitled group"}</b>
                    <small>
                      {groupMemberCount(group)} member
                      {groupMemberCount(group) === 1 ? "" : "s"} · {done}/
                      {subtasks.length} subtasks · Led by {leaderNameFor(group)}
                    </small>
                    <Progress value={progress} />
                  </span>
                  <strong>{progress}%</strong>
                </button>
              );
            })}
          </div>
        </section>

        {/* Submission grading status */}
        <section className="t-card">
          <div className="t-card-head">
            <div>
              <h2>Grading status</h2>
              <p>Final submissions across all groups</p>
            </div>
            {submissionStats.total > 0 && (
              <Badge tone="blue">AVG {submissionStats.avgMark}/100</Badge>
            )}
          </div>
          <div className="t-donut">
            <div
              style={{
                background: `conic-gradient(
                  #356fc5 0 ${submissionStats.total ? Math.round((submissionStats.graded / submissionStats.total) * 100) : 0}%,
                  #e5a53a ${submissionStats.total ? Math.round((submissionStats.graded / submissionStats.total) * 100) : 0}% ${submissionStats.total ? Math.round(((submissionStats.graded + submissionStats.submitted) / submissionStats.total) * 100) : 0}%,
                  #d9dfe7 ${submissionStats.total ? Math.round(((submissionStats.graded + submissionStats.submitted) / submissionStats.total) * 100) : 0}% 100%
                )`,
              }}
            >
              <span>
                <b>{submissionStats.total}</b>
                <small>submissions</small>
              </span>
            </div>
            <ul>
              <li>
                <i className="blue" /> Graded <b>{submissionStats.graded}</b>
              </li>
              <li>
                <i className="navy" /> Awaiting grading{" "}
                <b>{submissionStats.submitted}</b>
              </li>
              <li>
                <i className="gray" /> Redo requested{" "}
                <b>{submissionStats.redo}</b>
              </li>
            </ul>
          </div>
          {loadingSubmissions && submissionStats.total === 0 && (
            <p
              className="t-empty-copy"
              style={{ textAlign: "center", padding: 12 }}
            >
              Loading submissions…
            </p>
          )}
        </section>
      </div>

      {/* Group comparison table */}
      <section className="t-card t-report-groups">
        <div className="t-card-head">
          <div>
            <h2>Group comparison</h2>
            <p>Progress and submission status at a glance</p>
          </div>
          {flaggedCount > 0 && (
            <Badge tone="rose">{flaggedCount} FLAGGED</Badge>
          )}
        </div>

        {groupsList.length === 0 && (
          <p className="t-empty-copy" style={{ padding: 18 }}>
            No groups yet.
          </p>
        )}

        {groupsList.map((group) => {
          const progress = groupProgress(group);
          // Find this group's submission
          const groupId = String(group._id);
          const submission = finalSubmissions.find((s) => {
            const sid =
              typeof s.group === "object"
                ? String(s.group?._id)
                : String(s.group);
            return sid === groupId;
          });
          const submissionStatus = submission?.status ?? null;

          return (
            <button
              key={group._id}
              onClick={() => {
                setSelectedGroup(group);
                setGroup(group);
                open("groupDetail", group);
              }}
            >
              <span className="t-group-mark">{initials(group.name)}</span>
              <span>
                <b>{group.name ?? "Untitled group"}</b>
                <small>
                  {groupMemberCount(group)} member
                  {groupMemberCount(group) === 1 ? "" : "s"} · Led by{" "}
                  {leaderNameFor(group)}
                </small>
              </span>
              <span>
                <Progress value={progress} />
                <small>{progress}% complete</small>
              </span>

              {group.flagged ? (
                <Badge tone="rose">FLAGGED</Badge>
              ) : submissionStatus === "graded" ? (
                <Badge tone="blue">
                  {submission.marks}/100 · {submission.grade}
                </Badge>
              ) : submissionStatus === "submitted" ? (
                <Badge tone="amber">TO GRADE</Badge>
              ) : submissionStatus === "redo-requested" ? (
                <Badge tone="amber">REDO</Badge>
              ) : (
                <Badge tone="slate">NO SUBMISSION</Badge>
              )}

              <Icon name="arrow" size={15} />
            </button>
          );
        })}
      </section>
    </>
  );
}
