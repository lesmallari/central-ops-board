/**
 * BizOps lifecycle: Rev. 1 stages and gates, plus Rev. 2 multiple tickets per PO.
 * Pure functions — no Firebase — so they can be tested and reused by the page.
 *
 * Ticket documents stay at:
 *   artifacts/mcps-bizops-hub/public/data/tickets/{id}
 * One contract value per PO lives at:
 *   artifacts/mcps-bizops-hub/public/data/pos/{sanitized poNumber}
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
  { id: "DONE", kicker: "Stage 5", title: "Completed / Billed", full: "Stage 5 — Completed / Billed", short: "Done / Billed", accent: "border-emerald-500/60", dot: "bg-emerald-400", badge: "bg-emerald-600 text-white" }
];

export const COORDINATORS = [
  { id: "SC1", label: "Sales Coordinator 1 (SC1)" },
  { id: "SC2", label: "Sales Coordinator 2 (SC2)" },
  { id: "SC3", label: "Sales Coordinator 3 (SC3)" },
  { id: "TC", label: "Tech Coordinator (TC)" }
];

export const DEPARTMENTS = ["SALES", "TECH", "FINANCE", "ADMIN", "MARKETING"];

/**
 * Ticket types. Billable types close Stage 5 with proof + RFB.
 * Non-billable types close with a completion note; a variation order is billed
 * later on a progress-billing ticket, so its amount is not added to "billed".
 */
export const TICKET_TYPES = [
  { id: "STEP0", label: "Pre-award capacity check", short: "Step 0", billable: false, poOptional: true, amount: "no", quoteRequired: true },
  { id: "COSTING_BOQ", label: "Costing / BOQ request", short: "Costing / BOQ", billable: false, poOptional: true, amount: "no", quoteRequired: true },
  { id: "SUPPLY", label: "Supply delivery", short: "Supply", billable: true, poOptional: false, amount: "required" },
  { id: "MOBILIZATION", label: "Installation / Mobilization", short: "Mobilization", billable: false, poOptional: false, amount: "no" },
  { id: "MATERIAL_REQUISITION", label: "Material Requisition", short: "Material Req.", billable: false, poOptional: false, amount: "no" },
  { id: "WARRANTY_BACKJOB", label: "Warranty / Backjob", short: "Warranty / Backjob", billable: false, poOptional: false, amount: "no" },
  { id: "DOWNPAYMENT", label: "Downpayment", short: "Downpayment", billable: true, poOptional: false, amount: "required" },
  { id: "PROGRESS_BILLING", label: "Progress billing", short: "Progress billing", billable: true, poOptional: false, amount: "required" },
  { id: "VARIATION_ORDER", label: "Variation order", short: "Variation", billable: false, poOptional: false, amount: "required" },
  { id: "BUDGET_REQUEST", label: "Budget Request", short: "Budget Req.", billable: false, poOptional: true, amount: "required" },
  { id: "PERMITS_ACCREDITATION", label: "Permits, Bonds & Accreditation", short: "Permits / Accred.", billable: false, poOptional: true, amount: "no" },
  { id: "PMS_VISIT", label: "PMS visit", short: "PMS", billable: true, poOptional: false, amount: "required" },
  { id: "REPAIR", label: "Repair", short: "Repair", billable: true, poOptional: false, amount: "required" },
  { id: "P1_EMERGENCY", label: "P1 emergency", short: "P1 emergency", billable: true, poOptional: true, amount: "close" }
];

/**
 * Stage 5 proof types for billable tickets.
 * Restrict later to COCA-only by changing this one list.
 * DOWNPAYMENT must use SIGNED_SO_PO.
 */
export const PROOF_TYPES = ["COCA", "SIGNED_DR", "SIGNED_SERVICE_REPORT", "SIGNED_SO_PO"];

export const PROOF_LABELS = {
  COCA: "Signed COCA",
  SIGNED_DR: "Signed delivery receipt",
  SIGNED_SERVICE_REPORT: "Signed service report",
  SIGNED_SO_PO: "Signed SO / PO"
};

export const P1_PO_PLACEHOLDER = "P1-PENDING";
export const SO_PENDING = "SO-PENDING";
export const PRE_AWARD_TYPES = ["STEP0", "COSTING_BOQ"];
export const PRE_AWARD_CHECKLIST = ["Scope Brief / BOQ"];
/** Internal support types. The department intake checklist is optional and does not block leaving Intake. */
export const CHECKLIST_EXEMPT_TYPES = ["MATERIAL_REQUISITION", "BUDGET_REQUEST", "WARRANTY_BACKJOB", "PERMITS_ACCREDITATION"];
export const CREDIT_HOLD_LABEL = "Credit Hold Flag (overdue clients)";
export const BILLED_AMOUNT_TYPES = ["DOWNPAYMENT", "PROGRESS_BILLING", "SUPPLY", "PMS_VISIT", "REPAIR", "P1_EMERGENCY"];
export const MD_REVIEW_AMOUNT = 100000;
export const SAMPLE_PO = "PO-2026-0142";
export const SAMPLE_CONTRACT_VALUE = 2000000;

const NON_BILLABLE_HINT = "This work is not billed on its own. Stage 5 needs a completion note. Signed proof and RFB are not required. A variation order is billed later on a progress-billing ticket.";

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

