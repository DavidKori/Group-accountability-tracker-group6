import { useMemo, useState } from "react";
import { useUser } from "../context/userContext.jsx";
import {
  LAvatar,
  LBadge,
  LButton,
  LField,
  LIcon,
  LProgress,
  LSelect,
  LeaderModal,
} from "../components/LeaderUI.jsx";
import api from "../api/axios.js";
import "../styles/lecturer.css";
// ---- shared helpers ----
const DONE = ["done", "complete", "completed"];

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

// Preserve paragraph structure but make the output safe for React.
// Any script/style tags get stripped; paragraphs, lists, bold, italics
// survive.
const sanitizeHtml = (html) => {
  const raw = String(html ?? "");
  // Strip script/style/event handlers first
  const cleaned = raw
    .replace(/<script[\s\S]*?<\/script>/gi, "")
    .replace(/<style[\s\S]*?<\/style>/gi, "")
    .replace(/\son\w+\s*=\s*"[^"]*"/gi, "")
    .replace(/\son\w+\s*=\s*'[^']*'/gi, "")
    .replace(/\son\w+\s*=\s*[^\s>]+/gi, "");
  return cleaned;
};

const hasVisibleContent = (html) =>
  String(html ?? "")
    .replace(/<[^>]*>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/\s+/g, " ")
    .trim().length > 0;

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

const initialsOf = (name) =>
  name
    ? name
        .split(" ")
        .map((part) => part[0])
        .join("")
        .slice(0, 2)
        .toUpperCase()
    : "?";

const capitalize = (text) =>
  text ? String(text).charAt(0).toUpperCase() + String(text).slice(1) : "";

const toDateInput = (value) => {
  const date = new Date(value);
  return value && !Number.isNaN(date.getTime())
    ? date.toISOString().slice(0, 10)
    : "";
};

const formatDue = (value) => {
  if (!value) return "No deadline";
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? String(value)
    : date.toLocaleDateString("en-US", { month: "short", day: "numeric" });
};

const STATUS_TO_LABEL = {
  todo: "To do",
  "in-progress": "In progress",
  "in-review": "In review",
  review: "In review",
  submitted: "In review",
  revision: "Revision",
  changes_requested: "Revision",
  done: "Complete",
  complete: "Complete",
  completed: "Complete",
};
const LABEL_TO_STATUS = {
  "To do": "todo",
  "In progress": "in-progress",
  "In review": "in-review",
  Revision: "revision",
  Complete: "done",
};
const statusLabel = (raw) =>
  STATUS_TO_LABEL[String(raw ?? "todo").toLowerCase()] ?? "To do";

const fileName = (file) =>
  typeof file === "string"
    ? file
    : (file?.originalName ?? file?.name ?? file?.filename ?? "file");

const idOf = (ref) => String(ref?._id ?? ref ?? "");

