import { useEffect, useMemo, useState } from "react";
import {
  Badge,
  Button,
  Icon,
  PageTitle,
  Progress,
  Stat,
} from "../components/LecturerUI.jsx";
import { useUser } from "../context/userContext.jsx";
import { useTask } from "../context/taskContext.jsx";
import { useAssessment } from "../context/assesmentContext.jsx";
import api from "../api/axios.js";

const initials = (name) =>
  name
    ? name
        .split(" ")
        .map((p) => p[0])
        .join("")
        .slice(0, 2)
        .toUpperCase()
    : "??";

const groupProgress = (group) => {
  const subtasks = Array.isArray(group.subtasks) ? group.subtasks : [];
  if (!subtasks.length) return 0;
  const done = subtasks.filter((s) => s.status === "done").length;
  return Math.round((done / subtasks.length) * 100);
};

const groupStatus = (group) => {
  if (group.flagged) return "Needs review";
  const p = groupProgress(group);
  if (p < 30) return "At risk";
  if (p < 70) return "In progress";
  return "On track";
};

const statusTone = (status) =>
  status === "At risk" ? "rose" : status === "Needs review" ? "amber" : "blue";

const formatDue = (group) => {
  const raw = group.due ?? group.project?.deadline ?? null;
  if (!raw) return { day: "—", month: "" };
  const date = new Date(raw);
  if (Number.isNaN(date.getTime())) {
    const parts = String(raw).split(" ");
    return { day: parts[0] ?? "—", month: parts[1] ?? "" };
  }
  return {
    day: date.toLocaleDateString("en-US", { day: "numeric" }),
    month: date.toLocaleDateString("en-US", { month: "short" }),
  };
};

const unwrap = (data, key) => {
  const value = Array.isArray(data)
    ? data
    : (data?.[key] ?? data?.data ?? data?.items);
  return Array.isArray(value) ? value : [];
};

