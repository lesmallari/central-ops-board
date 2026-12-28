import { readFileSync } from "node:fs";
import test from "node:test";
import assert from "node:assert/strict";
import { initializeTestEnvironment, assertFails, assertSucceeds } from "@firebase/rules-unit-testing";
import { collection, doc, getDoc, getDocs, setDoc, updateDoc, deleteDoc } from "firebase/firestore";

const PROJECT_ID = "demo-mcps-bizops";
const hostport = (process.env.FIRESTORE_EMULATOR_HOST || "127.0.0.1:8080").split(":");

const TICKETS = "artifacts/mcps-bizops-hub/public/data/tickets";
const ALLOW = "artifacts/mcps-bizops-hub/public/data/allowlist";
const BOOT = "artifacts/mcps-bizops-hub/public/data/meta/bootstrap";
const POS = "artifacts/mcps-bizops-hub/public/data/pos";

let testEnv;

function dbFor(uid, email) {
  return testEnv.authenticatedContext(uid, { email }).firestore();
}

function ticket(overrides = {}) {
  const row = {
    id: "BIZ-3001",
    title: "Rules ticket",
    client: "Site",
    sourceDept: "SALES",
    targetDept: "TECH",
    coordinator: "SC1",
    priority: "P2",
    columnId: "INTAKE",
    sourceEmail: "",
    description: "",
    checklist: [],
    isBlocked: false,
    intakeSatisfied: false,
    createdByEmail: "les.mallari@gmail.com",
    createdByName: "Managing Director",
    updatedByEmail: "les.mallari@gmail.com",
    updatedByName: "Managing Director",
    createdAt: "2026-12-14T00:00:00.000Z",
    updatedAt: "2026-12-14T00:00:00.000Z",
    history: [{ at: "2026-12-14T00:00:00.000Z", byEmail: "les.mallari@gmail.com", byName: "Managing Director", summary: "Created the ticket" }],
    ticketType: "SUPPLY",
    poNumber: "PO-TEST-1",
    proofType: "COCA",
    amount: 1000,
    ...overrides
  };
  if (["STEP0", "COSTING_BOQ", "MOBILIZATION", "MATERIAL_REQUISITION", "WARRANTY_BACKJOB", "VARIATION_ORDER", "BUDGET_REQUEST", "PERMITS_ACCREDITATION"].includes(row.ticketType) && !Object.hasOwn(overrides, "proofType")) {
    delete row.proofType;
  }
  if (["STEP0", "COSTING_BOQ", "MOBILIZATION", "MATERIAL_REQUISITION", "WARRANTY_BACKJOB", "PERMITS_ACCREDITATION"].includes(row.ticketType) && !Object.hasOwn(overrides, "amount")) {
    delete row.amount;
  }
  if (["STEP0", "COSTING_BOQ"].includes(row.ticketType) && !Object.hasOwn(overrides, "quoteNo")) {
    row.quoteNo = "Q-1";
  }
  for (const key of Object.keys(row)) {
    if (row[key] === undefined) delete row[key];
  }
  return row;
}

function touch(email = "les.mallari@gmail.com", name = "Managing Director", at = "2026-12-14T08:00:00.000Z") {
  return { updatedByEmail: email, updatedByName: name, updatedAt: at };
}

function poRecord(poNumber, overrides = {}) {
  return {
    poNumber,
    client: "Tower",
    contractValue: 1000,
    updatedAt: "2026-12-14T00:00:00.000Z",
    updatedBy: "les.mallari@gmail.com",
    ...overrides
  };
}

async function claimAdmin(uid = "md-uid", email = "les.mallari@gmail.com") {
  const db = dbFor(uid, email);
  await assertSucceeds(setDoc(doc(db, BOOT), {
    email,
    adminUid: uid,
    displayName: "Managing Director",
    claimedAt: "2026-12-14T00:00:00.000Z"
  }));
  await assertSucceeds(setDoc(doc(db, `${ALLOW}/${email}`), {
    email,
    role: "admin",
    displayName: "Managing Director"
  }));
}

test.before(async () => {
  testEnv = await initializeTestEnvironment({
    projectId: PROJECT_ID,
    firestore: {
      rules: readFileSync(new URL("../firestore.rules", import.meta.url), "utf8"),
      host: hostport[0],
      port: Number(hostport[1])
    }
  });
});

test.after(async () => {
  if (testEnv) await testEnv.cleanup();
});

test.beforeEach(async () => {
  await testEnv.clearFirestore();
});

test("signed-out and unknown staff cannot read tickets", async () => {
  await assertFails(getDoc(doc(testEnv.unauthenticatedContext().firestore(), `${TICKETS}/BIZ-1`)));
  await assertFails(getDoc(doc(dbFor("stranger", "stranger@mcps.test"), `${TICKETS}/BIZ-1`)));
});

test("only the MD's own email can claim admin, and only once", async () => {
  const other = dbFor("other-uid", "other@mcps.test");
  await assertFails(setDoc(doc(other, BOOT), {
    email: "other@mcps.test",
    adminUid: "other-uid",
    displayName: "Not the MD"
  }));
  await assertFails(setDoc(doc(other, BOOT), {
    email: "les.mallari@gmail.com",
    adminUid: "other-uid",
    displayName: "Spoofed"
  }));
  await claimAdmin();
  await assertFails(setDoc(doc(dbFor("md-uid", "les.mallari@gmail.com"), BOOT), {
    email: "les.mallari@gmail.com",
    adminUid: "md-uid",
    displayName: "Managing Director"
  }));
  await assertFails(getDoc(doc(other, `${TICKETS}/BIZ-1`)));
});

test("admin can add coordinator and viewer; only admin deletes tickets", async () => {
  await claimAdmin();
  const admin = dbFor("md-uid", "les.mallari@gmail.com");
  await assertSucceeds(setDoc(doc(admin, `${ALLOW}/sc1@mcps.test`), {
    email: "sc1@mcps.test",
    role: "coordinator",
    displayName: "SC1"
  }));
  await assertSucceeds(setDoc(doc(admin, `${ALLOW}/view@mcps.test`), {
    email: "view@mcps.test",
    role: "viewer",
    displayName: "Viewer"
  }));
  await assertFails(setDoc(doc(admin, `${ALLOW}/SC1@mcps.test`), {
    email: "SC1@mcps.test",
    role: "coordinator",
    displayName: "Bad case"
  }));

  const id = "BIZ-3001";
  await assertSucceeds(setDoc(doc(admin, `${TICKETS}/${id}`), ticket()));
  const coordinator = dbFor("sc1-uid", "sc1@mcps.test");
  await assertSucceeds(updateDoc(doc(coordinator, `${TICKETS}/${id}`), {
    title: "Coordinator edit",
    updatedByEmail: "sc1@mcps.test",
    updatedByName: "SC1",
    updatedAt: "2026-12-14T01:00:00.000Z"
  }));
  await assertFails(deleteDoc(doc(coordinator, `${TICKETS}/${id}`)));
  const viewer = dbFor("view-uid", "view@mcps.test");
  await assertSucceeds(getDoc(doc(viewer, `${TICKETS}/${id}`)));
  await assertFails(updateDoc(doc(viewer, `${TICKETS}/${id}`), { title: "Nope" }));
  await assertSucceeds(deleteDoc(doc(admin, `${TICKETS}/${id}`)));
  const listed = await assertSucceeds(getDocs(collection(admin, TICKETS)));
  assert.equal(listed.size, 0);
  const staff = await assertSucceeds(getDocs(collection(admin, ALLOW)));
  assert.ok(staff.size >= 1);
  await assertSucceeds(getDocs(collection(viewer, TICKETS)));
  await assertFails(getDocs(collection(dbFor("nobody", "nobody@mcps.test"), TICKETS)));
});

test("a second admin on the allowlist can list the allowlist", async () => {
  await claimAdmin();
  const md = dbFor("md-uid", "les.mallari@gmail.com");
  await assertSucceeds(setDoc(doc(md, `${ALLOW}/deputy@mcps.test`), {
    email: "deputy@mcps.test",
    role: "admin",
    displayName: "Deputy"
  }));
  await assertSucceeds(setDoc(doc(md, `${ALLOW}/sc1@mcps.test`), {
    email: "sc1@mcps.test",
    role: "coordinator",
    displayName: "SC1"
  }));
  await assertSucceeds(setDoc(doc(md, `${ALLOW}/view@mcps.test`), {
    email: "view@mcps.test",
    role: "viewer",
    displayName: "Viewer"
  }));
  const deputy = dbFor("deputy-uid", "deputy@mcps.test");
  const listed = await assertSucceeds(getDocs(collection(deputy, ALLOW)));
  assert.ok(listed.docs.some((row) => row.id === "deputy@mcps.test"));
  await assertFails(getDocs(collection(dbFor("sc1-uid", "sc1@mcps.test"), ALLOW)));
  await assertFails(getDocs(collection(dbFor("view-uid", "view@mcps.test"), ALLOW)));
});

test("stage gates are enforced by the rules", async () => {
  await claimAdmin();
  const admin = dbFor("md-uid", "les.mallari@gmail.com");
  const id = "BIZ-3001";
  await assertSucceeds(setDoc(doc(admin, `${TICKETS}/${id}`), ticket()));

  await assertFails(updateDoc(doc(admin, `${TICKETS}/${id}`), {
    columnId: "QUEUED",
    updatedByEmail: "les.mallari@gmail.com",
    updatedByName: "Managing Director",
    updatedAt: "2026-12-14T02:00:00.000Z"
  }));

  await assertSucceeds(updateDoc(doc(admin, `${TICKETS}/${id}`), {
    columnId: "RETURNED",
    missingItems: ["Signed Agreement"],
    updatedByEmail: "les.mallari@gmail.com",
    updatedByName: "Managing Director",
    updatedAt: "2026-12-14T02:10:00.000Z"
  }));

  await assertSucceeds(updateDoc(doc(admin, `${TICKETS}/${id}`), {
    columnId: "INTAKE",
    updatedByEmail: "les.mallari@gmail.com",
    updatedByName: "Managing Director",
    updatedAt: "2026-12-14T02:20:00.000Z"
  }));

  await assertSucceeds(updateDoc(doc(admin, `${TICKETS}/${id}`), {
    columnId: "QUEUED",
    sourceEmail: "Gmail: thread",
    priority: "P2",
    coordinator: "SC3",
    intakeSatisfied: true,
    updatedByEmail: "les.mallari@gmail.com",
    updatedByName: "Managing Director",
    updatedAt: "2026-12-14T03:00:00.000Z"
  }));

  const emergencyId = "BIZ-3002";
  await assertSucceeds(setDoc(doc(admin, `${TICKETS}/${emergencyId}`), ticket({
    id: emergencyId,
    priority: "P1",
    emergencyApprover: "Managing Director",
    columnId: "IN_PROGRESS",
    coordinator: "TC",
    sourceEmail: ""
  })));

  await assertFails(updateDoc(doc(admin, `${TICKETS}/${id}`), {
    columnId: "BLOCKED",
    updatedByEmail: "les.mallari@gmail.com",
    updatedByName: "Managing Director",
    updatedAt: "2026-12-14T04:00:00.000Z"
  }));

  await assertSucceeds(updateDoc(doc(admin, `${TICKETS}/${id}`), {
    columnId: "BLOCKED",
    isBlocked: true,
    blockingParty: "Site admin",
    blockerReason: "Gate pass",
    unblockBy: "2026-12-20",
    blockedAt: "2026-12-12T00:00:00.000Z",
    updatedByEmail: "les.mallari@gmail.com",
    updatedByName: "Managing Director",
    updatedAt: "2026-12-14T04:10:00.000Z"
  }));

  await assertFails(updateDoc(doc(admin, `${TICKETS}/${id}`), {
    columnId: "DONE",
    isBlocked: false,
    updatedByEmail: "les.mallari@gmail.com",
    updatedByName: "Managing Director",
    updatedAt: "2026-12-14T05:00:00.000Z"
  }));

  await assertSucceeds(updateDoc(doc(admin, `${TICKETS}/${id}`), {
    columnId: "DONE",
    isBlocked: false,
    cocaReceived: true,
    cocaReceivedAt: "2026-12-14",
    rfbSubmitted: true,
    rfbSubmittedAt: "2026-12-14",
    updatedByEmail: "les.mallari@gmail.com",
    updatedByName: "Managing Director",
    updatedAt: "2026-12-14T05:10:00.000Z"
  }));
});

