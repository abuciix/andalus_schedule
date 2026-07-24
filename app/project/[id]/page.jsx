"use client";

import { useState, useEffect, useMemo, useRef } from "react";
import {
  resolveSchedule,
  fmt,
  PHASES,
  PHASE_MAJOR,
  PHASE_LABELS,
  STATUS_OPTIONS,
  INITIAL_TASKS,
} from "@/lib/scheduleEngine";

const PHASE_COLORS = { PD: "#6B7F91", SD: "#1B5FA8", DD: "#B98A2E", CD: "#C0392B" };
const STATUS_COLORS = { "Not Started": "#9FB1C2", "In Progress": "#1B5FA8", "Under Review": "#B98A2E", Complete: "#2E7D5B" };

export default function ProjectPage({ params }) {
  const projectId = params.id;

  const [loadState, setLoadState] = useState("loading"); // 'loading' | 'ready' | 'not_found' | 'error'
  const [tasks, setTasks] = useState(INITIAL_TASKS);
  const [kickoff, setKickoff] = useState("");
  const [info, setInfo] = useState(null);
  const [hasPasscode, setHasPasscode] = useState(false);
  const [isEditor, setIsEditor] = useState(false);

  const [showUnlock, setShowUnlock] = useState(false);
  const [unlockDraft, setUnlockDraft] = useState("");
  const [unlockError, setUnlockError] = useState("");

  const [masterPasscodeInput, setMasterPasscodeInput] = useState("");
  const [createError, setCreateError] = useState("");
  const [creating, setCreating] = useState(false);

  const [saveStatus, setSaveStatus] = useState("idle"); // idle | saving | saved | error
  const [linkCopied, setLinkCopied] = useState(false);
  const skipNextSave = useRef(true);

  // ---- Load the project on mount ----
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch(`/api/projects/${projectId}`);
        if (cancelled) return;
        if (res.status === 404) {
          setLoadState("not_found");
          return;
        }
        if (!res.ok) {
          setLoadState("error");
          return;
        }
        const data = await res.json();
        setTasks(data.tasks);
        setKickoff(data.kickoff);
        setInfo(data.info);
        setHasPasscode(data.hasPasscode);
        setIsEditor(data.isEditor);
        skipNextSave.current = true;
        setLoadState("ready");
      } catch {
        if (!cancelled) setLoadState("error");
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [projectId]);

  // ---- Debounced autosave (editors only) ----
  useEffect(() => {
    if (loadState !== "ready" || !isEditor) return;
    if (skipNextSave.current) {
      skipNextSave.current = false;
      return;
    }
    setSaveStatus("saving");
    const t = setTimeout(async () => {
      try {
        const res = await fetch(`/api/projects/${projectId}`, {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ tasks, kickoff, info }),
        });
        setSaveStatus(res.ok ? "saved" : "error");
      } catch {
        setSaveStatus("error");
      }
    }, 700);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tasks, kickoff, info, loadState, isEditor]);

  const { data: scheduled, error: scheduleError } = useMemo(() => {
    if (loadState !== "ready") return { data: [], error: null };
    try {
      return { data: resolveSchedule(tasks, new Date(kickoff + "T00:00:00")), error: null };
    } catch (e) {
      return { data: tasks.map((t) => ({ ...t, startDate: null, endDate: null, drivingPrecedent: null })), error: e.message };
    }
  }, [tasks, kickoff, loadState]);

  const permitTask = scheduled.find((t) => t.id === "3.6" && t.endDate);
  const validDates = scheduled.filter((t) => t.startDate && t.endDate);
  const minDate = validDates.length ? validDates.reduce((m, t) => (t.startDate < m ? t.startDate : m), validDates[0].startDate) : new Date();
  const maxDate = validDates.length ? validDates.reduce((m, t) => (t.endDate > m ? t.endDate : m), validDates[0].endDate) : minDate;
  const totalSpan = Math.max(1, (maxDate - minDate) / 86400000);

  function updateTask(id, field, value) {
    setTasks((prev) => prev.map((t) => (t.id === id ? { ...t, [field]: value } : t)));
  }

  function updatePrecedents(id, rawText) {
    const validIds = new Set(tasks.map((t) => t.id));
    const parsed = rawText.split(",").map((s) => s.trim()).filter((s) => s && s !== id && validIds.has(s));
    updateTask(id, "precedents", [...new Set(parsed)]);
  }

  function addTask(phase) {
    const major = PHASE_MAJOR[phase];
    const siblings = tasks.filter((t) => t.phase === phase);
    const maxMinor = siblings.reduce((max, t) => {
      const minor = parseInt((t.id.split(".")[1] || "0"), 10);
      return Number.isFinite(minor) && minor > max ? minor : max;
    }, 0);
    const newTask = {
      id: `${major}.${maxMinor + 1}`,
      phase,
      description: "New Task",
      precedents: siblings.length ? [siblings[siblings.length - 1].id] : [],
      durationDays: 3,
      status: "Not Started",
      notes: "",
    };
    setTasks((prev) => {
      const idx = prev.map((t) => t.phase).lastIndexOf(phase);
      const next = [...prev];
      next.splice(idx + 1, 0, newTask);
      return next;
    });
  }

  function removeTask(id) {
    setTasks((prev) => {
      const removed = prev.find((t) => t.id === id);
      const removedPrecedents = removed ? removed.precedents : [];
      return prev
        .filter((t) => t.id !== id)
        .map((t) =>
          t.precedents.includes(id)
            ? { ...t, precedents: [...new Set([...t.precedents.filter((p) => p !== id), ...removedPrecedents])] }
            : t
        );
    });
  }

  function updateInfo(field, value) {
    setInfo((prev) => ({ ...prev, [field]: value }));
  }

  async function attemptUnlock() {
    const res = await fetch(`/api/projects/${projectId}/unlock`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ passcode: unlockDraft }),
    });
    if (res.ok) {
      setIsEditor(true);
      setShowUnlock(false);
      setUnlockDraft("");
      setUnlockError("");
    } else {
      setUnlockError("That passcode doesn't match. Ask the project author for it.");
    }
  }

  async function createHere() {
    setCreating(true);
    setCreateError("");
    const res = await fetch("/api/projects", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: projectId, masterPasscode: masterPasscodeInput.trim() }),
    });
    setCreating(false);
    if (res.ok) {
      window.location.reload(); // simplest way to re-run the normal load flow
    } else {
      const data = await res.json().catch(() => ({}));
      setCreateError(data.error || "Couldn't create the project.");
    }
  }

  async function lockAgain() {
    await fetch(`/api/projects/${projectId}/lock`, { method: "POST" });
    setIsEditor(false);
  }

  function copyShareLink() {
    const link = `${window.location.origin}/project/${projectId}`;
    navigator.clipboard
      .writeText(link)
      .then(() => {
        setLinkCopied(true);
        setTimeout(() => setLinkCopied(false), 2000);
      })
      .catch(() => window.prompt("Copy this link:", link));
  }

  if (loadState === "loading") {
    return <div style={styles.centerScreen}>Loading project…</div>;
  }
  if (loadState === "not_found") {
    return (
      <div style={styles.shell}>
        <div style={styles.card}>
          <div style={styles.cardTitle}>No project called "{projectId}" yet</div>
          <div style={styles.cardSubtitle}>
            If you're on the team and want to create it under this link, enter the team passcode below.
          </div>
          <input
            type="password"
            autoFocus
            value={masterPasscodeInput}
            onChange={(e) => setMasterPasscodeInput(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && createHere()}
            placeholder="Team passcode"
            style={styles.input}
          />
          {createError && <div style={styles.errorText}>{createError}</div>}
          <button onClick={createHere} disabled={creating} style={styles.primaryBtn}>
            {creating ? "Creating…" : "Create This Project"}
          </button>
          <div style={{ marginTop: "10px" }}>
            <a href="/" style={{ fontSize: "11px", color: "#4E6B84" }}>← Back</a>
          </div>
        </div>
      </div>
    );
  }
  if (loadState === "error") {
    return <div style={styles.centerScreen}>Something went wrong loading this project. Try reloading.</div>;
  }

  return (
    <div style={styles.page}>
      <style>{`
        @media print { .no-print { display: none !important; } }
        input:disabled, select:disabled, textarea:disabled { opacity: 0.55; cursor: not-allowed; }
      `}</style>

      <div style={styles.header}>
        <h1 style={styles.title}>{info.projectName || "Untitled Project"}</h1>
        <button onClick={() => window.print()} className="no-print" style={styles.primaryBtn}>
          Save as PDF
        </button>
      </div>

      <div className="no-print" style={styles.lockBar}>
        <span>PROJECT</span>
        <span style={styles.badge}>{projectId}</span>
        {isEditor ? (
          <span style={{ ...styles.badge, background: "#E4F1EA", color: "#2E7D5B" }}>EDITING UNLOCKED</span>
        ) : (
          <span style={{ ...styles.badge, background: "#F7D9D3", color: "#8A281C" }}>VIEW ONLY</span>
        )}
        {isEditor && hasPasscode && <button onClick={lockAgain} style={styles.smallBtn}>Lock</button>}
        {!isEditor && hasPasscode && <button onClick={() => setShowUnlock(true)} style={styles.smallBtn}>Edit Data</button>}
        <button onClick={copyShareLink} style={styles.smallBtn}>{linkCopied ? "Link Copied ✓" : "Copy Share Link"}</button>
        <span style={{ marginLeft: "auto", color: "#4E6B84" }}>
          {isEditor ? (saveStatus === "saving" ? "Saving…" : saveStatus === "error" ? "⚠ Save failed" : "All changes saved") : "Viewers can sign and leave remarks below."}
        </span>
      </div>

      {scheduleError && (
        <div className="no-print" style={styles.errorBanner}>
          ⚠ Schedule not recalculated — {scheduleError}. Check the Precedent field on the task you just edited.
        </div>
      )}

      <div style={styles.metricStrip}>
        <div>
          <div style={styles.metricLabel}>BUILDING PERMIT SUBMISSION — TARGET</div>
          <div style={styles.metricValue}>{permitTask ? fmt(permitTask.endDate) : "—"}</div>
        </div>
      </div>

      {/* ---- Letterhead fields ---- */}
      <div style={styles.card}>
        <div style={styles.grid}>
          <Field label="PROJECT NAME" value={info.projectName} onChange={(v) => updateInfo("projectName", v)} disabled={!isEditor} />
          <Field label="PROJECT NO." value={info.projectNumber} onChange={(v) => updateInfo("projectNumber", v)} disabled={!isEditor} />
          <Field label="PROJECT ADDRESS" value={info.projectAddress} onChange={(v) => updateInfo("projectAddress", v)} disabled={!isEditor} />
          <Field label="REPRESENTATIVE" value={info.representative} onChange={(v) => updateInfo("representative", v)} disabled={!isEditor} />
          <Field label="ASSIGNED ARCHITECT" value={info.architect} onChange={(v) => updateInfo("architect", v)} disabled={!isEditor} />
          <div>
            <label style={styles.label}>KICK-OFF DATE</label>
            <input type="date" value={kickoff} onChange={(e) => setKickoff(e.target.value)} disabled={!isEditor} style={styles.input} />
          </div>
        </div>

        <div style={styles.signatureRow}>
          <div>
            <div style={styles.label}>SIGNED BY (Issuing Architect)</div>
            <Field value={info.signedByName} onChange={(v) => updateInfo("signedByName", v)} disabled={!isEditor} placeholder="Printed name" />
            <input type="date" value={info.signedByDate} onChange={(e) => updateInfo("signedByDate", e.target.value)} disabled={!isEditor} style={styles.input} />
          </div>
          <div>
            <div style={styles.label}>RECEIVED BY (Client / Representative)</div>
            <Field value={info.receivedByName} onChange={(v) => updateInfo("receivedByName", v)} placeholder="Printed name" />
            <input type="date" value={info.receivedByDate} onChange={(e) => updateInfo("receivedByDate", e.target.value)} style={styles.input} />
          </div>
        </div>
      </div>

      {/* ---- Phases ---- */}
      {PHASES.map((phase) => {
        const phaseTasks = scheduled.filter((t) => t.phase === phase);
        return (
          <div key={phase} style={styles.phaseBlock}>
            <div style={{ ...styles.phaseHeader, borderColor: PHASE_COLORS[phase] }}>
              <span style={{ ...styles.badge, background: PHASE_COLORS[phase], color: "#fff" }}>{phase}</span>
              <span style={styles.phaseName}>{PHASE_LABELS[phase]}</span>
            </div>

            {phaseTasks.map((t) => {
              const isGatekeeper = t.precedents.length > 1;
              const hasDates = !!(t.startDate && t.endDate);
              const leftPct = hasDates ? ((t.startDate - minDate) / 86400000 / totalSpan) * 100 : 0;
              const widthPct = hasDates ? Math.max(1.2, ((t.endDate - t.startDate) / 86400000 + 1) / totalSpan * 100) : 0;
              return (
                <div key={t.id} style={styles.taskRow}>
                  <div style={styles.colId}>{t.id}</div>
                  <div style={styles.colDesc}>
                    <input value={t.description} onChange={(e) => updateTask(t.id, "description", e.target.value)} disabled={!isEditor} style={styles.descInput} />
                    <input
                      value={t.notes}
                      onChange={(e) => updateTask(t.id, "notes", e.target.value)}
                      disabled={!isEditor}
                      placeholder="Notes & remarks…"
                      style={styles.notesInput}
                    />
                  </div>
                  <div style={styles.colPrec}>
                    {t.precedents.length === 0 ? <span style={{ color: "#9FB1C2" }}>—</span> : t.precedents.map((p) => (
                      <span key={p} style={{ ...styles.chip, borderColor: p === t.drivingPrecedent ? "#C0392B" : "#C6D6E2" }}>{p}</span>
                    ))}
                    {isGatekeeper && <div style={styles.gatekeeperTag}>waits for latest</div>}
                    {isEditor && (
                      <input
                        placeholder="e.g. 1.2, 1.3"
                        defaultValue={t.precedents.join(", ")}
                        onBlur={(e) => updatePrecedents(t.id, e.target.value)}
                        style={styles.precInput}
                      />
                    )}
                  </div>
                  <div style={styles.colDur}>
                    <input
                      type="number"
                      min={1}
                      value={t.durationDays}
                      onChange={(e) => updateTask(t.id, "durationDays", parseInt(e.target.value) || 1)}
                      disabled={!isEditor}
                      style={styles.durInput}
                    />
                  </div>
                  <div style={styles.colDate}>{hasDates ? fmt(t.startDate) : "—"}</div>
                  <div style={styles.colDate}>{hasDates ? fmt(t.endDate) : "—"}</div>
                  <div style={styles.colStatus}>
                    <select value={t.status} onChange={(e) => updateTask(t.id, "status", e.target.value)} disabled={!isEditor} style={{ ...styles.select, borderColor: STATUS_COLORS[t.status] }}>
                      {STATUS_OPTIONS.map((s) => <option key={s} value={s}>{s}</option>)}
                    </select>
                  </div>
                  <div style={styles.colGantt}>
                    <div style={styles.ganttTrack}>
                      {hasDates && (
                        <div style={{ ...styles.ganttBar, left: `${leftPct}%`, width: `${widthPct}%`, background: t.id === "3.6" ? "#C0392B" : PHASE_COLORS[phase] }} />
                      )}
                    </div>
                    {isEditor && (
                      <button onClick={() => removeTask(t.id)} className="no-print" style={styles.removeBtn} title={`Remove ${t.id}`}>×</button>
                    )}
                  </div>
                </div>
              );
            })}

            {isEditor && (
              <button onClick={() => addTask(phase)} className="no-print" style={styles.addBtn}>
                + Add Task to {PHASE_LABELS[phase]}
              </button>
            )}
          </div>
        );
      })}

      <div style={styles.card}>
        <div style={styles.label}>GENERAL NOTES &amp; REMARKS</div>
        <textarea
          rows={4}
          value={info.generalNotes}
          onChange={(e) => updateInfo("generalNotes", e.target.value)}
          placeholder="Record any project-wide remarks, third-party dependencies, client instructions…"
          style={{ ...styles.input, width: "100%" }}
        />
      </div>

      {showUnlock && (
        <div className="no-print" style={styles.modalOverlay} onClick={() => setShowUnlock(false)}>
          <div style={styles.modalBox} onClick={(e) => e.stopPropagation()}>
            <div style={styles.modalTitle}>Edit Data</div>
            <input
              type="password"
              autoFocus
              value={unlockDraft}
              onChange={(e) => { setUnlockDraft(e.target.value); setUnlockError(""); }}
              onKeyDown={(e) => e.key === "Enter" && attemptUnlock()}
              placeholder="Passcode"
              style={styles.input}
            />
            {unlockError && <div style={{ color: "#C0392B", fontSize: "12px", marginTop: "6px" }}>{unlockError}</div>}
            <div style={{ display: "flex", gap: "10px", marginTop: "16px", justifyContent: "flex-end" }}>
              <button onClick={() => setShowUnlock(false)} style={styles.smallBtn}>Cancel</button>
              <button onClick={attemptUnlock} style={styles.primaryBtn}>Unlock</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function Field({ label, value, onChange, disabled, placeholder }) {
  return (
    <div>
      {label && <label style={styles.label}>{label}</label>}
      <input value={value} onChange={(e) => onChange(e.target.value)} disabled={disabled} placeholder={placeholder} style={styles.input} />
    </div>
  );
}

const styles = {
  centerScreen: { display: "flex", alignItems: "center", justifyContent: "center", height: "100vh", fontFamily: "sans-serif", color: "#4E6B84" },
  shell: { height: "100vh", display: "flex", alignItems: "center", justifyContent: "center", background: "#EAF0F5", fontFamily: "sans-serif" },
  card: { background: "#fff", border: "1px solid #C6D6E2", borderRadius: "6px", padding: "32px 36px", width: "340px", textAlign: "center" },
  cardTitle: { fontSize: "16px", fontWeight: 700, marginBottom: "8px", color: "#142B45" },
  cardSubtitle: { fontSize: "12px", color: "#4E6B84", lineHeight: 1.5, marginBottom: "14px" },
  errorText: { fontSize: "11px", color: "#C0392B", marginTop: "8px" },
  page: { fontFamily: "'IBM Plex Sans', sans-serif", background: "#EAF0F5", color: "#142B45", padding: "24px", minHeight: "100vh" },
  header: { display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "14px" },
  title: { fontSize: "22px", fontWeight: 700, margin: 0 },
  lockBar: { display: "flex", alignItems: "center", gap: "10px", flexWrap: "wrap", background: "#fff", border: "1px solid #C6D6E2", borderRadius: "4px", padding: "8px 14px", marginBottom: "14px", fontSize: "12px" },
  badge: { padding: "3px 8px", borderRadius: "3px", background: "#F3F7FA", fontWeight: 600, fontSize: "11px" },
  smallBtn: { fontSize: "11px", background: "transparent", border: "1px solid #C6D6E2", borderRadius: "3px", padding: "5px 10px", cursor: "pointer" },
  primaryBtn: { fontSize: "12px", fontWeight: 600, background: "#C0392B", color: "#fff", border: "none", borderRadius: "3px", padding: "9px 16px", cursor: "pointer" },
  errorBanner: { background: "#F7D9D3", border: "1px solid #C0392B", color: "#8A281C", borderRadius: "4px", padding: "10px 14px", marginBottom: "14px", fontSize: "12px" },
  metricStrip: { background: "#fff", border: "1px solid #C6D6E2", borderRadius: "4px", padding: "14px 18px", marginBottom: "14px" },
  metricLabel: { fontSize: "10px", color: "#4E6B84", letterSpacing: "0.06em" },
  metricValue: { fontSize: "20px", fontWeight: 700 },
  card: { background: "#fff", border: "1px solid #C6D6E2", borderRadius: "4px", padding: "16px 18px", marginBottom: "16px" },
  grid: { display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: "12px", marginBottom: "14px" },
  label: { fontSize: "10px", color: "#4E6B84", letterSpacing: "0.05em", display: "block", marginBottom: "3px" },
  input: { width: "100%", fontSize: "13px", padding: "7px 8px", border: "1px solid #C6D6E2", borderRadius: "3px", marginTop: "3px" },
  signatureRow: { display: "flex", gap: "24px", flexWrap: "wrap" },
  phaseBlock: { marginBottom: "18px", background: "#fff", border: "1px solid #C6D6E2", borderRadius: "4px", overflow: "hidden" },
  phaseHeader: { display: "flex", alignItems: "center", gap: "8px", padding: "10px 14px", borderBottom: "2px solid" },
  phaseName: { fontWeight: 700, fontSize: "14px" },
  taskRow: { display: "flex", alignItems: "flex-start", gap: "10px", padding: "10px 14px", borderTop: "1px solid #EAF0F5" },
  colId: { width: "40px", fontSize: "12px", fontWeight: 600, fontFamily: "monospace" },
  colDesc: { flex: "1 1 200px", minWidth: "160px" },
  colPrec: { width: "110px" },
  colDur: { width: "60px" },
  colDate: { width: "84px", fontSize: "11px", fontFamily: "monospace", color: "#4E6B84" },
  colStatus: { width: "130px" },
  colGantt: { flex: "1 1 140px", display: "flex", alignItems: "center", gap: "6px" },
  descInput: { width: "100%", border: "none", background: "transparent", fontSize: "13px", fontWeight: 500 },
  notesInput: { width: "100%", border: "none", borderBottom: "1px dashed #C6D6E2", background: "transparent", fontSize: "11px", color: "#4E6B84", marginTop: "3px" },
  precInput: { width: "100%", fontSize: "10px", border: "none", borderBottom: "1px dashed #C6D6E2", background: "transparent", marginTop: "3px" },
  durInput: { width: "50px", fontSize: "12px", padding: "4px 6px", border: "1px solid #C6D6E2", borderRadius: "3px" },
  select: { width: "100%", fontSize: "11px", padding: "4px 6px", borderRadius: "3px", border: "1px solid" },
  chip: { display: "inline-block", fontSize: "10px", fontFamily: "monospace", border: "1px solid", borderRadius: "2px", padding: "1px 5px", marginRight: "3px" },
  gatekeeperTag: { fontSize: "9px", color: "#C0392B", marginTop: "2px" },
  ganttTrack: { position: "relative", height: "14px", flex: 1, background: "#F3F7FA", borderRadius: "2px", overflow: "hidden" },
  ganttBar: { position: "absolute", top: 0, bottom: 0, borderRadius: "2px" },
  removeBtn: { width: "20px", height: "20px", border: "1px solid #C6D6E2", borderRadius: "3px", background: "transparent", cursor: "pointer" },
  addBtn: { display: "block", width: "100%", textAlign: "left", background: "#F3F7FA", border: "none", borderTop: "1px dashed #C6D6E2", padding: "9px 14px", fontSize: "12px", cursor: "pointer" },
  modalOverlay: { position: "fixed", inset: 0, background: "rgba(20,43,69,0.45)", display: "flex", alignItems: "center", justifyContent: "center", zIndex: 100 },
  modalBox: { background: "#fff", borderRadius: "6px", padding: "24px", width: "300px" },
  modalTitle: { fontSize: "16px", fontWeight: 700, marginBottom: "12px" },
};