// ---------- TaskModal ----------
export function TaskModal({ task, members, close, save }) {
  const [form, setForm] = useState(() =>
    task
      ? {
          title: task.title ?? task.name ?? "",
          description: task.description ?? "",
          assignee: idOf(task.assignee),
          due: toDateInput(task.dueDate ?? task.deadline ?? task.due),
          priority: capitalize(task.priority) || "Medium",
          status: statusLabel(task.status),
        }
      : {
          title: "",
          description: "",
          assignee: idOf(members[0]),
          due: "",
          priority: "Medium",
          status: "To do",
        },
  );
  const [notifyMember, setNotifyMember] = useState(true);
  const change = (key, value) =>
    setForm((current) => ({ ...current, [key]: value }));

  const submit = () =>
    save({
      title: form.title,
      description: form.description,
      assignee: form.assignee || null,
      dueDate: form.due,
      priority: form.priority.toLowerCase(),
      status: LABEL_TO_STATUS[form.status] ?? "todo",
      notifyAssignee: notifyMember,
    });

  return (
    <LeaderModal
      title={task ? "Edit project task" : "Create a new task"}
      subtitle="Define clear ownership, requirements, and a deadline."
      close={close}
      footer={
        <>
          <LButton kind="secondary" onClick={close}>
            Cancel
          </LButton>
          <LButton disabled={!form.title || !form.due} onClick={submit}>
            {task ? "Save changes" : "Create and assign"}
          </LButton>
        </>
      }
    >
      <div className="l-form-stack">
        <LField
          label="Task title"
          value={form.title}
          onChange={(event) => change("title", event.target.value)}
          placeholder="What needs to be completed?"
        />
        <label className="l-field">
          <span>Description and acceptance criteria</span>
          <textarea
            value={form.description}
            onChange={(event) => change("description", event.target.value)}
            placeholder="Add context, requirements, and what good work looks like..."
          />
        </label>
        <div className="l-form-grid">
          <LSelect
            label="Assign to"
            value={form.assignee}
            onChange={(event) => change("assignee", event.target.value)}
          >
            <option value="">No assignee</option>
            {members.map((member) => (
              <option key={member._id} value={member._id}>
                {member.name}
              </option>
            ))}
          </LSelect>
          <LField
            label="Deadline"
            type="date"
            value={form.due}
            onChange={(event) => change("due", event.target.value)}
          />
        </div>
        <div className="l-form-grid">
          <LSelect
            label="Priority"
            value={form.priority}
            onChange={(event) => change("priority", event.target.value)}
          >
            <option>Low</option>
            <option>Medium</option>
            <option>High</option>
          </LSelect>
          <LSelect
            label="Status"
            value={form.status}
            onChange={(event) => change("status", event.target.value)}
          >
            <option>To do</option>
            <option>In progress</option>
            <option>In review</option>
            <option>Revision</option>
            <option>Complete</option>
          </LSelect>
        </div>
        <label className="l-check">
          <input
            type="checkbox"
            checked={notifyMember}
            onChange={(event) => setNotifyMember(event.target.checked)}
          />{" "}
          Notify the assigned member by email and in-app alert
        </label>
      </div>
    </LeaderModal>
  );
}

// ---------- InviteModal ----------
export function InviteModal({ close, invite, inviteCode }) {
  const { students } = useUser();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [role, setRole] = useState("Member");
  const existing = useMemo(
    () =>
      (students || []).find(
        (student) =>
          email &&
          String(student.email ?? "").toLowerCase() ===
            email.trim().toLowerCase(),
      ) ?? null,
    [students, email],
  );
  const copyCode = () => navigator.clipboard?.writeText(inviteCode);
  return (
    <LeaderModal
      title="Invite a team member"
      subtitle="Add someone by email or share the project code."
      close={close}
      footer={
        <>
          <LButton kind="secondary" onClick={close}>
            Cancel
          </LButton>
          <LButton
            disabled={!name || !email}
            onClick={() =>
              invite({
                name: existing?.name ?? name,
                email: email.trim(),
                role,
                userId: existing?._id,
              })
            }
          >
            Send invitation
          </LButton>
        </>
      }
    >
      <div className="l-form-stack">
        <LField
          label="Full name"
          value={name}
          onChange={(event) => setName(event.target.value)}
          placeholder="Member's full name"
        />
        <LField
          label="University email"
          type="email"
          value={email}
          onChange={(event) => setEmail(event.target.value)}
          placeholder="name@university.edu"
        />
        {email && !existing && (
          <p className="l-empty-copy">
            No registered student found with this email yet.
          </p>
        )}
        <LSelect
          label="Project role"
          value={role}
          onChange={(event) => setRole(event.target.value)}
        >
          <option>Member</option>
          <option>Researcher</option>
          <option>Data analyst</option>
          <option>Designer</option>
          <option>Writer</option>
        </LSelect>
        {inviteCode && (
          <div className="l-invite-code">
            <div>
              <small>PROJECT INVITE CODE</small>
              <b>{inviteCode}</b>
              <p>Anyone with this code can request to join.</p>
            </div>
            <LButton kind="secondary" onClick={copyCode}>
              Copy code
            </LButton>
          </div>
        )}
      </div>
    </LeaderModal>
  );
}

