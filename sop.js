/**
 * Rev. 1 BizOps lifecycle: stages, intake lists, and the gates the board enforces.
 * Pure functions — no Firebase — so they can be tested and reused by the page.
 *
 * Ticket documents stay at:
 *   artifacts/mcps-bizops-hub/public/data/tickets/{id}
 * APP_ID must stay "mcps-bizops-hub" or existing tickets disappear from the board.
 */

export const APP_ID = "mcps-bizops-hub";

export const ESCALATE_AFTER_MS = 48 * 60 * 60 * 1000;

export const COLUMNS = [
  { id: "INTAKE", kicker: "Stage 1", title: "Intake", full: "Stage 1 — Intake", short: "Intake", accent: "border-blue-500/60", dot: "bg-blue-400", badge: "bg-blue-600 text-white" },
  { id: "RETURNED", kicker: "Returned", title: "Incomplete Intake", full: "Returned — Incomplete Intake", short: "Returned", accent: "border-fuchsia-500/60", dot: "bg-fuchsia-400", badge: "bg-fuchsia-600 text-white" },
  { id: "QUEUED", kicker: "Stage 2", title: "Accepted & Queued", full: "Stage 2 — Accepted & Queued", short: "Queued", accent: "border-cyan-500/60", dot: "bg-cyan-400", badge: "bg-cyan-600 text-white" },
  { id: "IN_PROGRESS", kicker: "Stage 3", title: "In Progress", full: "Stage 3 — In Progress", short: "In Progress", accent: "border-amber-500/60", dot: "bg-amber-400", badge: "bg-amber-600 text-white" },
  { id: "BLOCKED", kicker: "Stage 4", title: "Blocked", full: "Stage 4 — Blocked", short: "Blocked", accent: "border-red-500/70", dot: "bg-red-400", badge: "bg-red-600 text-white" },
  { id: "DONE", kicker: "Stage 5", title: "Completed & Billed", full: "Stage 5 — Completed & Billed", short: "Billed", accent: "border-emerald-500/60", dot: "bg-emerald-400", badge: "bg-emerald-600 text-white" }
];

export const COORDINATORS = [
  { id: "SC1", label: "Sales Coordinator 1 (SC1)" },
  { id: "SC2", label: "Sales Coordinator 2 (SC2)" },
  { id: "SC3", label: "Sales Coordinator 3 (SC3)" },
  { id: "TC", label: "Tech Coordinator (TC)" }
];

export const DEPARTMENTS = ["SALES", "TECH", "FINANCE", "ADMIN", "MARKETING"];

/** Mandatory inputs from the Rev. 1 handoff protocol, by originating department. */
export const MANDATORY_INPUTS = {
  SALES: [
    "Signed Agreement",
    "Client Contacts",
    "Commercial Terms & Payment Milestones",
    "Scope Brief / BOQ",
    "Capacity Check Ref. (TC-confirmed timeline)"
  ],
  TECH: [
    "Spec Check Sheet",
    "COCA Verification",
    "Engineer Schedule",
    "Field Material Req.",
    "Change Order Flag (BOQ/spec variation)"
  ],
  FINANCE: [
    "PO Clearance Check",
    "Billing Trigger Notice",
    "Deposit Receipt",
    "RFB Approval",
    "Credit Hold Flag (overdue clients)"
  ],
  ADMIN: [
    "Site Access Permits",
    "Executed NDA / Contract",
    "Bonds (Surety/Perf.)",
    "Accreditation Papers"
  ]
};

const WORKING = new Set(["QUEUED", "IN_PROGRESS", "BLOCKED", "DONE"]);
const INTAKE_SIDE = new Set(["INTAKE", "RETURNED", "BACKLOG", "INTAKE_VERIFICATION"]);

const INTAKE_HINT = "Until intake is complete, this ticket can only stay in Intake or go to Returned. A P1 emergency lane also needs a named approver.";
const BLOCKED_HINT = "Stage 4 Blocked needs a named blocking party, a reason, and a target unblock date.";
const BILLED_HINT = "A ticket is not complete until it is billed. Stage 5 needs signed COCA received and RFB submitted to Finance, each with a date.";

