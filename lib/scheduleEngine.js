// =============================================================================
// SCHEDULE ENGINE
// Working-day math + dependency resolution (the "gatekeeper" logic: any task
// with multiple precedents starts after the LATEST of those precedents ends,
// which is what makes cascading delays propagate automatically).
// =============================================================================

export const STATUS_OPTIONS = ["Not Started", "In Progress", "Under Review", "Complete"];
export const PHASES = ["PD", "SD", "DD", "CD"];
export const PHASE_MAJOR = { PD: "0", SD: "1", DD: "2", CD: "3" };
export const PHASE_LABELS = { PD: "Pre-Design", SD: "Schematic Design", DD: "Design Development", CD: "Construction Documents" };

export function isWeekend(date) {
  const day = date.getDay();
  return day === 0 || day === 6;
}

function addCalendarDays(date, days) {
  const d = new Date(date);
  d.setDate(d.getDate() + days);
  return d;
}

export function ensureWorkingDay(date) {
  let d = new Date(date);
  while (isWeekend(d)) d = addCalendarDays(d, 1);
  return d;
}

export function nextWorkingDay(date) {
  let d = addCalendarDays(date, 1);
  while (isWeekend(d)) d = addCalendarDays(d, 1);
  return d;
}

export function addWorkingDays(startDate, durationDays) {
  let count = 1;
  let current = new Date(startDate);
  while (count < durationDays) {
    current = addCalendarDays(current, 1);
    if (!isWeekend(current)) count++;
  }
  return current;
}

export function fmt(date) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function fmtShort(date) {
  return date.toLocaleDateString("en-US", { month: "short", day: "numeric" });
}

/**
 * Resolves start/end dates for every task, given the task list and a
 * project kickoff date. Throws if the task graph contains a circular
 * dependency — callers should catch this and show a warning rather than
 * letting it crash the page.
 */
export function resolveSchedule(tasks, projectStartDate) {
  const taskMap = new Map(tasks.map((t) => [t.id, t]));
  const memo = new Map();

  function computeTask(id, visiting) {
    if (memo.has(id)) return memo.get(id);
    if (visiting.has(id)) throw new Error(`Circular dependency at ${id}`);
    const task = taskMap.get(id);
    if (!task) throw new Error(`Unknown task ID referenced as precedent: ${id}`);
    visiting.add(id);

    let start;
    let drivingPrecedent = null;
    if (!task.precedents || task.precedents.length === 0) {
      start = ensureWorkingDay(projectStartDate);
    } else {
      let maxEnd = null;
      for (const pid of task.precedents) {
        const result = computeTask(pid, visiting);
        if (!maxEnd || result.end > maxEnd) {
          maxEnd = result.end;
          drivingPrecedent = pid;
        }
      }
      start = nextWorkingDay(maxEnd);
    }

    const end = addWorkingDays(start, Math.max(1, task.durationDays || 1));
    visiting.delete(id);
    const result = { start, end, drivingPrecedent };
    memo.set(id, result);
    return result;
  }

  return tasks.map((task) => {
    const { start, end, drivingPrecedent } = computeTask(task.id, new Set());
    return { ...task, startDate: start, endDate: end, drivingPrecedent };
  });
}

export function defaultKickoff() {
  const d = new Date();
  const day = d.getDay();
  const add = day === 0 ? 1 : day === 6 ? 2 : (8 - day) % 7 || 7;
  return fmt(addCalendarDays(d, day === 1 ? 0 : add));
}

export function isValidProjectId(id) {
  return /^[A-Za-z0-9_-]{2,40}$/.test(id || "");
}

export function slugify(name) {
  return (
    (name || "")
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 40) || "project"
  );
}

export const INITIAL_TASKS = [
  { id: "0.1", phase: "PD", description: "Site Analysis & Zoning Check", precedents: [], durationDays: 5, status: "Not Started", notes: "Runs in parallel with 0.2." },
  { id: "0.2", phase: "PD", description: "External Survey Background Tracking", precedents: [], durationDays: 10, status: "Not Started", notes: "Third-party surveyor deliverable." },
  { id: "0.3", phase: "PD", description: "Final Programming & Client Sign-Off", precedents: ["0.1", "0.2"], durationDays: 3, status: "Not Started", notes: "" },
  { id: "1.1", phase: "SD", description: "Conceptual Massing & Site Planning", precedents: ["0.3"], durationDays: 7, status: "Not Started", notes: "" },
  { id: "1.2", phase: "SD", description: "Preliminary Floor Plans", precedents: ["1.1"], durationDays: 8, status: "Not Started", notes: "" },
  { id: "1.3", phase: "SD", description: "Preliminary Elevations & Sections", precedents: ["1.2"], durationDays: 6, status: "Not Started", notes: "" },
  { id: "1.4", phase: "SD", description: "SD Client Review & Approval", precedents: ["1.3"], durationDays: 4, status: "Not Started", notes: "" },
  { id: "2.1", phase: "DD", description: "Structural System Coordination", precedents: ["1.4"], durationDays: 8, status: "Not Started", notes: "" },
  { id: "2.2", phase: "DD", description: "MEP System Coordination", precedents: ["1.4"], durationDays: 8, status: "Not Started", notes: "" },
  { id: "2.3", phase: "DD", description: "Detailed Floor Plans & Elevations", precedents: ["2.1", "2.2"], durationDays: 10, status: "Not Started", notes: "" },
  { id: "2.4", phase: "DD", description: "Material & Finish Specification", precedents: ["2.3"], durationDays: 5, status: "Not Started", notes: "" },
  { id: "2.5", phase: "DD", description: "DD Client Review & Approval", precedents: ["2.4"], durationDays: 4, status: "Not Started", notes: "" },
  { id: "3.1", phase: "CD", description: "Structural Drawings Finalization", precedents: ["2.5"], durationDays: 10, status: "Not Started", notes: "" },
  { id: "3.2", phase: "CD", description: "MEP Drawings Finalization", precedents: ["2.5"], durationDays: 10, status: "Not Started", notes: "" },
  { id: "3.3", phase: "CD", description: "Architectural Construction Drawings", precedents: ["3.1", "3.2"], durationDays: 12, status: "Not Started", notes: "" },
  { id: "3.4", phase: "CD", description: "Specifications Book Compilation", precedents: ["3.3"], durationDays: 5, status: "Not Started", notes: "" },
  { id: "3.5", phase: "CD", description: "Internal QA/QC Cross-Check", precedents: ["3.4"], durationDays: 3, status: "Not Started", notes: "" },
  { id: "3.6", phase: "CD", description: "Building Permit Submission Package Assembly", precedents: ["3.5"], durationDays: 2, status: "Not Started", notes: "FINAL MILESTONE." },
];

export const INITIAL_INFO = {
  companyName: "ANDALUS ARCHITECTURE",
  tagline: "Innovative Playful Design",
  companyAddress: "Addis Ababa, Ethiopia",
  projectName: "Untitled Project",
  projectNumber: "",
  projectAddress: "",
  representative: "",
  architect: "",
  docDate: fmt(new Date()),
  revision: "A",
  signedByName: "",
  signedByDate: "",
  receivedByName: "",
  receivedByDate: "",
  generalNotes: "",
};
