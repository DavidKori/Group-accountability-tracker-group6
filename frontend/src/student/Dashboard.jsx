import { useMemo } from "react";
import {
  Badge,
  Button,
  Icon,
  PageHeader,
  Progress,
  StatCard,
} from "../components/AppUI.jsx";
import ActivityTimeline from "./ActivityTimeline.jsx";
import { useUser } from "../context/userContext.jsx";

const PROJECT_COLORS = ["blue", "teal", "amber", "indigo"];

const greetingFor = (date) => {
  const hour = date.getHours();
  if (hour < 12) return "Good morning";
  if (hour < 18) return "Good afternoon";
  return "Good evening";
};

// Canonical subtask statuses
const OPEN_STATUSES = ["todo", "in-progress", "in-review"];
const DONE = ["done"];

const statusLabel = (raw) => {
  const v = String(raw ?? "todo").toLowerCase();
  if (v === "done" || v === "complete" || v === "completed") return "Complete";
  if (v === "in-review" || v === "review" || v === "submitted")
    return "In review";
  if (v === "in-progress") return "In progress";
  if (v === "revision" || v === "changes_requested") return "Revision required";
  if (v === "todo") return "Assigned";
  return raw ?? "Assigned";
};

const statusTone = (raw) => {
  const label = statusLabel(raw);
  if (label === "Revision required") return "rose";
  if (label === "In review") return "blue";
  if (label === "Assigned") return "slate";
  if (label === "In progress") return "amber";
  if (label === "Complete") return "teal";
  return "slate";
};

// Progress for a subtask, derived from status
const progressOf = (status) => {
  const v = String(status ?? "").toLowerCase();
  if (DONE.includes(v)) return 100;
  if (v === "in-review") return 75;
  if (v === "in-progress") return 40;
  return 0;
};

const formatDue = (value) => {
  if (!value) return "No deadline";
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? String(value)
    : date.toLocaleDateString("en-US", {
        month: "short",
        day: "numeric",
      });
};

