import { useEffect, useMemo, useState } from "react";
import { Toast, Workspace } from "../components/AppUI.jsx";
import Dashboard from "./Dashboard.jsx";
import TasksPage from "./Tasks.jsx";
import ProjectsPage, { ProjectDetail } from "./Projects.jsx";
import ActivityPage from "./Activity.jsx";
import ContributionsPage from "./Contributions.jsx";
import NotificationsPage from "./Notifications.jsx";
import Settings from "./Settings.jsx";
import TaskWorkspace from "./TaskWorkspace.jsx";
import JoinProjectModal from "./JoinProjectModal.jsx";
import { useUser } from "../context/userContext.jsx";
import { useGroup } from "../context/groupContext.jsx";
import { useAssessment } from "../context/assesmentContext.jsx";
import { useNotification } from "../context/notificationContext.jsx";
import api from "../api/axios.js";
import {
  Routes,
  Route,
  Navigate,
  useNavigate,
  useLocation,
} from "react-router-dom";

const routes = {
  Dashboard: "/student",
  "Assigned tasks": "/student/tasks",
  "My projects": "/student/projects",
  Activity: "/student/activity",
  Contributions: "/student/contributions",
  Notifications: "/student/notifications",
  Settings: "/student/settings",
};

const memberNav = [
  ["Dashboard", "home"],
  ["Assigned tasks", "tasks"],
  ["My projects", "projects"],
  ["Activity", "activity"],
  ["Contributions", "chart"],
  ["Notifications", "bell"],
  ["Settings", "settings"],
];

const modalSection = {
  task: "Assigned tasks",
  project: "My projects",
  join: "My projects",
};

const STATUS_LABELS = {
  todo: "Assigned",
  "in-progress": "In progress",
  "in-review": "In review",
  done: "Complete",
};