export default function Portfolio({ groups, setActive, open, exportReport }) {
  const { students, leaders } = useUser();
  const { tasks } = useTask();
  const { assessments, answers, fetchAssessments } = useAssessment();

  // Final submissions fetched locally — lecturer only
  const [finalSubmissions, setFinalSubmissions] = useState([]);
  const [loadingSubmissions, setLoadingSubmissions] = useState(false);

  useEffect(() => {
    fetchAssessments?.();
  }, [fetchAssessments]);

  // Load the lecturer's final submissions on mount + after any change
  useEffect(() => {
    let cancelled = false;
    setLoadingSubmissions(true);
    api
      .get("/final-submissions")
      .then((response) => {
        if (!cancelled) {
          setFinalSubmissions(unwrap(response.data, "submissions"));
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
  const tasksList = Array.isArray(tasks) ? tasks : [];
  const assessmentsList = Array.isArray(assessments) ? assessments : [];
  const answersList = Array.isArray(answers) ? answers : [];

  // Primary queue: final submissions awaiting grading
  const readySubmissions = useMemo(
    () => finalSubmissions.filter((s) => s.status === "submitted"),
    [finalSubmissions],
  );

  // Secondary: assessment answers not yet graded (kept for the compact card)
  const readyAnswers = useMemo(
    () => answersList.filter((a) => a.status === "submitted" && !a.assessedAt),
    [answersList],
  );

  // Aggregate stats across all groups
  const aggregate = useMemo(() => {
    let totalSubtasks = 0;
    let doneSubtasks = 0;
    for (const g of groupsList) {
      const subtasks = Array.isArray(g.subtasks) ? g.subtasks : [];
      totalSubtasks += subtasks.length;
      doneSubtasks += subtasks.filter((s) => s.status === "done").length;
    }
    return {
      totalSubtasks,
      doneSubtasks,
      overallProgress: totalSubtasks
        ? Math.round((doneSubtasks / totalSubtasks) * 100)
        : 0,
    };
  }, [groupsList]);

  const flaggedCount = groupsList.filter((g) => g.flagged).length;

  // Resolve helpers for the assessment answer row (kept)
  const assessmentFor = (answer) =>
    assessmentsList.find(
      (a) =>
        String(a._id) === String(answer.assessment?._id ?? answer.assessment),
    );

  const groupNameFor = (answer) => {
    const assessment = assessmentFor(answer);
    const groupIds = assessment?.groups ?? [];
    const group = groupsList.find((g) =>
      groupIds.some((id) => String(id._id ?? id) === String(g._id)),
    );
    return group?.name ?? assessment?.title ?? "Submission";
  };

  const taskTitleFor = (answer) => {
    const assessment = assessmentFor(answer);
    const task = tasksList.find(
      (t) =>
        String(t._id) === String(assessment?.task?._id ?? assessment?.task),
    );
    return task?.title ?? assessment?.title ?? "—";
  };

  const leaderNameFor = (group) => {
    if (group.leader && typeof group.leader === "object") {
      return group.leader.name ?? "—";
    }
    const leader = (students || []).find(
      (s) => String(s._id) === String(group.leader),
    );
    return leader?.name ?? "—";
  };

  // For final submission rows
  const submissionGroupName = (submission) => {
    if (submission.group && typeof submission.group === "object") {
      return submission.group.name ?? "Group";
    }
    const group = groupsList.find(
      (g) => String(g._id) === String(submission.group),
    );
    return group?.name ?? "Group";
  };

  const submissionLeaderName = (submission) => {
    if (submission.leader && typeof submission.leader === "object") {
      return submission.leader.name ?? "Leader";
    }
    return "Leader";
  };

  const visibleGroups = groupsList.slice(0, 4);

  return (
    <>
      <PageTitle
        eyebrow="LECTURER DASHBOARD"
        title="Group work oversight"
        description="A focused view of progress, final submissions, and groups that need your attention."
      >
        <Button kind="secondary" onClick={() => exportReport?.()}>
          <Icon name="download" /> Export summary
        </Button>
        <Button onClick={() => open("task")}>
          <Icon name="plus" /> Create main task
        </Button>
      </PageTitle>

      <div className="t-stats">
        <Stat
          icon="users"
          label="Active groups"
          value={groupsList.length}
          meta={`${aggregate.totalSubtasks} subtask${
            aggregate.totalSubtasks === 1 ? "" : "s"
          } tracked`}
        />
        <Stat
          icon="file"
          label="Ready to assess"
          value={readySubmissions.length}
          meta={
            readySubmissions.length > 0
              ? `${readySubmissions.length} final submission${
                  readySubmissions.length === 1 ? "" : "s"
                }`
              : "Nothing pending"
          }
        />
        <Stat
          icon="check"
          label="Students covered"
          value={students?.length ?? 0}
          meta={`${leaders?.length ?? 0} appointed leaders`}
        />
        <Stat
          icon="alert"
          label="Needs attention"
          value={flaggedCount}
          meta={
            flaggedCount > 0 ? "Flagged for follow-up" : "All groups on track"
          }
        />
      </div>

      <div className="t-dashboard-grid">
        <section className="t-card">
          <div className="t-card-head">
            <div>
              <h2>Group progress</h2>
              <p>Live status across your active groups</p>
            </div>
            <button onClick={() => setActive("Groups")}>
              View all groups <Icon name="arrow" size={14} />
            </button>
          </div>
          <div className="t-group-list">
            {visibleGroups.length === 0 && (
              <p className="t-empty-copy">
                No groups yet. Create one from a main task.
              </p>
            )}
            {visibleGroups.map((group) => {
              const progress = groupProgress(group);
              const status = groupStatus(group);
              return (
                <button
                  key={group._id}
                  onClick={() => open("groupDetail", group)}
                >
                  <span className="t-group-mark">{initials(group.name)}</span>
                  <div>
                    <b>{group.name ?? "Untitled group"}</b>
                    <small>
                      {group.code ?? "—"} · Led by {leaderNameFor(group)}
                    </small>
                  </div>
                  <span className="t-inline-progress">
                    <Progress value={progress} />
                    <small>{progress}%</small>
                  </span>
                  <Badge tone={statusTone(status)}>{status}</Badge>
                  <Icon name="arrow" size={15} />
                </button>
              );
            })}
          </div>
        </section>

        <section className="t-card">
          <div className="t-card-head">
            <div>
              <h2>Submission queue</h2>
              <p>Final submissions awaiting grading</p>
            </div>
            <Badge>{readySubmissions.length} READY</Badge>
          </div>
          <div className="t-queue">
            {loadingSubmissions && finalSubmissions.length === 0 && (
              <p className="t-empty-copy">Loading submissions…</p>
            )}
            {!loadingSubmissions && readySubmissions.length === 0 && (
              <p className="t-empty-copy">
                No final submissions awaiting grading.
              </p>
            )}
            {readySubmissions.slice(0, 5).map((submission) => (
              <button
                key={submission._id}
                onClick={() => open("finalSubmission", submission)}
              >
                <span>
                  <Icon name="file" />
                </span>
                <div>
                  <b>{submissionGroupName(submission)}</b>
                  <small>
                    {submission.title ?? "Final submission"} ·{" "}
                    {submissionLeaderName(submission)} ·{" "}
                    {submission.submittedAt
                      ? new Date(submission.submittedAt).toLocaleDateString()
                      : "—"}
                  </small>
                </div>
                <Icon name="arrow" size={15} />
              </button>
            ))}
          </div>

          {readyAnswers.length > 0 && (
            <div
              className="t-queue"
              style={{
                padding: "10px 14px",
                borderTop: "1px solid #edf0f4",
                background: "#fafbfd",
              }}
            >
              <small
                style={{
                  color: "#6d7886",
                  fontSize: 11,
                  display: "block",
                  marginBottom: 6,
                }}
              >
                Assessment answers pending ({readyAnswers.length})
              </small>
              {readyAnswers.slice(0, 3).map((answer) => (
                <button
                  key={answer._id}
                  onClick={() => open("submission", answer)}
                  style={{ paddingLeft: 0, paddingRight: 0 }}
                >
                  <span>
                    <Icon name="edit" />
                  </span>
                  <div>
                    <b>{groupNameFor(answer)}</b>
                    <small>
                      {taskTitleFor(answer)} ·{" "}
                      {answer.submittedAt
                        ? new Date(answer.submittedAt).toLocaleDateString()
                        : "—"}
                    </small>
                  </div>
                  <Icon name="arrow" size={15} />
                </button>
              ))}
            </div>
          )}

          <button
            className="t-card-link"
            onClick={() => setActive("Submissions")}
          >
            Open submission workspace
          </button>
        </section>
      </div>

      <div className="t-bottom-grid">
        <section className="t-card t-attention">
          <div className="t-card-head">
            <div>
              <h2>Requires attention</h2>
              <p>Groups flagged for follow-up</p>
            </div>
          </div>
          {flaggedCount === 0 && (
            <p className="t-empty-copy">Nothing flagged.</p>
          )}
          {groupsList
            .filter((group) => group.flagged)
            .map((group) => (
              <button
                key={group._id}
                onClick={() => open("groupDetail", group)}
              >
                <span>
                  <Icon name="alert" />
                </span>
                <div>
                  <b>{group.name ?? "Untitled group"}</b>
                  <p>
                    {groupProgress(group) < 30
                      ? "Progress is below the expected trajectory and the deadline is approaching."
                      : "Flagged for review — check contribution balance."}
                  </p>
                </div>
                <Badge tone="rose">REVIEW</Badge>
              </button>
            ))}
        </section>

        <section className="t-card t-deadlines">
          <div className="t-card-head">
            <div>
              <h2>Upcoming deadlines</h2>
              <p>Next 14 days</p>
            </div>
          </div>
          {visibleGroups.length === 0 && (
            <p className="t-empty-copy">No upcoming deadlines.</p>
          )}
          {visibleGroups.map((group, index) => {
            const { day, month } = formatDue(group);
            return (
              <div key={group._id}>
                <span>
                  <b>{day}</b>
                  <small>{month}</small>
                </span>
                <div>
                  <b>{group.task ?? group.name ?? "—"}</b>
                  <small>{group.code ?? "—"}</small>
                </div>
                {index < 2 && <i />}
              </div>
            );
          })}
        </section>
      </div>
    </>
  );
}