test("coordinator can leave intake for checklist-exempt types with items unticked", async () => {
  await claimAdmin();
  const admin = dbFor("md-uid", "les.mallari@gmail.com");
  await assertSucceeds(setDoc(doc(admin, `${ALLOW}/sc1@mcps.test`), {
    email: "sc1@mcps.test",
    role: "coordinator",
    displayName: "SC1"
  }));
  const coordinator = dbFor("sc1-uid", "sc1@mcps.test");
  const who = {
    createdByEmail: "sc1@mcps.test",
    createdByName: "SC1",
    updatedByEmail: "sc1@mcps.test",
    updatedByName: "SC1"
  };
  const untickedTech = [
    { label: "Spec Check Sheet", done: false },
    { label: "COCA Verification", done: false },
    { label: "Engineer Schedule", done: false },
    { label: "Field Material Req.", done: false },
    { label: "Change Order Flag (BOQ/spec variation)", done: false }
  ];
  const cases = [
    { id: "BIZ-MR-EX", ticketType: "MATERIAL_REQUISITION", sourceDept: "TECH", poNumber: "PO-MR-EX", poDocId: "PO-MR-EX" },
    { id: "BIZ-BR-EX", ticketType: "BUDGET_REQUEST", sourceDept: "ADMIN", poNumber: "", amount: 1500 },
    { id: "BIZ-WB-EX", ticketType: "WARRANTY_BACKJOB", sourceDept: "TECH", poNumber: "PO-WB-EX", poDocId: "PO-WB-EX" },
    { id: "BIZ-PA-EX", ticketType: "PERMITS_ACCREDITATION", sourceDept: "ADMIN", poNumber: "" }
  ];
  for (const row of cases) {
    await assertSucceeds(setDoc(doc(coordinator, `${TICKETS}/${row.id}`), ticket({
      ...row,
      ...who,
      coordinator: "TC",
      sourceEmail: "Gmail: thread",
      checklist: untickedTech,
      intakeSatisfied: false,
      columnId: "INTAKE"
    })));
    await assertSucceeds(updateDoc(doc(coordinator, `${TICKETS}/${row.id}`), {
      columnId: "QUEUED",
      intakeSatisfied: false,
      updatedByEmail: "sc1@mcps.test",
      updatedByName: "SC1",
      updatedAt: "2026-12-14T09:00:00.000Z"
    }));
  }
});

test("mobilization and sales tickets still cannot leave intake with the checklist incomplete", async () => {
  await claimAdmin();
  const admin = dbFor("md-uid", "les.mallari@gmail.com");
  await assertSucceeds(setDoc(doc(admin, `${ALLOW}/sc1@mcps.test`), {
    email: "sc1@mcps.test",
    role: "coordinator",
    displayName: "SC1"
  }));
  const coordinator = dbFor("sc1-uid", "sc1@mcps.test");
  const who = {
    createdByEmail: "sc1@mcps.test",
    createdByName: "SC1",
    updatedByEmail: "sc1@mcps.test",
    updatedByName: "SC1"
  };

  await assertSucceeds(setDoc(doc(coordinator, `${TICKETS}/BIZ-MOB-GATE`), ticket({
    id: "BIZ-MOB-GATE",
    ticketType: "MOBILIZATION",
    poNumber: "PO-MOB-GATE",
    poDocId: "PO-MOB-GATE",
    sourceDept: "TECH",
    coordinator: "TC",
    sourceEmail: "Gmail: thread",
    checklist: [
      { label: "Spec Check Sheet", done: false },
      { label: "COCA Verification", done: false }
    ],
    intakeSatisfied: false,
    columnId: "INTAKE",
    ...who
  })));
  await assertFails(updateDoc(doc(coordinator, `${TICKETS}/BIZ-MOB-GATE`), {
    columnId: "QUEUED",
    intakeSatisfied: false,
    updatedByEmail: "sc1@mcps.test",
    updatedByName: "SC1",
    updatedAt: "2026-12-14T09:10:00.000Z"
  }));

  await assertSucceeds(setDoc(doc(coordinator, `${TICKETS}/BIZ-SALES-GATE`), ticket({
    id: "BIZ-SALES-GATE",
    ticketType: "SUPPLY",
    poNumber: "PO-SALES-GATE",
    poDocId: "PO-SALES-GATE",
    sourceDept: "SALES",
    coordinator: "SC1",
    sourceEmail: "Gmail: thread",
    checklist: [{ label: "Signed Agreement", done: false }],
    intakeSatisfied: false,
    columnId: "INTAKE",
    ...who
  })));
  await assertFails(updateDoc(doc(coordinator, `${TICKETS}/BIZ-SALES-GATE`), {
    columnId: "QUEUED",
    intakeSatisfied: false,
    updatedByEmail: "sc1@mcps.test",
    updatedByName: "SC1",
    updatedAt: "2026-12-14T09:20:00.000Z"
  }));
});

test("old backlog and completed tickets migrate without being deleted", async () => {
  await claimAdmin();
  await testEnv.withSecurityRulesDisabled(async (context) => {
    const db = context.firestore();
    await setDoc(doc(db, `${TICKETS}/BIZ-101`), {
      id: "BIZ-101",
      title: "Old backlog",
      columnId: "BACKLOG",
      coordinator: "SC1",
      priority: "P2",
      sourceDept: "SALES",
      targetDept: "TECH",
      createdAt: "2024-01-01T00:00:00.000Z"
    });
    await setDoc(doc(db, `${TICKETS}/BIZ-9`), {
      id: "BIZ-9",
      title: "Old completed",
      columnId: "DONE",
      coordinator: "SC2",
      priority: "P3",
      sourceDept: "TECH",
      targetDept: "FINANCE",
      createdAt: "2024-02-01T00:00:00.000Z"
    });
  });

  const admin = dbFor("md-uid", "les.mallari@gmail.com");
  await assertSucceeds(updateDoc(doc(admin, `${TICKETS}/BIZ-101`), {
    columnId: "INTAKE",
    migratedFrom: "BACKLOG",
    rev1Migrated: true,
    updatedByEmail: "les.mallari@gmail.com",
    updatedByName: "Managing Director",
    updatedAt: "2026-12-14T06:00:00.000Z",
    history: [{ at: "2026-12-14T06:00:00.000Z", byEmail: "les.mallari@gmail.com", byName: "Managing Director", summary: "Rev. 1 migration" }]
  }));
  await assertSucceeds(updateDoc(doc(admin, `${TICKETS}/BIZ-9`), {
    legacyCompleted: true,
    rev1Migrated: true,
    updatedByEmail: "les.mallari@gmail.com",
    updatedByName: "Managing Director",
    updatedAt: "2026-12-14T06:05:00.000Z",
    history: [{ at: "2026-12-14T06:05:00.000Z", byEmail: "les.mallari@gmail.com", byName: "Managing Director", summary: "Marked legacy" }]
  }));

  const backlog = await assertSucceeds(getDoc(doc(admin, `${TICKETS}/BIZ-101`)));
  assert.equal(backlog.data().title, "Old backlog");
  assert.equal(backlog.data().columnId, "INTAKE");
  const done = await assertSucceeds(getDoc(doc(admin, `${TICKETS}/BIZ-9`)));
  assert.equal(done.data().title, "Old completed");
  assert.equal(done.data().columnId, "DONE");
  assert.equal(done.data().legacyCompleted, true);
});

test("create requires ticketType and poNumber, except Step 0 and P1 emergency", async () => {
  await claimAdmin();
  const admin = dbFor("md-uid", "les.mallari@gmail.com");
  const bare = ticket({ id: "BIZ-BARE" });
  delete bare.ticketType;
  delete bare.proofType;
  await assertFails(setDoc(doc(admin, `${TICKETS}/BIZ-BARE`), bare));

  const noPo = ticket({ id: "BIZ-NOPO" });
  delete noPo.poNumber;
  await assertFails(setDoc(doc(admin, `${TICKETS}/BIZ-NOPO`), noPo));

  await assertSucceeds(setDoc(doc(admin, `${TICKETS}/BIZ-S0`), ticket({
    id: "BIZ-S0",
    ticketType: "STEP0",
    poNumber: "",
    columnId: "INTAKE"
  })));
  const p1 = ticket({
    id: "BIZ-P1E",
    ticketType: "P1_EMERGENCY",
    priority: "P1",
    proofType: "COCA",
    columnId: "INTAKE"
  });
  delete p1.poNumber;
  await assertSucceeds(setDoc(doc(admin, `${TICKETS}/BIZ-P1E`), p1));
  await assertSucceeds(setDoc(doc(admin, `${TICKETS}/BIZ-P1P`), ticket({
    id: "BIZ-P1P",
    ticketType: "P1_EMERGENCY",
    poNumber: "P1-PENDING",
    priority: "P1",
    proofType: "COCA"
  })));
});

test("progress billing requires an amount, and retention is only allowed on that type", async () => {
  await claimAdmin();
  const admin = dbFor("md-uid", "les.mallari@gmail.com");
  const progressBare = ticket({
    id: "BIZ-PB0",
    ticketType: "PROGRESS_BILLING",
    poNumber: "PO-1",
    proofType: "COCA"
  });
  delete progressBare.amount;
  await assertFails(setDoc(doc(admin, `${TICKETS}/BIZ-PB0`), progressBare));
  await assertSucceeds(setDoc(doc(admin, `${TICKETS}/BIZ-PB1`), ticket({
    id: "BIZ-PB1",
    ticketType: "PROGRESS_BILLING",
    poNumber: "PO-1",
    proofType: "COCA",
    amount: 180000,
    retention: true
  })));
  await assertFails(setDoc(doc(admin, `${TICKETS}/BIZ-AMT`), ticket({ id: "BIZ-AMT", ticketType: "MOBILIZATION", poNumber: "PO-1", amount: 10 })));
  await assertFails(setDoc(doc(admin, `${TICKETS}/BIZ-MR-AMT`), ticket({ id: "BIZ-MR-AMT", ticketType: "MATERIAL_REQUISITION", poNumber: "PO-1", amount: 10 })));
  const supplyBare = ticket({ id: "BIZ-NOAMT" });
  delete supplyBare.amount;
  await assertFails(setDoc(doc(admin, `${TICKETS}/BIZ-NOAMT`), supplyBare));
  await assertFails(setDoc(doc(admin, `${TICKETS}/BIZ-RET`), ticket({ id: "BIZ-RET", retention: false })));
  await assertFails(setDoc(doc(admin, `${TICKETS}/BIZ-BADPROOF`), ticket({ id: "BIZ-BADPROOF", proofType: "INVOICE" })));
  await assertSucceeds(setDoc(doc(admin, `${TICKETS}/BIZ-DR`), ticket({
    id: "BIZ-DR",
    proofType: "SIGNED_DR"
  })));
});