export function stageName(id) {
  const col = COLUMNS.find((c) => c.id === id);
  if (col) return col.full;
  if (id === "BACKLOG") return "Backlog";
  if (id === "INTAKE_VERIFICATION") return "Intake Verification";
  return id || "Unknown";
}

export function checklistFor(dept) {
  return (MANDATORY_INPUTS[dept] || []).map((label) => ({ label, done: false }));
}

/** Keep ticks for matching labels and keep any older checklist rows. */
export function mergeChecklist(dept, existing) {
  const required = MANDATORY_INPUTS[dept] || [];
  const old = Array.isArray(existing) ? existing : [];
  const result = required.map((label) => {
    const found = old.find((item) => item && item.label === label);
    return { label, done: Boolean(found && found.done) };
  });
  for (const item of old) {
    if (!item || !item.label) continue;
    if (!result.some((row) => row.label === item.label)) {
      result.push({ label: item.label, done: Boolean(item.done), legacy: true });
    }
  }
  return result;
}

function clean(value) {
  return String(value ?? "").trim();
}

export function isP1Emergency(ticket) {
  return Boolean(ticket) && ticket.priority === "P1" && clean(ticket.emergencyApprover).length > 0;
}

export function intakeMissing(ticket) {
  const missing = [];
  if (!ticket) return ["Ticket"];
  if (!clean(ticket.sourceEmail)) missing.push("Source email reference or link");
  if (!["P1", "P2", "P3"].includes(ticket.priority)) missing.push("Priority (P1, P2, or P3)");
  if (!COORDINATORS.some((c) => c.id === ticket.coordinator)) missing.push("Owning coordinator (SC1, SC2, SC3, or TC)");
  const required = MANDATORY_INPUTS[ticket.sourceDept];
  if (!required) {
    missing.push("Originating department must be Sales, Tech, Finance, or Admin");
  } else {
    const checklist = Array.isArray(ticket.checklist) ? ticket.checklist : [];
    for (const label of required) {
      const item = checklist.find((row) => row && row.label === label);
      if (!item || !item.done) missing.push(label);
    }
  }
  return missing;
}

export function blockedMissing(ticket) {
  const missing = [];
  if (!clean(ticket?.blockingParty)) missing.push("Named blocking party");
  if (!clean(ticket?.blockerReason)) missing.push("Block reason");
  if (!clean(ticket?.unblockBy)) missing.push("Target unblock date");
  return missing;
}

export function billingMissing(ticket) {
  const missing = [];
  if (!ticket?.cocaReceived) missing.push("Signed COCA received");
  else if (!clean(ticket.cocaReceivedAt)) missing.push("Date signed COCA was received");
  if (!ticket?.rfbSubmitted) missing.push("RFB submitted to Finance");
  else if (!clean(ticket.rfbSubmittedAt)) missing.push("Date RFB was submitted to Finance");
  return missing;
}

function unique(list) {
  return [...new Set(list)];
}

/**
 * Whether a ticket may move to targetStage.
 * Returned is always allowed. Leaving Intake/Returned for real work is not,
 * unless the intake checklist passes or a named P1 approver is set.
 */
export function canMove(ticket, target) {
  if (!ticket) return { ok: false, missing: ["Ticket not found"], hint: "This ticket is no longer on the board." };
  if (!COLUMNS.some((c) => c.id === target)) {
    return { ok: false, missing: ["Unknown stage"], hint: "That stage is not part of Rev. 1." };
  }
  if (ticket.columnId === target) return { ok: true, missing: [], hint: "" };
  if (target === "RETURNED") return { ok: true, missing: [], hint: "" };

  const missing = [];
  const fromIntake = INTAKE_SIDE.has(ticket.columnId) || !ticket.columnId;
  if (fromIntake && WORKING.has(target) && !isP1Emergency(ticket)) {
    missing.push(...intakeMissing(ticket));
  } else if (fromIntake && WORKING.has(target) && isP1Emergency(ticket)) {
    if (!COORDINATORS.some((c) => c.id === ticket.coordinator)) {
      missing.push("Owning coordinator (SC1, SC2, SC3, or TC)");
    }
  }
  if (target === "BLOCKED") missing.push(...blockedMissing(ticket));
  if (target === "DONE") missing.push(...billingMissing(ticket));

  const items = unique(missing);
  if (!items.length) return { ok: true, missing: [], hint: "" };

  let hint = "Add the missing items, then try the move again.";
  if (fromIntake && WORKING.has(target) && !isP1Emergency(ticket)) hint = INTAKE_HINT;
  else if (target === "BLOCKED") hint = BLOCKED_HINT;
  else if (target === "DONE") hint = BILLED_HINT;
  return { ok: false, missing: items, hint };
}