// ---------- MemberModal ----------
export function MemberModal({ member, tasks = [], close, reassign, remove }) {
  const stats = useMemo(() => {
    const completed = tasks.filter((task) =>
      DONE.includes(String(task.status).toLowerCase()),
    ).length;
    const contribution = tasks.length
      ? Math.round((completed / tasks.length) * 100)
      : 0;
    const tracked = tasks.reduce(
      (sum, task) => sum + (Number(task.hours ?? task.hoursSpent) || 0),
      0,
    );
    return {
      completed,
      contribution,
      hours: tracked ? `${Math.round(tracked * 10) / 10}h` : "—",
      status:
        tasks.length > 0 && contribution < 30 ? "Needs support" : "Active",
    };
  }, [tasks]);
  const role = capitalize(member.role) || "Member";
  return (
    <LeaderModal
      title={member.name}
      subtitle={`${role} · ${member.email ?? ""}`}
      close={close}
    >
      <div className="l-member-detail">
        <div className="l-member-detail-head">
          <LAvatar initials={initialsOf(member.name)} />
          <div>
            <b>{stats.contribution}% contribution score</b>
            <LProgress value={stats.contribution} />
          </div>
          <LBadge tone={stats.status === "Needs support" ? "rose" : "green"}>
            {stats.status}
          </LBadge>
        </div>
        <div className="l-member-detail-stats">
          <span>
            <b>{tasks.length}</b>
            <small>Assigned</small>
          </span>
          <span>
            <b>{stats.completed}</b>
            <small>Completed</small>
          </span>
          <span>
            <b>{stats.hours}</b>
            <small>Tracked</small>
          </span>
        </div>
        <h3>Current assignments</h3>
        {tasks.length ? (
          tasks.map((task) => (
            <div className="l-mini-task" key={task._id ?? task.id}>
              <span>
                <b>{task.title ?? task.name}</b>
                <small>
                  Due {formatDue(task.dueDate ?? task.deadline ?? task.due)}
                </small>
              </span>
              <LBadge>{statusLabel(task.status)}</LBadge>
            </div>
          ))
        ) : (
          <p className="l-empty-copy">This member has no assigned tasks.</p>
        )}
        <div className="l-member-detail-actions">
          <LButton kind="secondary" onClick={reassign}>
            <LIcon name="edit" /> Reassign work
          </LButton>
          <LButton kind="danger" onClick={remove}>
            <LIcon name="trash" /> Remove member
          </LButton>
        </div>
      </div>
    </LeaderModal>
  );
}

// ---------- ReassignModal ----------
export function ReassignModal({ member, members, tasks, close, save }) {
  const memberTasks = tasks.filter(
    (task) => idOf(task.assignee) === String(member._id),
  );
  const [taskId, setTaskId] = useState(memberTasks[0]?._id ?? "");
  const others = members.filter(
    (item) => String(item._id) !== String(member._id),
  );
  const [assignee, setAssignee] = useState(others[0]?._id ?? "");
  return (
    <LeaderModal
      title="Change task assignment"
      subtitle={`Move work currently assigned to ${member.name}.`}
      close={close}
      footer={
        <>
          <LButton kind="secondary" onClick={close}>
            Cancel
          </LButton>
          <LButton
            disabled={!taskId || !assignee}
            onClick={() => save(taskId, assignee)}
          >
            Reassign task
          </LButton>
        </>
      }
    >
      <LSelect
        label="Task to move"
        value={taskId}
        onChange={(event) => setTaskId(event.target.value)}
      >
        {memberTasks.map((task) => (
          <option value={task._id} key={task._id}>
            {task.title ?? task.name}
          </option>
        ))}
      </LSelect>
      <LSelect
        label="New assignee"
        value={assignee}
        onChange={(event) => setAssignee(event.target.value)}
      >
        {others.map((item) => (
          <option key={item._id} value={item._id}>
            {item.name}
          </option>
        ))}
      </LSelect>
    </LeaderModal>
  );
}

