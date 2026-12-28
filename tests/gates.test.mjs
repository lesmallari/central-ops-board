import {
  computeActualGpmPct,
  isProjectActive,
  isProjectDelayed,
  isProjectStale,
  isWarrantyExpiring,
  validateProjectGates,
  canEditProjectFields,
  PROJECT_STATUSES,
  requiresCloseoutProof
} from "../projects.js";
import test from "node:test";
import assert from "node:assert/strict";
import { configStatus, firebaseConfig } from "../firebase-config.js";
import {
  checklistFor, mergeChecklist, intakeMissing, canMove, validateDraft,
  checklistExemptType, CHECKLIST_EXEMPT_TYPES,
  migrationPatch, displayTicket, isEscalated, formatBlocked, maxBizNumber,
  ESCALATE_AFTER_MS, historySummary, mergePatch,
  PROOF_TYPES, formatPeso, poDocId, normalizePoNumber, needsMdReview,
  summarizePurchaseOrders, sampleTicketDrafts, SAMPLE_PO, typeIssues,
  slaStatus, businessElapsedMs, CREDIT_HOLD_LABEL, TICKET_TYPES, ticketTypeMeta,
  disallowedFieldKeys, isBillableTicket, COLUMNS, stageName
} from "../sop.js";

const sales = () => checklistFor("SALES").map((item) => ({ ...item, done: true }));

function ticket(overrides = {}) {
  return {
    id: "BIZ-2000",
    title: "Test request",
    client: "Site",
    sourceDept: "SALES",
    targetDept: "TECH",
    coordinator: "SC3",
    priority: "P2",
    columnId: "INTAKE",
    sourceEmail: "Gmail: test thread",
    description: "",
    checklist: sales(),
    isBlocked: false,
    blockingParty: "",
    blockerReason: "",
    unblockBy: "",
    emergencyApprover: "",
    cocaReceived: false,
    cocaReceivedAt: "",
    rfbSubmitted: false,
    rfbSubmittedAt: "",
    ...overrides
  };
}

test("repo firebase config is kept, not a placeholder", () => {
  assert.equal(configStatus(firebaseConfig), "ready");
  assert.equal(firebaseConfig.projectId, "central-ops-board");
  assert.equal(configStatus({ ...firebaseConfig, apiKey: "PASTE_YOUR_API_KEY" }), "placeholder");
  assert.equal(configStatus({}), "missing");
});

test("intake gate lists the originating department's missing inputs", () => {
  const incomplete = ticket({
    sourceEmail: "",
    priority: "",
    coordinator: "",
    checklist: checklistFor("SALES").map((item, index) => ({ ...item, done: index > 0 && index < 4 }))
  });
  const missing = intakeMissing(incomplete);
  assert.ok(missing.includes("Source email reference or link"));
  assert.ok(missing.includes("Priority (P1, P2, or P3)"));
  assert.ok(missing.includes("Owning coordinator (SC1, SC2, SC3, or TC)"));
  assert.ok(missing.includes("Signed Agreement"));
  assert.ok(missing.includes("Capacity Check Ref. (TC-confirmed timeline)"));
  assert.equal(missing.includes("Client Contacts"), false);
});

test("leaving intake for queued, in progress, blocked, or billed is refused until complete", () => {
  const incomplete = ticket({ checklist: checklistFor("SALES") });
  for (const target of ["QUEUED", "IN_PROGRESS", "BLOCKED", "DONE"]) {
    const gate = canMove(incomplete, target);
    assert.equal(gate.ok, false, target);
    assert.ok(gate.missing.includes("Signed Agreement"));
    assert.match(gate.hint, /Returned/);
  }
  assert.equal(canMove(incomplete, "RETURNED").ok, true);
  assert.equal(canMove(incomplete, "INTAKE").ok, true);
});

test("completed intake can leave for accepted and queued", () => {
  const gate = canMove(ticket(), "QUEUED");
  assert.equal(gate.ok, true);
  assert.deepEqual(gate.missing, []);
});

test("checklist-exempt support types can leave intake with unticked department items", () => {
  assert.deepEqual(CHECKLIST_EXEMPT_TYPES, [
    "MATERIAL_REQUISITION",
    "BUDGET_REQUEST",
    "WARRANTY_BACKJOB",
    "PERMITS_ACCREDITATION"
  ]);
  const cases = [
    { ticketType: "MATERIAL_REQUISITION", sourceDept: "TECH", poNumber: "PO-9" },
    { ticketType: "BUDGET_REQUEST", sourceDept: "ADMIN", poNumber: "", amount: 1500 },
    { ticketType: "WARRANTY_BACKJOB", sourceDept: "TECH", poNumber: "PO-9" },
    { ticketType: "PERMITS_ACCREDITATION", sourceDept: "ADMIN", poNumber: "" }
  ];
  for (const row of cases) {
    assert.equal(checklistExemptType(row.ticketType), true, row.ticketType);
    const open = ticket({
      ...row,
      coordinator: "TC",
      checklist: checklistFor(row.sourceDept, row.ticketType)
    });
    const missing = intakeMissing(open);
    assert.equal(missing.includes("Spec Check Sheet"), false, row.ticketType);
    assert.equal(missing.includes("COCA Verification"), false, row.ticketType);
    assert.equal(missing.includes("Engineer Schedule"), false, row.ticketType);
    assert.equal(missing.includes("Field Material Req."), false, row.ticketType);
    assert.equal(missing.includes("Change Order Flag (BOQ/spec variation)"), false, row.ticketType);
    assert.equal(missing.includes("Site Access Permits"), false, row.ticketType);
    assert.deepEqual(missing, [], row.ticketType);
    const gate = canMove(open, "QUEUED");
    assert.equal(gate.ok, true, row.ticketType);
    assert.deepEqual(gate.missing, [], row.ticketType);
  }
});

test("mobilization still needs the tech checklist before leaving intake", () => {
  assert.equal(checklistExemptType("MOBILIZATION"), false);
  const open = ticket({
    ticketType: "MOBILIZATION",
    poNumber: "PO-9",
    sourceDept: "TECH",
    coordinator: "TC",
    checklist: checklistFor("TECH")
  });
  const gate = canMove(open, "QUEUED");
  assert.equal(gate.ok, false);
  assert.ok(gate.missing.includes("Spec Check Sheet"));
  assert.ok(gate.missing.includes("COCA Verification"));
  assert.ok(gate.missing.includes("Engineer Schedule"));
  assert.ok(gate.missing.includes("Field Material Req."));
  assert.ok(gate.missing.includes("Change Order Flag (BOQ/spec variation)"));
});

test("a sales-department ticket still needs its intake checklist", () => {
  const incomplete = ticket({
    ticketType: "SUPPLY",
    poNumber: "PO-9",
    proofType: "COCA",
    amount: 1000,
    sourceDept: "SALES",
    checklist: checklistFor("SALES")
  });
  const missing = intakeMissing(incomplete);
  assert.ok(missing.includes("Signed Agreement"));
  assert.ok(missing.includes("Capacity Check Ref. (TC-confirmed timeline)"));
  const gate = canMove(incomplete, "QUEUED");
  assert.equal(gate.ok, false);
  assert.ok(gate.missing.includes("Signed Agreement"));
});

