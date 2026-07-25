"use client";

import { useState, useEffect, useMemo, useRef } from "react";
import {
  resolveSchedule,
  fmt,
  fmtShort,
  PHASES,
  PHASE_MAJOR,
  PHASE_LABELS,
  STATUS_OPTIONS,
  INITIAL_TASKS,
} from "@/lib/scheduleEngine";
import { AndalusLogo, IconPlus, IconX, IconDownload, IconPen } from "@/lib/icons";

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

  const [printSize, setPrintSize] = useState("A3");
  const [printOrientation, setPrintOrientation] = useState("landscape");
  const [printDialogOpen, setPrintDialogOpen] = useState(false);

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

  const baselineScheduled = useMemo(() => {
    if (loadState !== "ready") return [];
    try {
      return resolveSchedule(INITIAL_TASKS, new Date(kickoff + "T00:00:00"));
    } catch {
      return [];
    }
  }, [kickoff, loadState]);

  const permitTask = scheduled.find((t) => t.id === "3.6" && t.endDate);
  const baselinePermitTask = baselineScheduled.find((t) => t.id === "3.6");
  const driftDays = permitTask && baselinePermitTask
    ? Math.round((permitTask.endDate - baselinePermitTask.endDate) / 86400000)
    : 0;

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

  function resetToBaseline() {
    setTasks(INITIAL_TASKS);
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

  function handleSavePdf() {
    setPrintDialogOpen(false);
    setTimeout(() => window.print(), 50);
  }

  const compact = printSize === "A4";
  const colW = compact
    ? { id: 34, prec: 84, dur: 64, date: 70, status: 112, descMin: 130, ganttMin: 90, pad: "0 6px" }
    : { id: 48, prec: 110, dur: 90, date: 90, status: 150, descMin: 180, ganttMin: 140, pad: "0 10px" };

  if (loadState === "loading") {
    return (
      <div style={styles.landingShell}>
        <div style={styles.landingCard}>
          <AndalusLogo height={36} />
          <div style={styles.landingSubtitle}>Loading project…</div>
        </div>
      </div>
    );
  }

  if (loadState === "not_found") {
    return (
      <div style={styles.landingShell}>
        <div style={styles.landingCard}>
          <AndalusLogo height={40} />
          <div style={styles.landingTitle}>No project called "{projectId}" yet</div>
          <div style={styles.landingSubtitle}>
            If you're on the team and want to create it under this link, enter the team passcode below.
          </div>
          <input
            type="password"
            autoFocus
            value={masterPasscodeInput}
            onChange={(e) => setMasterPasscodeInput(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && createHere()}
            placeholder="Team passcode"
            style={styles.landingInput}
          />
          {createError && <div style={styles.landingError}>{createError}</div>}
          <button onClick={createHere} disabled={creating} style={styles.saveBtn}>
            {creating ? "Creating…" : "Create This Project"}
          </button>
          <a href="/" style={styles.linkBackBtn}>← Back</a>
        </div>
      </div>
    );
  }

  if (loadState === "error") {
    return (
      <div style={styles.landingShell}>
        <div style={styles.landingCard}>
          <AndalusLogo height={36} />
          <div style={styles.landingSubtitle}>Something went wrong loading this project. Try reloading.</div>
        </div>
      </div>
    );
  }

  return (
    <div className="scroll-shell" style={styles.scrollShell}>
      <style>{`
        * { box-sizing: border-box; }
        input[type="number"]::-webkit-inner-spin-button { opacity: 1; }
        .task-row:hover { background: #DCE7EF !important; }
        select, input, textarea { font-family: 'IBM Plex Mono', monospace; }
        .lh-field { border: none; border-bottom: 1px dotted #9FB1C2; background: transparent; font-size: 11px; padding: 1px 2px; width: 100%; color: #142B45; }
        .lh-field:focus { outline: none; border-bottom: 1px solid #C0392B; }
        .lh-field::placeholder { color: #A9BBCB; }
        input:disabled, select:disabled, textarea:disabled { opacity: 0.55; cursor: not-allowed; background: transparent; }
        .lh-field:disabled { border-bottom-style: solid; }

        @page { size: ${printSize} ${printOrientation}; margin: 10mm; }
        @media print {
          .no-print { display: none !important; }
          .scroll-shell { height: auto !important; overflow: visible !important; }
          .phase-header-sticky, .table-header-sticky { position: static !important; box-shadow: none !important; }
          * { -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; color-adjust: exact !important; }
          .phase-block { break-inside: avoid; }
          .task-row { break-inside: avoid; }
          .lh-field, input, select, textarea { border-color: #C6D6E2 !important; }
          body { background: #fff !important; }
        }

        @media (max-width: 640px) {
          .phase-header-sticky, .table-header-sticky { position: static !important; }
          .table-scroll { overflow-x: auto; -webkit-overflow-scrolling: touch; }
        }
      `}</style>

      {/* ============================= LETTERHEAD ============================= */}
      <div style={styles.letterhead}>
        <div style={styles.lhTopRow}>
          <div style={styles.lhCompanyBlock}>
            <div style={styles.logoBox}><AndalusLogo height={54} /></div>
            <div>
              <input
                className="lh-field"
                style={styles.lhCompanyName}
                value={info.companyName}
                onChange={(e) => updateInfo("companyName", e.target.value)}
                placeholder="COMPANY NAME"
                disabled={!isEditor}
              />
              <input
                className="lh-field"
                style={styles.lhTagline}
                value={info.tagline}
                onChange={(e) => updateInfo("tagline", e.target.value)}
                placeholder="Tagline"
                disabled={!isEditor}
              />
            </div>
          </div>
          <div style={styles.lhCompanyAddressBlock}>
            <input
              className="lh-field"
              style={{ textAlign: "right", fontSize: "10px", color: "#4E6B84" }}
              value={info.companyAddress}
              onChange={(e) => updateInfo("companyAddress", e.target.value)}
              placeholder="Company address"
              disabled={!isEditor}
            />
            <div style={styles.docMetaRow}>
              <span style={styles.docMetaLabel}>DATE</span>
              <input
                className="lh-field"
                style={styles.docMetaInput}
                value={info.docDate}
                onChange={(e) => updateInfo("docDate", e.target.value)}
                disabled={!isEditor}
              />
              <span style={styles.docMetaLabel}>REV.</span>
              <input
                className="lh-field"
                style={{ ...styles.docMetaInput, width: "28px" }}
                value={info.revision}
                onChange={(e) => updateInfo("revision", e.target.value)}
                disabled={!isEditor}
              />
            </div>
          </div>
        </div>

        <div style={styles.lhDivider} />

        <div style={styles.lhGrid}>
          <div style={styles.lhGridCell}>
            <label style={styles.lhLabel}>PROJECT NAME</label>
            <input className="lh-field" value={info.projectName} onChange={(e) => updateInfo("projectName", e.target.value)} placeholder="e.g. Bole Residence Tower" disabled={!isEditor} />
          </div>
          <div style={styles.lhGridCell}>
            <label style={styles.lhLabel}>PROJECT NO.</label>
            <input className="lh-field" value={info.projectNumber} onChange={(e) => updateInfo("projectNumber", e.target.value)} placeholder="e.g. AA-2026-014" disabled={!isEditor} />
          </div>
          <div style={styles.lhGridCell}>
            <label style={styles.lhLabel}>PROJECT ADDRESS</label>
            <input className="lh-field" value={info.projectAddress} onChange={(e) => updateInfo("projectAddress", e.target.value)} placeholder="Site address" disabled={!isEditor} />
          </div>
          <div style={styles.lhGridCell}>
            <label style={styles.lhLabel}>PROJECT REPRESENTATIVE</label>
            <input className="lh-field" value={info.representative} onChange={(e) => updateInfo("representative", e.target.value)} placeholder="Client rep. name" disabled={!isEditor} />
          </div>
          <div style={styles.lhGridCell}>
            <label style={styles.lhLabel}>ASSIGNED ARCHITECT</label>
            <input className="lh-field" value={info.architect} onChange={(e) => updateInfo("architect", e.target.value)} placeholder="Architect name" disabled={!isEditor} />
          </div>
          <div style={styles.lhGridCell}>
            <label style={styles.lhLabel}>PROJECT KICK-OFF</label>
            <input type="date" className="lh-field" value={kickoff} onChange={(e) => setKickoff(e.target.value)} disabled={!isEditor} />
          </div>
        </div>

        <div style={styles.lhDivider} />

        <div style={styles.signatureRow}>
          <div style={styles.signatureBlock}>
            <div style={styles.signatureLabel}><IconPen size={11} /> SIGNED BY <span style={styles.signatureSub}>(Issuing Architect)</span></div>
            <div style={styles.signatureLine} />
            <div style={styles.signatureSubRow}>
              <input className="lh-field" placeholder="Printed name" value={info.signedByName} onChange={(e) => updateInfo("signedByName", e.target.value)} disabled={!isEditor} />
              <input type="date" className="lh-field" style={{ maxWidth: "110px" }} value={info.signedByDate} onChange={(e) => updateInfo("signedByDate", e.target.value)} disabled={!isEditor} />
            </div>
          </div>
          <div style={styles.signatureBlock}>
            <div style={styles.signatureLabel}><IconPen size={11} /> RECEIVED BY <span style={styles.signatureSub}>(Client / Representative)</span></div>
            <div style={styles.signatureLine} />
            <div style={styles.signatureSubRow}>
              <input className="lh-field" placeholder="Printed name" value={info.receivedByName} onChange={(e) => updateInfo("receivedByName", e.target.value)} />
              <input type="date" className="lh-field" style={{ maxWidth: "110px" }} value={info.receivedByDate} onChange={(e) => updateInfo("receivedByDate", e.target.value)} />
            </div>
          </div>
        </div>
      </div>

      {/* ============================= SCROLLABLE BODY ============================= */}
      <div style={styles.page}>
        <div style={styles.header}>
          <div>
            <div style={styles.eyebrow}>SCHEDULE TRACKER — WORKING DOCUMENT</div>
            <h1 style={styles.title}>Pre-Design → Permit Submission</h1>
          </div>
          <button onClick={() => setPrintDialogOpen(true)} className="no-print" style={styles.saveBtn}>
            <IconDownload size={13} /> Save as PDF
          </button>
        </div>

        {scheduleError && (
          <div className="no-print" style={styles.errorBanner}>
            ⚠ Schedule not recalculated — {scheduleError}. Check the Precedent field on the task you just edited.
          </div>
        )}

        <div className="no-print" style={styles.lockBar}>
          <span style={styles.lockBarText}>PROJECT</span>
          <span style={{ ...styles.lockBadge, background: "#F3F7FA", color: "#142B45" }}>
            {info.projectName || "Untitled Project"} <span style={{ opacity: 0.6, fontWeight: 400 }}>· {projectId}</span>
          </span>

          {isEditor ? (
            <span style={{ ...styles.lockBadge, background: "#E4F1EA", color: "#2E7D5B" }}>
              <IconPen size={10} /> EDITING UNLOCKED
            </span>
          ) : (
            <span style={{ ...styles.lockBadge, background: "#F7D9D3", color: "#8A281C" }}>VIEW ONLY</span>
          )}

          {isEditor && hasPasscode && <button onClick={lockAgain} style={styles.lockBarBtn}>Lock</button>}
          {!isEditor && hasPasscode && <button onClick={() => setShowUnlock(true)} style={styles.lockBarBtn}>Edit Data</button>}

          <button onClick={copyShareLink} style={styles.lockBarBtn}>
            {linkCopied ? "Link Copied ✓" : "Copy Share Link"}
          </button>

          <span style={{ ...styles.lockBarText, marginLeft: "auto" }}>
            {isEditor
              ? saveStatus === "saving" ? "Saving…" : saveStatus === "error" ? "⚠ Save failed" : "All changes saved"
              : "Viewers can’t edit the schedule, but can still sign and leave remarks below."}
          </span>
        </div>

        <div style={styles.metricStrip}>
          <div style={styles.metricBlock}>
            <div style={styles.metricLabel}>BUILDING PERMIT SUBMISSION — TARGET</div>
            <div style={styles.metricValue}>
              {permitTask ? `${fmtShort(permitTask.endDate)}, ${permitTask.endDate.getFullYear()}` : "—"}
            </div>
          </div>
          <div style={styles.metricDivider} />
          <div style={styles.metricBlock}>
            <div style={styles.metricLabel}>SCHEDULE DRIFT vs. BASELINE</div>
            <div style={{ ...styles.metricValue, color: driftDays > 0 ? "#C0392B" : driftDays < 0 ? "#2E7D5B" : "#142B45" }}>
              {driftDays === 0 ? "On Track" : driftDays > 0 ? `+${driftDays} working days` : `${driftDays} working days`}
            </div>
          </div>
          <div style={styles.metricDivider} />
          {isEditor && (
            <button onClick={resetToBaseline} className="no-print" style={styles.resetBtn}>Reset to Baseline</button>
          )}
        </div>

        {PHASES.map((phase) => {
          const phaseTasks = scheduled.filter((t) => t.phase === phase);
          return (
            <div key={phase} className="phase-block" style={styles.phaseBlock}>
              <div className="phase-header-sticky" style={{ ...styles.phaseHeader, borderColor: PHASE_COLORS[phase] }}>
                <span style={{ ...styles.phaseTag, background: PHASE_COLORS[phase] }}>{phase}</span>
                <span style={styles.phaseName}>{PHASE_LABELS[phase]}</span>
              </div>

              <div style={styles.tableWrap}>
              <div className="table-scroll">
                <div className="table-header-sticky" style={styles.tableHeaderRow}>
                  <div style={{ ...styles.col, padding: colW.pad, width: colW.id }}>ID</div>
                  <div style={{ ...styles.col, padding: colW.pad, flex: "1 1 220px", minWidth: colW.descMin }}>Task</div>
                  <div style={{ ...styles.col, padding: colW.pad, width: colW.prec }}>Precedent</div>
                  <div style={{ ...styles.col, padding: colW.pad, width: colW.dur }}>{compact ? "Dur." : "Duration (d)"}</div>
                  <div style={{ ...styles.col, padding: colW.pad, width: colW.date }}>Start</div>
                  <div style={{ ...styles.col, padding: colW.pad, width: colW.date }}>End</div>
                  <div style={{ ...styles.col, padding: colW.pad, width: colW.status }}>Status</div>
                  <div style={{ ...styles.col, padding: colW.pad, flex: "1 1 160px", minWidth: colW.ganttMin }}>Timeline</div>
                </div>

                {phaseTasks.map((t) => {
                  const isGatekeeper = t.precedents.length > 1;
                  const hasDates = !!(t.startDate && t.endDate);
                  const leftPct = hasDates ? ((t.startDate - minDate) / 86400000 / totalSpan) * 100 : 0;
                  const widthPct = hasDates ? Math.max(1.2, ((t.endDate - t.startDate) / 86400000 + 1) / totalSpan * 100) : 0;
                  return (
                    <div key={t.id} className="task-row" style={styles.taskRow}>
                      <div style={{ ...styles.col, padding: colW.pad, width: colW.id, fontFamily: "'IBM Plex Mono', monospace", fontSize: compact ? "11px" : "12px", fontWeight: 600 }}>{t.id}</div>
                      <div style={{ ...styles.col, padding: colW.pad, flex: "1 1 220px", minWidth: colW.descMin, fontSize: compact ? "11px" : "13px" }}>
                        <input type="text" value={t.description} onChange={(e) => updateTask(t.id, "description", e.target.value)} style={styles.descInput} disabled={!isEditor} />
                        <input
                          type="text"
                          placeholder="Notes & remarks…"
                          value={t.notes}
                          onChange={(e) => updateTask(t.id, "notes", e.target.value)}
                          style={styles.notesInput}
                          disabled={!isEditor}
                        />
                      </div>
                      <div style={{ ...styles.col, padding: colW.pad, width: colW.prec }}>
                        {t.precedents.length === 0 ? (
                          <span style={styles.dash}>—</span>
                        ) : (
                          t.precedents.map((p) => (
                            <span key={p} style={{ ...styles.precChip, borderColor: p === t.drivingPrecedent ? "#C0392B" : "#C6D6E2" }}>{p}</span>
                          ))
                        )}
                        {isGatekeeper && <div style={styles.gatekeeperTag}>waits for latest</div>}
                        {isEditor && (
                          <input
                            type="text"
                            placeholder="e.g. 1.2, 1.3"
                            defaultValue={t.precedents.join(", ")}
                            onBlur={(e) => updatePrecedents(t.id, e.target.value)}
                            style={styles.precInput}
                            title="Comma-separated task IDs this task waits on"
                          />
                        )}
                      </div>
                      <div style={{ ...styles.col, padding: colW.pad, width: colW.dur }}>
                        <input
                          type="number"
                          min={1}
                          value={t.durationDays}
                          onChange={(e) => updateTask(t.id, "durationDays", parseInt(e.target.value) || 1)}
                          style={{ ...styles.durInput, width: compact ? "44px" : "56px" }}
                          disabled={!isEditor}
                        />
                      </div>
                      <div style={{ ...styles.col, padding: colW.pad, width: colW.date, fontFamily: "'IBM Plex Mono', monospace", fontSize: compact ? "10px" : "11px", color: "#3E566C" }}>{hasDates ? fmt(t.startDate) : "—"}</div>
                      <div style={{ ...styles.col, padding: colW.pad, width: colW.date, fontFamily: "'IBM Plex Mono', monospace", fontSize: compact ? "10px" : "11px", color: "#3E566C" }}>{hasDates ? fmt(t.endDate) : "—"}</div>
                      <div style={{ ...styles.col, padding: colW.pad, width: colW.status }}>
                        <select
                          value={t.status}
                          onChange={(e) => updateTask(t.id, "status", e.target.value)}
                          style={{ ...styles.statusSelect, borderColor: STATUS_COLORS[t.status], fontSize: compact ? "10px" : "11px" }}
                          disabled={!isEditor}
                        >
                          {STATUS_OPTIONS.map((s) => <option key={s} value={s}>{s}</option>)}
                        </select>
                      </div>
                      <div style={{ ...styles.col, padding: colW.pad, flex: "1 1 160px", minWidth: colW.ganttMin, display: "flex", alignItems: "center", gap: "6px" }}>
                        <div style={{ ...styles.ganttTrack, flex: 1 }}>
                          {hasDates && (
                            <div
                              style={{
                                ...styles.ganttBar,
                                left: `${leftPct}%`,
                                width: `${widthPct}%`,
                                background: t.id === "3.6" ? "#C0392B" : PHASE_COLORS[phase],
                                opacity: t.status === "Complete" ? 1 : 0.75,
                              }}
                            />
                          )}
                        </div>
                        {isEditor && (
                          <button onClick={() => removeTask(t.id)} className="no-print" style={styles.removeBtn} title={`Remove task ${t.id}`}>
                            <IconX size={10} />
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}

                {isEditor && (
                  <button onClick={() => addTask(phase)} className="no-print" style={styles.addTaskBtn}>
                    <IconPlus size={11} /> Add Task to {PHASE_LABELS[phase]}
                  </button>
                )}
              </div>
              </div>
            </div>
          );
        })}

        <div style={styles.engineNote}>
          Change any duration above and every downstream task recalculates automatically — including the two
          parallel-track gatekeepers (0.3, 2.3, 3.3), which always wait on the <em>later</em> of their precedents.
        </div>

        <div style={styles.footerBlock}>
          <div style={styles.footerLabel}>GENERAL NOTES &amp; REMARKS</div>
          <textarea
            style={styles.footerTextarea}
            rows={5}
            placeholder="Record any project-wide remarks, third-party dependencies, client instructions, or deviations from this schedule…"
            value={info.generalNotes}
            onChange={(e) => updateInfo("generalNotes", e.target.value)}
          />
          <div style={styles.footerFinePrint}>
            {info.companyName || "COMPANY"} — Working schedule generated {fmt(new Date())}. This document is provisional
            and subject to revision pending client sign-off, permitting authority feedback, and third-party submittals.
          </div>
        </div>
      </div>

      {showUnlock && (
        <div className="no-print" style={styles.modalOverlay} onClick={() => setShowUnlock(false)}>
          <div style={styles.modalBox} onClick={(e) => e.stopPropagation()}>
            <div style={styles.modalTitle}>Edit Data</div>
            <div style={styles.modalSubtitle}>Enter the project passcode to make changes.</div>
            <input
              type="password"
              autoFocus
              value={unlockDraft}
              onChange={(e) => { setUnlockDraft(e.target.value); setUnlockError(""); }}
              onKeyDown={(e) => e.key === "Enter" && attemptUnlock()}
              style={styles.landingInput}
              placeholder="Passcode"
            />
            {unlockError && <div style={styles.landingError}>{unlockError}</div>}
            <div style={styles.modalActions}>
              <button onClick={() => setShowUnlock(false)} style={styles.modalCancelBtn}>Cancel</button>
              <button onClick={attemptUnlock} style={styles.saveBtn}>Unlock</button>
            </div>
          </div>
        </div>
      )}

      {printDialogOpen && (
        <div className="no-print" style={styles.modalOverlay} onClick={() => setPrintDialogOpen(false)}>
          <div style={styles.modalBox} onClick={(e) => e.stopPropagation()}>
            <div style={styles.modalTitle}>Save as PDF</div>
            <div style={styles.modalSubtitle}>Choose the paper setup for this export.</div>

            <div style={styles.modalFieldLabel}>PAPER SIZE</div>
            <div style={styles.printGroup}>
              {["A4", "A3"].map((size) => (
                <button
                  key={size}
                  onClick={() => setPrintSize(size)}
                  style={{ ...styles.printToggleBtn, ...(printSize === size ? styles.printToggleBtnActive : {}) }}
                >
                  {size}
                </button>
              ))}
            </div>

            <div style={{ ...styles.modalFieldLabel, marginTop: "14px" }}>ORIENTATION</div>
            <div style={styles.printGroup}>
              {["portrait", "landscape"].map((o) => (
                <button
                  key={o}
                  onClick={() => setPrintOrientation(o)}
                  style={{ ...styles.printToggleBtn, ...(printOrientation === o ? styles.printToggleBtnActive : {}) }}
                >
                  {o[0].toUpperCase() + o.slice(1)}
                </button>
              ))}
            </div>

            <div style={styles.modalHint}>{compact ? "Columns will compact to fit A4." : "Full-width columns."}</div>

            <div style={styles.modalActions}>
              <button onClick={() => setPrintDialogOpen(false)} style={styles.modalCancelBtn}>Cancel</button>
              <button onClick={handleSavePdf} style={styles.saveBtn}><IconDownload size={13} /> Save as PDF</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

const styles = {
  scrollShell: { height: "100vh", overflowY: "auto", background: "#EAF0F5", fontFamily: "'IBM Plex Sans', sans-serif", color: "#142B45" },
  page: { padding: "20px 28px 28px" },

  landingShell: { height: "100vh", display: "flex", alignItems: "center", justifyContent: "center", background: "#EAF0F5", fontFamily: "'IBM Plex Sans', sans-serif", color: "#142B45" },
  landingCard: { display: "flex", flexDirection: "column", alignItems: "center", gap: "10px", background: "#fff", border: "1px solid #C6D6E2", borderRadius: "6px", padding: "36px 40px", width: "340px", boxShadow: "0 10px 30px rgba(20,43,69,0.08)", textAlign: "center" },
  landingTitle: { fontFamily: "'Space Grotesk', sans-serif", fontSize: "16px", fontWeight: 700, marginTop: "6px" },
  landingSubtitle: { fontFamily: "'IBM Plex Sans', sans-serif", fontSize: "12px", color: "#4E6B84", lineHeight: 1.5, marginBottom: "6px" },
  landingInput: { width: "100%", fontFamily: "'IBM Plex Mono', monospace", fontSize: "14px", textAlign: "center", padding: "10px", border: "1px solid #C6D6E2", borderRadius: "3px" },
  landingError: { fontFamily: "'IBM Plex Mono', monospace", fontSize: "11px", color: "#C0392B" },
  linkBackBtn: { marginTop: "6px", fontFamily: "'IBM Plex Mono', monospace", fontSize: "11px", color: "#4E6B84", textDecoration: "none" },

  lockBar: { display: "flex", alignItems: "center", gap: "12px", flexWrap: "wrap", background: "#fff", border: "1px solid #C6D6E2", borderRadius: "3px", padding: "8px 14px", marginBottom: "16px", fontFamily: "'IBM Plex Mono', monospace", fontSize: "11px" },
  lockBadge: { display: "inline-flex", alignItems: "center", gap: "5px", padding: "3px 8px", borderRadius: "2px", fontWeight: 600, letterSpacing: "0.03em" },
  lockBarBtn: { fontFamily: "'IBM Plex Mono', monospace", fontSize: "11px", background: "transparent", color: "#1B5FA8", border: "1px solid #C6D6E2", borderRadius: "2px", padding: "5px 10px", cursor: "pointer" },
  lockBarText: { color: "#4E6B84" },

  letterhead: { background: "#F3F7FA", borderBottom: "2px solid #142B45", padding: "12px 24px 10px", marginBottom: "4px" },
  lhTopRow: { display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: "16px", flexWrap: "wrap" },
  lhCompanyBlock: { display: "flex", alignItems: "center", gap: "10px", minWidth: "220px" },
  logoBox: { flexShrink: 0, display: "flex", alignItems: "center", color: "#142B45" },
  lhCompanyName: { fontFamily: "'Space Grotesk', sans-serif", fontWeight: 700, fontSize: "15px", letterSpacing: "0.01em" },
  lhTagline: { fontSize: "10.5px", color: "#4E6B84", fontStyle: "italic" },
  lhCompanyAddressBlock: { display: "flex", flexDirection: "column", alignItems: "flex-end", gap: "4px", minWidth: "200px" },
  docMetaRow: { display: "flex", alignItems: "center", gap: "5px" },
  docMetaLabel: { fontFamily: "'IBM Plex Mono', monospace", fontSize: "9px", color: "#4E6B84", letterSpacing: "0.06em" },
  docMetaInput: { width: "72px", fontSize: "10px", textAlign: "right" },
  lhDivider: { height: "1px", background: "#C6D6E2", margin: "10px 0" },
  lhGrid: { display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(140px, 1fr))", columnGap: "20px", rowGap: "8px" },
  lhGridCell: { display: "flex", flexDirection: "column", gap: "2px" },
  lhLabel: { fontFamily: "'IBM Plex Mono', monospace", fontSize: "9px", letterSpacing: "0.07em", color: "#4E6B84" },
  signatureRow: { display: "flex", gap: "40px", flexWrap: "wrap" },
  signatureBlock: { flex: "1 1 240px", minWidth: "220px" },
  signatureLabel: { display: "flex", alignItems: "center", gap: "5px", fontFamily: "'IBM Plex Mono', monospace", fontSize: "10px", fontWeight: 600, letterSpacing: "0.05em", marginBottom: "14px", color: "#C0392B" },
  signatureSub: { fontWeight: 400, color: "#4E6B84", textTransform: "none", letterSpacing: 0 },
  signatureLine: { height: "1px", background: "#142B45", marginBottom: "5px" },
  signatureSubRow: { display: "flex", gap: "10px" },

  footerBlock: { marginTop: "12px", background: "#fff", border: "1px solid #C6D6E2", borderRadius: "3px", padding: "16px 20px" },
  footerLabel: { fontFamily: "'IBM Plex Mono', monospace", fontSize: "11px", letterSpacing: "0.08em", fontWeight: 600, marginBottom: "8px" },
  footerTextarea: { width: "100%", fontFamily: "'IBM Plex Sans', sans-serif", fontSize: "12px", lineHeight: 1.6, border: "1px solid #C6D6E2", borderRadius: "2px", padding: "10px", resize: "vertical" },
  footerFinePrint: { fontFamily: "'IBM Plex Mono', monospace", fontSize: "10px", color: "#7F97AC", marginTop: "10px", lineHeight: 1.6 },
  errorBanner: { background: "#F7D9D3", border: "1px solid #C0392B", color: "#8A281C", fontFamily: "'IBM Plex Mono', monospace", fontSize: "11px", borderRadius: "3px", padding: "10px 14px", marginBottom: "16px" },
  removeBtn: { flexShrink: 0, width: "20px", height: "20px", display: "flex", alignItems: "center", justifyContent: "center", fontFamily: "'IBM Plex Mono', monospace", color: "#7F97AC", background: "transparent", border: "1px solid #C6D6E2", borderRadius: "2px", cursor: "pointer", padding: 0 },
  addTaskBtn: { display: "flex", alignItems: "center", gap: "6px", width: "100%", textAlign: "left", fontFamily: "'IBM Plex Mono', monospace", fontSize: "11px", letterSpacing: "0.03em", color: "#4E6B84", background: "#F3F7FA", border: "none", borderTop: "1px dashed #C6D6E2", padding: "9px 14px", cursor: "pointer" },

  modalOverlay: { position: "fixed", inset: 0, background: "rgba(36,35,31,0.45)", display: "flex", alignItems: "center", justifyContent: "center", zIndex: 100 },
  modalBox: { background: "#fff", borderRadius: "4px", padding: "24px 26px", width: "320px", boxShadow: "0 8px 28px rgba(36,35,31,0.25)" },
  modalTitle: { fontFamily: "'Space Grotesk', sans-serif", fontSize: "17px", fontWeight: 700 },
  modalSubtitle: { fontFamily: "'IBM Plex Sans', sans-serif", fontSize: "12px", color: "#4E6B84", marginTop: "3px", marginBottom: "16px" },
  modalFieldLabel: { fontFamily: "'IBM Plex Mono', monospace", fontSize: "9px", letterSpacing: "0.08em", color: "#4E6B84", marginBottom: "6px" },
  modalHint: { fontFamily: "'IBM Plex Mono', monospace", fontSize: "10px", color: "#7F97AC", marginTop: "14px" },
  modalActions: { display: "flex", justifyContent: "flex-end", gap: "10px", marginTop: "22px" },
  modalCancelBtn: { fontFamily: "'IBM Plex Mono', monospace", fontSize: "12px", background: "transparent", color: "#4E6B84", border: "1px solid #C6D6E2", borderRadius: "2px", padding: "10px 16px", cursor: "pointer" },

  header: { display: "flex", justifyContent: "space-between", alignItems: "flex-end", borderBottom: "2px solid #142B45", paddingBottom: "16px", marginBottom: "20px", flexWrap: "wrap", gap: "12px" },
  eyebrow: { fontFamily: "'IBM Plex Mono', monospace", fontSize: "11px", letterSpacing: "0.12em", color: "#4E6B84", marginBottom: "4px" },
  title: { fontFamily: "'Space Grotesk', sans-serif", fontSize: "26px", fontWeight: 700, margin: 0, letterSpacing: "-0.01em" },
  saveBtn: { display: "inline-flex", alignItems: "center", gap: "7px", fontFamily: "'IBM Plex Mono', monospace", fontSize: "12px", fontWeight: 600, letterSpacing: "0.04em", background: "#C0392B", color: "#fff", border: "none", borderRadius: "2px", padding: "10px 18px", cursor: "pointer" },

  metricStrip: { display: "flex", alignItems: "center", background: "#fff", border: "1px solid #C6D6E2", borderRadius: "3px", padding: "16px 20px", marginBottom: "24px", gap: "24px", flexWrap: "wrap" },
  metricBlock: { display: "flex", flexDirection: "column", gap: "4px" },
  metricLabel: { fontFamily: "'IBM Plex Mono', monospace", fontSize: "10px", letterSpacing: "0.08em", color: "#4E6B84" },
  metricValue: { fontFamily: "'Space Grotesk', sans-serif", fontSize: "20px", fontWeight: 600 },
  metricDivider: { width: "1px", height: "36px", background: "#C6D6E2" },
  resetBtn: { marginLeft: "auto", fontFamily: "'IBM Plex Mono', monospace", fontSize: "11px", letterSpacing: "0.05em", background: "#142B45", color: "#EAF0F5", border: "none", borderRadius: "2px", padding: "10px 16px", cursor: "pointer" },

  printGroup: { display: "flex", border: "1px solid #C6D6E2", borderRadius: "3px", overflow: "hidden" },
  printToggleBtn: { fontFamily: "'IBM Plex Mono', monospace", fontSize: "11px", background: "#fff", color: "#142B45", border: "none", padding: "6px 12px", cursor: "pointer" },
  printToggleBtnActive: { background: "#142B45", color: "#EAF0F5" },

  phaseBlock: { marginBottom: "22px" },
  phaseHeader: { display: "flex", alignItems: "center", gap: "10px", borderBottom: "2px solid", padding: "10px 4px 8px", marginBottom: "6px", position: "sticky", top: 0, zIndex: 40, background: "#EAF0F5" },
  phaseTag: { fontFamily: "'IBM Plex Mono', monospace", fontSize: "11px", fontWeight: 600, color: "#fff", padding: "2px 8px", borderRadius: "2px" },
  phaseName: { fontFamily: "'Space Grotesk', sans-serif", fontSize: "15px", fontWeight: 600 },
  tableWrap: { background: "#fff", border: "1px solid #C6D6E2", borderRadius: "3px" },
  tableHeaderRow: { display: "flex", background: "#142B45", color: "#EAF0F5", fontFamily: "'IBM Plex Mono', monospace", fontSize: "10px", letterSpacing: "0.06em", padding: "8px 0", position: "sticky", top: "39px", zIndex: 30, borderRadius: "3px 3px 0 0" },
  taskRow: { display: "flex", borderTop: "1px solid #DCE7EF", padding: "10px 0", alignItems: "flex-start" },
  col: { padding: "0 10px" },
  descInput: { display: "block", width: "100%", fontFamily: "'IBM Plex Sans', sans-serif", fontSize: "inherit", fontWeight: 500, color: "#142B45", border: "none", background: "transparent", padding: "1px 0" },
  notesInput: { display: "block", width: "100%", marginTop: "5px", fontFamily: "'IBM Plex Sans', sans-serif", fontSize: "11px", color: "#4E6B84", border: "none", borderBottom: "1px dashed #C6D6E2", background: "transparent", padding: "2px 0" },
  dash: { color: "#C6D6E2", fontFamily: "'IBM Plex Mono', monospace", fontSize: "12px" },
  precChip: { display: "inline-block", fontFamily: "'IBM Plex Mono', monospace", fontSize: "10px", border: "1px solid", borderRadius: "2px", padding: "1px 5px", marginRight: "3px", marginBottom: "2px" },
  precInput: { display: "block", width: "100%", marginTop: "4px", fontFamily: "'IBM Plex Mono', monospace", fontSize: "9.5px", color: "#7F97AC", border: "none", borderBottom: "1px dashed #C6D6E2", background: "transparent", padding: "1px 0" },
  gatekeeperTag: { fontFamily: "'IBM Plex Mono', monospace", fontSize: "9px", color: "#C0392B", marginTop: "2px", letterSpacing: "0.02em" },
  durInput: { fontSize: "12px", padding: "4px 6px", border: "1px solid #C6D6E2", borderRadius: "2px" },
  statusSelect: { width: "100%", fontSize: "11px", padding: "4px 6px", borderRadius: "2px", borderWidth: "1px", borderStyle: "solid", background: "#fff" },
  ganttTrack: { position: "relative", height: "16px", background: "#E4EDF3", borderRadius: "2px", overflow: "hidden" },
  ganttBar: { position: "absolute", top: 0, bottom: 0, borderRadius: "2px" },
  engineNote: { fontFamily: "'IBM Plex Mono', monospace", fontSize: "11px", color: "#4E6B84", marginTop: "10px", lineHeight: 1.6 },
};
