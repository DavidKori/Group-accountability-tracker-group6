import { useState, useEffect } from "react";
import {
  Avatar,
  Badge,
  Button,
  Field,
  Icon,
  Modal,
  Progress,
  Toggle,
} from "../components/LecturerUI.jsx";
import "../styles/lecturer.css";
//import { students } from "./data.js";
import api from "../api/axios.js";
import { useTask } from "../context/taskContext.jsx";
import { useUser } from "../context/userContext.jsx";
import { getAvailableMembers } from "./data.js";
const gradeFromMark = (mark) => {
  const m = Number(mark);
  if (Number.isNaN(m)) return "";
  if (m >= 70) return "A";
  if (m >= 60) return "B";
  if (m >= 50) return "C";
  if (m >= 40) return "D";
  if (m >= 1) return "E";
  return "";
};

const stripHtml = (html) =>
  String(html ?? "")
    .replace(/<[^>]*>/g, " ")
    .replace(/\s+/g, " ")
    .trim();

const formatStamp = (value) => {
  if (!value) return "—";
  const d = new Date(value);
  return Number.isNaN(d.getTime())
    ? "—"
    : d.toLocaleString("en-US", {
        month: "short",
        day: "numeric",
        year: "numeric",
        hour: "numeric",
        minute: "2-digit",
      });
};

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

const STATUS_LABEL = {
  submitted: "Ready to assess",
  "redo-requested": "Changes requested",
  graded: "Assessed",
};

const STATUS_TONE = {
  submitted: "slate",
  "redo-requested": "amber",
  graded: "blue",
};