test("mobilization closes with a note, and billable types cannot reach stage 5 without proof and RFB", async () => {
  await claimAdmin();
  const admin = dbFor("md-uid", "les.mallari@gmail.com");
  await assertSucceeds(setDoc(doc(admin, `${TICKETS}/BIZ-MOB`), ticket({
    id: "BIZ-MOB",
    ticketType: "MOBILIZATION",
    poNumber: "PO-MOB",
    columnId: "QUEUED",
    sourceEmail: "Gmail: thread",
    intakeSatisfied: true
  })));
  await assertFails(updateDoc(doc(admin, `${TICKETS}/BIZ-MOB`), {
    columnId: "DONE",
    ...touch()
  }));
  await assertFails(updateDoc(doc(admin, `${TICKETS}/BIZ-MOB`), {
    columnId: "DONE",
    completionNote: "Installed and handed over",
    ...touch("les.mallari@gmail.com", "Managing Director", "2026-12-14T08:10:00.000Z")
  }));
  await assertSucceeds(updateDoc(doc(admin, `${TICKETS}/BIZ-MOB`), {
    columnId: "DONE",
    completionNote: "Installed and handed over",
    dpWaived: true,
    dpWaiverReason: "Managing Director approved",
    dpWaivedBy: "les.mallari@gmail.com",
    dpWaivedAt: "2026-12-14T08:10:00.000Z",
    ...touch("les.mallari@gmail.com", "Managing Director", "2026-12-14T08:10:00.000Z")
  }));

  await assertSucceeds(setDoc(doc(admin, `${TICKETS}/BIZ-SUP`), ticket({
    id: "BIZ-SUP",
    columnId: "IN_PROGRESS",
    sourceEmail: "Gmail: thread",
    intakeSatisfied: true
  })));
  await assertFails(updateDoc(doc(admin, `${TICKETS}/BIZ-SUP`), {
    columnId: "DONE",
    completionNote: "Delivered",
    ...touch("les.mallari@gmail.com", "Managing Director", "2026-12-14T08:20:00.000Z")
  }));
  await assertSucceeds(updateDoc(doc(admin, `${TICKETS}/BIZ-SUP`), {
    columnId: "DONE",
    cocaReceived: true,
    cocaReceivedAt: "2026-12-14",
    rfbSubmitted: true,
    rfbSubmittedAt: "2026-12-14",
    ...touch("les.mallari@gmail.com", "Managing Director", "2026-12-14T08:30:00.000Z")
  }));
});

test("material requisition requires an SO, forbids amount and proof, and closes with a note", async () => {
  await claimAdmin();
  const admin = dbFor("md-uid", "les.mallari@gmail.com");
  const noPo = ticket({
    id: "BIZ-MR-NOPO",
    ticketType: "MATERIAL_REQUISITION",
    columnId: "INTAKE"
  });
  delete noPo.poNumber;
  await assertFails(setDoc(doc(admin, `${TICKETS}/BIZ-MR-NOPO`), noPo));
  await assertFails(setDoc(doc(admin, `${TICKETS}/BIZ-MR-PROOF`), ticket({
    id: "BIZ-MR-PROOF",
    ticketType: "MATERIAL_REQUISITION",
    poNumber: "PO-MR",
    proofType: "COCA"
  })));
  await assertSucceeds(setDoc(doc(admin, `${TICKETS}/BIZ-MR`), ticket({
    id: "BIZ-MR",
    ticketType: "MATERIAL_REQUISITION",
    poNumber: "PO-MR",
    poDocId: "PO-MR",
    columnId: "QUEUED",
    sourceEmail: "Gmail: thread",
    intakeSatisfied: true
  })));
  await assertSucceeds(updateDoc(doc(admin, `${TICKETS}/BIZ-MR`), {
    columnId: "IN_PROGRESS",
    ...touch()
  }));
  await assertFails(updateDoc(doc(admin, `${TICKETS}/BIZ-MR`), {
    columnId: "DONE",
    ...touch("les.mallari@gmail.com", "Managing Director", "2026-12-14T08:10:00.000Z")
  }));
  await assertFails(updateDoc(doc(admin, `${TICKETS}/BIZ-MR`), {
    columnId: "DONE",
    completionNote: "",
    ...touch("les.mallari@gmail.com", "Managing Director", "2026-12-14T08:11:00.000Z")
  }));
  await assertSucceeds(updateDoc(doc(admin, `${TICKETS}/BIZ-MR`), {
    columnId: "DONE",
    completionNote: "Supplier PO issued",
    ...touch("les.mallari@gmail.com", "Managing Director", "2026-12-14T08:12:00.000Z")
  }));
  await assertFails(updateDoc(doc(admin, `${TICKETS}/BIZ-MR`), {
    ticketType: "SUPPLY",
    amount: 1000,
    proofType: "COCA",
    ...touch("les.mallari@gmail.com", "Managing Director", "2026-12-14T08:13:00.000Z")
  }));
  await assertFails(updateDoc(doc(admin, `${TICKETS}/BIZ-MR`), {
    amount: 2500,
    ...touch("les.mallari@gmail.com", "Managing Director", "2026-12-14T08:14:00.000Z")
  }));
  await assertFails(updateDoc(doc(admin, `${TICKETS}/BIZ-MR`), {
    proofType: "COCA",
    ...touch("les.mallari@gmail.com", "Managing Director", "2026-12-14T08:15:00.000Z")
  }));
});

test("budget request allows a blank SO, requires an amount, and closes with a note", async () => {
  await claimAdmin();
  const admin = dbFor("md-uid", "les.mallari@gmail.com");
  const bare = ticket({
    id: "BIZ-BR-NOAMT",
    ticketType: "BUDGET_REQUEST",
    poNumber: "",
    columnId: "INTAKE"
  });
  delete bare.amount;
  await assertFails(setDoc(doc(admin, `${TICKETS}/BIZ-BR-NOAMT`), bare));
  await assertFails(setDoc(doc(admin, `${TICKETS}/BIZ-BR-PROOF`), ticket({
    id: "BIZ-BR-PROOF",
    ticketType: "BUDGET_REQUEST",
    poNumber: "",
    amount: 15000,
    proofType: "COCA"
  })));
  await assertFails(setDoc(doc(admin, `${TICKETS}/BIZ-BR-REF`), ticket({
    id: "BIZ-BR-REF",
    ticketType: "BUDGET_REQUEST",
    poNumber: "",
    amount: 15000,
    clientApprovalRef: "not used here"
  })));
  await assertSucceeds(setDoc(doc(admin, `${TICKETS}/BIZ-BR`), ticket({
    id: "BIZ-BR",
    ticketType: "BUDGET_REQUEST",
    poNumber: "",
    amount: 15000,
    columnId: "QUEUED",
    sourceEmail: "Gmail: thread",
    intakeSatisfied: true
  })));
  await assertSucceeds(setDoc(doc(admin, `${TICKETS}/BIZ-BR-SO`), ticket({
    id: "BIZ-BR-SO",
    ticketType: "BUDGET_REQUEST",
    poNumber: "PO-BR",
    poDocId: "PO-BR",
    amount: 120000,
    columnId: "INTAKE"
  })));
  await assertFails(updateDoc(doc(admin, `${TICKETS}/BIZ-BR`), {
    columnId: "DONE",
    ...touch()
  }));
  await assertFails(updateDoc(doc(admin, `${TICKETS}/BIZ-BR`), {
    columnId: "DONE",
    completionNote: "",
    ...touch("les.mallari@gmail.com", "Managing Director", "2026-12-14T08:11:00.000Z")
  }));
  await assertSucceeds(updateDoc(doc(admin, `${TICKETS}/BIZ-BR`), {
    columnId: "DONE",
    completionNote: "Cash released",
    ...touch("les.mallari@gmail.com", "Managing Director", "2026-12-14T08:12:00.000Z")
  }));
  await assertFails(updateDoc(doc(admin, `${TICKETS}/BIZ-BR`), {
    ticketType: "SUPPLY",
    poNumber: "PO-BR",
    proofType: "COCA",
    amount: 15000,
    ...touch("les.mallari@gmail.com", "Managing Director", "2026-12-14T08:13:00.000Z")
  }));
  await assertFails(updateDoc(doc(admin, `${TICKETS}/BIZ-BR`), {
    proofType: "COCA",
    ...touch("les.mallari@gmail.com", "Managing Director", "2026-12-14T08:14:00.000Z")
  }));
});

test("warranty backjob requires an SO, forbids amount and proof, and closes with a note", async () => {
  await claimAdmin();
  const admin = dbFor("md-uid", "les.mallari@gmail.com");
  const noPo = ticket({
    id: "BIZ-WB-NOPO",
    ticketType: "WARRANTY_BACKJOB",
    columnId: "INTAKE"
  });
  delete noPo.poNumber;
  await assertFails(setDoc(doc(admin, `${TICKETS}/BIZ-WB-NOPO`), noPo));
  await assertFails(setDoc(doc(admin, `${TICKETS}/BIZ-WB-AMT`), ticket({
    id: "BIZ-WB-AMT",
    ticketType: "WARRANTY_BACKJOB",
    poNumber: "PO-WB",
    amount: 10
  })));
  await assertFails(setDoc(doc(admin, `${TICKETS}/BIZ-WB-PROOF`), ticket({
    id: "BIZ-WB-PROOF",
    ticketType: "WARRANTY_BACKJOB",
    poNumber: "PO-WB",
    proofType: "COCA"
  })));
  await assertSucceeds(setDoc(doc(admin, `${TICKETS}/BIZ-WB`), ticket({
    id: "BIZ-WB",
    ticketType: "WARRANTY_BACKJOB",
    poNumber: "PO-WB",
    poDocId: "PO-WB",
    columnId: "QUEUED",
    sourceEmail: "Gmail: thread",
    intakeSatisfied: true
  })));
  await assertFails(updateDoc(doc(admin, `${TICKETS}/BIZ-WB`), {
    columnId: "DONE",
    ...touch()
  }));
  await assertSucceeds(updateDoc(doc(admin, `${TICKETS}/BIZ-WB`), {
    columnId: "DONE",
    completionNote: "Backjob closed",
    ...touch("les.mallari@gmail.com", "Managing Director", "2026-12-14T08:12:00.000Z")
  }));
  await assertFails(updateDoc(doc(admin, `${TICKETS}/BIZ-WB`), {
    ticketType: "SUPPLY",
    amount: 1000,
    proofType: "COCA",
    ...touch("les.mallari@gmail.com", "Managing Director", "2026-12-14T08:13:00.000Z")
  }));
});

test("permits and accreditation allow a blank SO, forbid amount and proof, and close with a note", async () => {
  await claimAdmin();
  const admin = dbFor("md-uid", "les.mallari@gmail.com");
  await assertFails(setDoc(doc(admin, `${TICKETS}/BIZ-PA-AMT`), ticket({
    id: "BIZ-PA-AMT",
    ticketType: "PERMITS_ACCREDITATION",
    poNumber: "",
    amount: 10
  })));
  await assertFails(setDoc(doc(admin, `${TICKETS}/BIZ-PA-PROOF`), ticket({
    id: "BIZ-PA-PROOF",
    ticketType: "PERMITS_ACCREDITATION",
    poNumber: "",
    proofType: "COCA"
  })));
  await assertSucceeds(setDoc(doc(admin, `${TICKETS}/BIZ-PA`), ticket({
    id: "BIZ-PA",
    ticketType: "PERMITS_ACCREDITATION",
    poNumber: "",
    columnId: "QUEUED",
    sourceEmail: "Gmail: thread",
    intakeSatisfied: true
  })));
  await assertSucceeds(setDoc(doc(admin, `${TICKETS}/BIZ-PA-SO`), ticket({
    id: "BIZ-PA-SO",
    ticketType: "PERMITS_ACCREDITATION",
    poNumber: "PO-PA",
    poDocId: "PO-PA",
    columnId: "INTAKE"
  })));
  await assertFails(updateDoc(doc(admin, `${TICKETS}/BIZ-PA`), {
    columnId: "DONE",
    ...touch()
  }));
  await assertSucceeds(updateDoc(doc(admin, `${TICKETS}/BIZ-PA`), {
    columnId: "DONE",
    completionNote: "Accreditation issued",
    ...touch("les.mallari@gmail.com", "Managing Director", "2026-12-14T08:12:00.000Z")
  }));
  await assertFails(updateDoc(doc(admin, `${TICKETS}/BIZ-PA`), {
    ticketType: "REPAIR",
    poNumber: "PO-PA",
    amount: 1000,
    proofType: "SIGNED_SERVICE_REPORT",
    ...touch("les.mallari@gmail.com", "Managing Director", "2026-12-14T08:13:00.000Z")
  }));
});