export function isPreAward(ticketOrType) {
  const type = typeof ticketOrType === "string" ? ticketOrType : ticketOrType?.ticketType;
  return PRE_AWARD_TYPES.includes(type);
}

export function checklistExemptType(ticketOrType) {
  const type = typeof ticketOrType === "string" ? ticketOrType : ticketOrType?.ticketType;
  return CHECKLIST_EXEMPT_TYPES.includes(type);
}

export function checklistFor(dept, ticketType) {
  const labels = isPreAward(ticketType) ? PRE_AWARD_CHECKLIST : (MANDATORY_INPUTS[dept] || []);
  return labels.map((label) => ({ label, done: false }));
}

/** Keep ticks for matching labels and keep any older checklist rows. */
export function mergeChecklist(dept, existing, ticketType) {
  const required = isPreAward(ticketType) ? PRE_AWARD_CHECKLIST : (MANDATORY_INPUTS[dept] || []);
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
  const required = isPreAward(ticket) ? PRE_AWARD_CHECKLIST : MANDATORY_INPUTS[ticket.sourceDept];
  if (!required) {
    missing.push("Originating department must be Sales, Tech, Finance, or Admin");
  } else if (!checklistExemptType(ticket)) {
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

export function ticketTypeMeta(id) {
  return TICKET_TYPES.find((row) => row.id === id) || null;
}

export function proofLabel(proofType) {
  return PROOF_LABELS[proofType] || PROOF_LABELS.COCA;
}

/** Legacy tickets (no ticketType) stay on the Rev. 1 COCA + RFB gate. */
export function isBillableTicket(ticket) {
  if (!ticket?.ticketType) return true;
  const meta = ticketTypeMeta(ticket.ticketType);
  if (!meta) return true;
  return meta.billable;
}

export function isValidAmount(value) {
  return typeof value === "number" && Number.isFinite(value) && value >= 0 && value <= 1000000000000;
}

export function formatPeso(value) {
  const amount = typeof value === "number" ? value : Number(String(value ?? "").trim());
  if (!Number.isFinite(amount)) return "—";
  const sign = amount < 0 ? "-" : "";
  const abs = Math.abs(amount);
  const formatted = new Intl.NumberFormat("en-PH", {
    minimumFractionDigits: Number.isInteger(abs) ? 0 : 2,
    maximumFractionDigits: 2
  }).format(abs);
  return `${sign}₱${formatted}`;
}

export function normalizePoNumber(value) {
  return String(value ?? "").trim().replace(/\s+/g, " ");
}

/** Firestore document id for a PO. Slashes become ~ so the id stays one segment. */
export function poDocId(poNumber) {
  const po = normalizePoNumber(poNumber);
  if (!po || po === "." || po === ".." || po.includes("~") || po.length >= 100) return "";
  const id = po.replaceAll("/", "~");
  if (!id || id.includes("/") || id.length >= 160) return "";
  return id;
}

export function isPendingSo(value) {
  const po = normalizePoNumber(value);
  return po === P1_PO_PLACEHOLDER || po === SO_PENDING;
}

export function creditHoldTicked(ticket) {
  const list = Array.isArray(ticket?.checklist) ? ticket.checklist : [];
  return list.some((row) => row && row.label === CREDIT_HOLD_LABEL && row.done === true);
}

export function activeSoTickets(poNumber, tickets, exceptId) {
  const po = normalizePoNumber(poNumber);
  if (!po) return [];
  return (tickets || []).filter((row) => {
    if (!row || row.archived === true || row.id === exceptId) return false;
    return normalizePoNumber(row.poNumber) === po;
  });
}

export function soHasCreditHold(poNumber, tickets, self) {
  if (creditHoldTicked(self)) return true;
  return activeSoTickets(poNumber, tickets, self?.id).some(creditHoldTicked);
}

export function downpaymentCollected(poNumber, tickets) {
  const po = normalizePoNumber(poNumber);
  if (!po) return false;
  return (tickets || []).some((row) => row
    && row.archived !== true
    && row.ticketType === "DOWNPAYMENT"
    && row.dpCollected === true
    && normalizePoNumber(row.poNumber) === po);
}

const PAST_STAGE_2 = new Set(["IN_PROGRESS", "BLOCKED", "DONE"]);

export function needsMobilizationUnlock(ticket, target) {
  if (ticket?.ticketType !== "MOBILIZATION") return false;
  if (!PAST_STAGE_2.has(target)) return false;
  if (ticket.columnId === "IN_PROGRESS") return false;
  return true;
}

export function mobilizationDpMissing(ticket, tickets = []) {
  if (ticket?.ticketType !== "MOBILIZATION") return [];
  if (downpaymentCollected(ticket.poNumber, tickets)) return [];
  const waived = ticket.dpWaived === true && clean(ticket.dpWaiverReason) && clean(ticket.dpWaivedBy);
  if (waived) {
    if (soHasCreditHold(ticket.poNumber, tickets, ticket)) {
      return ["MD waiver is blocked while Credit Hold Flag (overdue clients) is ticked on this sales order"];
    }
    return [];
  }
  return ["Downpayment collected for this SO Number, or an MD waiver"];
}

export function needsMdReview(ticket) {
  return Boolean(ticket)
    && (ticket.ticketType === "VARIATION_ORDER" || ticket.ticketType === "BUDGET_REQUEST")
    && isValidAmount(ticket.amount)
    && ticket.amount >= MD_REVIEW_AMOUNT;
}

export function voApprovalWarning(ticket) {
  return Boolean(ticket)
    && ticket.ticketType === "VARIATION_ORDER"
    && ticket.priority === "P1"
    && !clean(ticket.clientApprovalRef);
}

export function billingMissing(ticket) {
  const missing = [];
  const typed = Boolean(ticket?.ticketType);
  const proof = proofLabel(ticket?.proofType);
  if (!ticket?.cocaReceived) missing.push(typed ? `Stage 5 proof received (${proof})` : "Signed COCA received");
  else if (!clean(ticket.cocaReceivedAt)) missing.push(typed ? "Date Stage 5 proof was received" : "Date signed COCA was received");
  if (!ticket?.rfbSubmitted) missing.push("RFB submitted to Finance");
  else if (!clean(ticket.rfbSubmittedAt)) missing.push("Date RFB was submitted to Finance");
  return missing;
}

export function stage5Missing(ticket) {
  if (isBillableTicket(ticket)) return billingMissing(ticket);
  const missing = [];
  if (!clean(ticket?.completionNote)) missing.push("Completion note");
  return missing;
}

export function stage5Hint(ticket) {
  return isBillableTicket(ticket) ? BILLED_HINT : NON_BILLABLE_HINT;
}

/**
 * Rev. 2 field checks.
 * Creating a ticket requires a type. Updating a legacy ticket (no type on the
 * draft) does not. Amount is required only for progress billing and variation
 * orders, and is rejected on every other typed ticket.
 */
export function typeIssues(draft, options = {}) {
  const missing = [];
  const type = draft?.ticketType;
  if (!type) {
    if (options.creating) missing.push("Ticket type");
    return missing;
  }
  const meta = ticketTypeMeta(type);
  if (!meta) {
    missing.push("Ticket type");
    return missing;
  }
  const po = normalizePoNumber(draft.poNumber);
  if (po.includes("~")) missing.push("SO Number cannot include ~");
  else if (po.length >= 100) missing.push("SO Number is too long");
  else if (!meta.poOptional && !po) missing.push("SO Number");

  const closing = Boolean(options.closing) || draft.columnId === "DONE";
  const needsAmount = meta.amount === "required" || (meta.amount === "close" && closing);
  if (needsAmount) {
    if (!isValidAmount(draft.amount)) missing.push("Amount (VAT-inclusive, ₱)");
  } else if (meta.amount === "close") {
    if (draft.amount !== undefined && draft.amount !== null && draft.amount !== "" && !isValidAmount(draft.amount)) {
      missing.push("Amount (VAT-inclusive, ₱)");
    }
  } else if (draft.amount !== undefined && draft.amount !== null && draft.amount !== "") {
    missing.push("Amount is not used on this ticket type");
  }

  if (meta.quoteRequired) {
    const previous = options.previous;
    const legacy = !options.creating && !clean(draft.quoteNo) && (
      previous
        ? previous.ticketType === type && !clean(previous.quoteNo)
        : true
    );
    if (!clean(draft.quoteNo)) {
      if (!legacy) missing.push("Quote No.");
    } else if (clean(draft.quoteNo).length >= 80) missing.push("Quote No. is too long");
  } else if (clean(draft.quoteNo).length >= 80) {
    missing.push("Quote No. is too long");
  }

  if (type === "DOWNPAYMENT") {
    if (draft.proofType && draft.proofType !== "SIGNED_SO_PO") missing.push("Downpayment proof must be Signed SO / PO");
    if ((options.closing || draft.columnId === "DONE") && draft.dpCollected !== true) missing.push("Downpayment collected");
    if (draft.dpCollected === true && !clean(draft.dpCollectedAt)) missing.push("Date downpayment was collected");
    else if (draft.dpCollected !== undefined && draft.dpCollected !== null && typeof draft.dpCollected !== "boolean") {
      missing.push("Downpayment collected");
    }
  } else if (draft.dpCollected === true) {
    missing.push("Downpayment collected is only for a downpayment ticket");
  }

  if (type === "PROGRESS_BILLING") {
    if (draft.dpRecouped !== undefined && draft.dpRecouped !== null && draft.dpRecouped !== "" && !isValidAmount(draft.dpRecouped)) {
      missing.push("DP recouped (VAT-inclusive, ₱)");
    }
  } else if (draft.dpRecouped !== undefined && draft.dpRecouped !== null && draft.dpRecouped !== "") {
    missing.push("DP recouped is only for progress billing");
  }

  if (type === "PROGRESS_BILLING") {
    if (draft.retention !== undefined && draft.retention !== null && typeof draft.retention !== "boolean") {
      missing.push("Retention");
    }
  } else if (draft.retention !== undefined && draft.retention !== null) {
    missing.push("Retention is only for progress billing");
  }

  if (meta.billable) {
    if (type === "DOWNPAYMENT") {
      if (draft.proofType !== "SIGNED_SO_PO") missing.push("Stage 5 proof type");
    } else if (!PROOF_TYPES.includes(draft.proofType)) missing.push("Stage 5 proof type");
  } else if (draft.proofType) {
    missing.push("Stage 5 proof type is only for billable tickets");
  }

  if (type === "VARIATION_ORDER") {
    if (draft.priority !== "P1" && !clean(draft.clientApprovalRef)) missing.push("Client approval reference");
    if (clean(draft.clientApprovalRef).length >= 300) missing.push("Client approval reference is too long");
  } else if (clean(draft.clientApprovalRef)) {
    missing.push("Client approval reference is only for variation orders");
  }

  if (clean(draft.completionNote).length >= 2000) missing.push("Completion note is too long");
  return missing;
}

/** Fields that must be removed when the ticket type does not allow them. */
export function disallowedFieldKeys(draft) {
  if (!draft?.ticketType) return [];
  const meta = ticketTypeMeta(draft.ticketType);
  if (!meta) return [];
  const drop = [];
  if (meta.amount === "no") drop.push("amount");
  if (draft.ticketType !== "PROGRESS_BILLING") {
    drop.push("retention");
    drop.push("dpRecouped");
  }
  if (!meta.billable) drop.push("proofType");
  if (draft.ticketType !== "VARIATION_ORDER") drop.push("clientApprovalRef");
  if (draft.ticketType !== "DOWNPAYMENT") {
    drop.push("dpCollected");
    drop.push("dpCollectedAt");
  }
  return drop;
}

function unique(list) {
  return [...new Set(list)];
}

/**
 * Whether a ticket may move to targetStage.
 * Returned is always allowed. Leaving Intake/Returned for real work is not,
 * unless the intake checklist passes, the ticket type is checklist-exempt,
 * or a named P1 approver is set.
 */
export function canMove(ticket, target, context = {}) {
  if (!ticket) return { ok: false, missing: ["Ticket not found"], hint: "This ticket is no longer on the board." };
  if (!COLUMNS.some((c) => c.id === target)) {
    return { ok: false, missing: ["Unknown stage"], hint: "That stage is not part of Rev. 1." };
  }
  if (ticket.columnId === target) return { ok: true, missing: [], hint: "" };
  if (target === "RETURNED") return { ok: true, missing: [], hint: "" };

  const missing = [];
  missing.push(...typeIssues(ticket, { creating: false, previous: context.previous, closing: target === "DONE" }));
  const fromIntake = INTAKE_SIDE.has(ticket.columnId) || !ticket.columnId;
  if (fromIntake && WORKING.has(target) && !isP1Emergency(ticket)) {
    missing.push(...intakeMissing(ticket));
  } else if (fromIntake && WORKING.has(target) && isP1Emergency(ticket)) {
    if (!COORDINATORS.some((c) => c.id === ticket.coordinator)) {
      missing.push("Owning coordinator (SC1, SC2, SC3, or TC)");
    }
  }
  if (target === "BLOCKED") missing.push(...blockedMissing(ticket));
  if (target === "DONE") missing.push(...stage5Missing(ticket));
  if (needsMobilizationUnlock(ticket, target)) {
    missing.push(...mobilizationDpMissing(ticket, context.tickets || []));
  }

  const items = unique(missing);
  if (!items.length) return { ok: true, missing: [], hint: "" };

  let hint = "Add the missing items, then try the move again.";
  const intakeBlocked = fromIntake && WORKING.has(target) && !isP1Emergency(ticket) && intakeMissing(ticket).length > 0;
  if (intakeBlocked) hint = INTAKE_HINT;
  else if (target === "BLOCKED" && blockedMissing(ticket).length) hint = BLOCKED_HINT;
  else if (needsMobilizationUnlock(ticket, target) && mobilizationDpMissing(ticket, context.tickets || []).length) {
    hint = "Mobilization cannot leave Stage 2, including a jump to Stage 5, until downpayment is collected for this SO Number or the Managing Director records a waiver. A credit hold blocks both.";
  }
  else if (target === "DONE" && stage5Missing(ticket).length) hint = stage5Hint(ticket);
  else if (typeIssues(ticket, { creating: false, closing: target === "DONE" }).length) hint = "Check the ticket type, SO Number, and amount before moving it.";
  return { ok: false, missing: items, hint };
}

/** Save from the edit form: new tickets may sit in Intake incomplete. */
function legacyQuoteHint(previous, draft) {
  const meta = ticketTypeMeta(draft?.ticketType);
  if (!previous || !meta?.quoteRequired) return "";
  if (previous.ticketType !== draft.ticketType) return "";
  if (clean(previous.quoteNo) || clean(draft.quoteNo)) return "";
  return "Quote No. missing";
}

export function validateDraft(previous, draft, context = {}) {
  if (!clean(draft?.title)) {
    return { ok: false, missing: ["Request title"], hint: "A request needs a title." };
  }
  const quoteHint = legacyQuoteHint(previous, draft);
  const issues = typeIssues(draft, { creating: !previous, previous, closing: draft?.columnId === "DONE" });
  if (issues.length) {
    return { ok: false, missing: issues, hint: "Check the ticket type, SO Number, and amount." };
  }
  if (!previous && draft.columnId === "INTAKE") return { ok: true, missing: [], hint: quoteHint };
  if (previous && previous.columnId === draft.columnId) {
    if (draft.columnId === "BLOCKED") {
      const missing = blockedMissing(draft);
      if (missing.length) return { ok: false, missing, hint: BLOCKED_HINT };
    }
    if (draft.columnId === "DONE" && !draft.legacyCompleted) {
      const missing = stage5Missing(draft);
      if (missing.length) return { ok: false, missing, hint: stage5Hint(draft) };
    }
    return { ok: true, missing: [], hint: quoteHint };
  }
  // Gates apply to the fields being saved, from the stage the ticket is in now.
  const origin = previous ? previous.columnId : "INTAKE";
  const move = canMove({ ...draft, columnId: origin }, draft.columnId, { ...context, previous });
  if (move.ok && quoteHint) return { ...move, hint: quoteHint };
  return move;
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
    if (ticket.columnId === "BLOCKED" && ticket.blockedAt) {
      const add = pausedMs(ticket, nowIso);
      if (add > 0) patch.slaPausedMs = (Number(ticket.slaPausedMs) || 0) + add;
    }
  }
  if (target === "QUEUED" && !ticket.acceptedAt) patch.acceptedAt = nowIso;
  if (target === "IN_PROGRESS" && !ticket.dispatchedAt) patch.dispatchedAt = nowIso;
  return patch;
}

function pausedMs(ticket, nowIso) {
  const start = Date.parse(ticket.blockedAt);
  const end = Date.parse(nowIso);
  if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start) return 0;
  if (ticket.priority === "P3") return businessElapsedMs(start, end);
  return end - start;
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

const MANILA_OFFSET_MS = 8 * 60 * 60 * 1000;
export const SLA_TARGETS_MS = {
  P1: 4 * 60 * 60 * 1000,
  P2: 24 * 60 * 60 * 1000,
  P3: 3 * 24 * 60 * 60 * 1000
};

function manilaParts(ms) {
  const shifted = new Date(ms + MANILA_OFFSET_MS);
  return {
    y: shifted.getUTCFullYear(),
    m: shifted.getUTCMonth(),
    d: shifted.getUTCDate(),
    day: shifted.getUTCDay()
  };
}

function nextManilaMidnight(ms) {
  const parts = manilaParts(ms);
  return Date.UTC(parts.y, parts.m, parts.d + 1) - MANILA_OFFSET_MS;
}

/** Weekday time in Asia/Manila. Weekends add nothing. Holidays are not skipped. */
export function businessElapsedMs(startMs, endMs) {
  if (!Number.isFinite(startMs) || !Number.isFinite(endMs) || endMs <= startMs) return 0;
  let cursor = startMs;
  let total = 0;
  let guard = 0;
  while (cursor < endMs && guard < 4000) {
    guard += 1;
    const day = manilaParts(cursor).day;
    const sliceEnd = Math.min(endMs, nextManilaMidnight(cursor));
    if (day !== 0 && day !== 6) total += sliceEnd - cursor;
    cursor = sliceEnd;
  }
  return total;
}

function clockElapsed(ticket, startMs, endMs) {
  if (ticket?.priority === "P3") return businessElapsedMs(startMs, endMs);
  return Math.max(0, endMs - startMs);
}

/**
 * SLA runs from Stage 2 entry until Stage 3 entry, and pauses for all of Stage 4.
 * While Blocked the badge stays, frozen at the percent reached when the block started.
 * Legacy Stage 2 tickets with no acceptedAt use updatedAt or createdAt and are marked estimated.
 */
export function slaStatus(ticket, now = Date.now()) {
  if (!ticket || ticket.archived === true) return null;
  if (ticket.columnId !== "QUEUED" && ticket.columnId !== "BLOCKED") return null;
  const target = SLA_TARGETS_MS[ticket.priority];
  if (!target) return null;
  const estimated = !ticket.acceptedAt;
  const startIso = ticket.acceptedAt || ticket.updatedAt || ticket.createdAt;
  const start = Date.parse(startIso || "");
  if (!Number.isFinite(start)) return null;
  const blockedAt = Date.parse(ticket.blockedAt || "");
  const end = ticket.columnId === "BLOCKED" && Number.isFinite(blockedAt) ? blockedAt : now;
  const elapsed = Math.max(0, clockElapsed(ticket, start, end) - (Number(ticket.slaPausedMs) || 0));
  const ratio = elapsed / target;
  const pct = Math.round(ratio * 100);
  const est = estimated ? " (est.)" : "";
  if (ticket.columnId === "BLOCKED") {
    return { state: "paused", estimated, elapsed, target, ratio, label: `SLA paused · ${pct}%${est}` };
  }
  let state = "ok";
  if (ratio >= 1) state = "breached";
  else if (ratio >= 0.75) state = "due";
  let label = "";
  if (state === "breached") label = `SLA breached${est}`;
  else if (state === "due" && ticket.priority === "P3") label = `Due soon · 2 business days+${est}`;
  else if (state === "due") label = `Due soon${est}`;
  return { state, estimated, elapsed, target, ratio, label };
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
  missingItems: "missing items",
  ticketType: "ticket type",
  poNumber: "SO number",
  amount: "amount",
  proofType: "stage 5 proof",
  completionNote: "completion note",
  clientApprovalRef: "client approval",
  retention: "retention",
  quoteNo: "quote number",
  dpCollected: "downpayment collected",
  dpRecouped: "DP recouped",
  isTest: "test ticket",
  acceptedAt: "accepted at",
  dispatchedAt: "dispatched at"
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
  "intakeSatisfied", "legacyCompleted", "migratedFrom", "rev1Migrated",
  "ticketType", "poNumber", "poDocId", "amount", "proofType", "completionNote",
  "clientApprovalRef", "retention", "quoteNo", "dpCollected", "dpCollectedAt",
  "dpRecouped", "dpWaived", "dpWaiverReason", "dpWaivedBy", "dpWaivedAt",
  "acceptedAt", "dispatchedAt", "slaPausedMs", "isTest", "archived", "archivedAt", "archivedBy"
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

function mostCommon(list) {
  const counts = new Map();
  for (const item of list) counts.set(item, (counts.get(item) || 0) + 1);
  let best = "";
  let n = 0;
  for (const [item, count] of counts) {
    if (count > n) {
      best = item;
      n = count;
    }
  }
  return best;
}

function roundMoney(value) {
  return Math.round((Number(value) || 0) * 100) / 100;
}

export function stageCountLabel(stages) {
  if (!stages) return "No tickets";
  const parts = COLUMNS.filter((col) => stages[col.id]).map((col) => `${stages[col.id]} ${col.short}`);
  return parts.join(" · ") || "No tickets";
}

/**
 * One row per PO.
 * Billed = Stage 5 progress-billing amounts only (retention is included there,
 * and also returned on its own). Approved variation orders are separate.
 * Complete only when the PO has at least one billable ticket and every
 * billable ticket (including legacy tickets with no type) is in Stage 5.
 */
export function summarizePurchaseOrders(tickets, poDocs = []) {
  const groups = new Map();
  const ensure = (poNumber) => {
    const key = normalizePoNumber(poNumber);
    if (!groups.has(key)) {
      groups.set(key, {
        poNumber: key,
        missing: key.length === 0,
        client: "",
        contractValue: null,
        stages: Object.fromEntries(COLUMNS.map((col) => [col.id, 0])),
        ticketCount: 0,
        billed: 0,
        dpBilled: 0,
        dpRecouped: 0,
        retentionBilled: 0,
        approvedVo: 0,
        pendingVo: 0,
        billableCount: 0,
        billableDone: 0,
        clients: [],
        updatedBy: "",
        updatedAt: ""
      });
    }
    return groups.get(key);
  };

  for (const raw of tickets || []) {
    if (!raw || String(raw.id || "").startsWith("_") || raw.archived === true) continue;
    const ticket = displayTicket(raw);
    const group = ensure(ticket.poNumber);
    group.ticketCount += 1;
    if (group.stages[ticket.columnId] !== undefined) group.stages[ticket.columnId] += 1;
    if (clean(ticket.client)) group.clients.push(clean(ticket.client));
    if (isBillableTicket(ticket)) {
      group.billableCount += 1;
      if (ticket.columnId === "DONE") group.billableDone += 1;
    }
    if (ticket.columnId === "DONE" && BILLED_AMOUNT_TYPES.includes(ticket.ticketType) && isValidAmount(ticket.amount)) {
      group.billed += ticket.amount;
      if (ticket.ticketType === "DOWNPAYMENT") group.dpBilled += ticket.amount;
      if (ticket.ticketType === "PROGRESS_BILLING" && ticket.retention === true) group.retentionBilled += ticket.amount;
    }
    if (ticket.ticketType === "PROGRESS_BILLING" && ticket.columnId === "DONE" && isValidAmount(ticket.dpRecouped)) {
      group.dpRecouped += ticket.dpRecouped;
      group.billed -= ticket.dpRecouped;
    }
    if (ticket.ticketType === "VARIATION_ORDER" && isValidAmount(ticket.amount)) {
      if (clean(ticket.clientApprovalRef)) group.approvedVo += ticket.amount;
      else group.pendingVo += ticket.amount;
    }
  }

  for (const record of poDocs || []) {
    const key = normalizePoNumber(record?.poNumber);
    if (!key) continue;
    const group = ensure(record.poNumber);
    if (isValidAmount(record.contractValue)) group.contractValue = record.contractValue;
    if (clean(record.client)) group.client = clean(record.client);
    if (clean(record.updatedBy)) group.updatedBy = clean(record.updatedBy);
    if (clean(record.updatedAt)) group.updatedAt = clean(record.updatedAt);
  }

  return [...groups.values()].map((group) => {
    const hasContract = group.contractValue !== null && group.contractValue !== undefined;
    const contractValue = hasContract ? group.contractValue : null;
    const unbilled = hasContract ? roundMoney(contractValue + group.approvedVo - group.billed) : null;
    const over = hasContract && group.billed > contractValue + group.approvedVo + 0.009;
    const status = group.billableCount > 0 && group.billableDone === group.billableCount ? "Complete" : "Open";
    return {
      poNumber: group.poNumber,
      missing: group.missing,
      client: group.client || mostCommon(group.clients),
      contractValue,
      stages: group.stages,
      stageLabel: stageCountLabel(group.stages),
      ticketCount: group.ticketCount,
      billed: roundMoney(group.billed),
      dpBilled: roundMoney(group.dpBilled),
      dpRecouped: roundMoney(group.dpRecouped),
      retentionBilled: roundMoney(group.retentionBilled),
      approvedVo: roundMoney(group.approvedVo),
      pendingVo: roundMoney(group.pendingVo),
      unbilled,
      over,
      status,
      billableCount: group.billableCount,
      updatedBy: group.updatedBy,
      updatedAt: group.updatedAt
    };
  }).sort((a, b) => {
    if (a.missing !== b.missing) return a.missing ? 1 : -1;
    return a.poNumber.localeCompare(b.poNumber);
  });
}

/** Admin sample loader: one purchase order with several ticket types, plus Step 0 and a P1 placeholder. */
export function sampleTicketDrafts(now = new Date()) {
  const day = now.toISOString().slice(0, 10);
  const blockedAt = new Date(now.getTime() - 50 * 60 * 60 * 1000).toISOString();
  const doneList = (dept) => checklistFor(dept).map((item) => ({ ...item, done: true }));
  const partialSales = checklistFor("SALES").map((item, index) => ({ ...item, done: index > 0 && index < 4 }));
  const base = {
    isBlocked: false,
    blockingParty: "",
    blockerReason: "",
    unblockBy: "",
    emergencyApprover: "",
    cocaReceived: false,
    cocaReceivedAt: "",
    rfbSubmitted: false,
    rfbSubmittedAt: ""
  };
  return [
    {
      ...base,
      title: "Vertis North — pre-award capacity check",
      client: "Vertis North Tower",
      sourceDept: "SALES",
      targetDept: "TECH",
      coordinator: "SC1",
      priority: "P2",
      columnId: "INTAKE",
      ticketType: "STEP0",
      poNumber: "",
      quoteNo: "Q-2026-088",
      sourceEmail: "Gmail: Vertis North capacity check",
      description: "Step 0, before an SO exists. Quote number is required. No amount. Intake only needs the scope brief.",
      checklist: checklistFor("SALES", "STEP0").map((item) => ({ ...item, done: false }))
    },
    {
      ...base,
      title: "Vertis North — costing / BOQ request",
      client: "Vertis North Tower",
      sourceDept: "SALES",
      targetDept: "TECH",
      coordinator: "SC2",
      priority: "P2",
      columnId: "QUEUED",
      ticketType: "COSTING_BOQ",
      poNumber: "",
      quoteNo: "Q-2026-091",
      sourceEmail: "Gmail: Vertis North BOQ request",
      description: "Pre-award costing. SO Number is optional. Closes with a completion note, not a bill.",
      checklist: checklistFor("SALES", "COSTING_BOQ").map((item) => ({ ...item, done: true }))
    },
    {
      ...base,
      title: "Vertis North — supply delivery",
      client: "Vertis North Tower",
      sourceDept: "TECH",
      targetDept: "TECH",
      coordinator: "SC3",
      priority: "P2",
      columnId: "QUEUED",
      ticketType: "SUPPLY",
      poNumber: SAMPLE_PO,
      amount: 420000,
      proofType: "COCA",
      sourceEmail: "Gmail: Vertis North delivery schedule",
      description: "Supply delivery on the tower PO. Stage 5 will need signed proof and an RFB.",
      checklist: doneList("TECH")
    },
    {
      ...base,
      title: "Vertis North — installation / mobilization",
      client: "Vertis North Tower",
      sourceDept: "TECH",
      targetDept: "TECH",
      coordinator: "TC",
      priority: "P2",
      columnId: "QUEUED",
      ticketType: "MOBILIZATION",
      poNumber: SAMPLE_PO,
      sourceEmail: "Gmail: Vertis North mobilization",
      description: "Stays in Stage 2 until the downpayment on this SO Number is collected, or the Managing Director waives it.",
      checklist: doneList("TECH")
    },
    {
      ...base,
      title: "Vertis North — material requisition",
      client: "Vertis North Tower",
      sourceDept: "TECH",
      targetDept: "ADMIN",
      coordinator: "TC",
      priority: "P2",
      columnId: "QUEUED",
      ticketType: "MATERIAL_REQUISITION",
      poNumber: SAMPLE_PO,
      sourceEmail: "Gmail: Vertis North material requisition",
      description: "Canvassing through supplier PO to materials received. Closes with a completion note. No amount, signed proof, or RFB.",
      checklist: doneList("TECH")
    },
    {
      ...base,
      title: "Office cash advance — budget request",
      client: "",
      sourceDept: "ADMIN",
      targetDept: "FINANCE",
      coordinator: "SC1",
      priority: "P3",
      columnId: "QUEUED",
      ticketType: "BUDGET_REQUEST",
      poNumber: "",
      amount: 15000,
      sourceEmail: "Gmail: office cash advance",
      description: "General expense cash advance. SO Number is optional. Amount is required. Closes with a completion note.",
      checklist: doneList("ADMIN")
    },
    {
      ...base,
      title: "Vertis North — warranty / backjob",
      client: "Vertis North Tower",
      sourceDept: "TECH",
      targetDept: "TECH",
      coordinator: "TC",
      priority: "P2",
      columnId: "QUEUED",
      ticketType: "WARRANTY_BACKJOB",
      poNumber: SAMPLE_PO,
      sourceEmail: "Gmail: Vertis North warranty visit",
      description: "Warranty or backjob on this SO Number. Closes with a completion note. No amount, signed proof, or RFB.",
      checklist: doneList("TECH")
    },
    {
      ...base,
      title: "Annual contractor accreditation",
      client: "",
      sourceDept: "ADMIN",
      targetDept: "ADMIN",
      coordinator: "SC2",
      priority: "P3",
      columnId: "QUEUED",
      ticketType: "PERMITS_ACCREDITATION",
      poNumber: "",
      sourceEmail: "Gmail: contractor accreditation",
      description: "Permits, bonds, or accreditation. SO Number is optional. Closes with a completion note.",
      checklist: doneList("ADMIN")
    },
    {
      ...base,
      title: "Vertis North — progress billing, retention held",
      client: "Vertis North Tower",
      sourceDept: "FINANCE",
      targetDept: "FINANCE",
      coordinator: "SC2",
      priority: "P2",
      columnId: "IN_PROGRESS",
      ticketType: "PROGRESS_BILLING",
      poNumber: SAMPLE_PO,
      amount: 180000,
      retention: true,
      proofType: "COCA",
      sourceEmail: "Gmail: Vertis North progress bill 2",
      description: "Open progress bill. Retention is flagged, and it is not in billed-to-date until Stage 5.",
      checklist: doneList("FINANCE")
    },
    {
      ...base,
      title: "Vertis North — variation order, feeder reroute",
      client: "Vertis North Tower",
      sourceDept: "SALES",
      targetDept: "TECH",
      coordinator: "SC1",
      priority: "P2",
      columnId: "QUEUED",
      ticketType: "VARIATION_ORDER",
      poNumber: SAMPLE_PO,
      amount: 150000,
      clientApprovalRef: "Client email 12 Dec 2026",
      sourceEmail: "Gmail: Vertis North variation",
      description: "Approved variation. Amount is VAT-inclusive and at least ₱100,000, so the card shows MD review. It is not billed here.",
      checklist: doneList("SALES")
    },
    {
      ...base,
      title: "Vertis North — progress billing, billed",
      client: "Vertis North Tower",
      sourceDept: "TECH",
      targetDept: "FINANCE",
      coordinator: "SC2",
      priority: "P2",
      columnId: "DONE",
      ticketType: "PROGRESS_BILLING",
      poNumber: SAMPLE_PO,
      amount: 350000,
      retention: true,
      proofType: "COCA",
      sourceEmail: "Gmail: Vertis North progress bill 1",
      description: "Stage 5 progress bill. Counts toward billed to date, including the retention portion.",
      checklist: doneList("TECH"),
      cocaReceived: true,
      cocaReceivedAt: day,
      rfbSubmitted: true,
      rfbSubmittedAt: day
    },
    {
      ...base,
      title: "Vertis North — repair call",
      client: "Vertis North Tower",
      sourceDept: "TECH",
      targetDept: "TECH",
      coordinator: "TC",
      priority: "P2",
      columnId: "IN_PROGRESS",
      ticketType: "REPAIR",
      poNumber: SAMPLE_PO,
      amount: 35000,
      proofType: "SIGNED_SERVICE_REPORT",
      sourceEmail: "Gmail: Vertis North repair",
      description: "Billable repair. Stage 5 proof is the signed service report, plus RFB.",
      checklist: doneList("TECH")
    },
    {
      ...base,
      title: "Vertis North — PMS visit",
      client: "Vertis North Tower",
      sourceDept: "TECH",
      targetDept: "TECH",
      coordinator: "SC3",
      priority: "P3",
      columnId: "QUEUED",
      ticketType: "PMS_VISIT",
      poNumber: SAMPLE_PO,
      amount: 18000,
      proofType: "SIGNED_DR",
      sourceEmail: "Gmail: Vertis North PMS",
      description: "Billable PMS visit on the same PO.",
      checklist: doneList("TECH")
    },
    {
      ...base,
      title: "Emergency feeder trip — PO not issued yet",
      client: "Vertis North Tower",
      sourceDept: "ADMIN",
      targetDept: "TECH",
      coordinator: "SC1",
      priority: "P1",
      columnId: "BLOCKED",
      ticketType: "P1_EMERGENCY",
      poNumber: P1_PO_PLACEHOLDER,
      amount: 50000,
      proofType: "COCA",
      sourceEmail: "Gmail: emergency feeder trip",
      description: "P1 emergency lane. SO Number may stay blank or SO-PENDING. Older tickets may still say P1-PENDING. Amount can wait until Stage 5.",
      checklist: doneList("ADMIN"),
      isBlocked: true,
      blockingParty: "Site admin — Vertis North",
      blockerReason: "Gate pass not released",
      unblockBy: day,
      blockedAt,
      emergencyApprover: "Managing Director"
    },
    {
      ...base,
      title: "Vertis North — downpayment collected",
      client: "Vertis North Tower",
      sourceDept: "FINANCE",
      targetDept: "FINANCE",
      coordinator: "SC2",
      priority: "P2",
      columnId: "DONE",
      ticketType: "DOWNPAYMENT",
      poNumber: SAMPLE_PO,
      amount: 200000,
      proofType: "SIGNED_SO_PO",
      dpCollected: true,
      dpCollectedAt: day,
      sourceEmail: "Gmail: Vertis North downpayment",
      description: "Accounting confirmed collection. Mobilization on this SO Number may leave Stage 2.",
      checklist: doneList("FINANCE"),
      cocaReceived: true,
      cocaReceivedAt: day,
      rfbSubmitted: true,
      rfbSubmittedAt: day
    },
    {
      ...base,
      title: "Dry-run layout check",
      client: "Internal",
      sourceDept: "SALES",
      targetDept: "TECH",
      coordinator: "SC1",
      priority: "P3",
      columnId: "INTAKE",
      ticketType: "STEP0",
      poNumber: "",
      quoteNo: "Q-TEST-1",
      isTest: true,
      sourceEmail: "Gmail: dry run",
      description: "Test ticket. Clear dry-run archives it and leaves live tickets alone.",
      checklist: checklistFor("SALES", "STEP0")
    }
  ];
}