// ---------- ReviewModal (the one that needed the fix) ----------
export function ReviewModal({
  review,
  members = [],
  close,
  notify,
  onRefresh,
}) {
  const [feedback, setFeedback] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  if (!review) return null;

  const assigneeId = idOf(review.assignee);
  const assigneeObj =
    typeof review.assignee === "object" && review.assignee?._id
      ? review.assignee
      : (members.find((m) => String(m._id) === assigneeId) ?? null);
  const assigneeName = assigneeObj?.name ?? "Unassigned";
  const assigneeInitials = initialsOf(assigneeName);
  const assigneeEmail = assigneeObj?.email ?? "";

  const status = review.status;
  const isPending = status === "in-review";

  const safeContent = sanitizeHtml(review.content);
  const safeDescription = sanitizeHtml(review.description);
  const hasContent = hasVisibleContent(safeContent);
  const hasDescription = hasVisibleContent(safeDescription);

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
    <LeaderModal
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
      {error && <div className="rm-error">{error}</div>}

      <div className="rm-assignee">
        <LAvatar initials={assigneeInitials} />
        <div className="rm-assignee-info">
          <b>{assigneeName}</b>
          <small>{assigneeEmail || "Assigned member"}</small>
        </div>
        <div className="rm-assignee-badges">
          <LBadge tone={STATUS_TONE[status] ?? "slate"}>
            {STATUS_LABEL[status] ?? status}
          </LBadge>
          <LBadge tone="slate">
            {(review.priority ?? "medium").toUpperCase()}
          </LBadge>
        </div>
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

      {hasDescription && (
        <>
          <h3 className="l-section-label">Task brief</h3>
          <div
            className="rm-content-block rm-content-block--brief"
            dangerouslySetInnerHTML={{ __html: safeDescription }}
          />
        </>
      )}

      <h3 className="l-section-label">Submitted work</h3>
      {hasContent ? (
        <div
          className="rm-content-block"
          dangerouslySetInnerHTML={{ __html: safeContent }}
        />
      ) : (
        <div className="rm-empty">
          The member has not written any content yet.
        </div>
      )}

      {review.comment && String(review.comment).trim() && (
        <>
          <h3 className="l-section-label">Member note</h3>
          <div className="rm-note">{review.comment}</div>
        </>
      )}

      {isPending && (
        <>
          <h3 className="l-section-label">
            Feedback to member (required for revision)
          </h3>
          <textarea
            className="rm-feedback"
            value={feedback}
            onChange={(e) => setFeedback(e.target.value)}
            placeholder="What needs to change? Be specific so the member can act on it."
          />

          <div className="rm-info">
            <LIcon name="shield" size={14} />
            <span>
              Approving marks the subtask complete and locks it for the member.
              Requesting changes sends it back to their work area with your
              feedback.
            </span>
          </div>
        </>
      )}
    </LeaderModal>
  );
}
// export function ReviewModal({
//   review,
//   members = [],
//   close,
//   notify,
//   onRefresh,
// }) {
//   const [feedback, setFeedback] = useState("");
//   const [busy, setBusy] = useState(false);
//   const [error, setError] = useState("");

//   if (!review) return null;

//   const assigneeId = idOf(review.assignee);
//   const assigneeObj =
//     typeof review.assignee === "object" && review.assignee?._id
//       ? review.assignee
//       : (members.find((m) => String(m._id) === assigneeId) ?? null);
//   const assigneeName = assigneeObj?.name ?? "Unassigned";
//   const assigneeInitials = initialsOf(assigneeName);
//   const assigneeEmail = assigneeObj?.email ?? "";

//   const status = review.status;
//   const isPending = status === "in-review";

//   const safeContent = sanitizeHtml(review.content);
//   const safeDescription = sanitizeHtml(review.description);
//   const hasContent = hasVisibleContent(safeContent);
//   const hasDescription = hasVisibleContent(safeDescription);

//   const callUpdate = async (payload, successMsg) => {
//     setBusy(true);
//     setError("");
//     try {
//       await api.put(`/subtasks/${review._id}`, payload);
//       notify?.(successMsg);
//       if (onRefresh) await onRefresh();
//       close();
//     } catch (err) {
//       setError(errorText(err, "Update failed"));
//     } finally {
//       setBusy(false);
//     }
//   };

//   const approve = () =>
//     callUpdate({ status: "done" }, `Approved "${review.title}"`);