test("variation orders need a client reference unless priority is P1", async () => {
  await claimAdmin();
  const admin = dbFor("md-uid", "les.mallari@gmail.com");
  await assertFails(setDoc(doc(admin, `${TICKETS}/BIZ-VO`), ticket({
    id: "BIZ-VO",
    ticketType: "VARIATION_ORDER",
    poNumber: "PO-VO",
    amount: 120000,
    priority: "P2"
  })));
  await assertSucceeds(setDoc(doc(admin, `${TICKETS}/BIZ-VO`), ticket({
    id: "BIZ-VO",
    ticketType: "VARIATION_ORDER",
    poNumber: "PO-VO",
    amount: 120000,
    priority: "P2",
    clientApprovalRef: "Client email 12 Dec 2026"
  })));
  await assertSucceeds(setDoc(doc(admin, `${TICKETS}/BIZ-VOP1`), ticket({
    id: "BIZ-VOP1",
    ticketType: "VARIATION_ORDER",
    poNumber: "PO-VO",
    amount: 5000,
    priority: "P1"
  })));
});

test("a legacy ticket with no type can still be updated, and still cannot skip billing", async () => {
  await claimAdmin();
  await testEnv.withSecurityRulesDisabled(async (context) => {
    await setDoc(doc(context.firestore(), `${TICKETS}/BIZ-OLD`), {
      id: "BIZ-OLD",
      title: "Legacy",
      columnId: "IN_PROGRESS",
      coordinator: "SC1",
      priority: "P2",
      sourceDept: "SALES",
      targetDept: "TECH"
    });
  });
  const admin = dbFor("md-uid", "les.mallari@gmail.com");
  await assertSucceeds(updateDoc(doc(admin, `${TICKETS}/BIZ-OLD`), {
    title: "Legacy renamed",
    ...touch()
  }));
  await assertFails(updateDoc(doc(admin, `${TICKETS}/BIZ-OLD`), {
    columnId: "DONE",
    completionNote: "Not a billing document",
    ...touch("les.mallari@gmail.com", "Managing Director", "2026-12-14T08:40:00.000Z")
  }));
  const saved = await assertSucceeds(getDoc(doc(admin, `${TICKETS}/BIZ-OLD`)));
  assert.equal(saved.data().title, "Legacy renamed");
  assert.equal(saved.data().columnId, "IN_PROGRESS");
  assert.equal(saved.data().ticketType, undefined);
});

test("coordinators can set a PO contract value and viewers can only read it", async () => {
  await claimAdmin();
  const admin = dbFor("md-uid", "les.mallari@gmail.com");
  await assertSucceeds(setDoc(doc(admin, `${ALLOW}/sc1@mcps.test`), {
    email: "sc1@mcps.test",
    role: "coordinator",
    displayName: "SC1"
  }));
  await assertSucceeds(setDoc(doc(admin, `${ALLOW}/view@mcps.test`), {
    email: "view@mcps.test",
    role: "viewer",
    displayName: "Viewer"
  }));
  const coordinator = dbFor("sc1-uid", "sc1@mcps.test");
  const viewer = dbFor("view-uid", "view@mcps.test");
  await assertSucceeds(setDoc(doc(coordinator, `${POS}/PO-2026-0142`), poRecord("PO-2026-0142", {
    contractValue: 2000000,
    updatedBy: "sc1@mcps.test"
  })));
  await assertSucceeds(setDoc(doc(coordinator, `${POS}/PO~2026~1`), poRecord("PO/2026/1", {
    updatedBy: "sc1@mcps.test"
  })));
  await assertFails(setDoc(doc(coordinator, `${POS}/OTHER`), poRecord("PO-2026-0142", {
    updatedBy: "sc1@mcps.test"
  })));
  await assertFails(setDoc(doc(coordinator, `${POS}/PO-NEG`), poRecord("PO-NEG", {
    contractValue: -1,
    updatedBy: "sc1@mcps.test"
  })));
  await assertFails(setDoc(doc(coordinator, `${POS}/PO-SPOOF`), poRecord("PO-SPOOF", {
    updatedBy: "les.mallari@gmail.com"
  })));
  const read = await assertSucceeds(getDoc(doc(viewer, `${POS}/PO-2026-0142`)));
  assert.equal(read.data().contractValue, 2000000);
  await assertSucceeds(getDocs(collection(viewer, POS)));
  await assertFails(setDoc(doc(viewer, `${POS}/PO-2026-0142`), poRecord("PO-2026-0142", {
    updatedBy: "view@mcps.test"
  })));
  await assertFails(updateDoc(doc(viewer, `${POS}/PO-2026-0142`), { contractValue: 1 }));
  await assertFails(getDoc(doc(dbFor("stranger", "stranger@mcps.test"), `${POS}/PO-2026-0142`)));
  await assertSucceeds(updateDoc(doc(coordinator, `${POS}/PO-2026-0142`), {
    client: "Vertis North Tower",
    contractValue: 2100000,
    updatedAt: "2026-12-14T09:00:00.000Z",
    updatedBy: "sc1@mcps.test"
  }));
});

test("a coordinator cannot spoof the updated-by email", async () => {
  await claimAdmin();
  const admin = dbFor("md-uid", "les.mallari@gmail.com");
  await assertSucceeds(setDoc(doc(admin, `${ALLOW}/sc2@mcps.test`), {
    email: "sc2@mcps.test",
    role: "coordinator",
    displayName: "SC2"
  }));
  await assertSucceeds(setDoc(doc(admin, `${TICKETS}/BIZ-7`), ticket({ id: "BIZ-7" })));
  const coordinator = dbFor("sc2-uid", "sc2@mcps.test");
  await assertFails(updateDoc(doc(coordinator, `${TICKETS}/BIZ-7`), {
    title: "Spoofed",
    updatedByEmail: "les.mallari@gmail.com",
    updatedByName: "Managing Director",
    updatedAt: "2026-12-14T07:00:00.000Z"
  }));
});

test("downpayment lock, waiver, archive, and costing quote are enforced", async () => {
  await claimAdmin();
  const admin = dbFor("md-uid", "les.mallari@gmail.com");
  await assertSucceeds(setDoc(doc(admin, `${ALLOW}/sc1@mcps.test`), {
    email: "sc1@mcps.test",
    role: "coordinator",
    displayName: "SC1"
  }));
  const coordinator = dbFor("sc1-uid", "sc1@mcps.test");
  const moving = {
    columnId: "IN_PROGRESS",
    sourceEmail: "Gmail: thread",
    intakeSatisfied: true,
    priority: "P2",
    coordinator: "SC1"
  };
  await assertFails(setDoc(doc(coordinator, `${TICKETS}/BIZ-MOB2`), ticket({
    id: "BIZ-MOB2",
    ticketType: "MOBILIZATION",
    poNumber: "PO-LOCK",
    poDocId: "PO-LOCK",
    createdByEmail: "sc1@mcps.test",
    updatedByEmail: "sc1@mcps.test",
    ...moving,
    dpWaived: true,
    dpWaiverReason: "Coordinator tried",
    dpWaivedBy: "sc1@mcps.test",
    dpWaivedAt: "2026-12-14T00:00:00.000Z"
  })));
  await assertFails(setDoc(doc(admin, `${TICKETS}/BIZ-HOLD`), ticket({
    id: "BIZ-HOLD",
    ticketType: "MOBILIZATION",
    poNumber: "PO-HOLD",
    columnId: "IN_PROGRESS",
    sourceEmail: "Gmail: thread",
    intakeSatisfied: true,
    checklist: [{ label: "Credit Hold Flag (overdue clients)", done: true }],
    dpWaived: true,
    dpWaiverReason: "Should fail",
    dpWaivedBy: "les.mallari@gmail.com",
    dpWaivedAt: "2026-12-14T00:00:00.000Z"
  })));
  await assertSucceeds(setDoc(doc(admin, `${TICKETS}/BIZ-WAV`), ticket({
    id: "BIZ-WAV",
    ticketType: "MOBILIZATION",
    poNumber: "PO-WAV",
    ...moving,
    dpWaived: true,
    dpWaiverReason: "Managing Director approved",
    dpWaivedBy: "les.mallari@gmail.com",
    dpWaivedAt: "2026-12-14T00:00:00.000Z"
  })));
  await assertFails(setDoc(doc(coordinator, `${POS}/PO-LOCK`), poRecord("PO-LOCK", {
    updatedBy: "sc1@mcps.test",
    dpCollectedForSo: true,
    dpCollectedAt: "2026-12-14T00:00:00.000Z",
    dpCollectedTicketId: "BIZ-DP"
  })));
  await assertSucceeds(setDoc(doc(admin, `${TICKETS}/BIZ-DP`), ticket({
    id: "BIZ-DP",
    ticketType: "DOWNPAYMENT",
    poNumber: "PO-LOCK",
    proofType: "SIGNED_SO_PO",
    amount: 1000,
    dpCollected: true,
    dpCollectedAt: "2026-12-14"
  })));
  await assertSucceeds(setDoc(doc(coordinator, `${POS}/PO-LOCK`), poRecord("PO-LOCK", {
    updatedBy: "sc1@mcps.test",
    dpCollectedForSo: true,
    dpCollectedAt: "2026-12-14T00:00:00.000Z",
    dpCollectedTicketId: "BIZ-DP"
  })));
  await assertSucceeds(setDoc(doc(coordinator, `${TICKETS}/BIZ-MOB3`), ticket({
    id: "BIZ-MOB3",
    ticketType: "MOBILIZATION",
    poNumber: "PO-LOCK",
    poDocId: "PO-LOCK",
    createdByEmail: "sc1@mcps.test",
    updatedByEmail: "sc1@mcps.test",
    ...moving
  })));

  const costing = ticket({ id: "BIZ-COST", ticketType: "COSTING_BOQ", poNumber: "" });
  delete costing.quoteNo;
  await assertFails(setDoc(doc(admin, `${TICKETS}/BIZ-COST`), costing));
  await assertSucceeds(setDoc(doc(admin, `${TICKETS}/BIZ-COST`), ticket({
    id: "BIZ-COST",
    ticketType: "COSTING_BOQ",
    poNumber: "",
    quoteNo: "Q-77"
  })));

  const p1 = ticket({
    id: "BIZ-P1A",
    ticketType: "P1_EMERGENCY",
    priority: "P1",
    proofType: "COCA",
    columnId: "IN_PROGRESS",
    emergencyApprover: "Managing Director",
    sourceEmail: ""
  });
  delete p1.amount;
  await assertSucceeds(setDoc(doc(admin, `${TICKETS}/BIZ-P1A`), p1));
  await assertFails(updateDoc(doc(admin, `${TICKETS}/BIZ-P1A`), {
    columnId: "DONE",
    cocaReceived: true,
    cocaReceivedAt: "2026-12-14",
    rfbSubmitted: true,
    rfbSubmittedAt: "2026-12-14",
    ...touch()
  }));

  await assertSucceeds(setDoc(doc(admin, `${TICKETS}/BIZ-TEST`), ticket({
    id: "BIZ-TEST",
    isTest: true
  })));
  await assertFails(updateDoc(doc(coordinator, `${TICKETS}/BIZ-TEST`), {
    isTest: false,
    updatedByEmail: "sc1@mcps.test",
    updatedByName: "SC1",
    updatedAt: "2026-12-14T10:00:00.000Z"
  }));
  await assertSucceeds(setDoc(doc(admin, `${TICKETS}/BIZ-LIVE`), ticket({ id: "BIZ-LIVE" })));
  await assertFails(updateDoc(doc(admin, `${TICKETS}/BIZ-LIVE`), {
    archived: true,
    archivedAt: "2026-12-14T10:00:00.000Z",
    archivedBy: "les.mallari@gmail.com",
    ...touch("les.mallari@gmail.com", "Managing Director", "2026-12-14T10:00:00.000Z")
  }));
  await assertFails(updateDoc(doc(coordinator, `${TICKETS}/BIZ-TEST`), {
    archived: true,
    archivedAt: "2026-12-14T10:00:00.000Z",
    archivedBy: "sc1@mcps.test",
    updatedByEmail: "sc1@mcps.test",
    updatedByName: "SC1",
    updatedAt: "2026-12-14T10:00:00.000Z"
  }));
  await assertSucceeds(updateDoc(doc(admin, `${TICKETS}/BIZ-TEST`), {
    archived: true,
    archivedAt: "2026-12-14T10:05:00.000Z",
    archivedBy: "les.mallari@gmail.com",
    ...touch("les.mallari@gmail.com", "Managing Director", "2026-12-14T10:05:00.000Z")
  }));
});