export default function StudentWorkspace({ logout }) {
  const navigate = useNavigate();
  const location = useLocation();

  const [toast, setToast] = useState("");
  const [taskFilter, setTaskFilter] = useState("All");

  const { user } = useUser();
  const { groups, fetchGroups } = useGroup();
  const { fetchAssessments } = useAssessment();
  const {
    notifications,
    unreadCount,
    fetchNotifications,
    fetchUnreadCount,
    markAllRead,
  } = useNotification();

  const active =
    Object.entries(routes).find(
      ([, path]) =>
        location.pathname === path || location.pathname.startsWith(path + "/"),
    )?.[0] ?? "Dashboard";

  const pathParts = location.pathname.split("/").filter(Boolean);
  const modal =
    pathParts[0] === "student" && pathParts[2] ? pathParts[2] : null;
  const selectedId = pathParts[3] ?? null;

  const myGroups = useMemo(() => {
    if (!groups || !user?._id) return [];
    const uid = String(user._id);
    return groups.filter(
      (g) =>
        String(g.leader?._id ?? g.leader) === uid ||
        (g.groupMembers || []).some((m) => String(m._id ?? m) === uid),
    );
  }, [groups, user?._id]);

  const mySubtasks = useMemo(() => {
    if (!user?._id) return [];
    const uid = String(user._id);
    const list = [];
    for (const g of myGroups) {
      for (const s of g.subtasks ?? []) {
        if (String(s.assignee?._id ?? s.assignee) === uid) {
          list.push({
            ...s,
            groupId: g._id,
            groupName: g.name,
            groupCode: g.code,
            groupLeaderId: g.leader?._id ?? g.leader,
          });
        }
      }
    }
    return list;
  }, [myGroups, user?._id]);

  const mySubtasksForUi = useMemo(
    () =>
      mySubtasks.map((s) => ({
        ...s,
        due: s.dueDate
          ? new Date(s.dueDate).toLocaleDateString("en-US", {
              month: "short",
              day: "numeric",
            })
          : "—",
        project: s.groupName,
        code: s.groupCode ?? "",
        progress:
          s.status === "done"
            ? 100
            : s.status === "in-review"
              ? 75
              : s.status === "in-progress"
                ? 40
                : 0,
        status: STATUS_LABELS[s.status] ?? "Assigned",
      })),
    [mySubtasks],
  );

  const selected = useMemo(() => {
    if (!selectedId) return null;
    if (modal === "task") {
      return (
        mySubtasks.find((s) => String(s._id) === String(selectedId)) ?? null
      );
    }
    if (modal === "project") {
      return myGroups.find((g) => String(g._id) === String(selectedId)) ?? null;
    }
    return null;
  }, [modal, selectedId, mySubtasks, myGroups]);

  const notify = (message) => {
    setToast(message);
    window.setTimeout(() => setToast(""), 2400);
  };

  const openModal = (name, item = null) => {
    const section = modalSection[name] ?? active;
    const base = `${routes[section]}/${name}`;
    const id = item?._id ?? item?.id ?? null;
    navigate(id ? `${base}/${id}` : base);
  };

  const closeModal = () => {
    const base =
      pathParts[0] === "student" && pathParts[1]
        ? `/student/${pathParts[1]}`
        : routes[active];
    navigate(base);
  };

  useEffect(() => {
    fetchGroups?.();
    fetchAssessments?.();
    fetchNotifications?.();
    fetchUnreadCount?.();
  }, [fetchGroups, fetchAssessments, fetchNotifications, fetchUnreadCount]);

  const loadGroups = async () => {
    await fetchGroups?.();
  };

  const handleJoin = async (project) => {
    try {
      await api.post(`/groups/${project._id}/members`, {
        userId: user._id,
      });
      await loadGroups();
      closeModal();
      notify(`Joined ${project.name}`);
    } catch {
      notify("Failed to join project");
    }
  };

  return (
    <Workspace
      role="member"
      routes={routes}
      active={active}
      setActive={(label) => navigate(routes[label])}
      nav={memberNav.map((item) =>
        item[0] === "Notifications" ? [...item, unreadCount ?? 0] : item,
      )}
      logout={logout}
    >
      <main className="workspace-content">
        <Routes>
          <Route index element={<Navigate to="/student" replace />} />

          <Route
            path="student"
            element={
              <Dashboard
                tasks={mySubtasks}
                projects={myGroups}
                openTask={(task) => openModal("task", task)}
                openProject={(g) => openModal("project", g)}
                setActive={(label) => navigate(routes[label])}
                openJoin={() => openModal("join")}
                notify={notify}
              />
            }
          />

          <Route
            path="student/tasks"
            element={
              <TasksPage
                tasks={mySubtasksForUi}
                filter={taskFilter}
                setFilter={setTaskFilter}
                openTask={(task) => openModal("task", task)}
              />
            }
          />
          <Route
            path="student/tasks/:modalName"
            element={
              <TasksPage
                tasks={mySubtasksForUi}
                filter={taskFilter}
                setFilter={setTaskFilter}
                openTask={(task) => openModal("task", task)}
              />
            }
          />
          <Route
            path="student/tasks/:modalName/:id"
            element={
              <TasksPage
                tasks={mySubtasksForUi}
                filter={taskFilter}
                setFilter={setTaskFilter}
                openTask={(task) => openModal("task", task)}
              />
            }
          />

          <Route
            path="student/projects"
            element={
              <ProjectsPage
                projects={myGroups}
                tasks={mySubtasksForUi}
                openProject={(g) => openModal("project", g)}
                openJoin={() => openModal("join")}
              />
            }
          />
          <Route
            path="student/projects/:modalName"
            element={
              <ProjectsPage
                projects={myGroups}
                tasks={mySubtasksForUi}
                openProject={(g) => openModal("project", g)}
                openJoin={() => openModal("join")}
              />
            }
          />
          <Route
            path="student/projects/:modalName/:id"
            element={
              <ProjectsPage
                projects={myGroups}
                tasks={mySubtasksForUi}
                openProject={(g) => openModal("project", g)}
                openJoin={() => openModal("join")}
              />
            }
          />

          <Route path="student/activity" element={<ActivityPage />} />
          <Route
            path="student/contributions"
            element={<ContributionsPage notify={notify} />}
          />
          <Route
            path="student/notifications"
            element={
              <NotificationsPage
                notifications={notifications || []}
                onMarkAllRead={markAllRead}
              />
            }
          />
          <Route
            path="student/settings"
            element={<Settings role="member" notify={notify} />}
          />

          <Route
            path="lecturer/*"
            element={<Navigate to="/student" replace />}
          />
          <Route path="leader/*" element={<Navigate to="/student" replace />} />
          <Route
            path="student/*"
            element={<Navigate to="/student" replace />}
          />
        </Routes>
      </main>

      {modal === "join" && (
        <JoinProjectModal close={closeModal} join={handleJoin} />
      )}

      {modal === "task" && selected && (
        <TaskWorkspace
          key={selectedId}
          task={selected}
          close={closeModal}
          notify={notify}
          onUpdated={async () => {
            await loadGroups();
          }}
        />
      )}

      {modal === "project" && selected && (
        <ProjectDetail
          key={selectedId}
          project={selected}
          tasks={(selected.subtasks ?? []).filter(
            (s) => String(s.assignee?._id ?? s.assignee) === String(user?._id),
          )}
          close={closeModal}
          openTask={(task) => {
            closeModal();
            openModal("task", { ...task, groupId: selected._id });
          }}
        />
      )}

      {toast && <Toast message={toast} />}
    </Workspace>
  );
}