test("P1 emergency lane can leave intake without the checklist when a named approver is set", () => {
  const emergency = ticket({
    priority: "P1",
    emergencyApprover: "Managing Director",
    sourceEmail: "",
    checklist: checklistFor("SALES")
  });
  assert.equal(canMove(emergency, "IN_PROGRESS").ok, true);
  const unnamed = ticket({ priority: "P1", emergencyApprover: "  ", checklist: checklistFor("SALES") });
  assert.equal(canMove(unnamed, "IN_PROGRESS").ok, false);
});

test("blocked requires a named party, a reason, and a target date", () => {
  const ready = ticket({ columnId: "QUEUED" });
  const refused = canMove(ready, "BLOCKED");
  assert.equal(refused.ok, false);
  assert.deepEqual(refused.missing, ["Named blocking party", "Block reason", "Target unblock date"]);
  const allowed = canMove(ticket({
    columnId: "IN_PROGRESS",
    blockingParty: "Site admin",
    blockerReason: "Gate pass",
    unblockBy: "2026-12-20"
  }), "BLOCKED");
  assert.equal(allowed.ok, true);
});

test("completed and billed requires signed COCA and RFB with dates", () => {
  const active = ticket({ columnId: "IN_PROGRESS" });
  const refused = canMove(active, "DONE");
  assert.equal(refused.ok, false);
  assert.ok(refused.missing.includes("Signed COCA received"));
  assert.ok(refused.missing.includes("RFB submitted to Finance"));
  assert.match(refused.hint, /not complete until it is billed/);
  const dated = canMove(ticket({
    columnId: "IN_PROGRESS",
    cocaReceived: true,
    cocaReceivedAt: "",
    rfbSubmitted: true,
    rfbSubmittedAt: "2026-12-14"
  }), "DONE");
  assert.ok(dated.missing.includes("Date signed COCA was received"));
  assert.equal(dated.missing.includes("RFB submitted to Finance"), false);
  const allowed = canMove(ticket({
    columnId: "IN_PROGRESS",
    cocaReceived: true,
    cocaReceivedAt: "2026-12-14",
    rfbSubmitted: true,
    rfbSubmittedAt: "2026-12-14"
  }), "DONE");
  assert.equal(allowed.ok, true);
});

test("per-department lists are the Rev. 1 handoff inputs", () => {
  assert.equal(checklistFor("TECH").some((item) => item.label === "COCA Verification"), true);
  assert.equal(checklistFor("FINANCE").some((item) => item.label === "Credit Hold Flag (overdue clients)"), true);
  assert.equal(checklistFor("ADMIN").some((item) => item.label === "Bonds (Surety/Perf.)"), true);
  assert.equal(checklistFor("MARKETING").length, 0);
  const merged = mergeChecklist("SALES", [{ label: "Old note", done: true }, { label: "Signed Agreement", done: true }]);
  assert.equal(merged.find((item) => item.label === "Signed Agreement").done, true);
  assert.equal(merged.find((item) => item.label === "Old note").legacy, true);
});

test("blocked over 48 hours is escalated to the MD", () => {
  const now = Date.parse("2026-12-14T12:00:00.000Z");
  const within = ticket({
    columnId: "BLOCKED",
    blockedAt: new Date(now - ESCALATE_AFTER_MS).toISOString()
  });
  const over = ticket({
    columnId: "BLOCKED",
    blockedAt: new Date(now - ESCALATE_AFTER_MS - 1).toISOString()
  });
  assert.equal(isEscalated(within, now), false);
  assert.equal(isEscalated(over, now), true);
  assert.match(formatBlocked(over, now), /Escalated to MD/);
  assert.equal(isEscalated(ticket({ columnId: "IN_PROGRESS", blockedAt: over.blockedAt }), now), false);
});

test("migration keeps ids and only remaps old stages", () => {
  const backlog = migrationPatch({ id: "BIZ-101", columnId: "BACKLOG", title: "Keep me" });
  assert.equal(backlog.columnId, "INTAKE");
  assert.equal(backlog.migratedFrom, "BACKLOG");
  assert.equal(backlog.id, undefined);
  const verification = migrationPatch({ id: "BIZ-102", columnId: "INTAKE_VERIFICATION" });
  assert.equal(verification.columnId, "INTAKE");
  const done = migrationPatch({ id: "BIZ-9", columnId: "DONE", title: "Old job" });
  assert.equal(done.legacyCompleted, true);
  assert.equal(done.columnId, undefined);
  const billed = migrationPatch({ id: "BIZ-8", columnId: "DONE", cocaReceived: true, rfbSubmitted: true });
  assert.equal(billed, null);
  const active = migrationPatch({ id: "BIZ-7", columnId: "IN_PROGRESS" });
  assert.equal(active, null);
  const view = displayTicket({ id: "BIZ-101", columnId: "BACKLOG", title: "Keep me" });
  assert.equal(view.columnId, "INTAKE");
  assert.equal(view.title, "Keep me");
});

test("new BIZ numbers stay above existing ones and above 1000", () => {
  assert.equal(maxBizNumber([]), 1000);
  assert.equal(maxBizNumber(["BIZ-101", "BIZ-4842", "note"]), 4842);
  assert.equal(maxBizNumber(["BIZ-99"]), 1000);
});

test("a new incomplete ticket can be saved in intake and nowhere else", () => {
  const draft = ticket({
    columnId: "INTAKE",
    checklist: checklistFor("SALES"),
    sourceEmail: "",
    ticketType: "SUPPLY",
    poNumber: "PO-1",
    proofType: "COCA",
    amount: 1000
  });
  assert.equal(validateDraft(null, draft).ok, true);
  assert.equal(validateDraft(null, { ...draft, columnId: "QUEUED" }).ok, false);
  assert.equal(validateDraft(null, { ...draft, title: "  " }).ok, false);
  assert.equal(validateDraft(null, { ...draft, ticketType: "" }).ok, false);
});

test("two editors do not wipe each other's fields", () => {
  const opened = { title: "Original", columnId: "INTAKE", coordinator: "SC1" };
  const server = { title: "Maria's title", columnId: "INTAKE", coordinator: "SC1" };
  const mine = { title: "Original", columnId: "QUEUED", coordinator: "SC2" };
  const { patch, skipped } = mergePatch(server, opened, mine, ["title", "columnId", "coordinator"]);
  assert.deepEqual(skipped, ["title"]);
  assert.equal(patch.title, undefined);
  assert.equal(patch.columnId, "QUEUED");
  assert.equal(patch.coordinator, "SC2");
});

test("history names the stage change", () => {
  const before = ticket({ columnId: "INTAKE" });
  const after = ticket({ columnId: "QUEUED" });
  assert.match(historySummary(before, after), /Stage 1 — Intake → Stage 2 — Accepted & Queued/);
  assert.equal(historySummary(null, after), "Created the ticket");
});