test("coordinator can close every non-billable type, and mobilization cannot skip the downpayment", async () => {
  await claimAdmin();
  const admin = dbFor("md-uid", "les.mallari@gmail.com");
  await assertSucceeds(setDoc(doc(admin, `${ALLOW}/sc1@mcps.test`), {
    email: "sc1@mcps.test",
    role: "coordinator",
    displayName: "SC1"
  }));
  const coordinator = dbFor("sc1-uid", "sc1@mcps.test");
  const who = {
    createdByEmail: "sc1@mcps.test",
    createdByName: "SC1",
    updatedByEmail: "sc1@mcps.test",
    updatedByName: "SC1"
  };
  const stamp = touch("sc1@mcps.test", "SC1", "2026-12-17T02:00:00.000Z");

  for (const type of ["STEP0", "COSTING_BOQ", "VARIATION_ORDER", "MATERIAL_REQUISITION", "WARRANTY_BACKJOB", "BUDGET_REQUEST", "PERMITS_ACCREDITATION"]) {
    const id = `BIZ-${type}`;
    const optionalPo = type === "STEP0" || type === "COSTING_BOQ" || type === "BUDGET_REQUEST" || type === "PERMITS_ACCREDITATION";
    const row = ticket({
      id,
      ticketType: type,
      columnId: "QUEUED",
      sourceEmail: "Gmail: thread",
      intakeSatisfied: true,
      poNumber: optionalPo ? "" : "SO-CLOSE",
      poDocId: optionalPo ? undefined : "SO-CLOSE",
      ...who,
      ...(type === "VARIATION_ORDER" ? { clientApprovalRef: "Client email", amount: 8000 } : {}),
      ...(type === "BUDGET_REQUEST" ? { amount: 15000 } : {})
    });
    await assertSucceeds(setDoc(doc(coordinator, `${TICKETS}/${id}`), row));
    await assertSucceeds(updateDoc(doc(coordinator, `${TICKETS}/${id}`), {
      columnId: "DONE",
      completionNote: "Closed by the coordinator",
      ...stamp
    }));
  }

  await assertFails(setDoc(doc(coordinator, `${TICKETS}/BIZ-MOB-EARLY`), ticket({
    id: "BIZ-MOB-EARLY",
    ticketType: "MOBILIZATION",
    poNumber: "SO-LOCK",
    poDocId: "SO-LOCK",
    columnId: "IN_PROGRESS",
    sourceEmail: "Gmail: thread",
    intakeSatisfied: true,
    ...who
  })));
  await assertFails(setDoc(doc(coordinator, `${TICKETS}/BIZ-MOB-EARLY`), ticket({
    id: "BIZ-MOB-EARLY",
    ticketType: "MOBILIZATION",
    poNumber: "SO-LOCK",
    poDocId: "SO-LOCK",
    columnId: "DONE",
    completionNote: "Skipped",
    sourceEmail: "Gmail: thread",
    intakeSatisfied: true,
    ...who
  })));

  await assertSucceeds(setDoc(doc(coordinator, `${TICKETS}/BIZ-MOB-Q`), ticket({
    id: "BIZ-MOB-Q",
    ticketType: "MOBILIZATION",
    poNumber: "SO-LOCK",
    poDocId: "SO-LOCK",
    columnId: "QUEUED",
    sourceEmail: "Gmail: thread",
    intakeSatisfied: true,
    ...who
  })));
  await assertFails(updateDoc(doc(coordinator, `${TICKETS}/BIZ-MOB-Q`), {
    columnId: "IN_PROGRESS",
    ...stamp
  }));
  await assertFails(updateDoc(doc(coordinator, `${TICKETS}/BIZ-MOB-Q`), {
    columnId: "DONE",
    completionNote: "Skipped from stage 2",
    ...stamp
  }));
  await assertFails(updateDoc(doc(coordinator, `${TICKETS}/BIZ-MOB-Q`), {
    columnId: "BLOCKED",
    isBlocked: true,
    blockingParty: "Site",
    blockerReason: "Gate",
    unblockBy: "2026-12-20",
    blockedAt: "2026-12-17T01:00:00.000Z",
    ...stamp
  }));

  await assertFails(setDoc(doc(coordinator, `${POS}/SO-LOCK`), poRecord("SO-LOCK", {
    updatedBy: "sc1@mcps.test",
    dpCollectedForSo: true,
    dpCollectedAt: "2026-12-17T01:00:00.000Z",
    dpCollectedTicketId: "BIZ-MISSING"
  })));

  await assertSucceeds(setDoc(doc(admin, `${TICKETS}/BIZ-DP1`), ticket({
    id: "BIZ-DP1",
    ticketType: "DOWNPAYMENT",
    poNumber: "SO-LOCK",
    proofType: "SIGNED_SO_PO",
    amount: 50000,
    dpCollected: true,
    dpCollectedAt: "2026-12-17"
  })));
  await assertFails(updateDoc(doc(admin, `${TICKETS}/BIZ-DP1`), {
    columnId: "DONE",
    cocaReceived: true,
    cocaReceivedAt: "2026-12-17",
    rfbSubmitted: true,
    rfbSubmittedAt: "2026-12-17",
    dpCollected: false,
    ...touch()
  }));
  await assertSucceeds(setDoc(doc(coordinator, `${POS}/SO-LOCK`), poRecord("SO-LOCK", {
    updatedBy: "sc1@mcps.test",
    dpCollectedForSo: true,
    dpCollectedAt: "2026-12-17T01:00:00.000Z",
    dpCollectedTicketId: "BIZ-DP1"
  })));
  await assertSucceeds(updateDoc(doc(coordinator, `${TICKETS}/BIZ-MOB-Q`), {
    columnId: "DONE",
    completionNote: "Downpayment is in",
    ...stamp
  }));
  await assertSucceeds(setDoc(doc(coordinator, `${TICKETS}/BIZ-MOB-B`), ticket({
    id: "BIZ-MOB-B",
    ticketType: "MOBILIZATION",
    poNumber: "SO-LOCK",
    poDocId: "SO-LOCK",
    columnId: "BLOCKED",
    isBlocked: true,
    blockingParty: "Site",
    blockerReason: "Gate",
    unblockBy: "2026-12-20",
    blockedAt: "2026-12-17T01:00:00.000Z",
    sourceEmail: "Gmail: thread",
    intakeSatisfied: true,
    ...who
  })));
  await assertSucceeds(updateDoc(doc(coordinator, `${TICKETS}/BIZ-MOB-B`), {
    columnId: "DONE",
    isBlocked: false,
    completionNote: "Left blocked after the downpayment",
    ...stamp
  }));
  await assertSucceeds(updateDoc(doc(coordinator, `${POS}/SO-LOCK`), {
    creditHoldForSo: true,
    updatedAt: "2026-12-17T04:00:00.000Z",
    updatedBy: "sc1@mcps.test"
  }));
  await assertFails(setDoc(doc(coordinator, `${TICKETS}/BIZ-MOB-SOHOLD`), ticket({
    id: "BIZ-MOB-SOHOLD",
    ticketType: "MOBILIZATION",
    poNumber: "SO-LOCK",
    poDocId: "SO-LOCK",
    columnId: "IN_PROGRESS",
    sourceEmail: "Gmail: thread",
    intakeSatisfied: true,
    ...who
  })));

  await assertSucceeds(setDoc(doc(coordinator, `${TICKETS}/BIZ-MOB-HOLD`), ticket({
    id: "BIZ-MOB-HOLD",
    ticketType: "MOBILIZATION",
    poNumber: "SO-LOCK",
    poDocId: "SO-LOCK",
    columnId: "QUEUED",
    sourceEmail: "Gmail: thread",
    intakeSatisfied: true,
    checklist: [{ label: "Credit Hold Flag (overdue clients)", done: true }],
    ...who
  })));
  await assertFails(updateDoc(doc(coordinator, `${TICKETS}/BIZ-MOB-HOLD`), {
    columnId: "IN_PROGRESS",
    ...stamp
  }));
  await assertFails(setDoc(doc(admin, `${TICKETS}/BIZ-WAV-HOLD`), ticket({
    id: "BIZ-WAV-HOLD",
    ticketType: "MOBILIZATION",
    poNumber: "SO-LOCK",
    poDocId: "SO-LOCK",
    columnId: "IN_PROGRESS",
    sourceEmail: "Gmail: thread",
    intakeSatisfied: true,
    checklist: [{ label: "Credit Hold Flag (overdue clients)", done: true }],
    dpWaived: true,
    dpWaiverReason: "Should fail",
    dpWaivedBy: "les.mallari@gmail.com",
    dpWaivedAt: "2026-12-17T03:00:00.000Z"
  })));
  await assertFails(setDoc(doc(coordinator, `${TICKETS}/BIZ-WAV-COORD`), ticket({
    id: "BIZ-WAV-COORD",
    ticketType: "MOBILIZATION",
    poNumber: "SO-OTHER",
    columnId: "IN_PROGRESS",
    sourceEmail: "Gmail: thread",
    intakeSatisfied: true,
    dpWaived: true,
    dpWaiverReason: "Coordinator tried",
    dpWaivedBy: "sc1@mcps.test",
    dpWaivedAt: "2026-12-17T03:00:00.000Z",
    ...who
  })));
  await assertSucceeds(setDoc(doc(admin, `${TICKETS}/BIZ-WAV-OK`), ticket({
    id: "BIZ-WAV-OK",
    ticketType: "MOBILIZATION",
    poNumber: "SO-OTHER",
    columnId: "IN_PROGRESS",
    sourceEmail: "Gmail: thread",
    intakeSatisfied: true,
    dpWaived: true,
    dpWaiverReason: "Managing Director approved",
    dpWaivedBy: "les.mallari@gmail.com",
    dpWaivedAt: "2026-12-17T03:00:00.000Z"
  })));
});

