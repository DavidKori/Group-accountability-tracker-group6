import { useEffect, useMemo, useState } from "react";
import {
  LBadge,
  LButton,
  LField,
  LIcon,
  LProgress,
  LSelect,
  LeaderModal,
  PageTitle,
} from "../components/LeaderUI.jsx";
import api from "../api/axios.js";
import { useUser } from "../context/userContext.jsx";

const initialsOf = (name) =>
  name
    ? name
        .split(" ")
        .map((p) => p[0])
        .join("")
        .slice(0, 2)
        .toUpperCase()
    : "?";

const errorText = (err, fallback) =>
  err?.response?.data?.message ?? err?.message ?? fallback;

export default function LeaderSettings({ notify }) {
  const { user, setUser } = useUser();
  const [section, setSection] = useState("Profile");
  const [saving, setSaving] = useState(false);

  // ── Profile ──────────────────────────────────────────────────────
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [department, setDepartment] = useState("");
  const [bio, setBio] = useState("");

  // ── Password ─────────────────────────────────────────────────────
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");

  // ── Privacy ──────────────────────────────────────────────────────
  const [privacy, setPrivacy] = useState({
    shareContribution: true,
    showActivity: true,
  });

  // ── Notification preferences ─────────────────────────────────────
  const [prefs, setPrefs] = useState({
    task: true,
    submission: true,
    deadline: true,
    group: true,
  });

  // ── Activity ─────────────────────────────────────────────────────
  const [activity, setActivity] = useState([]);
  const [activityLoading, setActivityLoading] = useState(false);

  // ── 2FA ──────────────────────────────────────────────────────────
  const [twoFactorOpen, setTwoFactorOpen] = useState(false);
  const [twoFactorStep, setTwoFactorStep] = useState("intro");
  const [twoFactorQr, setTwoFactorQr] = useState(null);
  const [twoFactorManual, setTwoFactorManual] = useState("");
  const [twoFactorCode, setTwoFactorCode] = useState("");
  const [twoFactorBusy, setTwoFactorBusy] = useState(false);

  const roleLabel = useMemo(() => {
    if (user?.role === "lecturer") return "Lecturer";
    if (user?.role === "leader") return "Group leader";
    return "Member";
  }, [user?.role]);

  // Sync from user object
  useEffect(() => {
    const [first = "", ...rest] = (user?.name ?? "").split(" ");
    setFirstName(first);
    setLastName(rest.join(" "));
    setDepartment(user?.department ?? "");
    setBio(user?.bio ?? "");
    setPrivacy({
      shareContribution: user?.privacy?.shareContribution ?? true,
      showActivity: user?.privacy?.showActivity ?? true,
    });
    setPrefs({
      task: user?.notificationPreferences?.task ?? true,
      submission: user?.notificationPreferences?.submission ?? true,
      deadline: user?.notificationPreferences?.deadline ?? true,
      group: user?.notificationPreferences?.group ?? true,
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?._id]);

  // Load activity on mount
  useEffect(() => {
    loadActivity();
  }, []);

  const persistUser = (updated) => {
    setUser?.(updated);
    localStorage.setItem("user", JSON.stringify(updated));
  };

  const loadActivity = async () => {
    setActivityLoading(true);
    try {
      const response = await api.get("/users/me/activity");
      const data = response?.data ?? [];
      setActivity(Array.isArray(data) ? data : []);
    } catch {
      setActivity([]);
    } finally {
      setActivityLoading(false);
    }
  };

  // ── Handlers ─────────────────────────────────────────────────────
  const saveProfile = async () => {
    const name = `${firstName} ${lastName}`.trim();
    if (!name) return notify("Name cannot be empty");
    setSaving(true);
    try {
      const response = await api.put(`/users/${user._id}`, {
        name,
        department,
        bio,
      });
      persistUser(response?.data ?? { ...user, name, department, bio });
      notify("Profile saved");
    } catch (err) {
      notify(errorText(err, "Failed to save profile"));
    } finally {
      setSaving(false);
    }
  };

  const updatePassword = async () => {
    if (newPassword.length < 8)
      return notify("New password must be at least 8 characters");
    if (newPassword !== confirmPassword)
      return notify("New passwords do not match");
    setSaving(true);
    try {
      await api.put("/auth/change-password", {
        currentPassword,
        newPassword,
      });
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
      notify("Password updated");
      loadActivity();
    } catch (err) {
      notify(errorText(err, "Failed to update password"));
    } finally {
      setSaving(false);
    }
  };

  const savePrivacy = async () => {
    setSaving(true);
    try {
      const response = await api.put(`/users/${user._id}`, { privacy });
      persistUser(response?.data ?? { ...user, privacy });
      notify("Privacy preferences saved");
    } catch (err) {
      notify(errorText(err, "Failed to save privacy settings"));
    } finally {
      setSaving(false);
    }
  };

  const savePreferences = async () => {
    setSaving(true);
    try {
      const response = await api.put(`/users/${user._id}`, {
        notificationPreferences: prefs,
      });
      persistUser(
        response?.data ?? { ...user, notificationPreferences: prefs },
      );
      notify("Notification preferences saved");
    } catch (err) {
      notify(errorText(err, "Failed to save preferences"));
    } finally {
      setSaving(false);
    }
  };

  const togglePrivacy = (key) =>
    setPrivacy((prev) => ({ ...prev, [key]: !prev[key] }));

  const togglePref = (key) =>
    setPrefs((prev) => ({ ...prev, [key]: !prev[key] }));

  const requestExport = async () => {
    try {
      const response = await api.get("/users/me/export", {
        responseType: "blob",
      });
      const url = window.URL.createObjectURL(new Blob([response.data]));
      const link = document.createElement("a");
      link.href = url;
      link.setAttribute(
        "download",
        `contribu-export-${user?.studentId ?? "data"}.json`,
      );
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.URL.revokeObjectURL(url);
      notify("Data export downloaded");
    } catch (err) {
      notify(errorText(err, "Could not export data"));
    }
  };

  // ── 2FA ──────────────────────────────────────────────────────────
  const openTwoFactor = () => {
    setTwoFactorStep(user?.twoFactorEnabled ? "manage" : "intro");
    setTwoFactorCode("");
    setTwoFactorQr(null);
    setTwoFactorManual("");
    setTwoFactorOpen(true);
  };

  const startTwoFactorSetup = async () => {
    setTwoFactorBusy(true);
    try {
      const response = await api.post("/auth/2fa/start");
      setTwoFactorQr(response?.data?.qrCodeDataUrl ?? null);
      setTwoFactorManual(response?.data?.secret ?? "");
      setTwoFactorStep("verify");
    } catch (err) {
      notify(errorText(err, "Could not start 2FA setup"));
    } finally {
      setTwoFactorBusy(false);
    }
  };

  const verifyTwoFactor = async () => {
    if (twoFactorCode.trim().length < 6)
      return notify("Enter the 6-digit code");
    setTwoFactorBusy(true);
    try {
      await api.post("/auth/2fa/verify", { code: twoFactorCode.trim() });
      setTwoFactorStep("done");
      persistUser({ ...user, twoFactorEnabled: true });
      notify("Two-factor authentication enabled");
    } catch (err) {
      notify(errorText(err, "Invalid verification code"));
    } finally {
      setTwoFactorBusy(false);
    }
  };

  const disableTwoFactor = async () => {
    setTwoFactorBusy(true);
    try {
      await api.post("/auth/2fa/disable");
      persistUser({ ...user, twoFactorEnabled: false });
      notify("Two-factor authentication disabled");
      setTwoFactorOpen(false);
    } catch (err) {
      notify(errorText(err, "Could not disable 2FA"));
    } finally {
      setTwoFactorBusy(false);
    }
  };

  const formatActivity = (entry) => {
    const label =
      {
        login: "Signed in",
        login_2fa: "Signed in (2FA)",
        login_2fa_live: "Verified session",
        password_change: "Password changed",
        "2fa_enabled": "Two-factor enabled",
        "2fa_disabled": "Two-factor disabled",
      }[entry.action] ?? entry.action;
    const when = entry.at
      ? new Date(entry.at).toLocaleString("en-GB", {
          day: "numeric",
          month: "short",
          hour: "2-digit",
          minute: "2-digit",
        })
      : "";
    return { label, when };
  };

  return (
    <>
      <PageTitle
        eyebrow="ACCOUNT"
        title="Settings"
        description="Manage your profile, security, notifications, and privacy."
      />

      <div className="l-settings-layout">
        <nav>
          {[
            ["Profile", "users"],
            ["Account security", "shield"],
            ["Notifications", "bell"],
            ["Privacy & data", "lock"],
          ].map(([label, icon]) => (
            <button
              key={label}
              className={section === label ? "active" : ""}
              onClick={() => setSection(label)}
            >
              <LIcon name={icon} />
              {label}
            </button>
          ))}
        </nav>

        <section className="l-card l-settings-panel">
          {/* ═══════════ PROFILE ═══════════ */}
          {section === "Profile" && (
            <>
              <SettingsHeading
                title="Personal profile"
                text="Visible to your team and lecturer."
              />

              <div className="l-access-card">
                <span>
                  <b
                    style={{
                      display: "grid",
                      placeItems: "center",
                      width: "100%",
                      height: "100%",
                      borderRadius: "50%",
                      background: "#eae3fc",
                      color: "#6345ad",
                      fontWeight: 700,
                      fontSize: 13,
                    }}
                  >
                    {initialsOf(user?.name)}
                  </b>
                </span>
                <div>
                  <b>{user?.name ?? "—"}</b>
                  <p>
                    {roleLabel} · {user?.email ?? "—"}
                  </p>
                </div>
                <LBadge tone="green">{(roleLabel ?? "").toUpperCase()}</LBadge>
              </div>

              <div className="l-form-grid">
                <LField
                  label="First name"
                  value={firstName}
                  onChange={(e) => setFirstName(e.target.value)}
                />
                <LField
                  label="Last name"
                  value={lastName}
                  onChange={(e) => setLastName(e.target.value)}
                />
              </div>

              <div className="l-form-grid">
                <LField
                  label="Email"
                  value={user?.email ?? ""}
                  onChange={() => {}}
                  placeholder="Set by admin"
                />
                <LField
                  label="Student ID"
                  value={user?.studentId ?? ""}
                  onChange={() => {}}
                  placeholder="Set by admin"
                />
              </div>

              <LField
                label="Department"
                value={department}
                onChange={(e) => setDepartment(e.target.value)}
                placeholder="School or department"
              />

              <label className="l-field">
                <span>Short bio</span>
                <textarea
                  value={bio}
                  onChange={(e) => setBio(e.target.value)}
                  placeholder="A line or two about yourself"
                />
              </label>

              <LButton onClick={saveProfile} disabled={saving}>
                {saving ? "Saving..." : "Save profile"}
              </LButton>
            </>
          )}

          {/* ═══════════ SECURITY ═══════════ */}
          {section === "Account security" && (
            <>
              <SettingsHeading
                title="Password and security"
                text="Keep your account protected."
              />

              <div className="l-form-grid">
                <LField
                  label="Current password"
                  type="password"
                  value={currentPassword}
                  onChange={(e) => setCurrentPassword(e.target.value)}
                />
                <LField
                  label="New password"
                  type="password"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="At least 8 characters"
                />
                <LField
                  label="Confirm new password"
                  type="password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                />
              </div>

              <LButton
                onClick={updatePassword}
                disabled={saving || !currentPassword || !newPassword}
              >
                {saving ? "Updating..." : "Update password"}
              </LButton>

              <div
                className="l-settings-heading"
                style={{ marginTop: 24, marginBottom: 12 }}
              >
                <h2>Two-factor authentication</h2>
                <p>
                  {user?.twoFactorEnabled
                    ? "Enabled — a code is required on sign-in."
                    : "Add a second step to your sign-in."}
                </p>
              </div>

              <div
                className="l-setting-row"
                style={{ alignItems: "center", gap: 12 }}
              >
                <div style={{ flex: 1 }}>
                  <b>Authenticator app</b>
                  <p style={{ color: "#6d7886", fontSize: 13, marginTop: 4 }}>
                    Use Google Authenticator, Microsoft Authenticator, or any
                    TOTP app.
                  </p>
                </div>
                <LBadge tone={user?.twoFactorEnabled ? "blue" : "slate"}>
                  {user?.twoFactorEnabled ? "ENABLED" : "DISABLED"}
                </LBadge>
                <LButton
                  kind={user?.twoFactorEnabled ? "secondary" : "primary"}
                  onClick={openTwoFactor}
                >
                  {user?.twoFactorEnabled ? "Manage 2FA" : "Enable 2FA"}
                </LButton>
              </div>

              <div
                className="l-settings-heading"
                style={{ marginTop: 24, marginBottom: 12 }}
              >
                <h2>Recent activity</h2>
                <p>Last sign-ins and security events.</p>
              </div>

              <div style={{ marginBottom: 8 }}>
                <LButton
                  kind="secondary"
                  onClick={loadActivity}
                  disabled={activityLoading}
                >
                  <LIcon name="history" />{" "}
                  {activityLoading ? "Loading..." : "Refresh"}
                </LButton>
              </div>

              {activity.length === 0 && !activityLoading && (
                <p className="l-empty-copy">No recent activity.</p>
              )}

              {activity.map((entry, index) => {
                const { label, when } = formatActivity(entry);
                return (
                  <div
                    key={`${entry.at}-${index}`}
                    className="l-setting-row"
                    style={{ alignItems: "center" }}
                  >
                    <div style={{ flex: 1 }}>
                      <b>{label}</b>
                      <small style={{ color: "#6d7886" }}>
                        {when}
                        {entry.ip ? ` · ${entry.ip}` : ""}
                      </small>
                    </div>
                  </div>
                );
              })}
            </>
          )}

          {/* ═══════════ NOTIFICATIONS ═══════════ */}
          {section === "Notifications" && (
            <>
              <SettingsHeading
                title="Notification preferences"
                text="Choose which events reach you."
              />

              {[
                ["task", "New task assignments"],
                ["deadline", "Deadline reminders"],
                ["submission", "Review decisions"],
                ["group", "Group announcements"],
              ].map(([key, label]) => (
                <label key={key} className="l-toggle-row">
                  <span>
                    <b>{label}</b>
                    <small>Send this as an in-app notification.</small>
                  </span>
                  <input
                    type="checkbox"
                    checked={prefs[key]}
                    onChange={() => togglePref(key)}
                  />
                </label>
              ))}

              <LButton onClick={savePreferences} disabled={saving}>
                {saving ? "Saving..." : "Save preferences"}
              </LButton>
            </>
          )}

          {/* ═══════════ PRIVACY ═══════════ */}
          {section === "Privacy & data" && (
            <>
              <SettingsHeading
                title="Privacy and data"
                text="Control what teammates see and download your information."
              />

              <label className="l-toggle-row">
                <span>
                  <b>Contribution visibility</b>
                  <small>
                    Allow group members to see your completion score.
                  </small>
                </span>
                <input
                  type="checkbox"
                  checked={privacy.shareContribution}
                  onChange={() => togglePrivacy("shareContribution")}
                />
              </label>

              <label className="l-toggle-row">
                <span>
                  <b>Activity status</b>
                  <small>Show your last active time to project leaders.</small>
                </span>
                <input
                  type="checkbox"
                  checked={privacy.showActivity}
                  onChange={() => togglePrivacy("showActivity")}
                />
              </label>

              <LButton onClick={savePrivacy} disabled={saving}>
                {saving ? "Saving..." : "Save privacy settings"}
              </LButton>

              <div
                className="l-settings-heading"
                style={{ marginTop: 24, marginBottom: 12 }}
              >
                <h2>Download your data</h2>
                <p>
                  Export tasks, evidence metadata, comments, and contribution
                  history as JSON.
                </p>
              </div>

              <LButton kind="secondary" onClick={requestExport}>
                <LIcon name="download" /> Request export
              </LButton>
            </>
          )}
        </section>
      </div>

      {/* ═══════════ 2FA MODAL ═══════════ */}
      {twoFactorOpen && (
        <LeaderModal
          title="Two-factor authentication"
          subtitle={
            user?.twoFactorEnabled
              ? "Manage your second verification step."
              : "Add a verification code to your sign-in."
          }
          close={() => (twoFactorBusy ? null : setTwoFactorOpen(false))}
          footer={
            <>
              <LButton
                kind="secondary"
                onClick={() => setTwoFactorOpen(false)}
                disabled={twoFactorBusy}
              >
                Close
              </LButton>
              <LButton
                kind={user?.twoFactorEnabled ? "danger" : "primary"}
                onClick={
                  user?.twoFactorEnabled
                    ? disableTwoFactor
                    : twoFactorStep === "intro"
                      ? startTwoFactorSetup
                      : twoFactorStep === "verify"
                        ? verifyTwoFactor
                        : () => setTwoFactorOpen(false)
                }
                disabled={
                  twoFactorBusy ||
                  (twoFactorStep === "verify" &&
                    twoFactorCode.trim().length < 6)
                }
              >
                {user?.twoFactorEnabled
                  ? twoFactorBusy
                    ? "Disabling..."
                    : "Disable 2FA"
                  : twoFactorStep === "intro"
                    ? twoFactorBusy
                      ? "Starting..."
                      : "Start setup"
                    : twoFactorStep === "verify"
                      ? twoFactorBusy
                        ? "Verifying..."
                        : "Verify code"
                      : "Done"}
              </LButton>
            </>
          }
        >
          {twoFactorStep === "intro" && !user?.twoFactorEnabled && (
            <div className="l-info">
              <LIcon name="shield" size={14} />
              <span>
                You'll scan a QR code with an authenticator app, then enter the
                6-digit code it generates to confirm.
              </span>
            </div>
          )}

          {twoFactorStep === "verify" && !user?.twoFactorEnabled && (
            <>
              {twoFactorQr && (
                <div style={{ textAlign: "center", marginBottom: 12 }}>
                  <img
                    src={twoFactorQr}
                    alt="Scan with your authenticator app"
                    style={{
                      width: 180,
                      height: 180,
                      borderRadius: 8,
                      background: "#fff",
                      padding: 8,
                    }}
                  />
                </div>
              )}
              {twoFactorManual && (
                <p
                  className="l-info"
                  style={{ justifyContent: "center", textAlign: "center" }}
                >
                  <span>
                    Or enter manually: <code>{twoFactorManual}</code>
                  </span>
                </p>
              )}
              <LField
                label="6-digit code"
                value={twoFactorCode}
                onChange={(e) =>
                  setTwoFactorCode(
                    e.target.value.replace(/\D/g, "").slice(0, 6),
                  )
                }
                placeholder="123456"
              />
            </>
          )}

          {twoFactorStep === "done" && (
            <div className="l-info">
              <LIcon name="check" size={14} />
              <span>Two-factor authentication is now enabled.</span>
            </div>
          )}

          {user?.twoFactorEnabled && (
            <div className="l-info">
              <LIcon name="shield" size={14} />
              <span>
                Two-factor is active. Disabling it will require only your
                password on the next sign-in.
              </span>
            </div>
          )}
        </LeaderModal>
      )}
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