test("creating a ticket requires a type, and a PO except for step 0 and P1", () => {
  assert.ok(typeIssues({ title: "New" }, { creating: true }).includes("Ticket type"));
  const step0 = validateDraft(null, ticket({ ticketType: "STEP0", poNumber: "", quoteNo: "Q-1", columnId: "INTAKE" }));
  assert.equal(step0.ok, true);
  const emergency = validateDraft(null, ticket({
    ticketType: "P1_EMERGENCY",
    poNumber: "",
    proofType: "COCA",
    priority: "P1",
    columnId: "INTAKE"
  }));
  assert.equal(emergency.ok, true);
  const pending = validateDraft(null, ticket({
    ticketType: "P1_EMERGENCY",
    poNumber: "P1-PENDING",
    proofType: "COCA",
    priority: "P1",
    columnId: "INTAKE"
  }));
  assert.equal(pending.ok, true);
  const supply = validateDraft(null, ticket({
    ticketType: "SUPPLY",
    poNumber: "  ",
    proofType: "COCA",
    columnId: "INTAKE"
  }));
  assert.equal(supply.ok, false);
  assert.ok(supply.missing.includes("SO Number"));
  const legacy = ticket({ ticketType: "STEP0", poNumber: "", columnId: "IN_PROGRESS" });
  const edited = validateDraft(legacy, { ...legacy, title: "Edited legacy" });
  assert.equal(edited.ok, true);
  assert.equal(edited.hint, "Quote No. missing");
  const closed = validateDraft(legacy, { ...legacy, columnId: "DONE", completionNote: "Closed without a quote" });
  assert.equal(closed.ok, true);
  const created = validateDraft(null, ticket({ ticketType: "STEP0", poNumber: "", columnId: "INTAKE" }));
  assert.equal(created.ok, false);
  assert.ok(created.missing.includes("Quote No."));
});

test("progress billing and variation orders require a VAT-inclusive amount; other types reject one", () => {
  const missing = validateDraft(null, ticket({
    ticketType: "PROGRESS_BILLING",
    poNumber: "PO-1",
    proofType: "COCA",
    columnId: "INTAKE"
  }));
  assert.equal(missing.ok, false);
  assert.ok(missing.missing.includes("Amount (VAT-inclusive, ₱)"));
  const priced = validateDraft(null, ticket({
    ticketType: "PROGRESS_BILLING",
    poNumber: "PO-1",
    proofType: "COCA",
    amount: 180000,
    retention: false,
    columnId: "INTAKE"
  }));
  assert.equal(priced.ok, true);
  const repair = validateDraft(null, ticket({
    ticketType: "REPAIR",
    poNumber: "PO-1",
    proofType: "SIGNED_SERVICE_REPORT",
    columnId: "INTAKE"
  }));
  assert.equal(repair.ok, false);
  assert.ok(repair.missing.includes("Amount (VAT-inclusive, ₱)"));
  const step0Amount = validateDraft(null, ticket({
    ticketType: "STEP0",
    quoteNo: "Q-1",
    amount: 50,
    columnId: "INTAKE"
  }));
  assert.equal(step0Amount.ok, false);
  const materialAmount = validateDraft(null, ticket({
    ticketType: "MATERIAL_REQUISITION",
    poNumber: "PO-1",
    amount: 50,
    columnId: "INTAKE"
  }));
  assert.equal(materialAmount.ok, false);
  assert.ok(materialAmount.missing.includes("Amount is not used on this ticket type"));
  assert.equal(formatPeso(180000), "₱180,000");
  assert.match(formatPeso(180000.5), /180,000\.50/);
});

test("mobilization closes with a note and billable types still need proof and RFB", () => {
  const mobilization = ticket({
    columnId: "IN_PROGRESS",
    ticketType: "MOBILIZATION",
    poNumber: "PO-1"
  });
  const refused = canMove(mobilization, "DONE");
  assert.equal(refused.ok, false);
  assert.ok(refused.missing.includes("Completion note"));
  assert.equal(refused.missing.includes("Signed COCA received"), false);
  assert.equal(canMove({ ...mobilization, completionNote: "Installed and handed over" }, "DONE").ok, true);

  const material = ticket({
    columnId: "IN_PROGRESS",
    ticketType: "MATERIAL_REQUISITION",
    poNumber: "PO-1"
  });
  const materialRefused = canMove(material, "DONE");
  assert.equal(materialRefused.ok, false);
  assert.ok(materialRefused.missing.includes("Completion note"));
  assert.equal(materialRefused.missing.includes("Signed COCA received"), false);
  assert.equal(materialRefused.missing.includes("RFB submitted to Finance"), false);
  assert.equal(canMove({ ...material, completionNote: "Supplier PO issued" }, "DONE").ok, true);
  assert.equal(canMove({ ...material, completionNote: "Materials received" }, "DONE").ok, true);

  const supply = ticket({
    columnId: "IN_PROGRESS",
    ticketType: "SUPPLY",
    poNumber: "PO-1",
    proofType: "COCA",
    amount: 1000,
    completionNote: "Delivered"
  });
  const blocked = canMove(supply, "DONE");
  assert.equal(blocked.ok, false);
  assert.ok(blocked.missing.some((item) => item.includes("Stage 5 proof")));
  assert.ok(blocked.missing.includes("RFB submitted to Finance"));
  const billed = canMove({
    ...supply,
    cocaReceived: true,
    cocaReceivedAt: "2026-12-14",
    rfbSubmitted: true,
    rfbSubmittedAt: "2026-12-14"
  }, "DONE");
  assert.equal(billed.ok, true);
});

test("a variation order needs a client reference unless it is P1, and 100000 flags MD review", () => {
  const vo = ticket({
    ticketType: "VARIATION_ORDER",
    poNumber: "PO-1",
    amount: 150000,
    priority: "P2",
    columnId: "INTAKE"
  });
  assert.equal(validateDraft(null, vo).ok, false);
  assert.equal(validateDraft(null, { ...vo, clientApprovalRef: "Email 12 Dec" }).ok, true);
  assert.equal(needsMdReview({ ...vo, clientApprovalRef: "Email 12 Dec" }), true);
  assert.equal(needsMdReview({ ...vo, amount: 99999.99, clientApprovalRef: "Email 12 Dec" }), false);
  const p1 = validateDraft(null, ticket({
    ticketType: "VARIATION_ORDER",
    poNumber: "PO-1",
    amount: 5000,
    priority: "P1",
    columnId: "INTAKE"
  }));
  assert.equal(p1.ok, true);
});

test("proof types are the single PROOF_TYPES list", () => {
  assert.ok(PROOF_TYPES.includes("COCA"));
  assert.equal(PROOF_TYPES.includes("INVOICE"), false);
  const bad = validateDraft(null, ticket({
    ticketType: "SUPPLY",
    poNumber: "PO-1",
    proofType: "INVOICE",
    amount: 1000,
    columnId: "INTAKE"
  }));
  assert.equal(bad.ok, false);
  const allowed = validateDraft(null, ticket({
    ticketType: "PMS_VISIT",
    poNumber: "PO-1",
    proofType: PROOF_TYPES[0],
    amount: 1000,
    columnId: "INTAKE"
  }));
  assert.equal(allowed.ok, true);
});

