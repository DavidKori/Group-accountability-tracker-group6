import { useEffect, useMemo, useState } from "react";
import {
  LBadge,
  LButton,
  LField,
  LIcon,
  LSelect,
  PageTitle,
} from "../components/LeaderUI.jsx";
import api from "../api/axios.js";
import { useGroup } from "../context/groupContext.jsx";
import { useUser } from "../context/userContext.jsx";

const toDateInput = (value) => {
  const date = new Date(value);
  return value && !Number.isNaN(date.getTime())
    ? date.toISOString().slice(0, 10)
    : "";
};

export default function ProjectSettings({
  notify,
  openModal,
  groupId,
  refresh,
}) {
  const { groups, fetchGroups } = useGroup();
  const { user, students } = useUser();
  const [tab, setTab] = useState("General");
  const [saving, setSaving] = useState(false);
  const [localError, setLocalError] = useState("");

  // Selected group — prefer the workspace-passed groupId
  const group = useMemo(() => {
    const list = Array.isArray(groups) ? groups : [];
    if (groupId) {
      const match = list.find((g) => String(g._id) === String(groupId));
      if (match) return match;
    }
    const uid = String(user?._id ?? "");
    return (
      list.find((g) => String(g.leader?._id ?? g.leader) === uid) ??
      list.find((g) =>
        (g.groupMembers || []).some((m) => String(m._id ?? m) === uid),
      ) ??
      null
    );
  }, [groups, groupId, user?._id]);

  const project = typeof group?.project === "object" ? group.project : null;
  const lecturer = group?.lecturer ?? project?.lecturer ?? null;
  const isLeader =
    group?.myRole === "leader" ||
    String(group?.leader?._id ?? group?.leader) === String(user?._id);
  const isLecturer = user?.role === "lecturer";
  const canEdit = isLeader || isLecturer;

  // Editable fields, all backed by the Group schema
  const [groupName, setGroupName] = useState("");
  const [groupCode, setGroupCode] = useState("");
  const [taskTitle, setTaskTitle] = useState("");
  const [dueLabel, setDueLabel] = useState("");
  const [leaderId, setLeaderId] = useState("");

  const courseCode = project?.course ?? "";
  const projectTitle = project?.title ?? "";
  const projectDescription = project?.description ?? "";
  const projectDeadline = project?.deadline;

  // Available members for leader transfer
  const members = useMemo(() => {
    const ids = group?.groupMembers ?? [];
    return ids
      .map((m) => {
        if (typeof m === "object") return m;
        return (students || []).find((s) => String(s._id) === String(m));
      })
      .filter(Boolean);
  }, [group?.groupMembers, students]);

  // Sync editable fields when the group changes
  useEffect(() => {
    if (!group) return;
    setGroupName(group.name ?? "");
    setGroupCode(group.code ?? "");
    setTaskTitle(group.task ?? "");
    setDueLabel(group.due ?? "");
    setLeaderId(String(group.leader?._id ?? group.leader ?? ""));
    setLocalError("");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [group?._id]);

  // ── Saves ────────────────────────────────────────────────────────
  const saveGeneral = async () => {
    if (!group?._id) return notify("No project selected");
    if (!groupName.trim()) {
      setLocalError("Group name is required.");
      return;
    }
    setSaving(true);
    setLocalError("");
    try {
      const payload = {
        name: groupName.trim(),
        code: groupCode.trim(),
        task: taskTitle.trim(),
        due: dueLabel.trim(),
      };
      if (leaderId && leaderId !== String(group.leader?._id ?? group.leader)) {
        payload.leader = leaderId;
      }
      await api.put(`/groups/${group._id}`, payload);
      await (refresh ?? fetchGroups)?.();
      notify("Project details saved");
    } catch (err) {
      setLocalError(
        err.response?.data?.message ||
          err.message ||
          "Failed to save project details",
      );
    } finally {
      setSaving(false);
    }
  };

  const transferLeadership = async (newLeaderId) => {
    if (!group?._id || !newLeaderId) return;
    setSaving(true);
    setLocalError("");
    try {
      await api.put(`/groups/${group._id}`, { leader: newLeaderId });
      await (refresh ?? fetchGroups)?.();
      notify("Leadership transferred");
    } catch (err) {
      setLocalError(
        err.response?.data?.message ||
          err.message ||
          "Failed to transfer leadership",
      );
    } finally {
      setSaving(false);
    }
  };

  const archiveProject = () => {
    openModal("danger");
  };

  const locked = !canEdit || saving;
  const tabs = [
    ["General", "settings"],
    ["Members & leader", "users"],
    ["Lecturer access", "shield"],
    ["Danger zone", "alert"],
  ];

  return (
    <>
      <PageTitle
        eyebrow="PROJECT ADMINISTRATION"
        title="Project settings"
        description="Manage the group identity, leader, and lecturer access."
      >
        {tab === "General" && (
          <LButton onClick={saveGeneral} disabled={locked}>
            <LIcon name="check" />
            {saving ? "Saving..." : "Save changes"}
          </LButton>
        )}
      </PageTitle>

      {localError && <p className="form-error">{localError}</p>}

      <div className="l-settings-layout">
        <nav>
          {tabs.map(([label, icon]) => (
            <button
              key={label}
              className={tab === label ? "active" : ""}
              onClick={() => setTab(label)}
            >
              <LIcon name={icon} />
              {label}
            </button>
          ))}
        </nav>

        <section className="l-card l-settings-panel">
          {tab === "General" && (
            <>
              <SettingsHeading
                title="Group details"
                text="Editable fields from the Group record. Project metadata comes from the lecturer's project and cannot be changed here."
              />

              <LField
                label="Group name"
                value={groupName}
                onChange={(e) => setGroupName(e.target.value)}
                placeholder="e.g. Sustainable Campus A"
              />

              <div className="l-form-grid">
                <LField
                  label="Group code"
                  value={groupCode}
                  onChange={(e) => setGroupCode(e.target.value)}
                  placeholder="e.g. ENV-304-A"
                />
                <LField
                  label="Task label"
                  value={taskTitle}
                  onChange={(e) => setTaskTitle(e.target.value)}
                  placeholder="e.g. Final research project"
                />
              </div>

              <div className="l-form-grid">
                <LField
                  label="Due label"
                  value={dueLabel}
                  onChange={(e) => setDueLabel(e.target.value)}
                  placeholder="e.g. June 2"
                />
                <LField
                  label="Course"
                  value={courseCode}
                  onChange={() => {}}
                  placeholder="Set by lecturer"
                />
              </div>

              <LButton onClick={saveGeneral} disabled={locked}>
                {saving ? "Saving..." : "Save project details"}
              </LButton>

              <div
                className="l-settings-heading"
                style={{ marginTop: 24, marginBottom: 12 }}
              >
                <h2>Project information</h2>
                <p>Read-only — managed by the lecturer.</p>
              </div>

              <div className="l-access-card">
                <span>
                  <LIcon name="file" />
                </span>
                <div>
                  <b>{projectTitle || "No project linked"}</b>
                  <p>
                    {projectDescription || "No description set"}
                    {projectDeadline
                      ? ` · Deadline ${new Date(
                          projectDeadline,
                        ).toLocaleDateString("en-GB", {
                          day: "numeric",
                          month: "short",
                          year: "numeric",
                        })}`
                      : ""}
                  </p>
                </div>
              </div>
            </>
          )}

          {tab === "Members & leader" && (
            <>
              <SettingsHeading
                title="Leadership and members"
                text="Transfer leadership to another member of this group."
              />

              <LSelect
                label="Current leader"
                value={leaderId}
                onChange={(e) => setLeaderId(e.target.value)}
              >
                {members.length === 0 && (
                  <option value="">No members in this group</option>
                )}
                {members.map((m) => (
                  <option key={m._id} value={m._id}>
                    {m.name}
                  </option>
                ))}
              </LSelect>

              <LButton
                onClick={() => transferLeadership(leaderId)}
                disabled={
                  locked ||
                  !leaderId ||
                  leaderId === String(group?.leader?._id ?? group?.leader)
                }
              >
                <LIcon name="users" />
                {saving ? "Updating..." : "Transfer leadership"}
              </LButton>

              <div
                className="l-settings-heading"
                style={{ marginTop: 24, marginBottom: 12 }}
              >
                <h2>Current members</h2>
                <p>{members.length} people in this group</p>
              </div>

              {members.length === 0 && (
                <p className="l-empty-copy">No members in this group yet.</p>
              )}

              {members.map((m) => {
                const isCurrentLeader =
                  String(m._id) === String(group?.leader?._id ?? group?.leader);
                return (
                  <div
                    key={m._id}
                    className="l-setting-row"
                    style={{ alignItems: "center", gap: 12 }}
                  >
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <b style={{ display: "block" }}>{m.name}</b>
                      <small style={{ color: "#6d7886" }}>
                        {m.email ?? "No email"}
                        {m.studentId ? ` · ${m.studentId}` : ""}
                      </small>
                    </div>
                    {isCurrentLeader ? (
                      <LBadge tone="green">LEADER</LBadge>
                    ) : (
                      <LBadge tone="slate">
                        {(m.role ?? "member").toUpperCase()}
                      </LBadge>
                    )}
                  </div>
                );
              })}
            </>
          )}

          {tab === "Lecturer access" && (
            <>
              <SettingsHeading
                title="Lecturer visibility"
                text="The lecturer has full read access to this group's tasks, evidence, and contribution data."
              />

              {lecturer ? (
                <div className="l-access-card">
                  <span>
                    <LIcon name="shield" />
                  </span>
                  <div>
                    <b>{lecturer.name ?? "Lecturer"}</b>
                    <p>
                      {lecturer.email ? `${lecturer.email} · ` : ""}
                      Full project access
                    </p>
                  </div>
                  <LBadge tone="green">ACTIVE</LBadge>
                </div>
              ) : (
                <p className="l-empty-copy">
                  No lecturer is linked to this project yet.
                </p>
              )}

              <div className="l-info" style={{ marginTop: 12 }}>
                <LIcon name="shield" size={14} />
                <span>
                  The lecturer can view every subtask, comment, and submission
                  in this group. Permissions are managed at the project level by
                  the lecturer and cannot be modified here.
                </span>
              </div>

              {canEdit && (
                <div className="l-settings-actions" style={{ marginTop: 16 }}>
                  <LButton kind="secondary" onClick={() => openModal("submit")}>
                    <LIcon name="send" /> Submit project to lecturer
                  </LButton>
                </div>
              )}
            </>
          )}

          {tab === "Danger zone" && (
            <>
              <SettingsHeading
                title="Danger zone"
                text="These actions affect every member of the group."
              />

              <div className="l-danger-row critical">
                <div>
                  <b>Archive project</b>
                  <p>
                    Make this group read-only for all members. Tasks, evidence,
                    and reports remain available to the lecturer.
                  </p>
                </div>
                <LButton
                  kind="danger"
                  disabled={!canEdit || saving}
                  onClick={archiveProject}
                >
                  Archive group
                </LButton>
              </div>
            </>
          )}
        </section>
      </div>
    </>
  );
}

function SettingsHeading({ title, text }) {
  return (
    <div className="l-settings-heading">
      <h2>{title}</h2>
      <p>{text}</p>
    </div>
  );
}
