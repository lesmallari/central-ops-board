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
  if (["STEP0", "COSTING_BOQ", "MOBILIZATION", "VARIATION_ORDER"].includes(row.ticketType) && !Object.hasOwn(overrides, "proofType")) {
    delete row.proofType;
  }
  if (["STEP0", "COSTING_BOQ", "MOBILIZATION"].includes(row.ticketType) && !Object.hasOwn(overrides, "amount")) {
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

  for (const type of ["STEP0", "COSTING_BOQ", "VARIATION_ORDER"]) {
    const id = `BIZ-${type}`;
    const row = ticket({
      id,
      ticketType: type,
      columnId: "QUEUED",
      sourceEmail: "Gmail: thread",
      intakeSatisfied: true,
      poNumber: type === "STEP0" || type === "COSTING_BOQ" ? "" : "SO-CLOSE",
      ...who,
      ...(type === "VARIATION_ORDER" ? { clientApprovalRef: "Client email", amount: 8000 } : {})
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