export function FinalSubmissionModal({ submission, close, onRefresh, notify }) {
  const [marks, setMarks] = useState(
    submission?.marks !== null && submission?.marks !== undefined
      ? String(submission.marks)
      : "",
  );
  const [feedback, setFeedback] = useState(submission?.lecturerFeedback ?? "");
  const [redoFeedback, setRedoFeedback] = useState(
    submission?.redoFeedback ?? "",
  );
  const [busyAction, setBusyAction] = useState(null);
  const [error, setError] = useState("");
  const [showRedoForm, setShowRedoForm] = useState(false);

  if (!submission) return null;

  const isSubmitted = submission.status === "submitted";
  const isRedo = submission.status === "redo-requested";
  const isGraded = submission.status === "graded";
  const hasGrade = submission.marks !== null && submission.marks !== undefined;

  const groupName =
    typeof submission.group === "object"
      ? (submission.group?.name ?? "Group")
      : "Group";
  const groupCode =
    typeof submission.group === "object" ? (submission.group?.code ?? "") : "";
  const leaderName =
    typeof submission.leader === "object"
      ? (submission.leader?.name ?? "Leader")
      : "Leader";
  const projectTitle =
    typeof submission.project === "object"
      ? (submission.project?.title ?? "")
      : "";

  const liveMark = Number(marks);
  const liveGrade = Number.isNaN(liveMark) ? "" : gradeFromMark(liveMark);

  const items = Array.isArray(submission.compiledItems)
    ? submission.compiledItems
    : [];

  const sortedItems = [...items].sort(
    (a, b) => (a.order ?? 0) - (b.order ?? 0),
  );

  const publishGrade = async () => {
    if (
      marks === "" ||
      Number.isNaN(liveMark) ||
      liveMark < 0 ||
      liveMark > 100
    ) {
      setError("Enter marks between 0 and 100.");
      return;
    }
    setBusyAction("grade");
    setError("");
    try {
      await api.put(`/final-submissions/${submission._id}/grade`, {
        marks: liveMark,
        lecturerFeedback: feedback.trim(),
      });
      await onRefresh?.();
      notify?.(`Grade published: ${liveMark}/100 (${gradeFromMark(liveMark)})`);
      close();
    } catch (err) {
      setError(
        err.response?.data?.message || err.message || "Failed to publish grade",
      );
    } finally {
      setBusyAction(null);
    }
  };

  const requestRedo = async () => {
    if (!redoFeedback.trim()) {
      setError("Add feedback explaining what needs to be redone.");
      return;
    }
    setBusyAction("redo");
    setError("");
    try {
      await api.put(`/final-submissions/${submission._id}/redo`, {
        feedback: redoFeedback.trim(),
      });
      await onRefresh?.();
      notify?.("Redo requested — leader has been notified");
      close();
    } catch (err) {
      setError(
        err.response?.data?.message || err.message || "Failed to request redo",
      );
    } finally {
      setBusyAction(null);
    }
  };

  const clearRedo = async () => {
    setBusyAction("clear");
    setError("");
    try {
      await api.put(`/final-submissions/${submission._id}/clear-redo`);
      await onRefresh?.();
      notify?.("Redo cleared");
      close();
    } catch (err) {
      setError(
        err.response?.data?.message || err.message || "Failed to clear redo",
      );
    } finally {
      setBusyAction(null);
    }
  };

  return (
    <Modal
      wide
      title={submission.title ?? "Final submission"}
      subtitle={`${groupName}${groupCode ? ` · ${groupCode}` : ""}${
        projectTitle ? ` · ${projectTitle}` : ""
      } · Led by ${leaderName}`}
      close={close}
      footer={
        isGraded ? (
          <>
            <Button kind="secondary" onClick={close}>
              Close
            </Button>
            <Button
              kind="secondary"
              onClick={() => {
                setShowRedoForm(true);
                setError("");
              }}
              disabled={busyAction !== null}
            >
              <Icon name="edit" /> Request redo
            </Button>
            <Button
              onClick={publishGrade}
              disabled={busyAction !== null || !marks}
            >
              <Icon name="check" />
              {busyAction === "grade" ? "Updating…" : "Update grade"}
            </Button>
          </>
        ) : isRedo ? (
          <>
            <Button kind="secondary" onClick={close}>
              Close
            </Button>
            <Button
              kind="secondary"
              onClick={clearRedo}
              disabled={busyAction !== null}
            >
              Clear redo
            </Button>
            <Button
              onClick={publishGrade}
              disabled={busyAction !== null || !marks}
            >
              <Icon name="check" />
              {busyAction === "grade" ? "Publishing…" : "Publish grade"}
            </Button>
          </>
        ) : (
          <>
            <Button kind="secondary" onClick={close}>
              Close
            </Button>
            <Button
              kind="secondary"
              onClick={() => {
                setShowRedoForm(true);
                setError("");
              }}
              disabled={busyAction !== null}
            >
              <Icon name="edit" /> Request redo
            </Button>
            <Button
              onClick={publishGrade}
              disabled={busyAction !== null || !marks}
            >
              <Icon name="check" />
              {busyAction === "grade" ? "Publishing…" : "Publish grade"}
            </Button>
          </>
        )
      }
    >
      {error && <p className="t-error">{error}</p>}

      {/* ── Status strip ─────────────────────────────────────────── */}
      <div
        style={{
          display: "flex",
          gap: 12,
          alignItems: "center",
          padding: 12,
          background: "#f6f9fd",
          border: "1px solid #e0e8f2",
          borderRadius: 10,
          marginBottom: 14,
        }}
      >
        <span
          style={{
            display: "grid",
            placeItems: "center",
            width: 40,
            height: 40,
            background: "#edf4ff",
            color: "#2c63bf",
            borderRadius: 10,
          }}
        >
          <Icon name="file" size={20} />
        </span>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: 8,
              marginBottom: 4,
            }}
          >
            <Badge tone={STATUS_TONE[submission.status] ?? "slate"}>
              {STATUS_LABEL[submission.status] ?? submission.status}
            </Badge>
            {hasGrade && (
              <Badge tone="blue">
                {submission.marks}/100 · {submission.grade}
              </Badge>
            )}
            {submission.resubmittedAt && (
              <Badge tone="amber">RESUBMITTED</Badge>
            )}
          </div>
          <small style={{ color: "#6d7886", fontSize: 12 }}>
            Submitted {formatStamp(submission.submittedAt)}
            {submission.resubmittedAt
              ? ` · Resubmitted ${formatStamp(submission.resubmittedAt)}`
              : ""}
          </small>
        </div>
        <div style={{ textAlign: "right" }}>
          <small style={{ color: "#6d7886", fontSize: 11 }}>ITEMS</small>
          <b style={{ display: "block", fontSize: 18 }}>{items.length}</b>
        </div>
      </div>

      {/* ── Leader intro ─────────────────────────────────────────── */}
      {submission.description && (
        <>
          <h3 className="t-section-label">Leader's introduction</h3>
          <div
            className="t-card"
            style={{
              padding: 14,
              background: "#fafbfd",
              lineHeight: 1.6,
              fontSize: 14,
              whiteSpace: "pre-wrap",
            }}
          >
            {submission.description}
          </div>
        </>
      )}

      {/* ── Redo feedback (if active) ─────────────────────────────── */}
      {isRedo && submission.redoFeedback && (
        <>
          <h3 className="t-section-label">Current redo feedback</h3>
          <div
            className="t-card"
            style={{
              padding: 12,
              background: "#fff9e6",
              border: "1px solid #f0e2b6",
              color: "#5f5024",
              fontSize: 13,
              lineHeight: 1.6,
              whiteSpace: "pre-wrap",
            }}
          >
            {submission.redoFeedback}
          </div>
        </>
      )}

      {/* ── Compiled items ───────────────────────────────────────── */}
      <h3 className="t-section-label">
        Compiled work ({sortedItems.length} item
        {sortedItems.length === 1 ? "" : "s"})
      </h3>

      {sortedItems.length === 0 && (
        <p className="t-empty-copy">No compiled items in this submission.</p>
      )}

      {sortedItems.map((item, index) => {
        const assigneeName =
          typeof item.assigneeId === "object"
            ? item.assigneeId?.name
            : item.assigneeName;
        const html = String(item.content ?? "");
        const hasHtml = html.replace(/<[^>]*>/g, "").trim().length > 0;

        return (
          <div
            key={String(item.subtaskId ?? index)}
            style={{
              border: "1px solid #e0e8f2",
              borderRadius: 10,
              marginBottom: 10,
              overflow: "hidden",
            }}
          >
            <div
              style={{
                padding: "10px 14px",
                background: "#f6f9fd",
                borderBottom: "1px solid #e0e8f2",
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                gap: 10,
              }}
            >
              <div style={{ minWidth: 0 }}>
                <b style={{ display: "block", fontSize: 14 }}>
                  {index + 1}. {item.title ?? "Untitled"}
                </b>
                <small style={{ color: "#6d7886", fontSize: 12 }}>
                  {assigneeName ?? "Unassigned"} · Done{" "}
                  {formatDate(item.completedAt)}
                </small>
              </div>
              <Badge tone="slate">{stripHtml(html).length} chars</Badge>
            </div>
            <div
              style={{
                padding: 14,
                lineHeight: 1.6,
                fontSize: 14,
                maxHeight: 260,
                overflowY: "auto",
                background: "#fff",
              }}
              dangerouslySetInnerHTML={
                hasHtml
                  ? { __html: html }
                  : { __html: '<span style="color:#8793a0">No content</span>' }
              }
            />
            {item.comments && (
              <div
                style={{
                  padding: "10px 14px",
                  background: "#fff9e6",
                  borderTop: "1px solid #f0e2b6",
                  fontSize: 12,
                  color: "#5f5024",
                }}
              >
                <b>Leader's note:</b> {item.comments}
              </div>
            )}
          </div>
        );
      })}

      {/* ── Grading form ─────────────────────────────────────────── */}
      {!showRedoForm && (
        <>
          <h3 className="t-section-label">Assessment</h3>

          <div
            style={{
              display: "grid",
              gridTemplateColumns: "1fr 1fr",
              gap: 12,
              marginBottom: 12,
            }}
          >
            <div>
              <label className="t-field" style={{ marginBottom: 0 }}>
                <span>Marks (0–100)</span>
                <input
                  type="number"
                  min={0}
                  max={100}
                  value={marks}
                  onChange={(e) => {
                    setMarks(e.target.value);
                    setError("");
                  }}
                  placeholder="e.g. 74"
                  disabled={busyAction !== null}
                />
              </label>
              {marks !== "" && (
                <small
                  style={{
                    display: "block",
                    marginTop: 6,
                    fontSize: 12,
                    color: "#2c63bf",
                  }}
                >
                  Auto-grade: <strong>{liveGrade || "—"}</strong>
                </small>
              )}
            </div>
            <div>
              <label className="t-field" style={{ marginBottom: 0 }}>
                <span>Grade</span>
                <input
                  type="text"
                  value={liveGrade || submission.grade || ""}
                  readOnly
                  placeholder="Computed from marks"
                  style={{ background: "#f7f9fb" }}
                />
              </label>
            </div>
          </div>

          <label className="t-field" style={{ marginBottom: 12 }}>
            <span>Feedback to leader</span>
            <textarea
              value={feedback}
              onChange={(e) => setFeedback(e.target.value)}
              placeholder="Explain your grade: strengths, areas for improvement, or notes the leader should know."
              rows={3}
              disabled={busyAction !== null}
            />
          </label>

          <div className="t-info">
            <Icon name="shield" />
            <p>
              Grade boundaries: 70–100 A · 60–69 B · 50–59 C · 40–49 D · 1–39 E.
              Publishing updates the leader's view instantly.
            </p>
          </div>
        </>
      )}

      {/* ── Redo form ─────────────────────────────────────────────── */}
      {showRedoForm && (
        <>
          <h3 className="t-section-label">Request a redo</h3>
          <label className="t-field" style={{ marginBottom: 12 }}>
            <span>What needs to change?</span>
            <textarea
              value={redoFeedback}
              onChange={(e) => setRedoFeedback(e.target.value)}
              placeholder="Be specific — the leader needs actionable steps to fix the submission."
              rows={4}
              disabled={busyAction !== null}
            />
          </label>

          <div
            style={{
              display: "flex",
              gap: 8,
              justifyContent: "flex-end",
              marginBottom: 12,
            }}
          >
            <Button
              kind="secondary"
              onClick={() => {
                setShowRedoForm(false);
                setError("");
              }}
              disabled={busyAction !== null}
            >
              Cancel
            </Button>
            <Button
              kind="warning"
              onClick={requestRedo}
              disabled={busyAction !== null || !redoFeedback.trim()}
            >
              <Icon name="edit" />
              {busyAction === "redo" ? "Requesting…" : "Send redo request"}
            </Button>
          </div>

          <div className="t-info">
            <Icon name="alert" />
            <p>
              Requesting a redo keeps any grade already assigned. The leader can
              resubmit with fixes, and you can grade again.
            </p>
          </div>
        </>
      )}

      {/* ── History of previous versions ─────────────────────────── */}
      {Array.isArray(submission.previousVersions) &&
        submission.previousVersions.length > 0 && (
          <>
            <h3 className="t-section-label">
              Previous versions ({submission.previousVersions.length})
            </h3>
            {submission.previousVersions.map((prev, idx) => (
              <div
                key={idx}
                style={{
                  padding: 10,
                  border: "1px solid #e0e8f2",
                  borderRadius: 8,
                  marginBottom: 6,
                  background: "#fafbfd",
                  fontSize: 13,
                }}
              >
                <div
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    gap: 8,
                    marginBottom: 4,
                  }}
                >
                  <b>{prev.title ?? `Version ${idx + 1}`}</b>
                  <small style={{ color: "#6d7886" }}>
                    {formatStamp(prev.submittedAt)}
                  </small>
                </div>
                {prev.marks !== null && prev.marks !== undefined && (
                  <small style={{ color: "#2c63bf" }}>
                    Marked {prev.marks}/100 ({prev.grade})
                  </small>
                )}
                {prev.lecturerFeedback && (
                  <p
                    style={{
                      margin: "6px 0 0",
                      color: "#6d7886",
                      fontSize: 12,
                    }}
                  >
                    {prev.lecturerFeedback}
                  </p>
                )}
              </div>
            ))}
          </>
        )}
    </Modal>
  );
}
export function GroupModal({ group, close, save, mainTaskId }) {
  const emptyForm = {
    name: "",
    code: "",
    leader: "",
    initials: "",
    members: 5,
    numberOfGroups: 1,
    groupLabelType: "alpha",
    singleGroup: true,
    leaderSelection: "random",
    memberSelection: "manual",
    project: "",
    groupMembers: [],
    _id: "",
  };
  const { selectedTask, tasks } = useTask();
  const { students } = useUser();

  const [form, setForm] = useState(group ?? emptyForm);
  const [searchResults, setSearchResults] = useState([]);
  const [showResults, setShowResults] = useState(false);
  // const [selectedMembers, setSelectedMembers] = useState(
  //   group?.groupMembers ?? group?.memberIds ?? [],
  // );
  const [selectedMembers, setSelectedMembers] = useState(
    (group?.groupMembers ?? group?.memberIds ?? []).map((member) =>
      typeof member === "object" ? member._id : member,
    ),
  );
  const [memberSearch, setMemberSearch] = useState("");
  const [loadingMembers, setLoadingMembers] = useState(false);
  // console.log(tasks);
  // If the group prop arrives after mount (refresh case), refill the form.
  useEffect(() => {
    if (group?._id) {
      setForm(group);

      setSelectedMembers(
        (group.groupMembers ?? group.memberIds ?? []).map((member) =>
          typeof member === "object" ? member._id : member,
        ),
      );
    }
  }, [group?._id]);
  // useEffect(() => {
  //   if (group?._id) {
  //     setForm(group);
  //     setSelectedMembers(group.groupMembers ?? group.memberIds ?? []);
  //   }
  // }, [group?._id]);

  // Single source of truth for the active project.
  const activeProject = selectedTask?._id ?? form.project;

  // Students who aren't already in this project.
  const availableMembers = (students || []).filter((student) => {
    const projects = student.project ?? student.projects ?? [];
    return !projects.includes(activeProject);
  });

  useEffect(() => {
    setLoadingMembers(!students);
  }, [students]);

  const searchStudent = (query) => {
    const term = query.toString().trim().toLowerCase();
    if (!term) {
      setSearchResults([]);
      setShowResults(false);
      return;
    }
    const results = availableMembers.filter(
      (s) =>
        s.name?.toLowerCase().includes(term) ||
        s.email?.toLowerCase().includes(term) ||
        s.studentId?.toString().toLowerCase().includes(term),
    );
    setSearchResults(results);
    setShowResults(true);
  };

  const toggleMember = (studentId) => {
    setSelectedMembers((prev) =>
      prev.includes(studentId)
        ? prev.filter((id) => id !== studentId)
        : [...prev, studentId],
    );
    setForm((prev) => {
      const current = Array.isArray(prev.groupMembers) ? prev.groupMembers : [];
      return {
        ...prev,
        groupMembers: current.includes(studentId)
          ? current.filter((id) => id !== studentId)
          : [...current, studentId],
      };
    });
  };

  const filteredMembers = availableMembers.filter((student) =>
    `${student.name ?? ""} ${student.email ?? ""} ${student.studentId ?? ""}`
      .toLowerCase()
      .includes(memberSearch.trim().toLowerCase()),
  );

  const removeMember = (studentId) => {
    setSelectedMembers((prev) => prev.filter((id) => id !== studentId));
    setForm((prev) => ({
      ...prev,
      groupMembers: Array.isArray(prev.groupMembers)
        ? prev.groupMembers.filter((id) => id !== studentId)
        : [],
    }));
  };
  const selectStudent = (student) => {
    setForm((prev) => ({
      ...prev,
      leader: student._id,
      initials: student.name ? student.name.charAt(0) : "",
    }));

    setSearchResults([]);
    setShowResults(false);
  };
  // const selectStudent = (student) => {
  //   setForm((prev) => ({
  //     ...prev,
  //     leader: student.studentId ?? student._id,
  //     initials: student.name ? student.name.charAt(0) : "",
  //   }));
  //   setSearchResults([]);
  //   setShowResults(false);
  // };

  const change = (key) => (event) => {
    const value = event.target.value;
    setForm((prev) => ({ ...prev, [key]: value }));
    if (key === "leader") searchStudent(value);
  };

  return (
    <Modal
      title={
        group
          ? `Edit group ${group.name ?? ""}${selectedTask ? ` for ${selectedTask.taskId}` : ""}`
          : `${form.singleGroup ? "Create a single group" : "Create multiple groups"}${selectedTask ? ` for ${selectedTask.taskId}` : ""}`
      }
      subtitle="Set the group identity, course, and appointed leader."
      close={close}
      footer={
        <>
          <Button kind="secondary" onClick={close}>
            Cancel
          </Button>
          <Button
            disabled={
              form.singleGroup
                ? !form.name || !form.code || !form.leader || !form.project
                : !form.numberOfGroups ||
                  !form.leaderSelection ||
                  !form.groupLabelType ||
                  !form.project
            }
            onClick={() => {
              // console.log(
              //   "project",
              //   form.project.length,
              //   "leader",
              //   form.leader,
              //   "selection",
              //   form.leaderSelection,
              // );
              save({
                ...form,
                initials: form.singleGroup
                  ? form.leader
                      .toString()
                      .split(" ")
                      .map((part) => part[0])
                      .join("")
                      .slice(0, 2)
                      .toUpperCase()
                  : undefined,
                members: Number(form.members),
                numberOfGroups: Number(form.numberOfGroups),
                groupLabelType: form.groupLabelType,
              });
            }}
          >
            {group
              ? "Save changes"
              : form.singleGroup
                ? "Create group"
                : "Create groups"}
          </Button>
        </>
      }
      onClick={() => {
        setSearchResults([]);
        setShowResults(false);
      }}
    >
      <Button
        onClick={() => setForm({ ...form, singleGroup: !form.singleGroup })}
      >
        {!form.singleGroup ? "Create a single group" : "Create multiple groups"}
      </Button>
      <br />
      <br />

      {form.singleGroup ? (
        <>
          <div className="t-form-grid">
            <Field
              label="Group name"
              value={form.name}
              onChange={change("name")}
              placeholder="e.g. Sustainable Campus"
            />

            {!selectedTask && (
              <Field
                label="Project working on"
                value={form.project}
                onChange={change("project")}
                placeholder="choose Main Project"
                type="select"
                options={(tasks || []).map((e) => e.title)}
                required
              />
            )}

            <Field
              label="Module and group"
              value={form.code}
              onChange={change("code")}
              placeholder={`ENV 304 · Group ${form.groupLabelType === "alpha" ? "A" : 1}`}
            />

            <div className="t-search-container">
              {/* <Field
                label="Group leader"
                value={form.leader.name}
                onChange={change("leader")}
                placeholder="Search student name"
              /> */}
              <Field
                label="Group leader"
                value={
                  typeof form.leader === "object"
                    ? (form.leader?.name ?? "")
                    : (form.leader ?? "")
                }
                onChange={change("leader")}
                placeholder="Search student name"
              />

              {form.leader && (
                <button
                  type="button"
                  className="t-clear-search"
                  onClick={() => {
                    setForm((prev) => ({ ...prev, leader: "", initials: "" }));
                    setSearchResults([]);
                    setShowResults(false);
                  }}
                  aria-label="Clear search"
                >
                  &times;
                </button>
              )}

              {showResults && (
                <div className="t-search-results">
                  {searchResults.length > 0 ? (
                    searchResults.map((student) => (
                      <button
                        type="button"
                        key={student._id}
                        onClick={() => selectStudent(student)}
                      >
                        <span>{student.name}</span>
                        <small>
                          {student.email} · {student.studentId}
                        </small>
                      </button>
                    ))
                  ) : (
                    <p className="t-no-results">
                      No eligible students found matching "{form.leader}".
                    </p>
                  )}
                </div>
              )}
            </div>

            <Field
              label="Number of members"
              value={form.members}
              onChange={change("members")}
              type="number"
            />

            <Field
              label="Group label type"
              value={form.groupLabelType}
              onChange={change("groupLabelType")}
              placeholder="choose how groups are labelled"
              type="select"
              options={["alpha", "numeric"]}
            />

            {form.name && (
              <p className="t-info group-name-preview">
                Eg.{" "}
                <span
                  style={{
                    fontWeight: "bold",
                    textTransform: "uppercase",
                    display: "inline",
                  }}
                >
                  {form.groupLabelType === "alpha"
                    ? form.name + " A"
                    : form.name + " 1"}{" "}
                </span>
                will be the full group name.
              </p>
            )}

            <Field
              label="choose member selection method"
              value={form.memberSelection}
              onChange={change("memberSelection")}
              placeholder="choose how members are assigned"
              type="select"
              options={["manual", "random"]}
            />
          </div>

          {form.memberSelection === "manual" && (
            <div className="t-member-selection">
              <div className="t-member-heading">
                <div>
                  <h4>Select group members</h4>
                  <p>
                    Only students who are not assigned to this project are
                    listed.
                  </p>
                </div>
                <span className="t-member-count">
                  {selectedMembers.length} selected
                </span>
              </div>

              {selectedMembers.length > 0 && (
                <div className="t-selected-members">
                  {selectedMembers.map((id) => {
                    const student = availableMembers.find(
                      (member) => member._id === id,
                    );
                    if (!student) return null;
                    return (
                      <div key={id} className="t-selected-member">
                        <span>{student.name}</span>
                        <button
                          type="button"
                          onClick={() => removeMember(id)}
                          aria-label={`Remove ${student.name}`}
                        >
                          &times;
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}

              <div className="t-member-search">
                <input
                  type="text"
                  value={memberSearch}
                  onChange={(e) => setMemberSearch(e.target.value)}
                  placeholder="Search students by name, email or ID..."
                />
                {memberSearch && (
                  <button type="button" onClick={() => setMemberSearch("")}>
                    &times;
                  </button>
                )}
              </div>

              <div className="t-member-list">
                {loadingMembers ? (
                  <p className="t-member-empty">
                    Loading available students...
                  </p>
                ) : filteredMembers.length > 0 ? (
                  filteredMembers.map((student) => {
                    const checked = selectedMembers.includes(student._id);
                    return (
                      <label
                        key={student._id}
                        className={`t-member-option ${checked ? "selected" : ""}`}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleMember(student._id)}
                        />
                        <div className="t-member-avatar">
                          {student.initials ??
                            (student.name
                              ? student.name.charAt(0).toUpperCase()
                              : "?")}
                        </div>
                        <div className="t-member-info">
                          <strong>{student.name}</strong>
                          <small>{student.email}</small>
                          <small>{student.studentId}</small>
                        </div>
                        {checked && <span className="t-member-check">✓</span>}
                      </label>
                    );
                  })
                ) : (
                  <div className="t-member-empty">
                    {!activeProject
                      ? "Select a project to see available students."
                      : memberSearch
                        ? `No students found matching "${memberSearch}".`
                        : "No available students for this project (all students may already be assigned)."}
                  </div>
                )}
              </div>
            </div>
          )}

          <div className="t-info">
            <Icon name="shield" />
            <p>
              The appointed leader can manage tasks and review member work. You
              retain full lecturer access.
            </p>
          </div>
        </>
      ) : (
        <>
          <div className="t-form-grid">
            <Field
              label="Number of groups"
              value={form.numberOfGroups}
              onChange={change("numberOfGroups")}
              placeholder="e.g. 5"
              type="number"
            />

            <Field
              label="Choose Group leader"
              value={form.leaderSelection}
              onChange={change("leaderSelection")}
              placeholder="choose how leaders are assigned"
              type="select"
              options={["manual", "random"]}
            />

            {form.leaderSelection === "manual" ? (
              <div className="t-leader-selection">
                {availableMembers.map((student) => (
                  <label key={student._id}>
                    <input
                      type="checkbox"
                      value={student.studentId}
                      checked={
                        Array.isArray(form.leader) &&
                        form.leader.includes(student.studentId)
                      }
                      onChange={(event) => {
                        const currentLeaders = Array.isArray(form.leader)
                          ? form.leader
                          : [];
                        const newLeaders = event.target.checked
                          ? [...currentLeaders, student.studentId]
                          : currentLeaders.filter(
                              (id) => id !== student.studentId,
                            );
                        setForm({ ...form, leader: newLeaders });
                      }}
                    />
                    {student.name}
                  </label>
                ))}
              </div>
            ) : (
              <></>
            )}

            <Field
              label="Group label type"
              value={form.groupLabelType}
              onChange={change("groupLabelType")}
              placeholder="choose how groups are labelled"
              type="select"
              options={["alpha", "numeric"]}
            />

            <Field
              label=" Members per group"
              value={form.members}
              onChange={change("members")}
              type="number"
            />
          </div>

          <div className="t-info">
            <Icon name="shield" />
            <p>
              The appointed leaders can manage tasks and review member work. You
              retain full lecturer access.
            </p>
          </div>
        </>
      )}
    </Modal>
  );
}

export function TaskModal({ task, groupCount, close, save }) {
  const emptyForm = {
    title: "",
    course: "",
    groups: groupCount ?? 0,
    deadline: "",
    rubric: "",
    taskId: "",
    description: "",
    requireIndividualEvidence: false,
  };

  const [form, setForm] = useState(task ?? emptyForm);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  // THE FIX: whenever the task prop changes (null -> real task, or a
  // different task), refill the form.
  useEffect(() => {
    if (task && typeof task === "object") {
      setForm(task);
    }
  }, [task]);

  const change = (key, type) => (event) => {
    const value =
      type === "checkbox" ? event.target.checked : event.target.value;
    setForm((prev) => ({ ...prev, [key]: value }));
  };

  const createTask = async (taskData) => {
    try {
      setSaving(true);
      setError("");
      const response = await api.post("projects", taskData);
      //console.log("response:", response);
      const savedTask =
        response?.data?.task ??
        response?.data?.data ??
        response?.data ??
        response;
      if (!savedTask?._id) {
        throw new Error("The backend did not return a valid task ID.");
      }
      return savedTask;
    } catch (err) {
      setError(
        err.response?.data?.message || err.message || "Failed to create task.",
      );
      return null;
    } finally {
      setSaving(false);
    }
  };
  const updateTask = async (taskData) => {
    try {
      setSaving(true);
      setError("");
      const response = await api.put(`/projects/${task._id}`, taskData);
      //console.log("response:", response);
      const savedTask =
        response?.data?.task ??
        response?.data?.data ??
        response?.data ??
        response;
      if (!savedTask?._id) {
        throw new Error("The backend did not return a valid task ID.");
      }
      return savedTask;
    } catch (err) {
      setError(
        err.response?.data?.message || err.message || "Failed to create task.",
      );
      return null;
    } finally {
      setSaving(false);
    }
  };

  const handleSubmit = async () => {
    const taskData = { ...form, groups: Number(form.groups) };
    const savedTask = await createTask(taskData);
    if (!savedTask) return;
    await save(savedTask);
  };
  const handleUpdate = async () => {
    const taskData = { ...form, groups: Number(form.groups) };
    const savedTask = await updateTask(taskData);
    if (!savedTask) return;
    await save(savedTask);
  };

  return (
    <Modal
      wide
      title={task?._id ? "Edit main task" : "Create a main task"}
      subtitle="Publish one consistent brief to selected group leaders."
      close={close}
      footer={
        <>
          <Button kind="secondary" onClick={close}>
            Cancel
          </Button>
          <Button
            disabled={saving || !form.title || !form.course || !form.deadline}
            onClick={task?._id ? handleUpdate : handleSubmit}
          >
            {saving
              ? "Saving..."
              : task?._id
                ? "Save task"
                : "Proceed to group assigning..."}
          </Button>
        </>
      }
    >
      {error && <p className="t-error">{error}</p>}
      <div className="t-form-grid">
        <Field
          label="Task title"
          value={form.title}
          onChange={change("title")}
          placeholder="Final group research project"
        />
        <Field
          label="Module code"
          value={form.course}
          onChange={change("course")}
          placeholder="ENV 304"
        />
        <Field
          label="Number of assigned groups"
          value={form.groups}
          onChange={change("groups")}
          type="number"
        />
        <Field
          label="Final deadline"
          value={form.deadline}
          onChange={change("deadline")}
          type="date"
        />
      </div>
      <Field label="Brief and expected deliverables">
        <textarea
          value={form.description}
          onChange={change("description")}
          placeholder="Describe the task, deliverables, evidence, and submission expectations..."
        />
      </Field>
      <Field
        label="Assessment rubric"
        value={form.rubric}
        onChange={change("rubric")}
        placeholder="Research quality · Analysis · Evidence · Team contribution"
      />
      <Toggle
        label="Require individual contribution evidence"
        text="Each member must attach evidence to completed subtasks."
        checked={!!form.requireIndividualEvidence}
        onChange={change("requireIndividualEvidence", "checkbox")}
      />
    </Modal>
  );
}

export function GroupDetail({ group, close, open, toggleFlag }) {
  const { students } = useUser();

  if (!group) return null;

  const resolveLeader = () => {
    if (group.leader && typeof group.leader === "object") {
      return group.leader;
    }
    const leader = (students || []).find(
      (s) => String(s._id) === String(group.leader),
    );
    return leader ?? null;
  };

  const resolveMember = (member) => {
    if (member && typeof member === "object") return member;
    return (
      (students || []).find((s) => String(s._id) === String(member)) ?? null
    );
  };

  const leader = resolveLeader();
  const memberIds = group.groupMembers ?? group.members ?? [];
  const members = memberIds.map(resolveMember).filter(Boolean).slice(0, 6);

  const initialsOf = (name) => {
    if (!name) return "?";
    return name
      .split(" ")
      .map((p) => p[0])
      .join("")
      .slice(0, 2)
      .toUpperCase();
  };

  return (
    <Modal
      wide
      title={group.name ?? "Untitled group"}
      subtitle={`${group.code ?? "No module"} · Led by ${leader?.name ?? "—"}`}
      close={close}
      footer={
        <>
          <Button
            kind="secondary"
            onClick={() => {
              close();
              open("group", group);
            }}
          >
            <Icon name="edit" /> Edit group
          </Button>
          <Button
            kind={group.flagged ? "primary" : "secondary"}
            onClick={toggleFlag}
          >
            {group.flagged ? "Resolve flag" : "Flag for follow-up"}
          </Button>
        </>
      }
    >
      <div className="t-detail-hero">
        <div>
          <Badge
            tone={
              group.status === "At risk"
                ? "rose"
                : group.status === "Needs review"
                  ? "amber"
                  : "blue"
            }
          >
            {group.status ?? "On track"}
          </Badge>
          <h3>{group.task ?? "No task assigned"}</h3>
          <p>
            {group.due ? `Final deadline ${group.due}. ` : "No deadline set. "}
            Lecturer access includes task history, all evidence, feedback, and
            individual contribution records.
          </p>
        </div>
        <span>
          <b>{group.progress ?? 0}%</b>
          <small>complete</small>
        </span>
      </div>

      <div className="t-detail-stats">
        <div>
          <Icon name="users" />
          <span>
            <small>Team size</small>
            <b>{memberIds.length} students</b>
          </span>
        </div>
        <div>
          <Icon name="tasks" />
          <span>
            <small>Group progress</small>
            <b>{group.progress ?? 0}%</b>
          </span>
        </div>
        <div>
          <Icon name="file" />
          <span>
            <small>Flagged</small>
            <b>{group.flagged ? "Yes" : "No"}</b>
          </span>
        </div>
      </div>

      <h3 className="t-section-label">Team members</h3>
      <div className="t-member-snapshot">
        {members.length === 0 && (
          <p className="t-empty-copy">No members assigned yet.</p>
        )}
        {members.map((member) => (
          <button
            key={member._id}
            onClick={() => {
              close();
              open("student", member);
            }}
          >
            <Avatar initials={initialsOf(member.name)} />
            <span>
              <b>{member.name ?? "Unnamed"}</b>
              <small>
                {member.studentId ?? "—"} · {member.email ?? "—"}
              </small>
            </span>
            <Icon name="arrow" size={14} />
          </button>
        ))}
      </div>

      <h3 className="t-section-label">Overall progress</h3>
      <Progress value={group.progress ?? 0} />
    </Modal>
  );
}

export function AssessmentModal({ submission, close, save }) {
  const [score, setScore] = useState(submission.score);
  const [feedback, setFeedback] = useState("");
  return (
    <Modal
      wide
      title={`Assess ${submission.group}`}
      subtitle={`${submission.task} · Submitted ${submission.submitted}`}
      close={close}
      footer={
        <>
          <Button
            kind="secondary"
            onClick={() => save({ status: "Changes requested", score: "" })}
          >
            Request changes
          </Button>
          <Button
            disabled={!score || Number(score) > 100}
            onClick={() => save({ status: "Assessed", score })}
          >
            <Icon name="check" /> Publish assessment
          </Button>
        </>
      }
    >
      <div className="t-assessment">
        <section>
          <div className="t-file-preview">
            <span>
              <Icon name="file" size={30} />
            </span>
            <div>
              <b>Final submission package</b>
              <small>
                {submission.files} files · Report, supporting evidence, and
                contribution logs
              </small>
            </div>
            <Button kind="secondary">
              <Icon name="download" /> Download all
            </Button>
          </div>
          <div className="t-document">
            <small>SUBMISSION NOTE</small>
            <p>{submission.note}</p>
            <h3>Evidence integrity</h3>
            <ul>
              <li>
                <Icon name="check" /> {submission.files} files available and
                readable
              </li>
              <li>
                <Icon name="check" /> Member task histories included
              </li>
              <li>
                <Icon
                  name={
                    submission.status === "Changes requested"
                      ? "alert"
                      : "check"
                  }
                />{" "}
                Contribution record{" "}
                {submission.status === "Changes requested"
                  ? "requires review"
                  : "is complete"}
              </li>
            </ul>
          </div>
        </section>
        <aside>
          <h3>Assessment decision</h3>
          <Field
            label="Overall score (%)"
            value={score}
            onChange={(event) => setScore(event.target.value)}
            type="number"
          />
          <Field label="Feedback to group">
            <textarea
              value={feedback}
              onChange={(event) => setFeedback(event.target.value)}
              placeholder="Provide clear feedback linked to the rubric..."
            />
          </Field>
          <div className="t-rubric">
            {[
              "Research and analysis",
              "Quality of evidence",
              "Final deliverable",
              "Team contribution",
            ].map((item) => (
              <label key={item}>
                <span>{item}</span>
                <select defaultValue="">
                  <option value="" disabled>
                    Score
                  </option>
                  <option>Excellent</option>
                  <option>Good</option>
                  <option>Developing</option>
                  <option>Insufficient</option>
                </select>
              </label>
            ))}
          </div>
        </aside>
      </div>
    </Modal>
  );
}

export function StudentModal({ student, close, notify }) {
  return (
    <Modal
      title={`${student[0]} — contribution record`}
      subtitle={`${student[2]} · Individual evidence summary`}
      close={close}
      footer={
        <Button
          onClick={() => {
            notify("Individual report prepared for export");
            close();
          }}
        >
          <Icon name="download" /> Export record
        </Button>
      }
    >
      <div className="t-student-head">
        <Avatar initials={student[1]} />
        <div>
          <b>{student[0]}</b>
          <p>
            {student[4]} verified tasks · {student[5]} active contribution
          </p>
        </div>
        <strong>{student[3]}%</strong>
      </div>
      <div className="t-score-bars">
        {[
          ["Task completion", student[3]],
          ["Evidence quality", Math.min(student[3] + 4, 100)],
          ["Collaboration", Math.max(student[3] - 6, 0)],
        ].map(([label, score]) => (
          <label key={label}>
            <span>
              {label}
              <b>{score}%</b>
            </span>
            <Progress value={score} />
          </label>
        ))}
      </div>
      <div className="t-info">
        <Icon name="shield" />
        <p>
          This report is generated from accepted tasks, evidence, comments, and
          verified group activity.
        </p>
      </div>
    </Modal>
  );
}

export function InviteModal({ close, notify }) {
  const [email, setEmail] = useState("");
  return (
    <Modal
      title="Invite a co-lecturer"
      subtitle="Grant portfolio visibility to another authorized academic."
      close={close}
      footer={
        <>
          <Button kind="secondary" onClick={close}>
            Cancel
          </Button>
          <Button
            disabled={!email.includes("@")}
            onClick={() => notify("Co-lecturer invitation sent")}
          >
            <Icon name="send" /> Send invitation
          </Button>
        </>
      }
    >
      <Field
        label="Institution email"
        value={email}
        onChange={(event) => setEmail(event.target.value)}
        type="email"
        placeholder="colleague@university.edu"
      />
      <Field label="Access level">
        <select defaultValue="view">
          <option value="view">View and export reports</option>
          <option value="assess">Assess submissions</option>
          <option value="admin">Full portfolio access</option>
        </select>
      </Field>
    </Modal>
  );
}

export function ConfirmModal({ title, text, close, confirm, btnName }) {
  return (
    <Modal
      title={title}
      close={close}
      footer={
        <>
          <Button kind="secondary" onClick={close}>
            Cancel
          </Button>
          <Button kind="danger" onClick={confirm}>
            Archive {btnName}
          </Button>
        </>
      }
    >
      <div className="t-confirm">
        <span>
          <Icon name="alert" />
        </span>
        <p>{text}</p>
      </div>
    </Modal>
  );
}
