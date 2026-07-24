"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { isValidProjectId, slugify } from "@/lib/scheduleEngine";
import { AndalusLogo } from "@/lib/icons";

export default function Home() {
  const router = useRouter();
  const [mode, setMode] = useState("new"); // 'new' | 'existing'

  const [nameInput, setNameInput] = useState("");
  const [passcodeDraft, setPasscodeDraft] = useState("");
  const [masterPasscodeInput, setMasterPasscodeInput] = useState("");
  const [createError, setCreateError] = useState("");

  const [idInput, setIdInput] = useState("");
  const [openError, setOpenError] = useState("");

  const [busy, setBusy] = useState(false);

  async function handleCreate() {
    setCreateError("");
    setBusy(true);
    const res = await fetch("/api/projects", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: nameInput.trim(),
        passcode: passcodeDraft.trim(),
        masterPasscode: masterPasscodeInput.trim(),
      }),
    });
    setBusy(false);
    if (res.ok) {
      const data = await res.json();
      router.push(`/project/${data.id}`);
    } else {
      const data = await res.json().catch(() => ({}));
      setCreateError(data.error || "Couldn't create the project.");
    }
  }

  async function handleOpen() {
    const id = idInput.trim();
    if (!isValidProjectId(id)) {
      setOpenError("Use only letters, numbers, - and _ (2-40 characters).");
      return;
    }
    router.push(`/project/${id}`); // the project page itself handles "not found"
  }

  return (
    <div style={styles.shell}>
      <div style={styles.card}>
        <AndalusLogo height={40} />
        <div style={styles.title}>Project Schedule Tracker</div>

        <div style={styles.tabRow}>
          <button
            onClick={() => setMode("new")}
            style={{ ...styles.tabBtn, ...(mode === "new" ? styles.tabBtnActive : {}) }}
          >
            Start New Project
          </button>
          <button
            onClick={() => setMode("existing")}
            style={{ ...styles.tabBtn, ...(mode === "existing" ? styles.tabBtnActive : {}) }}
          >
            Open Existing
          </button>
        </div>

        {mode === "new" ? (
          <>
            <div style={styles.subtitle}>
              Enter the project's real name — its link and code are generated from this automatically. Starting a
              new project requires the team passcode.
            </div>
            <input
              autoFocus
              value={nameInput}
              onChange={(e) => setNameInput(e.target.value)}
              placeholder="e.g. Bole Residence Tower"
              style={styles.input}
            />
            {nameInput.trim() && <div style={styles.hint}>Link code will be: {slugify(nameInput)}</div>}
            <input
              type="password"
              value={passcodeDraft}
              onChange={(e) => setPasscodeDraft(e.target.value)}
              placeholder="Edit passcode for this project (optional)"
              style={{ ...styles.input, marginTop: "8px" }}
            />
            <input
              type="password"
              value={masterPasscodeInput}
              onChange={(e) => setMasterPasscodeInput(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && handleCreate()}
              placeholder="Team passcode"
              style={{ ...styles.input, marginTop: "8px" }}
            />
            {createError && <div style={styles.error}>{createError}</div>}
            <button onClick={handleCreate} disabled={busy} style={styles.button}>
              {busy ? "Creating…" : "Create Project"}
            </button>
          </>
        ) : (
          <>
            <div style={styles.subtitle}>
              Already have a project code? Open it directly — no passcode needed just to view it.
            </div>
            <input
              autoFocus
              value={idInput}
              onChange={(e) => setIdInput(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && handleOpen()}
              placeholder="e.g. bole-residence-tower"
              style={styles.input}
            />
            {openError && <div style={styles.error}>{openError}</div>}
            <button onClick={handleOpen} style={styles.button}>
              Open Project
            </button>
          </>
        )}

        <div style={styles.hint}>Each project has its own link and its own edit passcode.</div>
      </div>
    </div>
  );
}

const styles = {
  shell: {
    height: "100vh",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    background: "#EAF0F5",
    fontFamily: "'IBM Plex Sans', sans-serif",
    color: "#142B45",
  },
  card: {
    display: "flex",
    flexDirection: "column",
    alignItems: "center",
    gap: "10px",
    background: "#fff",
    border: "1px solid #C6D6E2",
    borderRadius: "6px",
    padding: "36px 40px",
    width: "360px",
    boxShadow: "0 10px 30px rgba(20,43,69,0.08)",
    textAlign: "center",
  },
  title: {
    fontFamily: "'Space Grotesk', sans-serif",
    fontSize: "18px",
    fontWeight: 700,
    marginTop: "6px",
    color: "#142B45",
  },
  tabRow: {
    display: "flex",
    width: "100%",
    border: "1px solid #C6D6E2",
    borderRadius: "4px",
    overflow: "hidden",
    margin: "14px 0 12px",
  },
  tabBtn: {
    flex: 1,
    fontFamily: "'IBM Plex Mono', monospace",
    fontSize: "11px",
    letterSpacing: "0.02em",
    background: "#fff",
    color: "#4E6B84",
    border: "none",
    padding: "9px 6px",
    cursor: "pointer",
  },
  tabBtnActive: { background: "#142B45", color: "#fff" },
  subtitle: { fontFamily: "'IBM Plex Sans', sans-serif", fontSize: "12px", color: "#4E6B84", lineHeight: 1.5, marginBottom: "6px" },
  input: {
    width: "100%",
    fontFamily: "'IBM Plex Mono', monospace",
    fontSize: "14px",
    textAlign: "center",
    padding: "10px",
    border: "1px solid #C6D6E2",
    borderRadius: "3px",
    boxSizing: "border-box",
  },
  hint: { fontFamily: "'IBM Plex Mono', monospace", fontSize: "10px", color: "#7F97AC", marginTop: "10px", lineHeight: 1.5 },
  error: { fontFamily: "'IBM Plex Mono', monospace", fontSize: "11px", color: "#C0392B", marginTop: "8px" },
  button: {
    width: "100%",
    marginTop: "14px",
    fontFamily: "'IBM Plex Mono', monospace",
    fontSize: "13px",
    fontWeight: 600,
    letterSpacing: "0.04em",
    background: "#C0392B",
    color: "#fff",
    border: "none",
    borderRadius: "3px",
    padding: "10px",
    cursor: "pointer",
  },
};