test("legacy tickets still edit and still use the COCA and RFB gate", () => {
  const before = ticket({ columnId: "IN_PROGRESS" });
  assert.equal(validateDraft(before, { ...before, title: "Renamed" }).ok, true);
  const closing = validateDraft(before, { ...before, columnId: "DONE" });
  assert.equal(closing.ok, false);
  assert.ok(closing.missing.includes("Signed COCA received"));
  const saved = validateDraft(before, {
    ...before,
    columnId: "DONE",
    cocaReceived: true,
    cocaReceivedAt: "2026-12-14",
    rfbSubmitted: true,
    rfbSubmittedAt: "2026-12-14"
  });
  assert.equal(saved.ok, true);
});

test("PO summary bills only stage 5 progress billing and keeps variation orders separate", () => {
  const rows = [
    { id: "1", ticketType: "PROGRESS_BILLING", poNumber: "PO-1", columnId: "DONE", amount: 100, retention: false, client: "Tower", proofType: "COCA" },
    { id: "2", ticketType: "PROGRESS_BILLING", poNumber: "PO-1", columnId: "DONE", amount: 40, retention: true, client: "Tower", proofType: "COCA" },
    { id: "3", ticketType: "PROGRESS_BILLING", poNumber: "PO-1", columnId: "IN_PROGRESS", amount: 999, retention: true, client: "Tower", proofType: "COCA" },
    { id: "4", ticketType: "VARIATION_ORDER", poNumber: "PO-1", columnId: "QUEUED", amount: 25, clientApprovalRef: "ok", client: "Tower" },
    { id: "5", ticketType: "VARIATION_ORDER", poNumber: "PO-1", columnId: "QUEUED", amount: 10, priority: "P1", client: "Tower" },
    { id: "6", ticketType: "SUPPLY", poNumber: "PO-1", columnId: "IN_PROGRESS", proofType: "COCA", client: "Tower" },
    { id: "7", ticketType: "MOBILIZATION", poNumber: "PO-1", columnId: "DONE", completionNote: "done", client: "Tower" },
    { id: "8", ticketType: "MATERIAL_REQUISITION", poNumber: "PO-1", columnId: "DONE", completionNote: "materials received", client: "Tower" },
    { id: "9", ticketType: "BUDGET_REQUEST", poNumber: "PO-1", columnId: "DONE", amount: 15000, completionNote: "cash released", client: "Tower" },
    { id: "10", ticketType: "WARRANTY_BACKJOB", poNumber: "PO-1", columnId: "DONE", completionNote: "backjob closed", client: "Tower" },
    { id: "11", ticketType: "PERMITS_ACCREDITATION", poNumber: "PO-1", columnId: "DONE", completionNote: "permit issued", client: "Tower" }
  ];
  const [row] = summarizePurchaseOrders(rows, [{ poNumber: "PO-1", client: "Tower contract", contractValue: 500, updatedBy: "sc1@mcps.test" }]);
  assert.equal(row.billed, 140);
  assert.equal(row.retentionBilled, 40);
  assert.equal(row.approvedVo, 25);
  assert.equal(row.pendingVo, 10);
  assert.equal(row.unbilled, 385);
  assert.equal(row.over, false);
  assert.equal(row.status, "Open");
  assert.equal(row.client, "Tower contract");
  assert.equal(row.contractValue, 500);

  const doneSupply = rows.map((item) => (item.id === "3" || item.id === "6") ? { ...item, columnId: "DONE" } : item);
  const [complete] = summarizePurchaseOrders(doneSupply, [{ poNumber: "PO-1", contractValue: 500 }]);
  assert.equal(complete.status, "Complete");

  const [over] = summarizePurchaseOrders(
    [{ id: "b", ticketType: "PROGRESS_BILLING", poNumber: "PO-2", columnId: "DONE", amount: 600, client: "A" }],
    [{ poNumber: "PO-2", contractValue: 500, client: "A" }, { poNumber: "PO-2", contractValue: 500 }]
  );
  const withVo = summarizePurchaseOrders(
    [
      { id: "b", ticketType: "PROGRESS_BILLING", poNumber: "PO-2", columnId: "DONE", amount: 600 },
      { id: "v", ticketType: "VARIATION_ORDER", poNumber: "PO-2", columnId: "QUEUED", amount: 50, clientApprovalRef: "yes" }
    ],
    [{ poNumber: "PO-2", contractValue: 500 }]
  )[0];
  assert.equal(over.over, true);
  assert.equal(over.unbilled, -100);
  assert.equal(withVo.over, true);
  assert.equal(withVo.billed, 600);
  assert.equal(withVo.approvedVo, 50);
});

test("a PO is complete only when every billable ticket is in stage 5", () => {
  const [openLegacy] = summarizePurchaseOrders([
    { id: "L", poNumber: "PO-3", columnId: "IN_PROGRESS", title: "Old", client: "A" },
    { id: "M", ticketType: "MOBILIZATION", poNumber: "PO-3", columnId: "DONE", completionNote: "done" },
    { id: "R", ticketType: "MATERIAL_REQUISITION", poNumber: "PO-3", columnId: "DONE", completionNote: "materials received" },
    { id: "B", ticketType: "BUDGET_REQUEST", poNumber: "PO-3", columnId: "DONE", amount: 9000, completionNote: "liquidated" },
    { id: "W", ticketType: "WARRANTY_BACKJOB", poNumber: "PO-3", columnId: "DONE", completionNote: "warranty closed" },
    { id: "P", ticketType: "PERMITS_ACCREDITATION", poNumber: "PO-3", columnId: "DONE", completionNote: "accredited" }
  ], []);
  assert.equal(openLegacy.status, "Open");
  const [doneLegacy] = summarizePurchaseOrders([
    { id: "L", poNumber: "PO-3", columnId: "DONE", title: "Old" }
  ], []);
  assert.equal(doneLegacy.status, "Complete");
  const [noBillable] = summarizePurchaseOrders([
    { id: "M", ticketType: "STEP0", poNumber: "", columnId: "DONE", completionNote: "checked" }
  ], []);
  assert.equal(noBillable.missing, true);
  assert.equal(noBillable.status, "Open");
  const [heldOpen] = summarizePurchaseOrders([
    { id: "1", ticketType: "PROGRESS_BILLING", poNumber: "PO-9", columnId: "DONE", amount: 10 },
    { id: "2", ticketType: "MOBILIZATION", poNumber: "PO-9", columnId: "IN_PROGRESS" },
    { id: "3", ticketType: "SUPPLY", poNumber: "PO-9", columnId: "QUEUED", proofType: "COCA" },
    { id: "4", ticketType: "MATERIAL_REQUISITION", poNumber: "PO-9", columnId: "IN_PROGRESS" },
    { id: "5", ticketType: "BUDGET_REQUEST", poNumber: "PO-9", columnId: "IN_PROGRESS", amount: 4000 },
    { id: "6", ticketType: "WARRANTY_BACKJOB", poNumber: "PO-9", columnId: "IN_PROGRESS" },
    { id: "7", ticketType: "PERMITS_ACCREDITATION", poNumber: "PO-9", columnId: "IN_PROGRESS" }
  ], []);
  assert.equal(heldOpen.status, "Open");
  const [clear] = summarizePurchaseOrders([
    { id: "1", ticketType: "PROGRESS_BILLING", poNumber: "PO-9", columnId: "DONE", amount: 10 },
    { id: "2", ticketType: "MOBILIZATION", poNumber: "PO-9", columnId: "IN_PROGRESS" },
    { id: "3", ticketType: "SUPPLY", poNumber: "PO-9", columnId: "DONE", proofType: "COCA" },
    { id: "4", ticketType: "MATERIAL_REQUISITION", poNumber: "PO-9", columnId: "IN_PROGRESS" },
    { id: "5", ticketType: "BUDGET_REQUEST", poNumber: "PO-9", columnId: "IN_PROGRESS", amount: 4000 },
    { id: "6", ticketType: "WARRANTY_BACKJOB", poNumber: "PO-9", columnId: "IN_PROGRESS" },
    { id: "7", ticketType: "PERMITS_ACCREDITATION", poNumber: "PO-9", columnId: "IN_PROGRESS" }
  ], [{ poNumber: "PO-9", contractValue: 100 }]);
  assert.equal(clear.status, "Complete");
  assert.equal(clear.unbilled, 90);
});