test("admin waiver with poDocId, and coordinators cannot retarget or retype a mobilization", async () => {
  await claimAdmin();
  const admin = dbFor("md-uid", "les.mallari@gmail.com");
  await assertSucceeds(setDoc(doc(admin, `${ALLOW}/sc1@mcps.test`), {
    email: "sc1@mcps.test",
    role: "coordinator",
    displayName: "SC1"
  }));
  const coordinator = dbFor("sc1-uid", "sc1@mcps.test");
  const who = {
    createdByEmail: "sc1@mcps.test",
    createdByName: "SC1",
    updatedByEmail: "sc1@mcps.test",
    updatedByName: "SC1"
  };
  const les = touch("les.mallari@gmail.com", "Managing Director", "2026-12-17T05:00:00.000Z");
  const stamp = touch("sc1@mcps.test", "SC1", "2026-12-17T06:00:00.000Z");
  const waiver = {
    dpWaived: true,
    dpWaiverReason: "Managing Director approved",
    dpWaivedBy: "les.mallari@gmail.com",
    dpWaivedAt: "2026-12-17T05:00:00.000Z"
  };

  await assertSucceeds(setDoc(doc(admin, `${POS}/SO-WAV`), poRecord("SO-WAV", {
    client: "Site",
    contractValue: 1000
  })));
  await assertSucceeds(setDoc(doc(coordinator, `${TICKETS}/BIZ-WAV-STAY`), ticket({
    id: "BIZ-WAV-STAY",
    ticketType: "MOBILIZATION",
    poNumber: "SO-WAV",
    poDocId: "SO-WAV",
    columnId: "QUEUED",
    sourceEmail: "Gmail: thread",
    intakeSatisfied: true,
    ...who
  })));
  await assertSucceeds(updateDoc(doc(admin, `${TICKETS}/BIZ-WAV-STAY`), {
    ...waiver,
    ...les
  }));
  await assertSucceeds(updateDoc(doc(coordinator, `${TICKETS}/BIZ-WAV-STAY`), {
    columnId: "IN_PROGRESS",
    ...stamp
  }));

  await assertSucceeds(setDoc(doc(coordinator, `${TICKETS}/BIZ-WAV-MOVE`), ticket({
    id: "BIZ-WAV-MOVE",
    ticketType: "MOBILIZATION",
    poNumber: "SO-WAV",
    poDocId: "SO-WAV",
    columnId: "QUEUED",
    sourceEmail: "Gmail: thread",
    intakeSatisfied: true,
    ...who
  })));
  await assertSucceeds(updateDoc(doc(admin, `${TICKETS}/BIZ-WAV-MOVE`), {
    columnId: "DONE",
    completionNote: "Waived and closed",
    ...waiver,
    ...touch("les.mallari@gmail.com", "Managing Director", "2026-12-17T05:10:00.000Z")
  }));

  await assertSucceeds(setDoc(doc(admin, `${TICKETS}/BIZ-WAV-NEW`), ticket({
    id: "BIZ-WAV-NEW",
    ticketType: "MOBILIZATION",
    poNumber: "SO-WAV",
    poDocId: "SO-WAV",
    columnId: "IN_PROGRESS",
    sourceEmail: "Gmail: thread",
    intakeSatisfied: true,
    ...waiver
  })));

  await assertSucceeds(setDoc(doc(admin, `${POS}/SO-HOLD`), poRecord("SO-HOLD", {
    creditHoldForSo: true
  })));
  await assertFails(setDoc(doc(admin, `${TICKETS}/BIZ-WAV-POSHOLD`), ticket({
    id: "BIZ-WAV-POSHOLD",
    ticketType: "MOBILIZATION",
    poNumber: "SO-HOLD",
    poDocId: "SO-HOLD",
    columnId: "IN_PROGRESS",
    sourceEmail: "Gmail: thread",
    intakeSatisfied: true,
    ...waiver
  })));

  await assertSucceeds(setDoc(doc(coordinator, `${TICKETS}/BIZ-RETYPE`), ticket({
    id: "BIZ-RETYPE",
    ticketType: "MOBILIZATION",
    poNumber: "SO-WAV",
    poDocId: "SO-WAV",
    columnId: "QUEUED",
    sourceEmail: "Gmail: thread",
    intakeSatisfied: true,
    ...who
  })));
  await assertFails(updateDoc(doc(coordinator, `${TICKETS}/BIZ-RETYPE`), {
    ticketType: "STEP0",
    columnId: "IN_PROGRESS",
    quoteNo: "Q-9",
    poNumber: "",
    ...stamp
  }));

  await assertSucceeds(setDoc(doc(admin, `${TICKETS}/BIZ-DP-OTHER`), ticket({
    id: "BIZ-DP-OTHER",
    ticketType: "DOWNPAYMENT",
    poNumber: "SO-OTHER-DP",
    proofType: "SIGNED_SO_PO",
    amount: 1000,
    dpCollected: true,
    dpCollectedAt: "2026-12-17"
  })));
  await assertSucceeds(setDoc(doc(admin, `${POS}/SO-OTHER-DP`), poRecord("SO-OTHER-DP", {
    dpCollectedForSo: true,
    dpCollectedAt: "2026-12-17T05:00:00.000Z",
    dpCollectedTicketId: "BIZ-DP-OTHER"
  })));
  await assertFails(setDoc(doc(coordinator, `${TICKETS}/BIZ-MISMATCH`), ticket({
    id: "BIZ-MISMATCH",
    ticketType: "MOBILIZATION",
    poNumber: "SO-WAV",
    poDocId: "SO-OTHER-DP",
    columnId: "IN_PROGRESS",
    sourceEmail: "Gmail: thread",
    intakeSatisfied: true,
    ...who
  })));
  await assertSucceeds(setDoc(doc(coordinator, `${TICKETS}/BIZ-RETARGET`), ticket({
    id: "BIZ-RETARGET",
    ticketType: "MOBILIZATION",
    poNumber: "SO-WAV",
    poDocId: "SO-WAV",
    columnId: "QUEUED",
    sourceEmail: "Gmail: thread",
    intakeSatisfied: true,
    ...who
  })));
  await assertFails(updateDoc(doc(coordinator, `${TICKETS}/BIZ-RETARGET`), {
    columnId: "IN_PROGRESS",
    poNumber: "SO-OTHER-DP",
    poDocId: "SO-OTHER-DP",
    ...stamp
  }));
});

test("viewers cannot advance a waived mobilization, and legacy step 0 can omit a quote", async () => {
  await claimAdmin();
  const admin = dbFor("md-uid", "les.mallari@gmail.com");
  await assertSucceeds(setDoc(doc(admin, `${ALLOW}/sc1@mcps.test`), {
    email: "sc1@mcps.test",
    role: "coordinator",
    displayName: "SC1"
  }));
  await assertSucceeds(setDoc(doc(admin, `${ALLOW}/view@mcps.test`), {
    email: "view@mcps.test",
    role: "viewer",
    displayName: "Viewer"
  }));
  const coordinator = dbFor("sc1-uid", "sc1@mcps.test");
  const viewer = dbFor("view-uid", "view@mcps.test");
  const stranger = dbFor("stranger-uid", "stranger@mcps.test");
  const who = {
    createdByEmail: "sc1@mcps.test",
    createdByName: "SC1",
    updatedByEmail: "sc1@mcps.test",
    updatedByName: "SC1"
  };
  const waiver = {
    dpWaived: true,
    dpWaiverReason: "Managing Director approved",
    dpWaivedBy: "les.mallari@gmail.com",
    dpWaivedAt: "2026-12-17T07:00:00.000Z"
  };
  await assertSucceeds(setDoc(doc(coordinator, `${TICKETS}/BIZ-WAV-ROLE`), ticket({
    id: "BIZ-WAV-ROLE",
    ticketType: "MOBILIZATION",
    poNumber: "SO-ROLE",
    poDocId: "SO-ROLE",
    columnId: "QUEUED",
    sourceEmail: "Gmail: thread",
    intakeSatisfied: true,
    ...who
  })));
  await assertSucceeds(updateDoc(doc(admin, `${TICKETS}/BIZ-WAV-ROLE`), {
    ...waiver,
    ...touch()
  }));
  await assertFails(updateDoc(doc(viewer, `${TICKETS}/BIZ-WAV-ROLE`), {
    columnId: "IN_PROGRESS",
    title: "Viewer edit",
    checklist: [{ label: "Viewer", done: true }],
    updatedByEmail: "view@mcps.test",
    updatedByName: "Viewer",
    updatedAt: "2026-12-17T07:10:00.000Z"
  }));
  await assertFails(updateDoc(doc(viewer, `${TICKETS}/BIZ-WAV-ROLE`), {
    columnId: "DONE",
    completionNote: "Viewer closed it",
    title: "Viewer edit",
    updatedByEmail: "view@mcps.test",
    updatedByName: "Viewer",
    updatedAt: "2026-12-17T07:20:00.000Z"
  }));
  await assertFails(updateDoc(doc(stranger, `${TICKETS}/BIZ-WAV-ROLE`), {
    columnId: "IN_PROGRESS",
    title: "Stranger edit",
    checklist: [{ label: "Stranger", done: true }],
    updatedByEmail: "stranger@mcps.test",
    updatedByName: "Stranger",
    updatedAt: "2026-12-17T07:30:00.000Z"
  }));

  const bareWaiver = ticket({
    id: "BIZ-WAV-NOTITLE",
    ticketType: "MOBILIZATION",
    poNumber: "SO-ROLE",
    poDocId: "SO-ROLE",
    columnId: "IN_PROGRESS",
    sourceEmail: "Gmail: thread",
    intakeSatisfied: true,
    coordinator: "SC1",
    ...waiver
  });
  delete bareWaiver.title;
  await assertFails(setDoc(doc(admin, `${TICKETS}/BIZ-WAV-NOTITLE`), bareWaiver));

  await testEnv.withSecurityRulesDisabled(async (context) => {
    await setDoc(doc(context.firestore(), `${TICKETS}/BIZ-1002`), {
      id: "BIZ-1002",
      title: "Legacy step 0",
      ticketType: "STEP0",
      columnId: "IN_PROGRESS",
      coordinator: "SC1",
      priority: "P2",
      poNumber: "",
      createdByEmail: "les.mallari@gmail.com",
      createdAt: "2026-01-01T00:00:00.000Z",
      updatedByEmail: "les.mallari@gmail.com",
      updatedByName: "Managing Director",
      updatedAt: "2026-01-01T00:00:00.000Z"
    });
  });
  await assertSucceeds(updateDoc(doc(coordinator, `${TICKETS}/BIZ-1002`), {
    title: "Legacy step 0 edited",
    updatedByEmail: "sc1@mcps.test",
    updatedByName: "SC1",
    updatedAt: "2026-12-17T08:00:00.000Z"
  }));
  await assertSucceeds(updateDoc(doc(coordinator, `${TICKETS}/BIZ-1002`), {
    columnId: "DONE",
    completionNote: "Closed without a quote number",
    updatedByEmail: "sc1@mcps.test",
    updatedByName: "SC1",
    updatedAt: "2026-12-17T08:10:00.000Z"
  }));

  const newStep = ticket({
    id: "BIZ-NOQUOTE",
    ticketType: "STEP0",
    poNumber: "",
    columnId: "INTAKE",
    ...who
  });
  delete newStep.quoteNo;
  await assertFails(setDoc(doc(coordinator, `${TICKETS}/BIZ-NOQUOTE`), newStep));
});

test("MCPS executive dashboard private data is readable and writable only by Les Mallari", async () => {
  const path = "artifacts/mcps-exec-dashboard/private/latest";
  await testEnv.withSecurityRulesDisabled(async (context) => {
    await setDoc(doc(context.firestore(), path), {
      asOf: "2026-12-18",
      mdJson: "{\"test\":true}",
      shJson: "{\"test\":true}"
    });
  });

  // (a) Unauthenticated cannot read or write
  const anon = testEnv.unauthenticatedContext().firestore();
  await assertFails(getDoc(doc(anon, path)));
  await assertFails(setDoc(doc(anon, path), { asOf: "2026-12-18", hacked: true }));

  // (b) Coordinator (sales@milkywaycontrol.com) cannot read or write
  const salesCoord = dbFor("G9tgIWMb34bd6SXCtBAFDrUdqEx1", "sales@milkywaycontrol.com");
  await assertFails(getDoc(doc(salesCoord, path)));
  await assertFails(setDoc(doc(salesCoord, path), { asOf: "2026-12-18", hacked: true }));

  // Another random authenticated user cannot read or write
  const other = dbFor("other-uid-123", "viewer@milkywaycontrol.com");
  await assertFails(getDoc(doc(other, path)));
  await assertFails(setDoc(doc(other, path), { asOf: "2026-12-18", hacked: true }));

  // (c) Les Mallari by uid and email can read and write
  const les = dbFor("wI7FaSGSfKToHOkBnIradnbwirr1", "les.mallari@gmail.com");
  await assertSucceeds(getDoc(doc(les, path)));
  await assertSucceeds(setDoc(doc(les, path), { asOf: "2026-12-18", mdJson: "{}", shJson: "{}" }));

  // Les by uid alone (even without email claim) can read
  const lesUidOnly = testEnv.authenticatedContext("wI7FaSGSfKToHOkBnIradnbwirr1", {}).firestore();
  await assertSucceeds(getDoc(doc(lesUidOnly, path)));
});