//   const requestChanges = () => {
//     if (!feedback.trim()) {
//       setError("Add feedback before requesting changes.");
//       return;
//     }
//     return callUpdate(
//       { status: "in-progress", comment: feedback.trim() },
//       `Sent "${review.title}" back for revision`,
//     );
//   };

//   return (
//     <LeaderModal
//       wide
//       title={review.title ?? "Review submission"}
//       subtitle={`${assigneeName} · ${
//         STATUS_LABEL[status] ?? status
//       } · Due ${formatDate(review.dueDate)}`}
//       close={close}
//       footer={
//         isPending ? (
//           <>
//             <LButton kind="secondary" onClick={close} disabled={busy}>
//               Close
//             </LButton>
//             <LButton kind="secondary" onClick={requestChanges} disabled={busy}>
//               <LIcon name="edit" /> Request changes
//             </LButton>
//             <LButton onClick={approve} disabled={busy}>
//               <LIcon name="check" /> {busy ? "Working…" : "Approve & complete"}
//             </LButton>
//           </>
//         ) : (
//           <LButton kind="secondary" onClick={close}>
//             Close
//           </LButton>
//         )
//       }
//     >
//       {error && <p className="form-error">{error}</p>}

//       <div
//         style={{
//           display: "flex",
//           alignItems: "center",
//           gap: 12,
//           padding: 12,
//           background: "#f6f9fd",
//           border: "1px solid #e0e8f2",
//           borderRadius: 10,
//           marginBottom: 14,
//         }}
//       >
//         <LAvatar initials={assigneeInitials} />
//         <div style={{ flex: 1 }}>
//           <b style={{ display: "block", fontSize: 14 }}>{assigneeName}</b>
//           <small style={{ color: "#6d7886", fontSize: 12 }}>
//             {assigneeEmail || "Assigned member"}
//           </small>
//         </div>
//         <LBadge tone={STATUS_TONE[status] ?? "slate"}>
//           {STATUS_LABEL[status] ?? status}
//         </LBadge>
//         <LBadge tone="slate">
//           {(review.priority ?? "medium").toUpperCase()}
//         </LBadge>
//       </div>

//       <div className="l-detail-stats">
//         <div>
//           <LIcon name="calendar" />
//           <span>
//             <small>Due</small>
//             <b>{formatDate(review.dueDate)}</b>
//           </span>
//         </div>
//         <div>
//           <LIcon name="clock" />
//           <span>
//             <small>Last update</small>
//             <b>{formatStamp(review.updatedAt ?? review.createdAt)}</b>
//           </span>
//         </div>
//         <div>
//           <LIcon name="check" />
//           <span>
//             <small>Completed</small>
//             <b>{review.completedAt ? formatDate(review.completedAt) : "—"}</b>
//           </span>
//         </div>
//       </div>

//       {hasDescription && (
//         <>
//           <h3 className="l-section-label">Task brief</h3>
//           <div
//             className="l-card"
//             style={{
//               padding: 14,
//               background: "#fafbfd",
//               lineHeight: 1.6,
//               fontSize: 14,
//               maxHeight: 200,
//               overflowY: "auto",
//             }}
//             dangerouslySetInnerHTML={{ __html: safeDescription }}
//           />
//         </>
//       )}

//       <h3 className="l-section-label">Submitted work</h3>
//       {hasContent ? (
//         <div
//           className="l-card"
//           style={{
//             padding: 16,
//             background: "#fff",
//             border: "1px solid #e0e8f2",
//             lineHeight: 1.6,
//             fontSize: 14,
//             maxHeight: 320,
//             overflowY: "auto",
//           }}
//           dangerouslySetInnerHTML={{ __html: safeContent }}
//         />
//       ) : (
//         <div
//           className="l-card"
//           style={{
//             padding: 16,
//             background: "#fafbfd",
//             color: "#8793a0",
//             fontSize: 13,
//             textAlign: "center",
//           }}
//         >
//           The member has not written any content yet.
//         </div>
//       )}

//       {review.comment && String(review.comment).trim() && (
//         <>
//           <h3 className="l-section-label">Member note</h3>
//           <div
//             className="l-card"
//             style={{
//               padding: 12,
//               background: "#fff9e6",
//               fontSize: 13,
//               whiteSpace: "pre-wrap",
//             }}
//           >
//             {review.comment}
//           </div>
//         </>
//       )}