test("sample loader covers one PO with several types and each draft is valid", () => {
  const drafts = sampleTicketDrafts(new Date("2026-12-14T12:00:00.000Z"));
  for (const draft of drafts) {
    const gate = validateDraft(null, draft);
    assert.equal(gate.ok, true, `${draft.title}: ${(gate.missing || []).join("; ")}`);
  }
  const onPo = drafts.filter((draft) => normalizePoNumber(draft.poNumber) === SAMPLE_PO);
  const types = new Set(onPo.map((draft) => draft.ticketType));
  for (const id of ["SUPPLY", "MOBILIZATION", "MATERIAL_REQUISITION", "WARRANTY_BACKJOB", "PROGRESS_BILLING", "VARIATION_ORDER", "REPAIR", "PMS_VISIT"]) {
    assert.ok(types.has(id), id);
  }
  assert.equal(drafts.some((draft) => draft.ticketType === "STEP0" && !normalizePoNumber(draft.poNumber)), true);
  assert.equal(drafts.some((draft) => draft.ticketType === "BUDGET_REQUEST" && !normalizePoNumber(draft.poNumber)), true);
  assert.equal(drafts.some((draft) => draft.ticketType === "PERMITS_ACCREDITATION" && !normalizePoNumber(draft.poNumber)), true);
  assert.equal(drafts.some((draft) => draft.poNumber === "P1-PENDING"), true);
  assert.equal(poDocId("PO/2026/1"), "PO~2026~1");
  assert.equal(poDocId(SAMPLE_PO), SAMPLE_PO);
  assert.equal(poDocId("  PO  1 "), "PO 1");
  assert.equal(poDocId("A~B"), "");
  assert.equal(poDocId(""), "");
  assert.ok(types.has("DOWNPAYMENT"));
});

test("pre-award checklists keep only the scope brief", () => {
  const labels = checklistFor("SALES", "COSTING_BOQ").map((item) => item.label);
  assert.deepEqual(labels, ["Scope Brief / BOQ"]);
  const step0 = checklistFor("ADMIN", "STEP0").map((item) => item.label);
  assert.deepEqual(step0, ["Scope Brief / BOQ"]);
  const draft = ticket({
    ticketType: "COSTING_BOQ",
    quoteNo: "Q-22",
    poNumber: "",
    columnId: "INTAKE",
    sourceEmail: "",
    checklist: checklistFor("SALES", "COSTING_BOQ")
  });
  assert.equal(validateDraft(null, draft).ok, true);
  const queued = validateDraft(null, { ...draft, columnId: "QUEUED", sourceEmail: "mail", checklist: checklistFor("SALES", "COSTING_BOQ").map((item) => ({ ...item, done: true })) });
  assert.equal(queued.ok, true);
  assert.equal(intakeMissing({ ...draft, sourceEmail: "mail", checklist: [] }).includes("Scope Brief / BOQ"), true);
  assert.equal(intakeMissing({ ...draft, sourceEmail: "mail", checklist: [] }).includes("Signed Agreement"), false);
});

test("stage 5 keeps the DONE id and reads Completed / Billed", () => {
  const done = COLUMNS.find((col) => col.id === "DONE");
  assert.equal(done.id, "DONE");
  assert.equal(done.title, "Completed / Billed");
  assert.equal(done.full, "Stage 5 — Completed / Billed");
  assert.equal(done.short, "Done / Billed");
  assert.equal(stageName("DONE"), "Stage 5 — Completed / Billed");
  assert.equal(COLUMNS.some((col) => col.title === "Completed & Billed" || col.full === "Stage 5 — Completed & Billed"), false);
});

test("material requisition matches mobilization type rules and skips the downpayment lock", () => {
  const meta = ticketTypeMeta("MATERIAL_REQUISITION");
  assert.equal(meta.label, "Material Requisition");
  assert.equal(meta.short, "Material Req.");
  assert.equal(meta.billable, false);
  assert.equal(meta.poOptional, false);
  assert.equal(meta.amount, "no");
  assert.equal(TICKET_TYPES.some((row) => row.id === "MATERIAL_REQUISITION"), true);
  assert.equal(isBillableTicket({ ticketType: "MATERIAL_REQUISITION" }), false);

  const missingPo = validateDraft(null, ticket({
    ticketType: "MATERIAL_REQUISITION",
    poNumber: "",
    columnId: "INTAKE"
  }));
  assert.equal(missingPo.ok, false);
  assert.ok(missingPo.missing.includes("SO Number"));

  const created = validateDraft(null, ticket({
    ticketType: "MATERIAL_REQUISITION",
    poNumber: "PO-1",
    columnId: "INTAKE"
  }));
  assert.equal(created.ok, true);

  const withProof = validateDraft(null, ticket({
    ticketType: "MATERIAL_REQUISITION",
    poNumber: "PO-1",
    proofType: "COCA",
    columnId: "INTAKE"
  }));
  assert.equal(withProof.ok, false);
  assert.ok(withProof.missing.includes("Stage 5 proof type is only for billable tickets"));

  const drop = disallowedFieldKeys({ ticketType: "MATERIAL_REQUISITION", amount: 10, proofType: "COCA" });
  assert.ok(drop.includes("amount"));
  assert.ok(drop.includes("proofType"));

  const queued = ticket({ columnId: "QUEUED", ticketType: "MATERIAL_REQUISITION", poNumber: "PO-9" });
  assert.equal(canMove(queued, "IN_PROGRESS").ok, true);
  assert.equal(canMove({ ...queued, completionNote: "Materials received" }, "DONE").ok, true);
  assert.equal(canMove(queued, "DONE").ok, false);
  assert.ok(canMove(queued, "DONE").missing.includes("Completion note"));
});