const PROJECTS = "artifacts/mcps-bizops-hub/public/data/projects";
const COSTING = "artifacts/mcps-bizops-hub/public/data/project_costing";

function sampleProject(overrides = {}) {
  return {
    joNumber: "JO-2026-001",
    client: "Sample Industrial Corp",
    siteLocation: "Makati City",
    scopeType: "Supply & Installation",
    description: "AHU EC Fan Retrofit",
    picCode: "PIC1",
    picEmail: "pic1@example.test",
    salesEngr: "SE-1",
    startDate: "2026-10-01",
    originalEndDate: "2026-12-31",
    warrantyExpiryDate: "2027-12-31",
    linkedTicketIds: [],
    status: "Mobilized / On-Going",
    percentComplete: 45,
    nextMilestone: "Commissioning",
    nextMilestoneDate: "2026-12-28",
    blockerReason: "",
    blockerOwner: "",
    adjustedEndDate: "",
    proofType: "",
    proofStatus: "Pending",
    proofDate: "",
    proofLink: "",
    remarks: "Installation underway",
    updatedAt: "2026-12-19T00:00:00.000Z",
    updatedBy: "coord@example.test",
    ...overrides
  };
}

function sampleCosting(overrides = {}) {
  return {
    joNumber: "JO-2026-001",
    contractValueVatEx: 1000000,
    contractValueVatInc: 1120000,
    dpCollected: 300000,
    approvedVOs: 50000,
    budgetedCogs: 650000,
    actualMaterials: 400000,
    actualLabor: 120000,
    actualSubcon: 80000,
    quotedGpmPct: 35,
    actualGpmPct: 42.86,
    retentionAmount: 100000,
    retentionDueDate: "2027-06-30",
    updatedAt: "2026-12-19T00:00:00.000Z",
    updatedBy: "finance@example.test",
    ...overrides
  };
}

async function seedAllSixRoles() {
  await claimAdmin();
  const admin = dbFor("md-uid", "les.mallari@gmail.com");
  const roles = [
    ["coord@example.test", "coordinator", "Coordinator SC1"],
    ["engmgr@example.test", "eng_manager", "Engineering Manager"],
    ["pic1@example.test", "pic", "Project Engineer 1"],
    ["pic2@example.test", "pic", "Project Engineer 2"],
    ["finance@example.test", "finance", "Finance Accounting"],
    ["viewer@example.test", "viewer", "Board Viewer"]
  ];
  for (const [email, role, displayName] of roles) {
    await assertSucceeds(setDoc(doc(admin, `${ALLOW}/${email}`), { email, role, displayName }));
  }
}

test("allowlist accepts all 6 roles and rejects unknown roles", async () => {
  await seedAllSixRoles();
  const admin = dbFor("md-uid", "les.mallari@gmail.com");
  await assertFails(setDoc(doc(admin, `${ALLOW}/bad@example.test`), {
    email: "bad@example.test",
    role: "superuser",
    displayName: "Bad Role"
  }));
});

test("pic, eng_manager, finance, and viewer can read tickets/pos but cannot write them", async () => {
  await seedAllSixRoles();
  const admin = dbFor("md-uid", "les.mallari@gmail.com");
  await assertSucceeds(setDoc(doc(admin, `${TICKETS}/BIZ-9001`), ticket({ id: "BIZ-9001" })));
  await assertSucceeds(setDoc(doc(admin, `${POS}/PO-TEST-1`), poRecord("PO-TEST-1")));

  const readOnlyRoles = [
    ["engmgr-uid", "engmgr@example.test"],
    ["pic1-uid", "pic1@example.test"],
    ["fin-uid", "finance@example.test"],
    ["view-uid", "viewer@example.test"]
  ];

  for (const [uid, email] of readOnlyRoles) {
    const db = dbFor(uid, email);
    await assertSucceeds(getDoc(doc(db, `${TICKETS}/BIZ-9001`)));
    await assertSucceeds(getDoc(doc(db, `${POS}/PO-TEST-1`)));
    await assertFails(setDoc(doc(db, `${TICKETS}/BIZ-9002`), ticket({ id: "BIZ-9002", createdByEmail: email, updatedByEmail: email })));
    await assertFails(updateDoc(doc(db, `${TICKETS}/BIZ-9001`), { title: "Unauthorized edit", ...touch(email, "Role") }));
    await assertFails(deleteDoc(doc(db, `${TICKETS}/BIZ-9001`)));
    await assertFails(setDoc(doc(db, `${POS}/PO-NEW-1`), poRecord("PO-NEW-1", { updatedBy: email })));
  }
});

test("projects: coordinator/admin can create & edit master fields; only admin can delete", async () => {
  await seedAllSixRoles();
  const admin = dbFor("md-uid", "les.mallari@gmail.com");
  const coord = dbFor("coord-uid", "coord@example.test");
  const pic1 = dbFor("pic1-uid", "pic1@example.test");
  const engMgr = dbFor("engmgr-uid", "engmgr@example.test");
  const fin = dbFor("fin-uid", "finance@example.test");

  await assertSucceeds(setDoc(doc(coord, `${PROJECTS}/proj-1`), sampleProject()));
  await assertSucceeds(updateDoc(doc(coord, `${PROJECTS}/proj-1`), { client: "Updated Industrial Corp", percentComplete: 55 }));

  // Non-admin/non-coordinator cannot create
  await assertFails(setDoc(doc(pic1, `${PROJECTS}/proj-pic`), sampleProject({ joNumber: "JO-2026-002" })));
  await assertFails(setDoc(doc(engMgr, `${PROJECTS}/proj-em`), sampleProject({ joNumber: "JO-2026-003" })));
  await assertFails(setDoc(doc(fin, `${PROJECTS}/proj-fin`), sampleProject({ joNumber: "JO-2026-004" })));

  // Coordinator cannot delete, admin can delete
  await assertFails(deleteDoc(doc(coord, `${PROJECTS}/proj-1`)));
  await assertSucceeds(deleteDoc(doc(admin, `${PROJECTS}/proj-1`)));
});

test("projects: pic can update only progress fields on own assigned project, blocked on other PIC and master fields", async () => {
  await seedAllSixRoles();
  const coord = dbFor("coord-uid", "coord@example.test");
  const pic1 = dbFor("pic1-uid", "pic1@example.test");
  const pic2 = dbFor("pic2-uid", "pic2@example.test");

  await assertSucceeds(setDoc(doc(coord, `${PROJECTS}/proj-p1`), sampleProject({ picEmail: "pic1@example.test", picCode: "PIC1" })));

  // pic1 can update own progress fields
  await assertSucceeds(updateDoc(doc(pic1, `${PROJECTS}/proj-p1`), {
    status: "Testing & Commissioning",
    percentComplete: 85,
    nextMilestone: "Client Witness Testing",
    remarks: "Ready for T&C",
    updatedAt: "2026-12-19T05:00:00.000Z",
    updatedBy: "pic1@example.test"
  }));

  // pic1 blocked from changing master fields
  await assertFails(updateDoc(doc(pic1, `${PROJECTS}/proj-p1`), { client: "Hijacked Client" }));
  await assertFails(updateDoc(doc(pic1, `${PROJECTS}/proj-p1`), { joNumber: "JO-9999" }));
  await assertFails(updateDoc(doc(pic1, `${PROJECTS}/proj-p1`), { picEmail: "pic2@example.test" }));
  await assertFails(updateDoc(doc(pic1, `${PROJECTS}/proj-p1`), { originalEndDate: "2027-03-01" }));
  await assertFails(updateDoc(doc(pic1, `${PROJECTS}/proj-p1`), { salesEngr: "SE-2" }));

  // pic2 blocked from updating pic1's project
  await assertFails(updateDoc(doc(pic2, `${PROJECTS}/proj-p1`), {
    percentComplete: 90,
    updatedAt: "2026-12-19T06:00:00.000Z",
    updatedBy: "pic2@example.test"
  }));
});

test("projects: eng_manager can update progress + reassign PIC across all projects, blocked on locked master fields", async () => {
  await seedAllSixRoles();
  const coord = dbFor("coord-uid", "coord@example.test");
  const engMgr = dbFor("engmgr-uid", "engmgr@example.test");

  await assertSucceeds(setDoc(doc(coord, `${PROJECTS}/proj-em1`), sampleProject({ picEmail: "pic1@example.test", picCode: "PIC1" })));

  // eng_manager can update progress & reassign PIC on another PIC's project
  await assertSucceeds(updateDoc(doc(engMgr, `${PROJECTS}/proj-em1`), {
    status: "For Closeout / Submittals",
    percentComplete: 95,
    picEmail: "pic2@example.test",
    picCode: "PIC2",
    remarks: "Reassigned for closeout",
    updatedAt: "2026-12-19T07:00:00.000Z",
    updatedBy: "engmgr@example.test"
  }));

  // eng_manager blocked from editing locked master fields or deleting
  await assertFails(updateDoc(doc(engMgr, `${PROJECTS}/proj-em1`), { client: "Changed Client" }));
  await assertFails(updateDoc(doc(engMgr, `${PROJECTS}/proj-em1`), { joNumber: "JO-CHANGED" }));
  await assertFails(updateDoc(doc(engMgr, `${PROJECTS}/proj-em1`), { scopeType: "Supply Only" }));
  await assertFails(updateDoc(doc(engMgr, `${PROJECTS}/proj-em1`), { warrantyExpiryDate: "2028-12-31" }));
  await assertFails(deleteDoc(doc(engMgr, `${PROJECTS}/proj-em1`)));
});

test("projects: On Hold / Blocked gate and Closeout Signed Proof gate are enforced", async () => {
  await seedAllSixRoles();
  const coord = dbFor("coord-uid", "coord@example.test");
  const pic1 = dbFor("pic1-uid", "pic1@example.test");

  await assertSucceeds(setDoc(doc(coord, `${PROJECTS}/proj-gates`), sampleProject({ picEmail: "pic1@example.test" })));

  // Blocked without reason or owner fails
  await assertFails(updateDoc(doc(pic1, `${PROJECTS}/proj-gates`), {
    status: "On Hold / Blocked",
    blockerReason: "",
    blockerOwner: "Client"
  }));
  await assertFails(updateDoc(doc(pic1, `${PROJECTS}/proj-gates`), {
    status: "On Hold / Blocked",
    blockerReason: "Waiting for site permit",
    blockerOwner: "Unknown"
  }));
  // Blocked with valid reason + owner succeeds
  await assertSucceeds(updateDoc(doc(pic1, `${PROJECTS}/proj-gates`), {
    status: "On Hold / Blocked",
    blockerReason: "Waiting for site permit",
    blockerOwner: "Client",
    updatedAt: "2026-12-19T08:00:00.000Z",
    updatedBy: "pic1@example.test"
  }));

  // Completed / Closed without Signed proof + type + date fails
  await assertFails(updateDoc(doc(pic1, `${PROJECTS}/proj-gates`), {
    status: "Completed — Retention Watch",
    proofStatus: "Submitted",
    proofType: "COCA",
    proofDate: "2026-12-19"
  }));
  await assertFails(updateDoc(doc(pic1, `${PROJECTS}/proj-gates`), {
    status: "Closed",
    proofStatus: "Signed",
    proofType: "COCA",
    proofDate: ""
  }));
  await assertFails(updateDoc(doc(pic1, `${PROJECTS}/proj-gates`), {
    status: "Completed — Retention Watch",
    proofStatus: "Signed",
    proofType: "Email",
    proofDate: "2026-12-19"
  }));

  // Completed with Signed proof + valid type + date succeeds
  await assertSucceeds(updateDoc(doc(pic1, `${PROJECTS}/proj-gates`), {
    status: "Completed — Retention Watch",
    percentComplete: 100,
    proofStatus: "Signed",
    proofType: "COCA",
    proofDate: "2026-12-19",
    updatedAt: "2026-12-19T09:00:00.000Z",
    updatedBy: "pic1@example.test"
  }));
});

