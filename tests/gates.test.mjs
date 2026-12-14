import test from "node:test";
import assert from "node:assert/strict";
import { configStatus, firebaseConfig } from "../firebase-config.js";
import {
  checklistFor, mergeChecklist, intakeMissing, canMove, validateDraft,
  migrationPatch, displayTicket, isEscalated, formatBlocked, maxBizNumber,
  ESCALATE_AFTER_MS, historySummary, mergePatch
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
  const draft = ticket({ columnId: "INTAKE", checklist: checklistFor("SALES"), sourceEmail: "" });
  assert.equal(validateDraft(null, draft).ok, true);
  assert.equal(validateDraft(null, { ...draft, columnId: "QUEUED" }).ok, false);
  assert.equal(validateDraft(null, { ...draft, title: "  " }).ok, false);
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