test("budget request needs an amount, allows a blank SO, and closes with a note", () => {
  const meta = ticketTypeMeta("BUDGET_REQUEST");
  assert.equal(meta.label, "Budget Request");
  assert.equal(meta.short, "Budget Req.");
  assert.equal(meta.billable, false);
  assert.equal(meta.poOptional, true);
  assert.equal(meta.amount, "required");
  assert.equal(meta.quoteRequired, undefined);
  assert.equal(isBillableTicket({ ticketType: "BUDGET_REQUEST" }), false);

  const missingAmount = validateDraft(null, ticket({
    ticketType: "BUDGET_REQUEST",
    poNumber: "",
    columnId: "INTAKE"
  }));
  assert.equal(missingAmount.ok, false);
  assert.ok(missingAmount.missing.includes("Amount (VAT-inclusive, ₱)"));

  const created = validateDraft(null, ticket({
    ticketType: "BUDGET_REQUEST",
    poNumber: "",
    amount: 15000,
    columnId: "INTAKE"
  }));
  assert.equal(created.ok, true);

  const withSo = validateDraft(null, ticket({
    ticketType: "BUDGET_REQUEST",
    poNumber: "PO-1",
    amount: 8000,
    columnId: "INTAKE"
  }));
  assert.equal(withSo.ok, true);

  const withProof = validateDraft(null, ticket({
    ticketType: "BUDGET_REQUEST",
    poNumber: "",
    amount: 8000,
    proofType: "COCA",
    columnId: "INTAKE"
  }));
  assert.equal(withProof.ok, false);
  assert.ok(withProof.missing.includes("Stage 5 proof type is only for billable tickets"));

  const withApproval = validateDraft(null, ticket({
    ticketType: "BUDGET_REQUEST",
    poNumber: "",
    amount: 8000,
    clientApprovalRef: "not used here",
    columnId: "INTAKE"
  }));
  assert.equal(withApproval.ok, false);
  assert.ok(withApproval.missing.includes("Client approval reference is only for variation orders"));

  assert.equal(needsMdReview({ ticketType: "BUDGET_REQUEST", amount: 100000 }), true);
  assert.equal(needsMdReview({ ticketType: "BUDGET_REQUEST", amount: 99999.99 }), false);

  const drop = disallowedFieldKeys({ ticketType: "BUDGET_REQUEST", amount: 10, proofType: "COCA", clientApprovalRef: "x" });
  assert.equal(drop.includes("amount"), false);
  assert.ok(drop.includes("proofType"));
  assert.ok(drop.includes("clientApprovalRef"));

  const open = ticket({
    columnId: "IN_PROGRESS",
    ticketType: "BUDGET_REQUEST",
    poNumber: "",
    amount: 15000
  });
  const refused = canMove(open, "DONE");
  assert.equal(refused.ok, false);
  assert.ok(refused.missing.includes("Completion note"));
  assert.equal(refused.missing.includes("Signed COCA received"), false);
  assert.equal(refused.missing.includes("RFB submitted to Finance"), false);
  assert.equal(canMove({ ...open, completionNote: "Cash released" }, "DONE").ok, true);
  assert.equal(canMove({ ...open, completionNote: "Liquidated, voucher CV-12" }, "DONE").ok, true);
});

test("warranty backjob needs an SO, forbids amount, and closes with a note", () => {
  const meta = ticketTypeMeta("WARRANTY_BACKJOB");
  assert.equal(meta.label, "Warranty / Backjob");
  assert.equal(meta.short, "Warranty / Backjob");
  assert.equal(meta.billable, false);
  assert.equal(meta.poOptional, false);
  assert.equal(meta.amount, "no");
  assert.equal(isBillableTicket({ ticketType: "WARRANTY_BACKJOB" }), false);

  const missingPo = validateDraft(null, ticket({
    ticketType: "WARRANTY_BACKJOB",
    poNumber: "",
    columnId: "INTAKE"
  }));
  assert.equal(missingPo.ok, false);
  assert.ok(missingPo.missing.includes("SO Number"));

  const withAmount = validateDraft(null, ticket({
    ticketType: "WARRANTY_BACKJOB",
    poNumber: "PO-1",
    amount: 50,
    columnId: "INTAKE"
  }));
  assert.equal(withAmount.ok, false);
  assert.ok(withAmount.missing.includes("Amount is not used on this ticket type"));

  const created = validateDraft(null, ticket({
    ticketType: "WARRANTY_BACKJOB",
    poNumber: "PO-1",
    columnId: "INTAKE"
  }));
  assert.equal(created.ok, true);

  const withProof = validateDraft(null, ticket({
    ticketType: "WARRANTY_BACKJOB",
    poNumber: "PO-1",
    proofType: "COCA",
    columnId: "INTAKE"
  }));
  assert.equal(withProof.ok, false);

  const open = ticket({ columnId: "IN_PROGRESS", ticketType: "WARRANTY_BACKJOB", poNumber: "PO-1" });
  const refused = canMove(open, "DONE");
  assert.equal(refused.ok, false);
  assert.ok(refused.missing.includes("Completion note"));
  assert.equal(refused.missing.includes("Signed COCA received"), false);
  assert.equal(canMove({ ...open, completionNote: "Backjob closed" }, "DONE").ok, true);
  assert.equal(canMove({ ...open, columnId: "QUEUED" }, "IN_PROGRESS").ok, true);
});

test("permits and accreditation allow a blank SO, forbid amount, and close with a note", () => {
  const meta = ticketTypeMeta("PERMITS_ACCREDITATION");
  assert.equal(meta.label, "Permits, Bonds & Accreditation");
  assert.equal(meta.short, "Permits / Accred.");
  assert.equal(meta.billable, false);
  assert.equal(meta.poOptional, true);
  assert.equal(meta.amount, "no");
  assert.equal(meta.quoteRequired, undefined);
  assert.equal(isBillableTicket({ ticketType: "PERMITS_ACCREDITATION" }), false);

  const created = validateDraft(null, ticket({
    ticketType: "PERMITS_ACCREDITATION",
    poNumber: "",
    columnId: "INTAKE"
  }));
  assert.equal(created.ok, true);

  const withSo = validateDraft(null, ticket({
    ticketType: "PERMITS_ACCREDITATION",
    poNumber: "PO-1",
    columnId: "INTAKE"
  }));
  assert.equal(withSo.ok, true);

  const withAmount = validateDraft(null, ticket({
    ticketType: "PERMITS_ACCREDITATION",
    poNumber: "",
    amount: 50,
    columnId: "INTAKE"
  }));
  assert.equal(withAmount.ok, false);
  assert.ok(withAmount.missing.includes("Amount is not used on this ticket type"));

  const withProof = validateDraft(null, ticket({
    ticketType: "PERMITS_ACCREDITATION",
    poNumber: "",
    proofType: "COCA",
    columnId: "INTAKE"
  }));
  assert.equal(withProof.ok, false);

  const open = ticket({ columnId: "IN_PROGRESS", ticketType: "PERMITS_ACCREDITATION", poNumber: "" });
  const refused = canMove(open, "DONE");
  assert.equal(refused.ok, false);
  assert.ok(refused.missing.includes("Completion note"));
  assert.equal(refused.missing.includes("RFB submitted to Finance"), false);
  assert.equal(canMove({ ...open, completionNote: "Accreditation issued" }, "DONE").ok, true);
});