/** Save from the edit form: new tickets may sit in Intake incomplete. */
export function validateDraft(previous, draft) {
  if (!clean(draft?.title)) {
    return { ok: false, missing: ["Request title"], hint: "A request needs a title." };
  }
  if (!previous && draft.columnId === "INTAKE") return { ok: true, missing: [], hint: "" };
  if (previous && previous.columnId === draft.columnId) {
    if (draft.columnId === "BLOCKED") {
      const missing = blockedMissing(draft);
      if (missing.length) return { ok: false, missing, hint: BLOCKED_HINT };
    }
    if (draft.columnId === "DONE" && !draft.legacyCompleted) {
      const missing = billingMissing(draft);
      if (missing.length) return { ok: false, missing, hint: BILLED_HINT };
    }
    return { ok: true, missing: [], hint: "" };
  }
  const from = previous || { ...draft, columnId: "INTAKE" };
  return canMove(from, draft.columnId);
}

export function returnedItems(ticket) {
  const missing = intakeMissing(ticket);
  return missing.length ? missing : ["Returned by the coordinator"];
}

/** Fields to set when a move is allowed. Does not copy the whole ticket. */
export function stagePatch(ticket, target, nowIso) {
  const patch = { columnId: target };
  if (target === "RETURNED") {
    patch.missingItems = returnedItems(ticket);
    patch.isBlocked = false;
  } else if (ticket.columnId === "RETURNED") {
    patch.missingItems = [];
  }
  if (target === "BLOCKED") {
    patch.isBlocked = true;
    if (ticket.columnId !== "BLOCKED" || !ticket.blockedAt) patch.blockedAt = nowIso;
  } else if (ticket.columnId === "BLOCKED" || ticket.isBlocked) {
    patch.isBlocked = false;
  }
  return patch;
}

/**
 * Non-destructive Rev. 1 mapping.
 * Backlog / Intake Verification → Intake.
 * Old Completed without COCA + RFB stays Completed and is marked legacy.
 * Returns null when the stored ticket already matches.
 */
export function migrationPatch(ticket) {
  if (!ticket || String(ticket.id || "").startsWith("_")) return null;
  const patch = {};
  if (ticket.columnId === "BACKLOG" || ticket.columnId === "INTAKE_VERIFICATION") {
    patch.columnId = "INTAKE";
    patch.migratedFrom = ticket.columnId;
  }
  const column = patch.columnId || ticket.columnId;
  if (column === "DONE" && ticket.legacyCompleted !== true && !ticket.cocaReceived && !ticket.rfbSubmitted) {
    patch.legacyCompleted = true;
  }
  if (column === "BLOCKED" && !ticket.blockedAt) {
    patch.blockedAt = ticket.updatedAt || ticket.createdAt || new Date().toISOString();
    patch.isBlocked = true;
  }
  if (!Object.keys(patch).length) return null;
  patch.rev1Migrated = true;
  return patch;
}

/** View of a ticket before the one-time migration write has landed. */
export function displayTicket(ticket) {
  const view = { ...ticket };
  if (view.columnId === "BACKLOG" || view.columnId === "INTAKE_VERIFICATION") {
    view.migratedFrom = view.migratedFrom || view.columnId;
    view.columnId = "INTAKE";
  }
  if (view.columnId === "DONE" && view.legacyCompleted !== true && !view.cocaReceived && !view.rfbSubmitted) {
    view.legacyCompleted = true;
  }
  return view;
}

export function blockedDurationMs(ticket, now = Date.now()) {
  if (!ticket || ticket.columnId !== "BLOCKED" || !ticket.blockedAt) return 0;
  const start = new Date(ticket.blockedAt).getTime();
  if (Number.isNaN(start)) return 0;
  return Math.max(0, now - start);
}