export default function Dashboard({
  tasks = [],
  projects = [],
  openTask,
  openProject,
  setActive,
  openJoin,
  notify,
}) {
  const { user } = useUser();
  const firstName = user?.name?.split(" ")[0] ?? "there";

  // Open tasks = anything not complete
  const openTasks = useMemo(
    () =>
      tasks.filter((t) => !DONE.includes(String(t.status ?? "").toLowerCase())),
    [tasks],
  );

  // Priority = open tasks sorted by dueDate (soonest first, undated last)
  const priorityTasks = useMemo(
    () =>
      [...openTasks].sort((a, b) => {
        const da = a.dueDate ? new Date(a.dueDate).getTime() : Infinity;
        const db = b.dueDate ? new Date(b.dueDate).getTime() : Infinity;
        return da - db;
      }),
    [openTasks],
  );

  const stats = useMemo(() => {
    const endOfToday = new Date();
    endOfToday.setHours(23, 59, 59, 999);

    const needAttention = openTasks.filter((task) => {
      const date = new Date(task.dueDate);
      return (
        task.dueDate && !Number.isNaN(date.getTime()) && date <= endOfToday
      );
    }).length;

    const completed = tasks.filter((t) =>
      DONE.includes(String(t.status ?? "").toLowerCase()),
    ).length;

    const score = tasks.length
      ? Math.round((completed / tasks.length) * 100)
      : 0;

    // Group average progress across projects
    const groupAverage = projects.length
      ? Math.round(
          projects.reduce((sum, p) => {
            const subtasks = Array.isArray(p.subtasks) ? p.subtasks : [];
            if (!subtasks.length) return sum + (p.progress ?? 0);
            const doneCount = subtasks.filter((s) =>
              DONE.includes(String(s.status ?? "").toLowerCase()),
            ).length;
            return sum + Math.round((doneCount / subtasks.length) * 100);
          }, 0) / projects.length,
        )
      : 0;

    const courses = new Set(
      projects.map((p) => p.project?.course ?? p.code).filter(Boolean),
    ).size;

    return { needAttention, completed, score, groupAverage, courses };
  }, [tasks, openTasks, projects]);

  // Weekly completions (Mon–Sun)
  const weekly = useMemo(() => {
    const start = new Date();
    start.setHours(0, 0, 0, 0);
    start.setDate(start.getDate() - ((start.getDay() + 6) % 7));
    const previousStart = new Date(start);
    previousStart.setDate(previousStart.getDate() - 7);

    const days = [0, 0, 0, 0, 0, 0, 0];
    let lastWeek = 0;

    tasks.forEach((task) => {
      if (!DONE.includes(String(task.status ?? "").toLowerCase())) return;
      const date = new Date(task.completedAt ?? task.updatedAt);
      if (Number.isNaN(date.getTime())) return;
      if (date >= start) days[(date.getDay() + 6) % 7] += 1;
      else if (date >= previousStart) lastWeek += 1;
    });

    const total = days.reduce((a, b) => a + b, 0);
    const peak = Math.max(...days, 1);
    return { days, total, lastWeek, peak };
  }, [tasks]);

  const weeklyNote = !weekly.total
    ? "No tasks completed yet this week"
    : !weekly.lastWeek
      ? "Up from none last week"
      : weekly.total >= weekly.lastWeek
        ? `${Math.round(((weekly.total - weekly.lastWeek) / weekly.lastWeek) * 100)}% more than last week`
        : `${Math.round(((weekly.lastWeek - weekly.total) / weekly.lastWeek) * 100)}% fewer than last week`;

  // Resolve a project card's "tasks" label from its embedded subtasks
  const projectTasksLabel = (project) => {
    const subtasks = Array.isArray(project.subtasks) ? project.subtasks : [];
    if (!subtasks.length) return "0 of 0";
    const doneCount = subtasks.filter((s) =>
      DONE.includes(String(s.status ?? "").toLowerCase()),
    ).length;
    return `${doneCount} of ${subtasks.length}`;
  };

  const projectProgress = (project) => {
    const subtasks = Array.isArray(project.subtasks) ? project.subtasks : [];
    if (!subtasks.length) return project.progress ?? 0;
    const doneCount = subtasks.filter((s) =>
      DONE.includes(String(s.status ?? "").toLowerCase()),
    ).length;
    return Math.round((doneCount / subtasks.length) * 100);
  };

  return (
    <>
      <PageHeader
        eyebrow="MEMBER WORKSPACE"
        title={`${greetingFor(new Date())}, ${firstName}`}
        description="Your priorities, progress, and contribution record in one place."
        actions={
          <>
            <Button variant="secondary" onClick={openJoin}>
              <Icon name="plus" /> Join project
            </Button>
            <Button onClick={() => setActive("Assigned tasks")}>
              View my tasks <Icon name="arrow" />
            </Button>
          </>
        }
      />

      <div className="stats-grid">
        <StatCard
          icon="tasks"
          label="Tasks due"
          value={openTasks.length}
          detail={
            stats.needAttention
              ? `${stats.needAttention} need attention today`
              : "Nothing due today"
          }
          tone="cyan"
        />
        <StatCard
          icon="check"
          label="Completed"
          value={stats.completed}
          detail={`Across ${projects.length} project${projects.length === 1 ? "" : "s"}`}
          tone="green"
        />
        <StatCard
          icon="chart"
          label="Contribution score"
          value={`${stats.score}%`}
          detail={
            !tasks.length
              ? "No tasks assigned yet"
              : stats.score >= stats.groupAverage
                ? `${stats.score - stats.groupAverage}% above group average`
                : `${stats.groupAverage - stats.score}% below group average`
          }
          tone="blue"
        />
        <StatCard
          icon="projects"
          label="Active groups"
          value={projects.length}
          detail={
            stats.courses
              ? `Across ${stats.courses} course${stats.courses === 1 ? "" : "s"}`
              : "Join a project to get started"
          }
          tone="amber"
        />
      </div>

      <div className="dashboard-grid">
        <section className="card">
          <div className="card-header">
            <div>
              <h2>Priority tasks</h2>
              <p>Accept new work and keep current tasks moving</p>
            </div>
            <button
              className="text-button"
              onClick={() => setActive("Assigned tasks")}
            >
              All tasks <Icon name="arrow" size={15} />
            </button>
          </div>
          <div className="task-list">
            {priorityTasks.slice(0, 4).map((task) => (
              <TaskRow key={task._id} task={task} open={() => openTask(task)} />
            ))}
            {!priorityTasks.length && (
              <div className="empty-state">
                <Icon name="check" size={30} />
                <h3>No open tasks</h3>
                <p>Your group leader will notify you when work is available.</p>
              </div>
            )}
          </div>
        </section>

        <div className="stack">
          <section className="contribution-card">
            <small>YOUR CONTRIBUTION THIS WEEK</small>
            <h2>
              {weekly.total} task{weekly.total === 1 ? "" : "s"} completed
            </h2>
            <p>{weeklyNote}</p>
            <div className="mini-bars">
              {weekly.days.map((count, index) => (
                <i
                  key={index}
                  style={{
                    height: `${Math.max(
                      8,
                      Math.round((count / weekly.peak) * 100),
                    )}%`,
                  }}
                />
              ))}
            </div>
            <div className="day-labels">
              {["M", "T", "W", "T", "F", "S", "S"].map((day, index) => (
                <span key={index}>{day}</span>
              ))}
            </div>
          </section>

          <section className="card compact-card">
            <div className="card-header">
              <div>
                <h2>Recent activity</h2>
                <p>Your latest project updates</p>
              </div>
            </div>
            <ActivityTimeline compact />
            <button
              className="wide-text-button"
              onClick={() => setActive("Activity")}
            >
              View complete activity
            </button>
          </section>
        </div>
      </div>

      <section className="card project-strip">
        <div className="card-header">
          <div>
            <h2>My groups</h2>
            <p>Progress across the groups you belong to</p>
          </div>
          <button
            className="text-button"
            onClick={() => setActive("My projects")}
          >
            View all
          </button>
        </div>
        <div className="project-mini-grid">
          {projects.map((project, index) => {
            const name = project.name ?? "Untitled group";
            const code = project.code ?? project.project?.course ?? "";
            const leaderName =
              typeof project.leader === "object" ? project.leader?.name : null;
            const progress = projectProgress(project);
            const tasksLabel = projectTasksLabel(project);

            return (
              <article key={project._id}>
                <div className="project-title">
                  <span
                    className={`project-mark mark-${
                      project.color ??
                      PROJECT_COLORS[index % PROJECT_COLORS.length]
                    }`}
                  >
                    <Icon name="projects" />
                  </span>
                  <div>
                    <h3>{name}</h3>
                    <small>
                      {code ? `${code} · ` : ""}Led by {leaderName ?? "—"}
                    </small>
                  </div>
                </div>
                <div className="project-progress-label">
                  <span>{tasksLabel} tasks</span>
                  <b>{progress}%</b>
                </div>
                <Progress value={progress} />
                <button
                  onClick={() =>
                    openProject
                      ? openProject(project)
                      : notify?.(`${name} opened`)
                  }
                >
                  Open group <Icon name="arrow" size={15} />
                </button>
              </article>
            );
          })}
          {!projects.length && (
            <div className="empty-state">
              <Icon name="projects" size={30} />
              <h3>No groups yet</h3>
              <p>
                Join a project with an invitation code from your group leader.
              </p>
            </div>
          )}
        </div>
      </section>
    </>
  );
}

export function TaskRow({ task, open }) {
  const tone = statusTone(task.status);
  const label = statusLabel(task.status);
  const progress = progressOf(task.status);

  return (
    <button className="task-row" onClick={open}>
      <span className={`task-check ${progress === 100 ? "done" : ""}`}>
        <Icon name="check" size={14} />
      </span>
      <div className="task-row-main">
        <h3>{task.title ?? "Untitled task"}</h3>
        <p>
          {task.groupName ?? "Group"} · Due {formatDue(task.dueDate)}
        </p>
        <Progress value={progress} tone={tone === "rose" ? "rose" : "teal"} />
      </div>
      <div className="task-row-end">
        <Badge tone={tone}>{label}</Badge>
        <span>{progress}%</span>
        <Icon name="arrow" size={16} />
      </div>
    </button>
  );
}