test("mobilization cannot enter stage 3 without collected downpayment or an MD waiver", () => {
  const mob = ticket({ columnId: "QUEUED", ticketType: "MOBILIZATION", poNumber: "PO-9" });
  const blocked = canMove(mob, "IN_PROGRESS");
  assert.equal(blocked.ok, false);
  assert.ok(blocked.missing.some((item) => /Downpayment collected/.test(item)));
  const dp = {
    id: "BIZ-DP",
    ticketType: "DOWNPAYMENT",
    poNumber: "PO-9",
    dpCollected: true,
    archived: false
  };
  assert.equal(canMove(mob, "IN_PROGRESS", { tickets: [dp] }).ok, true);
  const held = ticket({
    ...mob,
    dpWaived: true,
    dpWaiverReason: "Existing account",
    dpWaivedBy: "les.mallari@gmail.com",
    sourceDept: "FINANCE",
    checklist: [{ label: CREDIT_HOLD_LABEL, done: true }]
  });
  const waiverBlocked = canMove(held, "IN_PROGRESS", { tickets: [] });
  assert.equal(waiverBlocked.ok, false);
  assert.ok(waiverBlocked.missing.some((item) => /credit hold/i.test(item)));
  const waived = ticket({
    ...mob,
    dpWaived: true,
    dpWaiverReason: "MD approved",
    dpWaivedBy: "les.mallari@gmail.com"
  });
  assert.equal(canMove(waived, "IN_PROGRESS", { tickets: [] }).ok, true);
  const archivedDp = { ...dp, archived: true };
  assert.equal(canMove(mob, "IN_PROGRESS", { tickets: [archivedDp] }).ok, false);
  assert.equal(canMove(mob, "DONE").ok, false);
  assert.equal(canMove({ ...mob, columnId: "BLOCKED" }, "DONE").ok, false);
  assert.equal(canMove({ ...mob, columnId: "IN_PROGRESS", completionNote: "Crew finished" }, "DONE").ok, true);
  assert.equal(canMove({ ...mob, completionNote: "Crew finished" }, "DONE", { tickets: [dp] }).ok, true);
});

test("SLA clock pauses business days and marks legacy stage 2 as estimated", () => {
  const monday = Date.parse("2026-12-14T02:00:00.000Z"); // Monday 10:00 Manila
  const fridayNoon = Date.parse("2026-12-18T04:00:00.000Z"); // Friday 12:00 Manila
  const nextMondayNoon = Date.parse("2026-12-21T04:00:00.000Z"); // Monday 12:00 Manila
  const fridayToMonday = businessElapsedMs(fridayNoon, nextMondayNoon);
  assert.equal(fridayToMonday, 24 * 60 * 60 * 1000);
  const weekend = businessElapsedMs(Date.parse("2026-12-18T16:00:00.000Z"), Date.parse("2026-12-20T16:00:00.000Z"));
  assert.equal(weekend, 0);

  const p1Start = monday;
  const due = slaStatus({
    columnId: "QUEUED",
    priority: "P1",
    acceptedAt: new Date(p1Start).toISOString()
  }, p1Start + 3 * 60 * 60 * 1000);
  assert.equal(due.state, "due");
  assert.match(due.label, /Due soon/);
  const breached = slaStatus({
    columnId: "QUEUED",
    priority: "P1",
    acceptedAt: new Date(p1Start).toISOString()
  }, p1Start + 4 * 60 * 60 * 1000);
  assert.equal(breached.state, "breached");

  const p2 = slaStatus({
    columnId: "QUEUED",
    priority: "P2",
    acceptedAt: new Date(p1Start).toISOString(),
    slaPausedMs: 6 * 60 * 60 * 1000
  }, p1Start + 20 * 60 * 60 * 1000);
  assert.equal(p2.state, "ok");

  const p3Due = slaStatus({
    columnId: "QUEUED",
    priority: "P3",
    acceptedAt: new Date(monday).toISOString()
  }, monday + (2.25 * 24 * 60 * 60 * 1000));
  assert.equal(p3Due.state, "due");
  assert.match(p3Due.label, /2 business days\+/);
  const p3Late = slaStatus({
    columnId: "QUEUED",
    priority: "P3",
    acceptedAt: new Date(monday).toISOString()
  }, monday + (3 * 24 * 60 * 60 * 1000));
  assert.equal(p3Late.state, "breached");

  const paused = slaStatus({
    columnId: "BLOCKED",
    priority: "P1",
    acceptedAt: new Date(monday).toISOString(),
    blockedAt: new Date(monday + 2 * 60 * 60 * 1000).toISOString()
  }, monday + 5 * 3600000);
  assert.equal(paused.state, "paused");
  assert.match(paused.label, /SLA paused · 50%/);
  assert.equal(slaStatus({ columnId: "IN_PROGRESS", priority: "P1", acceptedAt: new Date(monday).toISOString(), dispatchedAt: new Date(monday).toISOString() }, monday + 5 * 3600000), null);
  const estimated = slaStatus({
    columnId: "QUEUED",
    priority: "P2",
    updatedAt: new Date(p1Start).toISOString()
  }, p1Start + 20 * 60 * 60 * 1000);
  assert.equal(estimated.estimated, true);
  assert.match(estimated.label, /est\./);
});

test("projects: Actual GPM % calculation and low-margin detection", () => {
  assert.equal(computeActualGpmPct({
    contractValueVatEx: 1000000,
    approvedVOs: 50000,
    actualMaterials: 400000,
    actualLabor: 120000,
    actualSubcon: 80000
  }), 42.86);
  assert.equal(computeActualGpmPct({
    contractValueVatEx: 1000000,
    approvedVOs: 0,
    actualMaterials: 600000,
    actualLabor: 150000,
    actualSubcon: 50000
  }), 20);
  assert.equal(computeActualGpmPct({ contractValueVatEx: 0, approvedVOs: 0 }), null);
});