test("projects: Completed — Paid / Under Warranty is allowed and still requires signed closeout proof", async () => {
  await seedAllSixRoles();
  const coord = dbFor("coord-uid", "coord@example.test");
  const pic1 = dbFor("pic1-uid", "pic1@example.test");

  await assertSucceeds(setDoc(doc(coord, `${PROJECTS}/proj-paid`), sampleProject({
    joNumber: "JO-2026-105",
    scopeType: "Supply Only",
    picEmail: "pic1@example.test"
  })));

  await assertFails(updateDoc(doc(pic1, `${PROJECTS}/proj-paid`), {
    status: "Completed — Paid / Under Warranty",
    proofStatus: "Submitted",
    proofType: "DR",
    proofDate: "2026-12-19"
  }));
  await assertFails(updateDoc(doc(pic1, `${PROJECTS}/proj-paid`), {
    status: "Completed — Paid / Under Warranty",
    proofStatus: "Signed",
    proofType: "DR",
    proofDate: ""
  }));
  await assertFails(updateDoc(doc(pic1, `${PROJECTS}/proj-paid`), {
    status: "Completed — Paid / Under Warranty",
    proofStatus: "Signed",
    proofType: "Email",
    proofDate: "2026-12-19"
  }));
  await assertFails(updateDoc(doc(pic1, `${PROJECTS}/proj-paid`), {
    status: "Completed — Warranty Hold",
    proofStatus: "Signed",
    proofType: "DR",
    proofDate: "2026-12-19"
  }));

  await assertSucceeds(updateDoc(doc(pic1, `${PROJECTS}/proj-paid`), {
    status: "Completed — Paid / Under Warranty",
    percentComplete: 100,
    proofStatus: "Signed",
    proofType: "DR",
    proofDate: "2026-12-19",
    updatedAt: "2026-12-19T09:30:00.000Z",
    updatedBy: "pic1@example.test"
  }));
  await assertSucceeds(updateDoc(doc(pic1, `${PROJECTS}/proj-paid`), {
    status: "Closed",
    percentComplete: 100,
    proofStatus: "Signed",
    proofType: "DR",
    proofDate: "2026-12-19",
    updatedAt: "2026-12-19T10:00:00.000Z",
    updatedBy: "pic1@example.test"
  }));
});

test("project_costing: strictly admin and finance only; coordinator, eng_manager, pic, viewer, and anon blocked", async () => {
  await seedAllSixRoles();
  const admin = dbFor("md-uid", "les.mallari@gmail.com");
  const fin = dbFor("fin-uid", "finance@example.test");
  const coord = dbFor("coord-uid", "coord@example.test");
  const engMgr = dbFor("engmgr-uid", "engmgr@example.test");
  const pic1 = dbFor("pic1-uid", "pic1@example.test");
  const viewer = dbFor("view-uid", "viewer@example.test");
  const anon = testEnv.unauthenticatedContext().firestore();

  // Finance can create, read, update; cannot delete
  await assertSucceeds(setDoc(doc(fin, `${COSTING}/proj-1`), sampleCosting()));
  await assertSucceeds(getDoc(doc(fin, `${COSTING}/proj-1`)));
  await assertSucceeds(updateDoc(doc(fin, `${COSTING}/proj-1`), { actualMaterials: 420000, actualGpmPct: 40.95 }));
  await assertFails(deleteDoc(doc(fin, `${COSTING}/proj-1`)));

  // Admin can read, update, and delete
  await assertSucceeds(getDoc(doc(admin, `${COSTING}/proj-1`)));
  await assertSucceeds(updateDoc(doc(admin, `${COSTING}/proj-1`), { quotedGpmPct: 36 }));

  // Blocked roles cannot read, create, update, or delete
  for (const blockedDb of [coord, engMgr, pic1, viewer, anon]) {
    await assertFails(getDoc(doc(blockedDb, `${COSTING}/proj-1`)));
    await assertFails(getDocs(collection(blockedDb, COSTING)));
    await assertFails(setDoc(doc(blockedDb, `${COSTING}/proj-2`), sampleCosting({ joNumber: "JO-2026-002" })));
    await assertFails(updateDoc(doc(blockedDb, `${COSTING}/proj-1`), { actualMaterials: 0 }));
    await assertFails(deleteDoc(doc(blockedDb, `${COSTING}/proj-1`)));
  }

  // Admin deletes cleanly
  await assertSucceeds(deleteDoc(doc(admin, `${COSTING}/proj-1`)));
});


const BUDGETS = "artifacts/mcps-bizops-hub/public/data/project_budgets";

function sampleBudget(overrides = {}) {
  return {
    joNo: "JO-2026-001",
    budgetedCogs: 650000,
    actualMaterials: 400000,
    actualLabor: 120000,
    actualSubcon: 80000,
    actualOverhead: 20000,
    actualTotal: 620000,
    budgetBurnPct: 95,
    budgetStatus: "watch",
    updatedAt: "2026-12-19T00:00:00.000Z",
    updatedBy: "finance@example.test",
    ...overrides
  };
}

test("option 1: eng_manager reads project_budgets but cannot write it, and cannot read project_costing", async () => {
  await seedAllSixRoles();
  const fin = dbFor("fin-uid", "finance@example.test");
  const engMgr = dbFor("engmgr-uid", "engmgr@example.test");
  const admin = dbFor("md-uid", "les.mallari@gmail.com");
  await assertSucceeds(setDoc(doc(fin, BUDGETS + "/proj-b1"), sampleBudget()));
  await assertSucceeds(setDoc(doc(fin, COSTING + "/proj-b1"), sampleCosting()));

  await assertSucceeds(getDoc(doc(engMgr, BUDGETS + "/proj-b1")));
  await assertSucceeds(getDocs(collection(engMgr, BUDGETS)));
  await assertFails(setDoc(doc(engMgr, BUDGETS + "/proj-b2"), sampleBudget()));
  await assertFails(updateDoc(doc(engMgr, BUDGETS + "/proj-b1"), { budgetStatus: "on_track" }));
  await assertFails(deleteDoc(doc(engMgr, BUDGETS + "/proj-b1")));
  await assertFails(getDoc(doc(engMgr, COSTING + "/proj-b1")));
  await assertFails(setDoc(doc(engMgr, COSTING + "/proj-b1"), sampleCosting()));

  await assertSucceeds(getDoc(doc(admin, BUDGETS + "/proj-b1")));
  await assertSucceeds(deleteDoc(doc(admin, BUDGETS + "/proj-b1")));
});

test("option 1: pic, coordinator, and viewer cannot read or write project_budgets or project_costing", async () => {
  await seedAllSixRoles();
  const fin = dbFor("fin-uid", "finance@example.test");
  await assertSucceeds(setDoc(doc(fin, BUDGETS + "/proj-b1"), sampleBudget()));
  await assertSucceeds(setDoc(doc(fin, COSTING + "/proj-b1"), sampleCosting()));
  const blocked = [
    dbFor("pic1-uid", "pic1@example.test"),
    dbFor("coord-uid", "coord@example.test"),
    dbFor("view-uid", "viewer@example.test"),
    testEnv.unauthenticatedContext().firestore()
  ];
  for (const db of blocked) {
    await assertFails(getDoc(doc(db, BUDGETS + "/proj-b1")));
    await assertFails(getDocs(collection(db, BUDGETS)));
    await assertFails(setDoc(doc(db, BUDGETS + "/proj-b2"), sampleBudget()));
    await assertFails(updateDoc(doc(db, BUDGETS + "/proj-b1"), { budgetBurnPct: 10 }));
    await assertFails(getDoc(doc(db, COSTING + "/proj-b1")));
  }
});

test("option 1: project_budgets rejects Contract Value, GPM, and retention fields", async () => {
  await seedAllSixRoles();
  const fin = dbFor("fin-uid", "finance@example.test");
  await assertFails(setDoc(doc(fin, BUDGETS + "/proj-leak"), sampleBudget({ contractValue: 1000000 })));
  await assertFails(setDoc(doc(fin, BUDGETS + "/proj-leak2"), sampleBudget({ quotedGpmPct: 35 })));
  await assertFails(setDoc(doc(fin, BUDGETS + "/proj-leak3"), sampleBudget({ actualGpmPct: 30 })));
  await assertFails(setDoc(doc(fin, BUDGETS + "/proj-leak4"), sampleBudget({ retention: 100000 })));
  await assertFails(setDoc(doc(fin, BUDGETS + "/proj-badstatus"), sampleBudget({ budgetStatus: "fine" })));
  await assertSucceeds(setDoc(doc(fin, BUDGETS + "/proj-ok"), sampleBudget({ budgetBurnPct: null, budgetStatus: "" })));
});

test("option 1: finance updates only budgetStatus/budgetBurnPct on projects; pic, eng_manager, coordinator cannot", async () => {
  await seedAllSixRoles();
  const coord = dbFor("coord-uid", "coord@example.test");
  const fin = dbFor("fin-uid", "finance@example.test");
  const pic1 = dbFor("pic1-uid", "pic1@example.test");
  const engMgr = dbFor("engmgr-uid", "engmgr@example.test");
  const admin = dbFor("md-uid", "les.mallari@gmail.com");

  await assertSucceeds(setDoc(doc(coord, PROJECTS + "/proj-sync"), sampleProject({ picEmail: "pic1@example.test" })));

  await assertSucceeds(updateDoc(doc(fin, PROJECTS + "/proj-sync"), {
    budgetStatus: "watch",
    budgetBurnPct: 91,
    updatedAt: "2026-12-19T10:00:00.000Z",
    updatedBy: "finance@example.test"
  }));
  await assertFails(updateDoc(doc(fin, PROJECTS + "/proj-sync"), { status: "Testing & Commissioning" }));
  await assertFails(updateDoc(doc(fin, PROJECTS + "/proj-sync"), { picEmail: "pic2@example.test" }));
  await assertFails(updateDoc(doc(fin, PROJECTS + "/proj-sync"), { budgetStatus: "watch", percentComplete: 50 }));
  await assertFails(updateDoc(doc(fin, PROJECTS + "/proj-sync"), { budgetStatus: "fine" }));
  await assertFails(deleteDoc(doc(fin, PROJECTS + "/proj-sync")));

  await assertFails(updateDoc(doc(pic1, PROJECTS + "/proj-sync"), { budgetStatus: "on_track", budgetBurnPct: 10 }));
  await assertFails(updateDoc(doc(pic1, PROJECTS + "/proj-sync"), { percentComplete: 60, budgetBurnPct: 10 }));
  await assertFails(updateDoc(doc(engMgr, PROJECTS + "/proj-sync"), { budgetStatus: "on_track" }));
  await assertFails(updateDoc(doc(engMgr, PROJECTS + "/proj-sync"), { remarks: "ok", budgetStatus: "on_track" }));
  await assertFails(updateDoc(doc(coord, PROJECTS + "/proj-sync"), { budgetStatus: "on_track", budgetBurnPct: 20 }));
  await assertFails(setDoc(doc(coord, PROJECTS + "/proj-coord-budget"), sampleProject({ joNumber: "JO-2026-009", budgetStatus: "on_track", budgetBurnPct: 10 })));
  await assertSucceeds(setDoc(doc(coord, PROJECTS + "/proj-coord-default"), sampleProject({ joNumber: "JO-2026-010", budgetStatus: "", budgetBurnPct: null })));

  // Coordinator progress edits leave the synced budget pill untouched.
  await assertSucceeds(updateDoc(doc(coord, PROJECTS + "/proj-sync"), { percentComplete: 70 }));
  // Admin may still correct the pill.
  await assertSucceeds(updateDoc(doc(admin, PROJECTS + "/proj-sync"), { budgetStatus: "over_budget", budgetBurnPct: 120 }));
});