export function isEscalated(ticket, now = Date.now()) {
  return blockedDurationMs(ticket, now) > ESCALATE_AFTER_MS;
}

export function formatBlocked(ticket, now = Date.now()) {
  const ms = blockedDurationMs(ticket, now);
  if (!ms && ticket?.columnId === "BLOCKED") return "Blocked (start time not recorded yet)";
  if (!ms) return "";
  const mins = Math.floor(ms / 60000);
  if (mins < 1) return isEscalated(ticket, now) ? "Blocked just now · Escalated to MD" : "Blocked just now";
  const hours = Math.floor(mins / 60);
  const days = Math.floor(hours / 24);
  let label;
  if (days >= 1) label = `Blocked ${days}d ${hours % 24}h`;
  else if (hours >= 1) label = `Blocked ${hours}h ${mins % 60}m`;
  else label = `Blocked ${mins}m`;
  if (isEscalated(ticket, now)) label += " · Escalated to MD";
  return label;
}

/** Highest BIZ-number seen, never below 1000, so new ids do not collide with BIZ-101 style rows. */
export function maxBizNumber(ids) {
  let max = 1000;
  for (const id of ids || []) {
    const match = /^BIZ-(\d+)$/.exec(String(id || ""));
    if (match) max = Math.max(max, parseInt(match[1], 10));
  }
  return max;
}

export function formatBizId(n) {
  return `BIZ-${n}`;
}

const HISTORY_FIELDS = {
  title: "title",
  client: "client",
  sourceDept: "originating department",
  targetDept: "target department",
  coordinator: "coordinator",
  priority: "priority",
  description: "details",
  sourceEmail: "source email",
  checklist: "mandatory inputs",
  blockingParty: "blocking party",
  blockerReason: "block reason",
  unblockBy: "unblock date",
  emergencyApprover: "P1 emergency approver",
  cocaReceived: "signed COCA",
  cocaReceivedAt: "COCA date",
  rfbSubmitted: "RFB submitted",
  rfbSubmittedAt: "RFB date",
  missingItems: "missing items"
};

export function historySummary(before, after) {
  if (!before) return "Created the ticket";
  const bits = [];
  if (before.columnId !== after.columnId) {
    bits.push(`Stage: ${stageName(before.columnId)} → ${stageName(after.columnId)}`);
  }
  for (const [key, label] of Object.entries(HISTORY_FIELDS)) {
    if (JSON.stringify(before[key] ?? null) !== JSON.stringify(after[key] ?? null)) bits.push(label);
  }
  if (!bits.length) return "Saved";
  return bits.join(" · ");
}

/** Keys the edit form is allowed to change. Identity fields are not in this list. */
export const MUTABLE_KEYS = [
  "title", "client", "sourceDept", "targetDept", "coordinator", "priority", "columnId",
  "description", "sourceEmail", "checklist", "isBlocked", "blockerReason", "blockingParty",
  "unblockBy", "blockedAt", "missingItems", "emergencyApprover", "emergencyApprovedAt",
  "cocaReceived", "cocaReceivedAt", "rfbSubmitted", "rfbSubmittedAt",
  "intakeSatisfied", "legacyCompleted", "migratedFrom", "rev1Migrated"
];

export function changedKeys(before, after, keys = MUTABLE_KEYS) {
  const beforeSafe = before || {};
  return keys.filter((key) => JSON.stringify(beforeSafe[key] ?? null) !== JSON.stringify(after?.[key] ?? null));
}

/**
 * Field-level save. A field the server changed after this editor opened is left
 * as the server has it. Other fields this editor changed are written.
 */
export function mergePatch(server, before, next, keys = MUTABLE_KEYS) {
  const patch = {};
  const skipped = [];
  for (const key of keys) {
    const serverVal = server?.[key] ?? null;
    const nextVal = next?.[key] ?? null;
    const baseVal = before?.[key] ?? null;
    if (JSON.stringify(serverVal) === JSON.stringify(nextVal)) continue;
    if (JSON.stringify(serverVal) !== JSON.stringify(baseVal)) {
      skipped.push(key);
      continue;
    }
    if (next?.[key] !== undefined) patch[key] = next[key];
  }
  return { patch, skipped };
}
