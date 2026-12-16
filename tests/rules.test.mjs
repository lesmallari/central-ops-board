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

let testEnv;

function dbFor(uid, email) {
  return testEnv.authenticatedContext(uid, { email }).firestore();
}

function ticket(overrides = {}) {
  return {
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