//       {isPending && (
//         <>
//           <h3 className="l-section-label">
//             Feedback to member (required for revision)
//           </h3>
//           <textarea
//             value={feedback}
//             onChange={(e) => setFeedback(e.target.value)}
//             placeholder="What needs to change? Be specific so the member can act on it."
//             style={{
//               width: "100%",
//               minHeight: 100,
//               padding: 12,
//               border: "1px solid #d9e0e7",
//               borderRadius: 8,
//               fontSize: 14,
//               fontFamily: "inherit",
//               resize: "vertical",
//             }}
//           />

//           <div className="l-info" style={{ marginTop: 12 }}>
//             <LIcon name="shield" size={14} /> Approving marks the subtask
//             complete and locks it for the member. Requesting changes sends it
//             back to their work area with your feedback.
//           </div>
//         </>
//       )}
//     </LeaderModal>
//   );
// }

// ---------- SubmitModal ----------
export function SubmitModal({ close, submit, tasks = [], reviews = [] }) {
  const [confirmed, setConfirmed] = useState(false);
  const [message, setMessage] = useState("");
  const total = tasks.length;
  const done = tasks.filter((task) =>
    DONE.includes(String(task.status).toLowerCase()),
  ).length;
  const open = total - done;
  const evidence = tasks.reduce(
    (sum, task) =>
      sum + (task.evidence ?? task.files ?? task.attachments ?? []).length,
    0,
  );
  const pending = reviews.length;
  return (
    <LeaderModal
      title="Submit project to lecturer"
      subtitle="Create a read-only assessment snapshot of the current project."
      close={close}
      footer={
        <>
          <LButton kind="secondary" onClick={close}>
            Cancel
          </LButton>
          <LButton disabled={!confirmed} onClick={() => submit(message)}>
            <LIcon name="send" /> Submit project
          </LButton>
        </>
      }
    >
      <div className="l-submit-checklist">
        <div className={open > 0 ? "warning" : ""}>
          <LIcon name={open > 0 ? "alert" : "check"} />
          <span>
            <b>
              {done} of {total} tasks complete
            </b>
            <small>
              {open > 0
                ? `${open} task${open === 1 ? "" : "s"} still open`
                : "All tasks are complete"}
            </small>
          </span>
        </div>
        <div>
          <LIcon name="check" />
          <span>
            <b>
              {evidence} evidence file{evidence === 1 ? "" : "s"} attached
            </b>
            <small>Across all project tasks</small>
          </span>
        </div>
        <div className={pending > 0 ? "warning" : ""}>
          <LIcon name={pending > 0 ? "alert" : "check"} />
          <span>
            <b>
              {pending} submission{pending === 1 ? "" : "s"} awaiting review
            </b>
            <small>
              {pending > 0
                ? "These will be included as pending work"
                : "Nothing is waiting for your review"}
            </small>
          </span>
        </div>
      </div>
      <label className="l-field">
        <span>Message to lecturer</span>
        <textarea
          value={message}
          onChange={(event) => setMessage(event.target.value)}
          placeholder="Add context about the project status, limitations, or submission..."
        />
      </label>
      <label className="l-check">
        <input
          type="checkbox"
          checked={confirmed}
          onChange={(event) => setConfirmed(event.target.checked)}
        />{" "}
        I confirm this version is ready for lecturer assessment.
      </label>
    </LeaderModal>
  );
}

// ---------- ConfirmModal ----------
export function ConfirmModal({ title, message, close, confirm }) {
  return (
    <LeaderModal
      title={title}
      subtitle="Please confirm this action."
      close={close}
      footer={
        <>
          <LButton kind="secondary" onClick={close}>
            Cancel
          </LButton>
          <LButton kind="danger" onClick={confirm}>
            Confirm action
          </LButton>
        </>
      }
    >
      <div className="l-confirm">
        <span>
          <LIcon name="alert" />
        </span>
        <p>{message}</p>
      </div>
    </LeaderModal>
  );
}