test("projects: delayed, stale, and warranty expiring helpers", () => {
  assert.equal(isProjectDelayed({ status: "Mobilized / On-Going", originalEndDate: "2026-12-01", adjustedEndDate: "2026-12-15" }, "2026-12-19"), true);
  assert.equal(isProjectDelayed({ status: "Mobilized / On-Going", originalEndDate: "2026-12-30", adjustedEndDate: "" }, "2026-12-19"), false);
  assert.equal(isProjectDelayed({ status: "Closed", originalEndDate: "2026-10-01", adjustedEndDate: "2026-11-01" }, "2026-12-19"), false);

  const now = Date.parse("2026-12-19T00:00:00Z");
  assert.equal(isProjectStale({ status: "Mobilized / On-Going", updatedAt: "2026-12-10T00:00:00Z" }, now), true);
  assert.equal(isProjectStale({ status: "Mobilized / On-Going", updatedAt: "2026-12-15T00:00:00Z" }, now), false);

  assert.equal(isWarrantyExpiring({ warrantyExpiryDate: "2027-01-15" }, "2026-12-19"), true);
  assert.equal(isWarrantyExpiring({ warrantyExpiryDate: "2027-06-15" }, "2026-12-19"), false);
});

test("projects: Completed — Paid / Under Warranty is a first-class status with closeout proof", () => {
  assert.equal(PROJECT_STATUSES.includes("Completed — Paid / Under Warranty"), true);
  assert.equal(PROJECT_STATUSES.includes("Completed — Retention Watch"), true);
  assert.equal(requiresCloseoutProof("Completed — Paid / Under Warranty"), true);
  assert.equal(requiresCloseoutProof("Completed — Retention Watch"), true);
  assert.equal(requiresCloseoutProof("Closed"), true);
  assert.equal(requiresCloseoutProof("For Closeout / Submittals"), false);

  assert.ok(validateProjectGates({
    status: "Completed — Paid / Under Warranty",
    percentComplete: 100,
    proofStatus: "Submitted",
    proofType: "DR",
    proofDate: ""
  }).length >= 2);
  assert.equal(validateProjectGates({
    status: "Completed — Paid / Under Warranty",
    percentComplete: 100,
    proofStatus: "Signed",
    proofType: "DR",
    proofDate: "2026-12-19"
  }).length, 0);
  assert.ok(validateProjectGates({
    status: "Completed — Paid / Under Warranty",
    percentComplete: 100,
    proofStatus: "Signed",
    proofType: "Email",
    proofDate: "2026-12-19"
  }).some((msg) => /Proof Type/.test(msg)));
});

test("projects: active, delayed, stale, and warranty helpers treat completed warranty jobs correctly", () => {
  const activeStatuses = [
    "Awarded / Pre-Mobilization",
    "Procurement / Fabrication",
    "Mobilized / On-Going",
    "Testing & Commissioning",
    "For Closeout / Submittals",
    "On Hold / Blocked"
  ];
  for (const status of activeStatuses) {
    assert.equal(isProjectActive({ status }), true, status);
  }
  for (const status of [
    "Completed — Retention Watch",
    "Completed — Paid / Under Warranty",
    "Closed",
    "Canceled"
  ]) {
    assert.equal(isProjectActive({ status }), false, status);
  }
  assert.equal(isProjectActive(null), false);

  const overdue = { originalEndDate: "2026-10-01", adjustedEndDate: "2026-11-01" };
  assert.equal(isProjectDelayed({ ...overdue, status: "Completed — Retention Watch" }, "2026-12-19"), false);
  assert.equal(isProjectDelayed({ ...overdue, status: "Completed — Paid / Under Warranty" }, "2026-12-19"), false);
  assert.equal(isProjectDelayed({ ...overdue, status: "Canceled" }, "2026-12-19"), false);
  assert.equal(isProjectDelayed({ ...overdue, status: "On Hold / Blocked" }, "2026-12-19"), true);

  const now = Date.parse("2026-12-19T00:00:00Z");
  const staleStamp = { updatedAt: "2026-12-01T00:00:00Z" };
  assert.equal(isProjectStale({ ...staleStamp, status: "Completed — Retention Watch" }, now), false);
  assert.equal(isProjectStale({ ...staleStamp, status: "Completed — Paid / Under Warranty" }, now), false);
  assert.equal(isProjectStale({ ...staleStamp, status: "Closed" }, now), false);
  assert.equal(isProjectStale({ ...staleStamp, status: "For Closeout / Submittals" }, now), true);

  assert.equal(isWarrantyExpiring({
    status: "Completed — Retention Watch",
    warrantyExpiryDate: "2027-01-15"
  }, "2026-12-19"), true);
  assert.equal(isWarrantyExpiring({
    status: "Completed — Paid / Under Warranty",
    warrantyExpiryDate: "2027-01-10"
  }, "2026-12-19"), true);
  assert.equal(isWarrantyExpiring({
    status: "Completed — Paid / Under Warranty",
    warrantyExpiryDate: "2027-06-15"
  }, "2026-12-19"), false);
  assert.equal(isWarrantyExpiring({
    status: "Closed",
    warrantyExpiryDate: "2027-01-15"
  }, "2026-12-19"), true);
});

test("projects: role permissions matrix and gate validation", () => {
  const proj = { picEmail: "pic1@example.test" };
  const picOwn = canEditProjectFields("pic", proj, "pic1@example.test");
  assert.equal(picOwn.canEditProgress, true);
  assert.equal(picOwn.canEditMaster, false);
  assert.equal(picOwn.canEditPic, false);
  assert.equal(picOwn.canViewCosting, false);

  const picOther = canEditProjectFields("pic", proj, "pic2@example.test");
  assert.equal(picOther.canEditProgress, false);

  const engMgr = canEditProjectFields("eng_manager", proj, "engmgr@example.test");
  assert.equal(engMgr.canEditProgress, true);
  assert.equal(engMgr.canEditPic, true);
  assert.equal(engMgr.canEditMaster, false);
  assert.equal(engMgr.canViewCosting, false);

  const fin = canEditProjectFields("finance", proj, "finance@example.test");
  assert.equal(fin.canEditProgress, false);
  assert.equal(fin.canViewCosting, true);
  assert.equal(fin.canEditCosting, true);
  assert.equal(fin.canDeleteCosting, false);

  const coord = canEditProjectFields("coordinator", proj, "coord@example.test");
  assert.equal(coord.canCreate, true);
  assert.equal(coord.canEditMaster, true);
  assert.equal(coord.canViewCosting, false);

  assert.ok(validateProjectGates({ status: "On Hold / Blocked", percentComplete: 30, blockerReason: "", blockerOwner: "" }).length >= 2);
  assert.equal(validateProjectGates({ status: "On Hold / Blocked", percentComplete: 30, blockerReason: "Permit", blockerOwner: "Client" }).length, 0);

  assert.ok(validateProjectGates({ status: "Closed", percentComplete: 100, proofStatus: "Submitted", proofType: "COCA", proofDate: "" }).length >= 2);
  assert.equal(validateProjectGates({ status: "Completed — Retention Watch", percentComplete: 100, proofStatus: "Signed", proofType: "COCA", proofDate: "2026-12-19" }).length, 0);
  assert.equal(validateProjectGates({ status: "Completed — Paid / Under Warranty", percentComplete: 100, proofStatus: "Signed", proofType: "DR", proofDate: "2026-12-19" }).length, 0);
  assert.ok(validateProjectGates({ status: "Completed — Paid / Under Warranty", percentComplete: 100, proofStatus: "Pending", proofType: "", proofDate: "" }).length >= 2);
});
