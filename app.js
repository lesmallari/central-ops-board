import { initializeApp } from "https://www.gstatic.com/firebasejs/11.6.1/firebase-app.js";
import {
  getAuth, onAuthStateChanged, signInWithEmailAndPassword, signOut, sendPasswordResetEmail,
  connectAuthEmulator
} from "https://www.gstatic.com/firebasejs/11.6.1/firebase-auth.js";
import {
  getFirestore, collection, doc, setDoc, updateDoc, deleteDoc, onSnapshot, runTransaction, getDoc, writeBatch,
  connectFirestoreEmulator, deleteField
} from "https://www.gstatic.com/firebasejs/11.6.1/firebase-firestore.js";
import { firebaseConfig, configStatus } from "./firebase-config.js";
import {
  APP_ID, COLUMNS, COORDINATORS, DEPARTMENTS, MUTABLE_KEYS,
  mergeChecklist, intakeMissing, canMove, validateDraft, stagePatch, returnedItems,
  checklistExemptType,
  migrationPatch, displayTicket, isEscalated, formatBlocked, maxBizNumber, formatBizId,
  historySummary, stageName, mergePatch,
  TICKET_TYPES, PROOF_TYPES, PROOF_LABELS, ticketTypeMeta, proofLabel, normalizePoNumber,
  poDocId, formatPeso, isValidAmount, needsMdReview, voApprovalWarning, summarizePurchaseOrders,
  disallowedFieldKeys, sampleTicketDrafts, SAMPLE_PO, SAMPLE_CONTRACT_VALUE, P1_PO_PLACEHOLDER,
  slaStatus, isPendingSo, SO_PENDING, isPreAward, creditHoldTicked
} from "./sop.js";
import { initProjectsModule } from "./projects.js";

const USE_EMULATOR = new URLSearchParams(location.search).get("emulator") === "1";
const MD_CLAIM_EMAIL = "les.mallari@gmail.com";

function isMdClaimEmail(email) {
  return String(email || "").trim().toLowerCase() === MD_CLAIM_EMAIL;
}

const SYNC = {
  connecting: {
    label: "Connecting...",
    tone: "wait",
    banner: null,
    detail: "Opening your staff sign-in and the live ticket list."
  },
  connected: {
    label: "Connected to cloud",
    tone: "ok",
    banner: null,
    detail: "Connected to cloud. Tickets on this board are the live Firestore list, so other signed-in staff see the same board."
  },
  noconfig: {
    label: "No Firebase config",
    tone: "bad",
    banner: "No Firebase config yet. Open the file firebase-config.js (the only config file), paste the web app config, save, and reload. The steps are in SETUP.md.",
    detail: "The board will not load tickets until firebase-config.js has a real web app config."
  },
  signedout: {
    label: "Not signed in",
    tone: "wait",
    banner: null,
    detail: "Not signed in. The ticket list stays closed until you sign in with the email and password created in Firebase Authentication."
  },
  rules: {
    label: "Rules denying access",
    tone: "bad",
    banner: "Firestore rules are denying this sign-in. In Firebase, open Databases & Storage → Firestore → Rules, paste the file firestore.rules from this project, and click Publish. Do not publish open test-mode rules. Steps are in SETUP.md.",
    detail: "A permission-denied reply means the published rules are refusing this account. Publish firestore.rules, then reload."
  },
  network: {
    label: "Can't reach the cloud",
    tone: "bad",
    banner: "Can't reach the cloud. Check your internet connection, then reload this page.",
    detail: "The browser could not reach Firebase. This is a network problem, not a password problem."
  },
  staff: {
    label: "Not on the staff list",
    tone: "bad",
    banner: "You are signed in, but this email is not on the staff list. If you are the Managing Director and nobody has claimed admin yet, use the button on this page. Otherwise ask the Managing Director to add your email.",
    detail: "Sign-in worked. Access still needs a staff-list entry (admin, coordinator, or viewer)."
  },
  authmethod: {
    label: "Email sign-in is off",
    tone: "bad",
    banner: "Email/password sign-in is not turned on for this Firebase project. Open Security → Authentication → Sign-in method, enable Email/Password, and click Save. Leave Email link off. Steps are in SETUP.md.",
    detail: "Firebase Authentication has no email/password provider yet."
  },
  domain: {
    label: "Domain not authorized",
    tone: "bad",
    banner: "This website's domain is not authorized. In Firebase open Security → Authentication → Settings → Authorized domains, click Add domain, and add the domain only (no https://). Steps are in SETUP.md.",
    detail: "Add this site's domain under Authorized domains, then reload."
  },
  baddatabase: {
    label: "Database not created",
    tone: "bad",
    banner: "Firestore has no database yet. In Firebase open Databases & Storage → Firestore → Create database, choose asia-southeast1 (Singapore) and Production mode, then publish firestore.rules. Steps are in SETUP.md.",
    detail: "Create the Firestore database, publish the rules file, and reload."
  },
  badconfig: {
    label: "Firebase config rejected",
    tone: "bad",
    banner: "Firebase rejected the config in firebase-config.js. In Project settings → Your apps, copy the web config again and replace the whole object in that file.",
    detail: "The apiKey or project id in firebase-config.js was not accepted."
  }
};

let db = null;
let auth = null;
let tickets = [];
let currentRole = null;
let currentModule = "tickets";
let demoModeActive = false;
let demoUserEmail = "";
let currentDisplayName = "";
let appEntered = false;
let gateMode = "";
let lastSync = null;
let unsubTickets = null;
let unsubProfile = null;
let unsubBoot = null;
let unsubStaff = null;
let unsubPos = null;
let poRecords = [];
let poListenError = "";
let staffRows = [];
const migrationAttempted = new Set();
const access = {
  profileReady: false,
  bootstrapReady: false,
  profile: null,
  bootstrap: null,
  profileError: null,
  bootstrapError: null
};

let currentView = "board";
let mobileActiveColumn = "ALL";
let filterBlockersOnly = false;
let filterSlaOnly = false;
let filterOverdueOnly = false;
let lastSlaStates = new Map();
let showArchived = false;
let standupFocusMode = false;
let editingChecklist = [];
let editingBaseline = null;
let draggedTicketId = null;
let pendingConfirm = null;
let pendingGate = null;

let standupSeconds = 600;
let standupInterval = null;
let isTimerRunning = false;

const DEPT_STYLES = {
  SALES: "bg-emerald-500/15 text-emerald-300 border-emerald-500/30",
  TECH: "bg-indigo-500/15 text-indigo-300 border-indigo-500/30",
  FINANCE: "bg-amber-500/15 text-amber-300 border-amber-500/30",
  ADMIN: "bg-rose-500/15 text-rose-300 border-rose-500/30",
  MARKETING: "bg-fuchsia-500/15 text-fuchsia-300 border-fuchsia-500/30"
};

function $(id) { return document.getElementById(id); }

function actor() {
  const email = (auth?.currentUser?.email || "").toLowerCase();
  return { email, name: currentDisplayName || email || "Staff" };
}

function canWriteRole() {
  return currentRole === "admin" || currentRole === "coordinator";
}

function roleLabel(role) {
  if (role === "admin") return "Managing Director";
  if (role === "coordinator") return "Coordinator";
  if (role === "eng_manager") return "Engineering Manager";
  if (role === "pic") return "PIC (Project Engr.)";
  if (role === "finance") return "Finance / Accounting";
  if (role === "viewer") return "Viewer (read-only)";
  return "Signed in";
}

function ticketCollection() {
  return collection(db, "artifacts", APP_ID, "public", "data", "tickets");
}
function ticketRef(id) {
  return doc(db, "artifacts", APP_ID, "public", "data", "tickets", id);
}
function allowRef(email) {
  return doc(db, "artifacts", APP_ID, "public", "data", "allowlist", email);
}
function bootRef() {
  return doc(db, "artifacts", APP_ID, "public", "data", "meta", "bootstrap");
}
function counterRef() {
  return doc(db, "artifacts", APP_ID, "public", "data", "meta", "counters");
}
function diagRef(uid) {
  return doc(db, "artifacts", APP_ID, "public", "data", "diagnostics", uid);
}

function cleanDoc(obj) {
  const out = {};
  for (const [key, value] of Object.entries(obj)) {
    if (value !== undefined) out[key] = value;
  }
  return out;
}

function todayISO() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function escapeHtml(str) {
  if (str === null || str === undefined) return "";
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}

function setSync(state) {
  const copy = SYNC[state] || SYNC.connecting;
  const btn = $("btn-sync-status");
  const dot = $("sync-dot");
  const text = $("sync-label");
  const short = $("sync-short");
  if (short) {
    short.textContent = copy.tone === "ok" ? "Live" : copy.tone === "bad" ? "Issue" : (state === "signedout" ? "Offline" : "Sync");
  }
  const diagStatus = $("diag-status");
  const diagWhat = $("diag-what");
  text.textContent = copy.label;
  if (copy.tone === "ok") {
    btn.className = "group inline-flex items-center justify-center gap-1.5 min-h-11 px-3 rounded-full text-xs font-semibold border transition cursor-pointer max-w-full whitespace-nowrap basis-full sm:basis-auto bg-emerald-500/15 text-emerald-300 border-emerald-500/30 hover:bg-emerald-500/25";
    dot.className = "w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse";
    if (diagStatus) {
      diagStatus.className = "font-bold mt-1 block text-emerald-400";
      diagStatus.textContent = "Connected to cloud";
    }
  } else if (copy.tone === "bad") {
    btn.className = "group inline-flex items-center justify-center gap-1.5 min-h-11 px-3 rounded-full text-xs font-semibold border transition cursor-pointer max-w-full whitespace-nowrap basis-full sm:basis-auto bg-red-500/20 text-red-300 border-red-500/40 hover:bg-red-500/30";
    dot.className = "w-1.5 h-1.5 rounded-full bg-red-400 animate-ping";
    if (diagStatus) {
      diagStatus.className = "font-bold mt-1 block text-red-400";
      diagStatus.textContent = copy.label;
    }
  } else {
    btn.className = "group inline-flex items-center justify-center gap-1.5 min-h-11 px-3 rounded-full text-xs font-semibold border transition cursor-pointer max-w-full whitespace-nowrap basis-full sm:basis-auto bg-amber-500/15 text-amber-300 border-amber-500/30 hover:bg-amber-500/25";
    dot.className = "w-1.5 h-1.5 rounded-full bg-amber-400 animate-pulse";
    if (diagStatus) {
      diagStatus.className = "font-bold mt-1 block text-amber-300";
      diagStatus.textContent = copy.label;
    }
  }
  const banner = $("cloud-error-banner");
  if (copy.banner) {
    let message = copy.banner;
    if (state === "domain") message += ` This page is on ${location.hostname}.`;
    $("cloud-error-text").textContent = message;
    banner.classList.remove("hidden");
  } else {
    banner.classList.add("hidden");
  }
  if (diagWhat) diagWhat.textContent = copy.detail;
  const userEl = $("diag-user");
  if (userEl) {
    userEl.textContent = auth?.currentUser
      ? `${actor().name} · ${roleLabel(currentRole)} · ${actor().email}`
      : "Nobody";
  }
}

function handleCloudError(err) {
  console.error(err);
  const code = String(err?.code || "");
  if (code.includes("permission-denied")) setSync("rules");
  else if (code.includes("unauthenticated")) setSync("signedout");
  else if (code.includes("unavailable") || code.includes("network") || code.includes("deadline-exceeded")) setSync("network");
  else if (code.includes("not-found") || code.includes("failed-precondition")) setSync("baddatabase");
  else setSync("network");
}

function plainAuthError(err) {
  const code = String(err?.code || "");
  if (code.includes("invalid-credential") || code.includes("wrong-password") || code.includes("user-not-found") || code.includes("invalid-login")) {
    return "That email or password is not correct.";
  }
  if (code.includes("too-many-requests")) return "Too many attempts. Wait a few minutes and try again.";
  if (code.includes("invalid-email")) return "That doesn't look like a valid email address.";
  if (code.includes("network")) {
    setSync("network");
    return SYNC.network.banner;
  }
  if (code.includes("operation-not-allowed") || code.includes("configuration-not-found")) {
    setSync("authmethod");
    return SYNC.authmethod.banner;
  }
  if (code.includes("unauthorized-domain")) {
    setSync("domain");
    return `${SYNC.domain.banner} This page is on ${location.hostname}.`;
  }
  if (code.includes("invalid-api-key") || code.includes("api-key")) {
    setSync("badconfig");
    return SYNC.badconfig.banner;
  }
  return "Sign-in didn't work. The status pill at the top says why, and SETUP.md has the clicks.";
}

function plainWriteError(err) {
  const code = String(err?.code || "");
  if (code.includes("permission-denied")) {
    return "The cloud refused that change. View-only staff cannot edit. Only the Managing Director can delete. If nobody can save, publish firestore.rules — see SETUP.md.";
  }
  if (code.includes("unavailable") || code.includes("network")) return "Can't reach the cloud. Check your internet connection and try again.";
  if (err?.message && code === "missing") return err.message;
  return "That change was not saved. Open Cloud Sync for the reason.";
}

function showToast(message, type = "info") {
  const container = $("toast-container");
  const styles = {
    success: "bg-emerald-950/95 border-emerald-500/40 text-emerald-200",
    error: "bg-red-950/95 border-red-500/40 text-red-200",
    warning: "bg-amber-950/95 border-amber-500/40 text-amber-200",
    info: "bg-surface-800/95 border-slate-700 text-slate-100"
  };
  const icons = {
    success: "fa-circle-check text-emerald-400",
    error: "fa-circle-exclamation text-red-400",
    warning: "fa-triangle-exclamation text-amber-400",
    info: "fa-circle-info text-sky-400"
  };
  const toast = document.createElement("div");
  toast.className = `toast-enter pointer-events-auto flex items-start gap-2.5 px-3.5 py-3 rounded-xl border shadow-xl text-xs font-medium backdrop-blur-md ${styles[type] || styles.info}`;
  toast.innerHTML = `<i class="fa-solid ${icons[type] || icons.info} shrink-0 mt-0.5"></i><span class="leading-snug">${escapeHtml(message)}</span>`;
  container.appendChild(toast);
  setTimeout(() => {
    toast.style.opacity = "0";
    toast.style.transition = "opacity 0.2s ease";
    setTimeout(() => toast.remove(), 220);
  }, 5200);
}

function showGate(mode) {
  $("app-shell").classList.add("hidden");
  $("gate-screen").classList.remove("hidden");
  $("app-controls").classList.add("hidden");
  $("app-controls").classList.remove("flex");
  $("module-switcher")?.classList.add("hidden");
  $("module-switcher")?.classList.remove("inline-flex");
  if (gateMode === mode) return;
  gateMode = mode;
  $("gate-card").innerHTML = gateMarkup(mode);
}

function gateMarkup(mode) {
  if (mode === "loading") {
    return `<p class="text-sm text-slate-300">Checking your sign-in…</p>`;
  }
  if (mode === "noconfig") {
    return `
      <p class="text-[11px] font-bold uppercase tracking-wider text-amber-300">Setup needed</p>
      <h2 class="text-xl font-bold text-white mt-2">Add the Firebase config</h2>
      <p class="text-sm text-slate-300 mt-3 leading-relaxed">The board reads one file, <span class="font-mono text-slate-100">firebase-config.js</span>. Paste the web app config from Firebase there, save, and reload. Nothing else in the page should hold a second copy.</p>
      <ol class="mt-4 space-y-2 text-sm text-slate-300 list-decimal pl-5">
        <li>Open <a class="text-sky-400 underline" href="SETUP.md">SETUP.md</a> and follow it from step 1.</li>
        <li>Project settings → Your apps → Config.</li>
        <li>Replace the object in firebase-config.js.</li>
      </ol>`;
  }
  if (mode === "signin") {
    return `
      <p class="text-[11px] font-bold uppercase tracking-wider text-slate-400">Staff sign-in</p>
      <h2 class="text-xl font-bold text-white mt-2">Sign in to the Central Ops Board</h2>
      <p class="text-sm text-slate-400 mt-2 leading-relaxed">Use the email and password the Managing Director created for you. The board does not open until you sign in.</p>
      <form id="signin-form" class="mt-5 space-y-3">
        <div>
          <label for="signin-email" class="block text-xs font-semibold text-slate-300 mb-1">Email</label>
          <input id="signin-email" name="email" type="email" autocomplete="username" required class="w-full min-h-11 bg-surface-950 border border-slate-700 rounded-xl px-3.5 text-base text-white focus:outline-none focus:border-brand-500">
        </div>
        <div>
          <label for="signin-password" class="block text-xs font-semibold text-slate-300 mb-1">Password</label>
          <input id="signin-password" name="password" type="password" autocomplete="current-password" required class="w-full min-h-11 bg-surface-950 border border-slate-700 rounded-xl px-3.5 text-base text-white focus:outline-none focus:border-brand-500">
        </div>
        <p id="gate-error" class="hidden text-xs text-red-300 leading-relaxed"></p>
        <button id="signin-submit" type="submit" class="w-full min-h-11 bg-brand-600 hover:bg-brand-500 text-white rounded-xl text-base font-bold">Sign in</button>
        <button id="btn-forgot" type="button" class="w-full min-h-11 text-sm text-slate-300 hover:text-white">Email me a password reset link</button>
      </form>`;
  }
  if (mode === "claim") {
    return `
      <p class="text-[11px] font-bold uppercase tracking-wider text-amber-300">First-time setup</p>
      <h2 class="text-xl font-bold text-white mt-2">Claim Managing Director access</h2>
      <p class="text-sm text-slate-300 mt-3 leading-relaxed">You are signed in as <strong class="text-white">${escapeHtml(actor().email)}</strong>. Only this Managing Director login can claim the board, and only once. It does not require a code change. Do this before other staff are added.</p>
      <label for="claim-name" class="block text-xs font-semibold text-slate-300 mt-4 mb-1">Your name</label>
      <input id="claim-name" type="text" value="Managing Director" class="w-full bg-surface-950 border border-slate-700 rounded-xl px-3.5 py-2.5 text-sm text-white focus:outline-none focus:border-brand-500">
      <button id="btn-claim-admin" type="button" class="mt-4 w-full py-2.5 bg-brand-600 hover:bg-brand-500 text-white rounded-xl text-sm font-bold">I am the Managing Director</button>
      <button id="btn-gate-signout" type="button" class="mt-3 w-full text-xs text-slate-400 hover:text-slate-200">Sign out</button>`;
  }
  if (mode === "denied") {
    return `
      <p class="text-[11px] font-bold uppercase tracking-wider text-red-300">No board access</p>
      <h2 class="text-xl font-bold text-white mt-2">This email is not on the staff list</h2>
      <p class="text-sm text-slate-300 mt-3 leading-relaxed"><strong class="text-white">${escapeHtml(actor().email)}</strong> can sign in, but a Managing Director has not added it. Ask them to open Staff on the board and add this email. You will not see tickets until then.</p>
      <button id="btn-gate-signout" type="button" class="mt-5 w-full py-2.5 bg-slate-800 hover:bg-slate-700 text-slate-200 rounded-xl text-sm font-semibold">Sign out</button>`;
  }
  return `
    <p class="text-[11px] font-bold uppercase tracking-wider text-red-300">Cloud setup</p>
    <h2 class="text-xl font-bold text-white mt-2">${escapeHtml(SYNC[mode]?.label || "Not connected")}</h2>
    <p class="text-sm text-slate-300 mt-3 leading-relaxed">${escapeHtml(SYNC[mode]?.banner || SYNC[mode]?.detail || "")}</p>
    <p class="text-sm mt-3"><a class="text-sky-400 underline" href="SETUP.md">Open SETUP.md</a></p>
    ${auth?.currentUser ? `<button id="btn-gate-signout" type="button" class="mt-4 text-xs text-slate-400 hover:text-slate-200">Sign out</button>` : ""}`;
}

function showInlineError(message) {
  const el = $("gate-error");
  if (!el) {
    showToast(message, "error");
    return;
  }
  el.textContent = message;
  el.classList.remove("hidden");
}

function showApp() {
  gateMode = "app";
  $("gate-screen").classList.add("hidden");
  $("app-shell").classList.remove("hidden");
  $("app-controls").classList.remove("hidden");
  $("app-controls").classList.add("flex");
  $("module-switcher")?.classList.remove("hidden");
  $("module-switcher")?.classList.add("inline-flex");
}

function applyRoleChrome() {
  const write = canWriteRole();
  const admin = currentRole === "admin";
  document.querySelectorAll(".needs-write").forEach((el) => el.classList.toggle("force-hidden", !write));
  document.querySelectorAll(".needs-admin").forEach((el) => el.classList.toggle("force-hidden", !admin));
  const name = currentDisplayName || actor().email;
  const sessionName = $("session-name");
  const sessionEmail = $("session-email");
  if (sessionName) sessionName.textContent = name;
  if (sessionEmail) sessionEmail.textContent = `${roleLabel(currentRole)} · ${actor().email}`;
  const mobile = $("mobile-session");
  if (mobile) mobile.textContent = `${name} · ${roleLabel(currentRole)} · ${actor().email}`;
  const diagUser = $("diag-user");
  if (diagUser && auth?.currentUser) diagUser.textContent = `${name} · ${roleLabel(currentRole)} · ${actor().email}`;
}

function stopListeners() {
  [unsubTickets, unsubProfile, unsubBoot, unsubStaff, unsubPos].forEach((unsub) => { if (unsub) unsub(); });
  unsubTickets = null;
  unsubProfile = null;
  unsubBoot = null;
  unsubStaff = null;
  unsubPos = null;
  poRecords = [];
  poListenError = "";
  projectsModule.stopListeners();
}

function decideAccess() {
  if (!access.profileReady || !access.bootstrapReady) {
    showGate("loading");
    setSync("connecting");
    return;
  }
  const err = access.profileError || access.bootstrapError;
  if (err) {
    handleCloudError(err);
    const code = String(err.code || "");
    if (code.includes("permission-denied")) showGate("rules");
    else if (code.includes("unavailable") || code.includes("network")) showGate("network");
    else if (code.includes("not-found") || code.includes("failed-precondition")) showGate("baddatabase");
    else showGate("network");
    return;
  }
  if (access.profile && ["admin", "coordinator", "eng_manager", "pic", "finance", "viewer"].includes(access.profile.role)) {
    enterApp(access.profile.role, access.profile.displayName);
    return;
  }
  const email = actor().email;
  if (access.bootstrap && access.bootstrap.email === email) {
    enterApp("admin", access.bootstrap.displayName);
    return;
  }
  appEntered = false;
  if (!access.bootstrap) {
    showGate(isMdClaimEmail(email) ? "claim" : "denied");
    setSync("staff");
    return;
  }
  showGate("denied");
  setSync("staff");
}

function enterApp(role, displayName) {
  currentRole = role;
  currentDisplayName = displayName || actor().email;
  const first = !appEntered;
  appEntered = true;
  showApp();
  applyRoleChrome();
  if (first) {
    setActiveModule(role === "pic" || role === "eng_manager" ? "projects" : "tickets");
    renderApp();
    if (!demoModeActive) {
      setSync("connecting");
      startTicketListener();
      startPoListener();
      if (role === "admin") watchStaff();
    } else {
      setSync("live");
    }
    projectsModule.startListeners();
  } else {
    projectsModule.render();
  }
}

function watchAccess(user) {
  if (unsubProfile) unsubProfile();
  if (unsubBoot) unsubBoot();
  access.profileReady = false;
  access.bootstrapReady = false;
  access.profile = null;
  access.bootstrap = null;
  access.profileError = null;
  access.bootstrapError = null;
  const email = user.email.toLowerCase();
  unsubProfile = onSnapshot(allowRef(email), (snap) => {
    access.profileReady = true;
    access.profileError = null;
    access.profile = snap.exists() ? snap.data() : null;
    if (access.profile?.displayName) currentDisplayName = access.profile.displayName;
    decideAccess();
  }, (error) => {
    access.profileReady = true;
    access.profileError = error;
    decideAccess();
  });
  unsubBoot = onSnapshot(bootRef(), (snap) => {
    access.bootstrapReady = true;
    access.bootstrapError = null;
    access.bootstrap = snap.exists() ? snap.data() : null;
    decideAccess();
  }, (error) => {
    access.bootstrapReady = true;
    access.bootstrapError = error;
    decideAccess();
  });
}

let ticketListenAttempt = 0;

function startTicketListener() {
  if (unsubTickets) unsubTickets();
  const attempt = ++ticketListenAttempt;
  unsubTickets = onSnapshot(ticketCollection(), (snap) => {
    ticketListenAttempt = 0;
    const rows = [];
    snap.forEach((docSnap) => rows.push({ id: docSnap.id, ...docSnap.data() }));
    rows.sort((a, b) => new Date(b.updatedAt || b.createdAt || 0) - new Date(a.updatedAt || a.createdAt || 0));
    tickets = rows;
    lastSync = new Date();
    const stamp = $("diag-last-sync");
    if (stamp) stamp.textContent = lastSync.toLocaleTimeString();
    setSync("connected");
    renderApp();
    if (canWriteRole()) rows.forEach((row) => { migrateOne(row); });
  }, (error) => {
    console.error(error);
    if (attempt < 5 && auth?.currentUser) {
      setTimeout(() => startTicketListener(), 400 * attempt);
      return;
    }
    handleCloudError(error);
  });
}

async function migrateOne(ticket) {
  if (!canWriteRole() || migrationAttempted.has(ticket.id)) return;
  if (!migrationPatch(ticket)) return;
  migrationAttempted.add(ticket.id);
  const who = actor();
  const now = new Date().toISOString();
  try {
    await runTransaction(db, async (tx) => {
      const snap = await tx.get(ticketRef(ticket.id));
      if (!snap.exists()) return;
      const server = snap.data();
      const patch = migrationPatch({ id: snap.id, ...server });
      if (!patch) return;
      if (!server.id) patch.id = snap.id;
      const summary = patch.columnId
        ? `Rev. 1 migration: ${stageName(server.columnId)} → ${stageName(patch.columnId)} (no fields removed)`
        : "Rev. 1 migration: old Completed kept and marked legacy (no fields removed)";
      const prior = Array.isArray(server.history) ? server.history : [];
      tx.update(ticketRef(ticket.id), {
        ...patch,
        updatedAt: now,
        updatedByEmail: who.email,
        updatedByName: who.name,
        history: [...prior.slice(-39), { at: now, byEmail: who.email, byName: who.name, summary }]
      });
    });
  } catch (err) {
    console.error("Rev. 1 migration skipped for", ticket.id, err);
  }
}

async function allocateBizId() {
  return runTransaction(db, async (tx) => {
    const ref = counterRef();
    const snap = await tx.get(ref);
    const floor = maxBizNumber(tickets.map((t) => t.id)) + 1;
    const stored = snap.exists() ? Number(snap.data().next) || 0 : 0;
    const next = Math.max(stored, floor);
    tx.set(ref, { next: next + 1 }, { merge: true });
    return formatBizId(next);
  });
}

async function syncSoFlags(ticket) {
  if (!ticket?.id) return;
  const id = poDocId(ticket.poNumber);
  if (!id) return;
  const patch = {
    poNumber: normalizePoNumber(ticket.poNumber),
    client: ticket.client || "",
    updatedAt: new Date().toISOString(),
    updatedBy: actor().email
  };
  if (ticket.ticketType === "DOWNPAYMENT" && ticket.dpCollected === true) {
    patch.dpCollectedForSo = true;
    patch.dpCollectedAt = ticket.dpCollectedAt || patch.updatedAt;
    patch.dpCollectedTicketId = ticket.id;
  }
  if (creditHoldTicked(ticket)) patch.creditHoldForSo = true;
  if (!patch.dpCollectedForSo && !patch.creditHoldForSo) return;
  await setDoc(doc(db, "artifacts", APP_ID, "public", "data", "pos", id), patch, { merge: true });
}

async function persistTicket(before, draft) {
  const now = new Date().toISOString();
  const who = actor();
  const next = { ...draft };
  if (String(next.emergencyApprover || "").trim() && !next.emergencyApprovedAt) next.emergencyApprovedAt = now;
  if (next.columnId === "BLOCKED") {
    next.isBlocked = true;
    if (!next.blockedAt) next.blockedAt = now;
  } else {
    next.isBlocked = false;
  }
  if (next.columnId === "RETURNED") next.missingItems = returnedItems(next);
  next.intakeSatisfied = intakeMissing(next).length === 0;
  next.updatedAt = now;
  next.updatedByEmail = who.email;
  next.updatedByName = who.name;

  applyStageClock(before, next, now);
  const gate = validateDraft(before, next, { tickets });
  if (!gate.ok) return { ok: false, gate };

  if (!before) {
    const id = await allocateBizId();
    next.id = id;
    next.createdAt = now;
    next.createdByEmail = who.email;
    next.createdByName = who.name;
    next.history = [{ at: now, byEmail: who.email, byName: who.name, summary: "Created the ticket" }];
    for (const key of disallowedFieldKeys(next)) delete next[key];
    await setDoc(ticketRef(id), cleanDoc(next));
    await syncSoFlags(next);
    return { ok: true, id, skipped: [] };
  }

  if (before) next.isTest = before.isTest === true;
  if (before && currentRole !== "admin") {
    next.dpWaived = before.dpWaived;
    next.dpWaiverReason = before.dpWaiverReason;
    next.dpWaivedBy = before.dpWaivedBy;
    next.dpWaivedAt = before.dpWaivedAt;
  }
  const entry = { at: now, byEmail: who.email, byName: who.name, summary: historySummary(before, next) };
  const skipped = await runTransaction(db, async (tx) => {
    const ref = ticketRef(before.id);
    const snap = await tx.get(ref);
    if (!snap.exists()) {
      const missing = new Error("This ticket was deleted.");
      missing.code = "missing";
      throw missing;
    }
    const server = snap.data();
    const { patch, skipped: skippedKeys } = mergePatch(
      server,
      before,
      next,
      MUTABLE_KEYS.filter((key) => key !== "intakeSatisfied")
    );
    for (const key of disallowedFieldKeys(next)) {
      if (Object.prototype.hasOwnProperty.call(server, key)) patch[key] = deleteField();
    }
    const merged = { ...server, ...patch };
    patch.intakeSatisfied = intakeMissing(merged).length === 0;
    patch.updatedAt = now;
    patch.updatedByEmail = who.email;
    patch.updatedByName = who.name;
    if (!server.id) patch.id = before.id;
    const prior = Array.isArray(server.history) ? server.history : [];
    patch.history = [...prior.slice(-39), entry];
    tx.update(ref, cleanDoc(patch));
    return skippedKeys;
  });
  await syncSoFlags(next);
  return { ok: true, id: before.id, skipped };
}

function watchStaff() {
  if (unsubStaff) unsubStaff();
  unsubStaff = onSnapshot(collection(db, "artifacts", APP_ID, "public", "data", "allowlist"), (snap) => {
    staffRows = [];
    snap.forEach((docSnap) => staffRows.push({ id: docSnap.id, ...docSnap.data() }));
    staffRows.sort((a, b) => a.id.localeCompare(b.id));
    renderStaff();
  }, (err) => console.error(err));
}

function renderStaff() {
  const list = $("staff-list");
  if (!list) return;
  if (!staffRows.length) {
    list.innerHTML = `<li class="text-slate-500">No staff entries yet.</li>`;
    return;
  }
  const mine = actor().email;
  list.innerHTML = staffRows.map((row) => `
    <li class="flex items-center justify-between gap-2 bg-surface-950 border border-slate-800 rounded-xl px-3 py-2">
      <div>
        <div class="font-semibold text-slate-100">${escapeHtml(row.displayName || row.email)}</div>
        <div class="text-[11px] text-slate-400">${escapeHtml(row.email)} · ${escapeHtml(roleLabel(row.role))}</div>
      </div>
      ${row.email === mine ? "" : `<button type="button" data-remove-staff="${escapeHtml(row.email)}" class="text-[11px] text-red-300 hover:text-red-200">Remove</button>`}
    </li>
  `).join("");
}

async function addStaff(event) {
  event.preventDefault();
  const email = $("staff-email").value.trim().toLowerCase();
  const name = $("staff-name").value.trim().slice(0, 79);
  const role = $("staff-role").value;
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    showToast("Enter a normal email address.", "warning");
    return;
  }
  try {
    await setDoc(allowRef(email), {
      email,
      role,
      displayName: name || email,
      createdAt: new Date().toISOString()
    });
    $("staff-form").reset();
    showToast(`${email} is on the staff list as ${roleLabel(role)}. They still need an email login under Authentication → Users.`, "success");
  } catch (err) {
    showToast(plainWriteError(err), "error");
  }
}

function startPoListener() {
  if (unsubPos) unsubPos();
  poListenError = "";
  unsubPos = onSnapshot(collection(db, "artifacts", APP_ID, "public", "data", "pos"), (snap) => {
    poListenError = "";
    poRecords = [];
    snap.forEach((docSnap) => poRecords.push({ id: docSnap.id, ...docSnap.data() }));
    if (!$("po-summary-modal").classList.contains("hidden")) renderPoSummary();
  }, (err) => {
    console.error(err);
    poListenError = "Purchase-order contract values could not be loaded. Publish the updated firestore.rules, then reload.";
    if (!$("po-summary-modal").classList.contains("hidden")) renderPoSummary();
  });
}

function sampleDrafts() {
  return sampleTicketDrafts();
}


function visibleTickets() {
  return tickets.map(displayTicket);
}

function getFilteredTickets() {
  const q = $("search-input").value.trim().toLowerCase();
  const dept = $("filter-dept").value;
  const coord = $("filter-coord").value;
  const prio = $("filter-priority").value;
  const poFilter = normalizePoNumber($("filter-po")?.value || "");
  const hasAny = q || dept !== "ALL" || coord !== "ALL" || prio !== "ALL" || poFilter || filterBlockersOnly || filterSlaOnly || filterOverdueOnly || standupFocusMode;
  $("btn-clear-filters").classList.toggle("hidden", !hasAny);
  syncPoFilterOptions();
  return visibleTickets().filter((t) => showArchived && currentRole === "admin" ? true : t.archived !== true).filter((t) => {
    const hay = `${t.id} ${t.title} ${t.client || ""} ${t.poNumber || ""} ${t.ticketType || ""} ${t.description || ""} ${t.blockerReason || ""} ${t.blockingParty || ""}`.toLowerCase();
    if (q && !hay.includes(q)) return false;
    if (dept !== "ALL" && t.sourceDept !== dept && t.targetDept !== dept) return false;
    if (coord !== "ALL" && t.coordinator !== coord) return false;
    if (prio !== "ALL" && t.priority !== prio) return false;
    if (poFilter && !poFilterMatches(t, poFilter)) return false;
    if (filterBlockersOnly && t.columnId !== "BLOCKED" && !t.isBlocked) return false;
    if (filterSlaOnly) {
      const sla = slaStatus(t);
      if (!sla || (sla.state !== "due" && sla.state !== "breached")) return false;
    }
    if (filterOverdueOnly) {
      const sla = slaStatus(t);
      if (!sla || sla.state !== "breached") return false;
    }
    if (standupFocusMode && t.priority !== "P1" && t.columnId !== "BLOCKED" && !t.isBlocked) return false;
    return true;
  });
}

function slaAlertRank(ticket) {
  const sla = slaStatus(ticket);
  if (sla?.state === "breached") return 0;
  if (sla?.state === "due") return 1;
  return 2;
}

function sortBySlaAlert(list) {
  return list
    .map((ticket, index) => ({ ticket, index }))
    .sort((a, b) => slaAlertRank(a.ticket) - slaAlertRank(b.ticket) || a.index - b.index)
    .map((row) => row.ticket);
}

function ticketsMatchingFiltersExceptOverdue() {
  const previous = filterOverdueOnly;
  filterOverdueOnly = false;
  const rows = getFilteredTickets();
  filterOverdueOnly = previous;
  $("btn-clear-filters").classList.toggle("hidden", !(
    $("search-input").value.trim()
    || $("filter-dept").value !== "ALL"
    || $("filter-coord").value !== "ALL"
    || $("filter-priority").value !== "ALL"
    || normalizePoNumber($("filter-po")?.value || "")
    || filterBlockersOnly
    || filterSlaOnly
    || filterOverdueOnly
    || standupFocusMode
  ));
  return rows;
}

function visibleBreachedCount() {
  return ticketsMatchingFiltersExceptOverdue().filter((ticket) => slaStatus(ticket)?.state === "breached").length;
}

function renderOverdueBanner() {
  const banner = $("sla-overdue-banner");
  const countEl = $("sla-overdue-count");
  const button = $("btn-filter-overdue");
  if (!banner || !countEl || !button) return;
  const count = visibleBreachedCount();
  if (count <= 0) {
    banner.classList.add("hidden");
    return;
  }
  banner.classList.remove("hidden");
  countEl.textContent = count === 1 ? "1 Overdue Ticket" : `${count} Overdue Tickets`;
  button.textContent = filterOverdueOnly ? "Show All" : "Filter Overdue";
}

function rememberSlaStates() {
  lastSlaStates = new Map(visibleTickets().map((ticket) => [ticket.id, slaStatus(ticket)?.state || ""]));
}

function slaStatesNeedRender() {
  for (const ticket of visibleTickets()) {
    const next = slaStatus(ticket)?.state || "";
    const prev = lastSlaStates.has(ticket.id) ? lastSlaStates.get(ticket.id) : next;
    if (next !== prev && (next === "due" || next === "breached" || prev === "due" || prev === "breached")) {
      return true;
    }
  }
  return false;
}

function poFilterMatches(ticket, poFilter) {
  const ticketPo = normalizePoNumber(ticket.poNumber);
  const needle = poFilter.toLowerCase();
  if (needle === "(so missing)" || needle === "so missing" || needle === "(po missing)" || needle === "missing") return !ticketPo;
  return ticketPo.toLowerCase().includes(needle);
}

function syncPoFilterOptions() {
  const list = $("filter-po-list");
  if (!list) return;
  const values = new Set();
  let missing = false;
  for (const ticket of visibleTickets()) {
    const po = normalizePoNumber(ticket.poNumber);
    if (po) values.add(po);
    else missing = true;
  }
  for (const record of poRecords) {
    const po = normalizePoNumber(record.poNumber);
    if (po) values.add(po);
  }
  const options = [...values].sort((a, b) => a.localeCompare(b));
  if (missing) options.push("(SO missing)");
  const html = options.map((po) => `<option value="${escapeHtml(po)}"></option>`).join("");
  if (list.dataset.sig !== html) {
    list.innerHTML = html;
    list.dataset.sig = html;
  }
}

function renderStats() {
  const rows = visibleTickets().filter((t) => (showArchived && currentRole === "admin") || t.archived !== true);
  const active = rows.filter((t) => t.columnId !== "DONE").length;
  const p1 = rows.filter((t) => t.priority === "P1" && t.columnId !== "DONE").length;
  const blocked = rows.filter((t) => t.columnId === "BLOCKED");
  const escalated = blocked.filter((t) => isEscalated(t)).length;
  $("stat-active").textContent = active;
  $("stat-p1").textContent = p1;
  $("stat-blocked").textContent = blocked.length;
  $("stat-done").textContent = rows.filter((t) => t.columnId === "DONE").length;
  const esc = $("stat-escalated");
  if (escalated) {
    esc.textContent = `${escalated} escalated to MD (over 48h)`;
    esc.classList.remove("hidden");
  } else {
    esc.classList.add("hidden");
  }
}

function renderMobileColumnTabs(filtered) {
  const container = $("mobile-col-tabs");
  if (currentView === "list") {
    container.classList.add("hidden");
    return;
  }
  container.classList.remove("hidden");
  const allActive = mobileActiveColumn === "ALL";
  let html = `<button type="button" data-mob-col="ALL" class="min-h-11 px-3 rounded-xl text-xs font-semibold whitespace-nowrap shrink-0 ${allActive ? "bg-brand-600 text-white shadow" : "bg-surface-900 text-slate-300 border border-slate-800"}">All (${filtered.length})</button>`;
  COLUMNS.forEach((col) => {
    const count = filtered.filter((t) => t.columnId === col.id).length;
    const active = mobileActiveColumn === col.id;
    html += `<button type="button" data-mob-col="${col.id}" class="min-h-11 px-3 rounded-xl text-xs font-semibold whitespace-nowrap shrink-0 flex items-center gap-1.5 ${active ? "bg-brand-600 text-white shadow" : "bg-surface-900 text-slate-300 border border-slate-800"}"><span class="w-1.5 h-1.5 rounded-full ${active ? "bg-white" : col.dot}"></span>${col.short} (${count})</button>`;
  });
  container.innerHTML = html;
}

function allowDrag() {
  return canWriteRole() && !window.matchMedia("(pointer: coarse)").matches;
}

function stageOptions(selected) {
  return COLUMNS.map((col) => `<option value="${col.id}" ${selected === col.id ? "selected" : ""}>${escapeHtml(col.full)}</option>`).join("");
}

function stageSelectHtml(ticketId, selected) {
  const write = canWriteRole();
  return `<label class="block">
    <span class="block text-[11px] font-semibold text-slate-400 mb-1">Move to stage</span>
    <select data-inline-stage="${escapeHtml(ticketId)}" ${write ? "" : "disabled"} aria-label="Move ${escapeHtml(ticketId)} to stage" class="w-full min-h-11 rounded-xl bg-surface-950 border border-slate-700 px-3 text-base text-slate-100">
      ${stageOptions(selected)}
    </select>
  </label>`;
}

function applyStageClock(before, next, now) {
  const origin = before?.columnId;
  if (next.columnId === "QUEUED" && !next.acceptedAt) next.acceptedAt = now;
  if (next.columnId === "IN_PROGRESS" && !next.dispatchedAt) next.dispatchedAt = now;
  if (origin === "BLOCKED" && next.columnId !== "BLOCKED" && before?.blockedAt) {
    const patch = stagePatch(before, next.columnId, now);
    if (patch.slaPausedMs !== undefined) next.slaPausedMs = patch.slaPausedMs;
  }
  if (next.poNumber) next.poDocId = poDocId(next.poNumber) || undefined;
}

function poChipHtml(ticket) {
  const po = normalizePoNumber(ticket.poNumber);
  if (!po) return `<span class="px-1.5 py-0.5 rounded-md text-[10px] font-bold bg-amber-500/20 text-amber-200 border border-amber-500/40">SO: missing</span>`;
  if (isPendingSo(po)) return `<span class="px-1.5 py-0.5 rounded-md text-[10px] font-bold bg-amber-500/15 text-amber-200 border border-amber-500/35">SO: ${escapeHtml(po)}</span>`;
  const chip = /^so\b/i.test(po) ? po : `SO ${po}`;
  return `<span class="px-1.5 py-0.5 rounded-md text-[10px] font-extrabold tracking-wide bg-sky-500/15 text-sky-100 border border-sky-500/40">${escapeHtml(chip)}</span>`;
}

function typeChipHtml(ticket) {
  const meta = ticketTypeMeta(ticket.ticketType);
  if (!meta) return `<span class="px-1.5 py-0.5 rounded-md text-[10px] font-semibold bg-slate-800 text-slate-400 border border-slate-700">Type: —</span>`;
  return `<span class="px-1.5 py-0.5 rounded-md text-[10px] font-bold bg-violet-500/15 text-violet-200 border border-violet-500/35">${escapeHtml(meta.short)}</span>`;
}

function rev2ChipRow(ticket) {
  const meta = ticketTypeMeta(ticket.ticketType);
  const amount = meta?.amount && isValidAmount(ticket.amount)
    ? `<span class="text-[11px] font-mono font-semibold text-emerald-200">${formatPeso(ticket.amount)} <span class="font-sans font-medium text-slate-500">VAT-inclusive</span></span>`
    : "";
  const retention = ticket.ticketType === "PROGRESS_BILLING" && ticket.retention === true
    ? `<span class="px-1.5 py-0.5 rounded-md text-[10px] font-bold bg-fuchsia-500/15 text-fuchsia-200 border border-fuchsia-500/35">Retention</span>`
    : "";
  const review = needsMdReview(ticket)
    ? `<span class="px-1.5 py-0.5 rounded-md text-[10px] font-bold bg-amber-500/20 text-amber-100 border border-amber-500/40">MD review</span>`
    : "";
  const voDue = voApprovalWarning(ticket)
    ? `<span class="px-1.5 py-0.5 rounded-md text-[10px] font-bold bg-amber-500/15 text-amber-200 border border-amber-500/35">VO approval due within 48h</span>`
    : "";
  const testBadge = ticket.isTest === true
    ? `<span class="px-1.5 py-0.5 rounded-md text-[10px] font-bold bg-slate-600 text-slate-100 border border-slate-500">TEST</span>`
    : "";
  const archivedBadge = ticket.archived === true
    ? `<span class="px-1.5 py-0.5 rounded-md text-[10px] font-bold bg-slate-800 text-slate-300 border border-slate-600">Archived</span>`
    : "";
  const sla = slaStatus(ticket);
  const slaBadge = `<span data-sla-for="${escapeHtml(ticket.id)}" class="${slaBadgeClass(sla)}">${slaBadgeInner(sla)}</span>`;
  return `<div class="flex flex-wrap items-center gap-1">${poChipHtml(ticket)}${typeChipHtml(ticket)}${testBadge}${archivedBadge}${retention}${review}${voDue}${slaBadge}</div>${amount ? `<div class="mt-1">${amount}</div>` : ""}`;
}

function slaAlertSurfaceClass(sla) {
  if (sla?.state === "breached") return "mcps-sla-breached";
  if (sla?.state === "due") return "mcps-sla-due";
  if (sla?.state === "paused") return "ring-1 ring-slate-500";
  return "";
}

function slaLeftBorderClass(ticket, sla) {
  if (sla?.state === "breached" || sla?.state === "due") return "border-l-4";
  const prioBorder = ticket.priority === "P1" ? "border-l-red-500" : ticket.priority === "P2" ? "border-l-amber-400" : "border-l-blue-400";
  return `border-l-[3px] ${prioBorder}`;
}

function renderCardHTML(t) {
  const sla = slaStatus(t);
  const prioBadge = t.priority === "P1"
    ? "bg-red-500/15 text-red-300 border-red-500/35"
    : t.priority === "P2"
      ? "bg-amber-500/15 text-amber-300 border-amber-500/35"
      : "bg-blue-500/15 text-blue-300 border-blue-500/35";
  const srcStyle = DEPT_STYLES[t.sourceDept] || "bg-slate-800 text-slate-300 border-slate-700";
  const tgtStyle = DEPT_STYLES[t.targetDept] || "bg-slate-800 text-slate-300 border-slate-700";
  const checklist = Array.isArray(t.checklist) ? t.checklist : [];
  const required = checklist.filter((item) => !item.legacy);
  const doneCount = required.filter((item) => item.done).length;
  const write = canWriteRole();
  const blockedLine = t.columnId === "BLOCKED" ? formatBlocked(t) : "";
  const escalated = isEscalated(t);
  const missing = t.columnId === "RETURNED" && Array.isArray(t.missingItems) ? t.missingItems : [];
  return `
    <article draggable="${allowDrag() ? "true" : "false"}" data-ticket-card="${escapeHtml(t.id)}"
      class="bg-surface-950/95 p-3 rounded-xl border ${t.columnId === "BLOCKED" ? "border-red-500/60 bg-red-950/15" : "border-slate-800"} ${slaLeftBorderClass(t, sla)} ${slaAlertSurfaceClass(sla)} shadow-sm hover:border-slate-600 transition-all space-y-2 cursor-grab">
      <div class="flex items-center justify-between gap-2">
        <span class="text-[10px] font-mono text-slate-400">${escapeHtml(t.id)}</span>
        <div class="flex items-center gap-1">
          ${t.legacyCompleted && t.columnId === "DONE" ? `<span class="px-1.5 py-0.5 rounded-md text-[10px] font-bold bg-slate-700 text-slate-200 border border-slate-600">Legacy</span>` : ""}
          ${escalated ? `<span class="px-1.5 py-0.5 rounded-md text-[10px] font-bold bg-red-600 text-white">Escalated to MD</span>` : ""}
          <span class="px-1.5 py-0.5 rounded-md text-[10px] font-bold border ${prioBadge}">${escapeHtml(t.priority || "—")}</span>
          <span class="px-1.5 py-0.5 rounded-md text-[10px] font-bold bg-surface-800 text-slate-200 border border-slate-700">${escapeHtml(t.coordinator || "—")}</span>
        </div>
      </div>
      <div>
        ${rev2ChipRow(t)}
        <h3 class="text-xs font-bold text-slate-100 leading-snug mt-1">${escapeHtml(t.title)}</h3>
        ${t.client ? `<p class="text-[10px] text-slate-400 mt-0.5">${escapeHtml(t.client)}</p>` : ""}
      </div>
      <div class="flex items-center gap-1.5 text-[10px]">
        <span class="px-1.5 py-0.5 rounded-md font-semibold border ${srcStyle}">${escapeHtml(t.sourceDept || "—")}</span>
        <i class="fa-solid fa-arrow-right text-[9px] text-slate-500"></i>
        <span class="px-1.5 py-0.5 rounded-md font-semibold border ${tgtStyle}">${escapeHtml(t.targetDept || "—")}</span>
      </div>
      ${required.length ? `<div class="flex items-center gap-2"><div class="flex-1 h-1.5 bg-slate-800 rounded-full overflow-hidden"><div class="h-full ${doneCount === required.length ? "bg-emerald-400" : "bg-sky-400"}" style="width:${Math.round((doneCount / required.length) * 100)}%"></div></div><span class="text-[10px] font-mono text-slate-400">${doneCount}/${required.length}</span></div>` : ""}
      ${missing.length ? `<ul class="text-[10px] text-fuchsia-200 bg-fuchsia-950/40 border border-fuchsia-500/30 rounded-lg px-2 py-1.5 space-y-0.5">${missing.map((item) => `<li>• ${escapeHtml(item)}</li>`).join("")}</ul>` : ""}
      ${t.columnId === "BLOCKED" ? `<div class="px-2 py-1.5 bg-red-950/60 border border-red-500/35 rounded-lg text-[10px] text-red-100 space-y-0.5"><div class="font-semibold">${escapeHtml(t.blockingParty || "Blocking party not named")}</div><div>${escapeHtml(t.blockerReason || "")}</div><div class="text-red-200">${escapeHtml(blockedLine)}${t.unblockBy ? ` · target ${escapeHtml(t.unblockBy)}` : ""}</div></div>` : ""}
      ${t.updatedByName ? `<p class="text-[10px] text-slate-500">Updated by ${escapeHtml(t.updatedByName)}</p>` : ""}
      ${write ? `<div class="pt-2 border-t border-slate-800/80 space-y-2">
        ${stageSelectHtml(t.id, t.columnId)}
        <div class="flex items-center gap-2">
          <button type="button" data-action="edit" data-id="${escapeHtml(t.id)}" class="min-h-11 flex-1 px-3 bg-surface-800 hover:bg-surface-700 text-slate-100 rounded-xl text-sm font-semibold border border-slate-700" title="Edit">Edit</button>
          ${currentRole === "admin" ? `<button type="button" data-action="delete" data-id="${escapeHtml(t.id)}" class="min-h-11 min-w-11 px-3 text-slate-300 hover:text-red-300 rounded-xl border border-slate-700" title="Delete" aria-label="Delete ${escapeHtml(t.id)}"><i class="fa-solid fa-trash-can"></i></button>` : ""}
        </div>
      </div>` : ""}
    </article>`;
}

function slaBadgeClass(sla) {
  if (!sla || !sla.label) return "hidden";
  if (sla.state === "paused") {
    return "px-1.5 py-0.5 rounded-md text-[10px] font-bold bg-slate-700/80 text-slate-300 border border-slate-500";
  }
  if (sla.state === "breached") {
    return "mcps-sla-pill-breached inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full text-[10px] font-bold";
  }
  if (sla.state === "due") {
    return "mcps-sla-pill-due inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full text-[10px] font-bold";
  }
  return "hidden";
}

function slaBadgeInner(sla) {
  if (!sla || !sla.label) return "";
  const icon = sla.state === "breached"
    ? `<i class="fa-solid fa-triangle-exclamation" aria-hidden="true"></i>`
    : sla.state === "due"
      ? `<i class="fa-solid fa-clock" aria-hidden="true"></i>`
      : "";
  return `${icon}${icon ? " " : ""}${escapeHtml(sla.label)}`;
}

function applySlaSurfaceClasses(el, sla) {
  if (!el) return;
  el.classList.remove("mcps-sla-breached", "mcps-sla-due", "ring-1", "ring-red-500", "ring-amber-400", "ring-slate-500");
  const alertClass = slaAlertSurfaceClass(sla);
  if (alertClass) el.classList.add(...alertClass.split(" "));
}

function refreshSlaBadges() {
  if (slaStatesNeedRender()) {
    renderApp();
    return;
  }
  const byId = new Map(visibleTickets().map((ticket) => [ticket.id, ticket]));
  document.querySelectorAll("[data-sla-for]").forEach((badge) => {
    const ticket = byId.get(badge.dataset.slaFor);
    const sla = ticket ? slaStatus(ticket) : null;
    badge.innerHTML = slaBadgeInner(sla);
    badge.className = slaBadgeClass(sla);
    applySlaSurfaceClasses(badge.closest("[data-ticket-card], [data-ticket-row], [data-ticket-list-card]"), sla);
  });
  renderOverdueBanner();
  rememberSlaStates();
}

function columnScrollers() {
  return [...document.querySelectorAll("#board-container [data-column-id] > .overflow-y-auto")];
}

function captureScroll() {
  return {
    y: window.scrollY,
    kanban: $("kanban-view") ? $("kanban-view").scrollTop : 0,
    list: $("list-view") ? $("list-view").scrollTop : 0,
    columns: columnScrollers().map((el) => ({
      id: el.parentElement && el.parentElement.dataset.columnId,
      top: el.scrollTop
    }))
  };
}

function restoreScroll(saved) {
  if (!saved) return;
  window.scrollTo(0, saved.y);
  const kanban = $("kanban-view");
  const list = $("list-view");
  if (kanban) kanban.scrollTop = saved.kanban;
  if (list) list.scrollTop = saved.list;
  for (const column of saved.columns) {
    if (!column.id) continue;
    const el = document.querySelector(`#board-container [data-column-id="${CSS.escape(column.id)}"] > .overflow-y-auto`);
    if (el) el.scrollTop = column.top;
  }
}

function renderBoard(filtered) {
  const container = $("board-container");
  const write = canWriteRole();
  const columns = [];
  COLUMNS.forEach((col) => {
    const colTickets = sortBySlaAlert(filtered.filter((t) => t.columnId === col.id));
    const narrow = window.innerWidth < 1400;
    const hiddenOnMobile = narrow && mobileActiveColumn !== "ALL" && mobileActiveColumn !== col.id;
    const colEl = document.createElement("div");
    colEl.dataset.columnId = col.id;
    colEl.className = `kanban-col w-full min-w-0 bg-surface-900/75 rounded-2xl border ${col.accent} p-3 flex flex-col ${hiddenOnMobile ? "hidden" : "flex"}`;
    colEl.innerHTML = `
      <div class="flex items-center justify-between pb-2.5 mb-2.5 border-b border-slate-800/90 gap-2">
        <div class="min-w-0">
          <p class="text-[10px] font-bold uppercase tracking-wider text-slate-400">${escapeHtml(col.kicker)}</p>
          <h2 class="text-[12px] font-bold text-slate-100 leading-tight" title="${escapeHtml(col.full)}">${escapeHtml(col.title)}</h2>
        </div>
        <div class="flex items-center gap-1.5 shrink-0">
          <span class="${col.badge} px-2 py-0.5 rounded-full text-[10px] font-bold font-mono">${colTickets.length}</span>
          ${write ? `<button type="button" data-quick-add="${col.id}" title="Add to ${escapeHtml(col.full)}" aria-label="Add to ${escapeHtml(col.full)}" class="min-h-11 min-w-11 rounded-xl bg-surface-800 hover:bg-surface-700 text-slate-200"><i class="fa-solid fa-plus"></i></button>` : ""}
        </div>
      </div>
      <div class="flex-1 space-y-2.5 overflow-y-auto min-h-[140px]">
        ${colTickets.length ? colTickets.map(renderCardHTML).join("") : `<div class="h-24 border border-dashed border-slate-800 rounded-xl flex items-center justify-center text-[11px] text-slate-500">No requests here</div>`}
      </div>`;
    if (write) {
      colEl.addEventListener("dragover", (e) => {
        e.preventDefault();
        colEl.classList.add("column-drag-over");
      });
      colEl.addEventListener("dragleave", () => colEl.classList.remove("column-drag-over"));
      colEl.addEventListener("drop", (e) => {
        e.preventDefault();
        colEl.classList.remove("column-drag-over");
        const id = e.dataTransfer.getData("text/plain") || draggedTicketId;
        if (id) moveTicketToStage(id, col.id);
      });
    }
    columns.push(colEl);
  });
  container.replaceChildren(...columns);
}

function listCardHTML(t) {
  const write = canWriteRole();
  const blockedNote = t.columnId === "BLOCKED" ? formatBlocked(t) : "";
  const sla = slaStatus(t);
  return `<article data-ticket-list-card="${escapeHtml(t.id)}" class="bg-surface-950 border border-slate-800 ${slaLeftBorderClass(t, sla)} ${slaAlertSurfaceClass(sla)} rounded-2xl p-3 space-y-2">
    <div class="flex items-center justify-between gap-2">
      <span class="font-mono text-[11px] text-slate-400">${escapeHtml(t.id)}</span>
      <span class="text-[11px] font-bold text-slate-200">${escapeHtml(t.priority || "—")} · ${escapeHtml(t.coordinator || "—")}</span>
    </div>
    ${rev2ChipRow(t)}
    <h3 class="text-sm font-bold text-slate-100">${escapeHtml(t.title)}</h3>
    <p class="text-xs text-slate-400">${t.client ? `${escapeHtml(t.client)} · ` : ""}${escapeHtml(blockedNote || t.description || "")}</p>
    <p class="text-[11px] text-slate-500">${escapeHtml(t.sourceDept || "—")} → ${escapeHtml(t.targetDept || "—")}${t.legacyCompleted && t.columnId === "DONE" ? " · Legacy" : ""}</p>
    ${write ? stageSelectHtml(t.id, t.columnId) : ""}
    <div class="flex gap-2">
      ${write ? `<button type="button" data-action="edit" data-id="${escapeHtml(t.id)}" class="min-h-11 flex-1 rounded-xl bg-surface-800 border border-slate-700 text-sm font-semibold">Edit</button>` : ""}
      ${currentRole === "admin" ? `<button type="button" data-action="delete" data-id="${escapeHtml(t.id)}" class="min-h-11 min-w-11 rounded-xl border border-slate-700 text-slate-300" aria-label="Delete ${escapeHtml(t.id)}"><i class="fa-solid fa-trash-can"></i></button>` : ""}
    </div>
  </article>`;
}

function renderListView(filtered) {
  const tbody = $("list-tbody");
  const cards = $("list-cards");
  const write = canWriteRole();
  const rows = sortBySlaAlert(filtered);
  if (!rows.length) {
    tbody.innerHTML = `<tr><td colspan="6" class="py-12 text-center text-slate-500">No matching requests found.</td></tr>`;
    if (cards) cards.innerHTML = `<p class="py-12 text-center text-slate-500">No matching requests found.</p>`;
    return;
  }
  if (cards) cards.innerHTML = rows.map(listCardHTML).join("");
  tbody.innerHTML = rows.map((t) => {
    const prioBadge = t.priority === "P1"
      ? "bg-red-500/15 text-red-300 border-red-500/35"
      : t.priority === "P2"
        ? "bg-amber-500/15 text-amber-300 border-amber-500/35"
        : "bg-blue-500/15 text-blue-300 border-blue-500/35";
    const srcStyle = DEPT_STYLES[t.sourceDept] || "bg-slate-800 text-slate-300 border-slate-700";
    const tgtStyle = DEPT_STYLES[t.targetDept] || "bg-slate-800 text-slate-300 border-slate-700";
    const blockedNote = t.columnId === "BLOCKED" ? formatBlocked(t) : "";
    const sla = slaStatus(t);
    return `
      <tr data-ticket-row="${escapeHtml(t.id)}" class="hover:bg-surface-850/70 ${slaAlertSurfaceClass(sla)}">
        <td class="py-3 px-4 whitespace-nowrap">
          <div class="flex items-center gap-2">
            <span class="font-mono text-slate-400 text-[11px]">${escapeHtml(t.id)}</span>
            <span class="px-1.5 py-0.5 rounded text-[10px] font-bold border ${prioBadge}">${escapeHtml(t.priority || "—")}</span>
            ${t.legacyCompleted && t.columnId === "DONE" ? `<span class="px-1.5 py-0.5 rounded text-[10px] font-bold bg-slate-700 text-slate-200">Legacy</span>` : ""}
          </div>
        </td>
        <td class="py-3 px-4 max-w-xs">
          <div class="mb-1">${rev2ChipRow(t)}</div>
          <div class="font-bold text-slate-100 truncate">${escapeHtml(t.title)}</div>
          <div class="text-[11px] text-slate-400 truncate">${t.client ? `${escapeHtml(t.client)} · ` : ""}${blockedNote ? escapeHtml(blockedNote) : escapeHtml(t.description || "—")}</div>
        </td>
        <td class="py-3 px-4 whitespace-nowrap">
          <span class="px-1.5 py-0.5 rounded font-semibold border text-[10px] ${srcStyle}">${escapeHtml(t.sourceDept || "—")}</span>
          <i class="fa-solid fa-arrow-right text-[9px] text-slate-500 mx-1"></i>
          <span class="px-1.5 py-0.5 rounded font-semibold border text-[10px] ${tgtStyle}">${escapeHtml(t.targetDept || "—")}</span>
        </td>
        <td class="py-3 px-4 whitespace-nowrap"><span class="px-2 py-0.5 rounded-md bg-surface-800 border border-slate-700 font-semibold text-[11px]">${escapeHtml(t.coordinator || "—")}</span></td>
        <td class="py-3 px-4 whitespace-nowrap">
          <select data-inline-stage="${escapeHtml(t.id)}" ${write ? "" : "disabled"} aria-label="Move ${escapeHtml(t.id)} to stage" class="min-h-11 bg-surface-950 border border-slate-700 rounded-lg px-2 text-sm text-slate-200 max-w-[220px]">
            ${stageOptions(t.columnId)}
          </select>
        </td>
        <td class="py-3 px-4 whitespace-nowrap text-right">
          ${write ? `<button type="button" data-action="edit" data-id="${escapeHtml(t.id)}" class="min-h-11 min-w-11 text-slate-200 hover:text-white" aria-label="Edit ${escapeHtml(t.id)}"><i class="fa-solid fa-pen-to-square"></i></button>` : ""}
          ${currentRole === "admin" ? `<button type="button" data-action="delete" data-id="${escapeHtml(t.id)}" class="min-h-11 min-w-11 text-slate-300 hover:text-red-300" aria-label="Delete ${escapeHtml(t.id)}"><i class="fa-solid fa-trash-can"></i></button>` : ""}
        </td>
      </tr>`;
  }).join("");
}

function renderApp() {
  if (!$("search-input")) return;
  const saved = captureScroll();
  renderStats();
  const filtered = getFilteredTickets();
  renderOverdueBanner();
  renderMobileColumnTabs(filtered);
  if (currentView === "board") {
    $("kanban-view").classList.remove("hidden");
    $("list-view").classList.add("hidden");
    renderBoard(filtered);
  } else {
    $("kanban-view").classList.add("hidden");
    $("list-view").classList.remove("hidden");
    renderListView(filtered);
  }
  restoreScroll(saved);
  requestAnimationFrame(() => restoreScroll(saved));
  rememberSlaStates();
}

function showGateModal(ticket, target, gate) {
  pendingGate = { id: ticket.id, stage: target };
  $("gate-title").textContent = "This move is not allowed yet";
  $("gate-hint").textContent = gate.hint || "Add the missing items, then try again.";
  $("gate-missing-list").innerHTML = (gate.missing || []).map((item) => `<li class="flex gap-2"><span class="text-amber-300">•</span><span>${escapeHtml(item)}</span></li>`).join("");
  $("gate-modal").classList.remove("hidden");
}

function showFormGate(gate) {
  const box = $("form-gate-hint");
  const items = (gate.missing || []).map((item) => `• ${item}`).join("\n");
  box.textContent = `${gate.hint}\n${items}`;
  box.classList.remove("hidden");
  box.scrollIntoView({ block: "nearest" });
}

async function moveTicketToStage(ticketId, target) {
  if (!canWriteRole()) {
    showToast("You have view-only access. Ask the Managing Director if you need to edit tickets.", "warning");
    renderApp();
    return;
  }
  const before = tickets.find((t) => t.id === ticketId);
  if (!before) return;
  const shown = displayTicket(before);
  if (shown.columnId === target || before.columnId === target) {
    renderApp();
    return;
  }
  const draft = { ...before, ...stagePatch(before, target, new Date().toISOString()) };
  const check = canMove(before, target, { tickets });
  if (!check.ok) {
    showGateModal(before, target, check);
    renderApp();
    return;
  }
  try {
    const result = await persistTicket(before, draft);
    if (!result.ok) {
      showGateModal(before, target, result.gate);
      renderApp();
      return;
    }
    if (result.skipped.includes("columnId")) {
      showToast("Someone else already moved this ticket. Your move was not applied. Their other edits were kept.", "warning");
    } else if (result.skipped.length) {
      showToast(`Moved ${before.id}. Someone else had changed ${result.skipped.join(", ")}, so those fields were left as they are.`, "warning");
    } else {
      showToast(`Moved ${before.id} → ${stageName(target)}`, "success");
    }
  } catch (err) {
    if (String(err?.code || "").includes("unavailable")) handleCloudError(err);
    showToast(plainWriteError(err), "error");
    renderApp();
  }
}

function syncStageSections() {
  const stage = $("form-stage").value;
  const priority = $("form-priority").value;
  const type = $("form-ticket-type").value;
  const meta = ticketTypeMeta(type);
  const legacy = !type;
  const billable = legacy || !meta || meta.billable;
  $("blocker-section").classList.toggle("hidden", stage !== "BLOCKED");
  $("billing-section").classList.toggle("hidden", stage !== "DONE" || !billable);
  $("emergency-section").classList.toggle("hidden", priority !== "P1");
  $("form-amount-wrap").classList.toggle("hidden", !meta || meta.amount === "no");
  $("form-proof-wrap").classList.toggle("hidden", !meta?.billable);
  $("form-retention-wrap").classList.toggle("hidden", type !== "PROGRESS_BILLING");
  $("form-recoup-wrap").classList.toggle("hidden", type !== "PROGRESS_BILLING");
  $("form-dp-wrap").classList.toggle("hidden", type !== "DOWNPAYMENT");
  $("form-waiver-wrap").classList.toggle("hidden", type !== "MOBILIZATION" || currentRole !== "admin");
  $("form-quote-wrap").classList.toggle("hidden", false);
  $("form-quote-req").classList.toggle("hidden", !meta?.quoteRequired);
  $("form-vo-wrap").classList.toggle("hidden", type !== "VARIATION_ORDER");
  $("form-completion-wrap").classList.toggle("hidden", !meta || meta.billable);
  $("form-is-test").disabled = Boolean(editingBaseline);
  if (type === "DOWNPAYMENT") $("form-proof-type").value = "SIGNED_SO_PO";
  const poRequired = Boolean(meta && !meta.poOptional);
  $("form-po-req").classList.toggle("hidden", !poRequired);
  const poHelp = $("form-po-help");
  if (!meta) poHelp.textContent = "Existing ticket. Choose a type when you know it. The SO Number can stay blank until then.";
  else if (type === "P1_EMERGENCY") poHelp.textContent = "Optional until the SO arrives. You can enter SO-PENDING. Older tickets may say P1-PENDING.";
  else if (type === "BUDGET_REQUEST") poHelp.textContent = "Optional. Use an SO Number for job-related cash advances, or leave it blank for general expenses.";
  else if (type === "PERMITS_ACCREDITATION") poHelp.textContent = "Optional. Attach an SO Number when the permit or bond belongs to a job, or leave it blank for a general accreditation.";
  else if (meta.poOptional) poHelp.textContent = "Optional for pre-award work. Quote No. is required.";
  else poHelp.textContent = "Required. One SO Number can hold several tickets.";
  const amountLabel = document.querySelector("label[for='form-amount']");
  if (amountLabel) {
    amountLabel.textContent = meta?.amount === "close" && stage !== "DONE"
      ? "Amount (VAT-inclusive, ₱) — required to close"
      : "Amount (VAT-inclusive, ₱) *";
  }
  const proof = proofLabel($("form-proof-type").value || PROOF_TYPES[0]);
  $("form-proof-label").textContent = meta?.billable ? `Stage 5 proof received (${proof})` : "Signed COCA received";
  $("form-proof-date-label").textContent = "Date received";
  const amount = Number($("form-amount").value);
  const p1Vo = type === "VARIATION_ORDER" && priority === "P1";
  $("form-vo-warning").classList.toggle("hidden", !p1Vo);
  $("form-approval-req").classList.toggle("hidden", p1Vo || type !== "VARIATION_ORDER");
  $("form-md-review").classList.toggle("hidden", !needsMdReview({ ticketType: type, amount }));
  const raw = editingBaseline;
  if (stage === "BLOCKED" && raw) {
    const view = { ...raw, blockedAt: raw.blockedAt, columnId: "BLOCKED" };
    $("form-blocked-duration").textContent = formatBlocked(view) || "";
  } else {
    $("form-blocked-duration").textContent = "";
  }
}

function readForm() {
  const before = editingBaseline;
  const type = $("form-ticket-type").value;
  const meta = ticketTypeMeta(type);
  const draft = {
    ...(before || {}),
    title: $("form-title").value.trim(),
    client: $("form-client").value.trim(),
    sourceDept: $("form-source-dept").value,
    targetDept: $("form-target-dept").value,
    coordinator: $("form-coordinator").value,
    priority: $("form-priority").value,
    columnId: $("form-stage").value,
    description: $("form-description").value.trim(),
    sourceEmail: $("form-source-email").value.trim(),
    emergencyApprover: $("form-emergency-approver").value.trim(),
    checklist: editingChecklist.map((item) => ({
      label: item.label,
      done: Boolean(item.done),
      ...(item.legacy ? { legacy: true } : {})
    })),
    blockingParty: $("form-blocking-party").value.trim(),
    blockerReason: $("form-blocker-reason").value.trim(),
    unblockBy: $("form-unblock-by").value,
    cocaReceived: $("form-coca").checked,
    cocaReceivedAt: $("form-coca-date").value,
    rfbSubmitted: $("form-rfb").checked,
    rfbSubmittedAt: $("form-rfb-date").value
  };
  const po = normalizePoNumber($("form-po").value);
  if (!type) {
    delete draft.ticketType;
    if (po) draft.poNumber = po;
    else if (!before || !normalizePoNumber(before.poNumber)) delete draft.poNumber;
    else draft.poNumber = "";
    if (!before || before.amount === undefined) delete draft.amount;
    else draft.amount = before.amount;
    if (!before || before.proofType === undefined) delete draft.proofType;
    else draft.proofType = before.proofType;
    if (!before || before.retention === undefined) delete draft.retention;
    else draft.retention = before.retention;
    if (!before || before.clientApprovalRef === undefined) delete draft.clientApprovalRef;
    else draft.clientApprovalRef = before.clientApprovalRef;
    if (!before || before.completionNote === undefined) delete draft.completionNote;
    else draft.completionNote = before.completionNote;
    return draft;
  }
  draft.ticketType = type;
  draft.poNumber = po;
  draft.quoteNo = $("form-quote").value.trim();
  if (!draft.quoteNo) delete draft.quoteNo;
  if (meta && meta.amount !== "no") {
    const raw = $("form-amount").value.trim();
    draft.amount = raw === "" ? undefined : Number(raw);
  } else {
    delete draft.amount;
  }
  if (type === "PROGRESS_BILLING") {
    draft.retention = $("form-retention").checked;
    const recoup = $("form-dp-recouped").value.trim();
    if (recoup === "") delete draft.dpRecouped;
    else draft.dpRecouped = Number(recoup);
  } else {
    delete draft.retention;
    delete draft.dpRecouped;
  }
  if (type === "DOWNPAYMENT") {
    draft.proofType = "SIGNED_SO_PO";
    draft.dpCollected = $("form-dp-collected").checked;
    draft.dpCollectedAt = $("form-dp-collected-at").value;
    if (!draft.dpCollected) delete draft.dpCollectedAt;
  } else {
    delete draft.dpCollected;
    delete draft.dpCollectedAt;
  }
  if (meta?.billable && type !== "DOWNPAYMENT") {
    const proof = $("form-proof-type").value;
    draft.proofType = PROOF_TYPES.includes(proof) ? proof : PROOF_TYPES[0];
  } else if (!meta?.billable) {
    delete draft.proofType;
  }
  if (type === "VARIATION_ORDER") draft.clientApprovalRef = $("form-client-approval").value.trim();
  else delete draft.clientApprovalRef;
  if (type === "MOBILIZATION" && currentRole === "admin" && $("form-dp-waived").checked) {
    draft.dpWaived = true;
    draft.dpWaiverReason = $("form-dp-waiver-reason").value.trim();
    draft.dpWaivedBy = actor().email;
    draft.dpWaivedAt = before?.dpWaivedAt || new Date().toISOString();
  } else if (type !== "MOBILIZATION") {
    delete draft.dpWaived;
    delete draft.dpWaiverReason;
    delete draft.dpWaivedBy;
    delete draft.dpWaivedAt;
  }
  if (!before) draft.isTest = $("form-is-test").checked;
  else draft.isTest = before.isTest === true;
  const note = $("form-completion-note").value.trim();
  if (note) draft.completionNote = note;
  else delete draft.completionNote;
  return draft;
}

function refreshFormHint() {
  const gate = validateDraft(editingBaseline, readForm(), { tickets });
  const box = $("form-gate-hint");
  if (gate.ok && !gate.hint) {
    box.classList.add("hidden");
    box.textContent = "";
    return;
  }
  if (gate.ok) {
    box.textContent = gate.hint;
    box.classList.remove("hidden");
    return;
  }
  showFormGate(gate);
}

function renderFormChecklist() {
  const exempt = checklistExemptType($("form-ticket-type").value);
  const title = $("form-checklist-title");
  const hint = $("form-checklist-hint");
  const optional = $("form-checklist-optional");
  if (title) title.textContent = exempt ? "Department checklist" : "Mandatory inputs for this department";
  if (hint) hint.textContent = exempt ? "Optional for this ticket type" : "All ticked before leaving Intake";
  if (optional) optional.classList.toggle("hidden", !exempt);
  $("form-checklist-items").innerHTML = editingChecklist.map((item, idx) => `
    <label class="flex items-center gap-3 min-h-11 p-2 rounded-lg bg-surface-900 border border-slate-800 cursor-pointer">
      <input type="checkbox" data-check-idx="${idx}" ${item.done ? "checked" : ""} class="w-5 h-5 accent-brand-500 shrink-0">
      <span class="text-[11px] ${item.done ? "text-slate-400 line-through" : "text-slate-200"}">${escapeHtml(item.label)}${item.legacy ? ` <span class="text-slate-500">(kept from earlier checklist)</span>` : ""}</span>
    </label>
  `).join("") || `<p class="text-[11px] text-slate-500">Choose Sales, Tech, Finance, or Admin to see that department's ${exempt ? "checklist" : "mandatory inputs"}.</p>`;
}

function renderHistory(ticket) {
  const audit = $("ticket-audit");
  const box = $("ticket-history");
  if (!ticket) {
    audit.classList.add("hidden");
    box.classList.add("hidden");
    return;
  }
  const created = ticket.createdByName || ticket.createdByEmail;
  const updated = ticket.updatedByName || ticket.updatedByEmail;
  audit.classList.remove("hidden");
  audit.innerHTML = `
    <p>${created ? `Created by ${escapeHtml(created)}${ticket.createdAt ? ` · ${escapeHtml(new Date(ticket.createdAt).toLocaleString())}` : ""}` : "Created before sign-in was added."}</p>
    <p>${updated ? `Last updated by ${escapeHtml(updated)}${ticket.updatedAt ? ` · ${escapeHtml(new Date(ticket.updatedAt).toLocaleString())}` : ""}` : ""}</p>`;
  const history = Array.isArray(ticket.history) ? [...ticket.history].reverse().slice(0, 8) : [];
  if (!history.length) {
    box.classList.add("hidden");
    return;
  }
  box.classList.remove("hidden");
  box.innerHTML = `<p class="text-[11px] font-bold text-slate-300">History</p>` + history.map((entry) => `
    <p class="text-[11px] text-slate-400"><span class="text-slate-200">${escapeHtml(entry.byName || entry.byEmail || "Staff")}</span> · ${escapeHtml(entry.summary || "Saved")} · ${entry.at ? escapeHtml(new Date(entry.at).toLocaleString()) : ""}</p>
  `).join("");
}

function openTicketModal(ticketId = null, presetStage = null) {
  if (!canWriteRole()) {
    showToast("You have view-only access.", "warning");
    return;
  }
  const form = $("ticket-form");
  form.reset();
  $("form-gate-hint").classList.add("hidden");
  if (ticketId) {
    const raw = tickets.find((t) => t.id === ticketId);
    if (!raw) return;
    editingBaseline = JSON.parse(JSON.stringify(raw));
    const view = displayTicket(raw);
    $("ticket-id").value = raw.id;
    $("modal-title").innerHTML = `<i class="fa-solid fa-pen-to-square text-brand-400"></i> Edit <span class="font-mono text-xs text-slate-400">${escapeHtml(raw.id)}</span>`;
    $("form-title").value = raw.title || "";
    $("form-client").value = raw.client || "";
    $("form-source-email").value = raw.sourceEmail || "";
    $("form-source-dept").value = raw.sourceDept || "SALES";
    $("form-target-dept").value = raw.targetDept || "TECH";
    $("form-stage").value = presetStage || view.columnId || "INTAKE";
    $("form-coordinator").value = raw.coordinator || "SC1";
    $("form-priority").value = raw.priority || "P2";
    $("form-description").value = raw.description || "";
    $("form-emergency-approver").value = raw.emergencyApprover || "";
    $("form-blocking-party").value = raw.blockingParty || "";
    $("form-blocker-reason").value = raw.blockerReason || "";
    $("form-unblock-by").value = raw.unblockBy || "";
    $("form-coca").checked = Boolean(raw.cocaReceived);
    $("form-coca-date").value = raw.cocaReceivedAt || "";
    $("form-rfb").checked = Boolean(raw.rfbSubmitted);
    $("form-rfb-date").value = raw.rfbSubmittedAt || "";
    renderTypeOptions(raw.ticketType || "", !raw.ticketType);
    $("form-po").value = raw.poNumber || "";
    $("form-amount").value = isValidAmount(raw.amount) ? String(raw.amount) : "";
    $("form-proof-type").value = PROOF_TYPES.includes(raw.proofType) ? raw.proofType : PROOF_TYPES[0];
    $("form-retention").checked = raw.retention === true;
    $("form-client-approval").value = raw.clientApprovalRef || "";
    $("form-completion-note").value = raw.completionNote || "";
    editingChecklist = mergeChecklist(raw.sourceDept || "SALES", raw.checklist, raw.ticketType);
    $("form-quote").value = raw.quoteNo || "";
    $("form-is-test").checked = raw.isTest === true;
    $("form-dp-collected").checked = raw.dpCollected === true;
    $("form-dp-collected-at").value = raw.dpCollectedAt || "";
    $("form-dp-recouped").value = isValidAmount(raw.dpRecouped) ? String(raw.dpRecouped) : "";
    $("form-dp-waived").checked = raw.dpWaived === true;
    $("form-dp-waiver-reason").value = raw.dpWaiverReason || "";
    renderHistory(raw);
  } else {
    editingBaseline = null;
    $("ticket-id").value = "";
    $("modal-title").innerHTML = `<i class="fa-solid fa-square-plus text-brand-400"></i> New BizOps Request`;
    $("form-stage").value = presetStage || "INTAKE";
    $("form-priority").value = "P2";
    $("form-source-dept").value = "SALES";
    $("form-target-dept").value = "TECH";
    renderTypeOptions("", false);
    $("form-po").value = "";
    $("form-amount").value = "";
    $("form-proof-type").value = PROOF_TYPES[0];
    $("form-retention").checked = false;
    $("form-client-approval").value = "";
    $("form-completion-note").value = "";
    editingChecklist = mergeChecklist("SALES", [], "");
    $("form-quote").value = "";
    $("form-is-test").checked = false;
    $("form-dp-collected").checked = false;
    $("form-dp-collected-at").value = "";
    $("form-dp-recouped").value = "";
    $("form-dp-waived").checked = false;
    $("form-dp-waiver-reason").value = "";
    renderHistory(null);
  }
  syncStageSections();
  renderFormChecklist();
  refreshFormHint();
  $("ticket-modal").classList.remove("hidden");
  $("form-title").focus();
}

async function handleTicketSubmit(event) {
  event.preventDefault();
  if (!canWriteRole()) return;
  const draft = readForm();
    const gate = validateDraft(editingBaseline, draft, { tickets });
  if (!gate.ok) {
    showFormGate(gate);
    return;
  }
  const button = $("btn-save-ticket");
  button.disabled = true;
  try {
    const result = await persistTicket(editingBaseline, draft);
    if (!result.ok) {
      showFormGate(result.gate);
      return;
    }
    closeModal("ticket-modal");
    if (result.skipped.length) {
      showToast(`Saved ${result.id}. Someone else changed ${result.skipped.join(", ")} while you were editing, so those fields were left as they are.`, "warning");
    } else {
      showToast(editingBaseline ? `Updated ${result.id} for everyone.` : `Created ${result.id} and synced it.`, "success");
    }
  } catch (err) {
    if (String(err?.code || "").includes("unavailable")) handleCloudError(err);
    showToast(plainWriteError(err), "error");
  } finally {
    button.disabled = false;
  }
}

function openMoveModal(ticketId) {
  const raw = tickets.find((t) => t.id === ticketId);
  if (!raw) return;
  const view = displayTicket(raw);
  $("move-modal-subtitle").textContent = `${raw.id} · ${raw.title}`;
  $("move-modal-options").innerHTML = COLUMNS.map((col) => {
    const current = view.columnId === col.id;
    return `<button type="button" data-exec-move="${col.id}" data-move-ticket="${escapeHtml(raw.id)}" class="w-full min-h-12 text-left px-3 rounded-xl border text-sm font-semibold flex items-center justify-between ${current ? "bg-brand-600/20 border-brand-500 text-brand-300" : "bg-surface-950 border-slate-800 text-slate-200 hover:bg-surface-800"}"><span class="flex items-center gap-2"><span class="w-2 h-2 rounded-full ${col.dot}"></span>${escapeHtml(col.full)}</span>${current ? `<i class="fa-solid fa-check"></i>` : ""}</button>`;
  }).join("");
  $("move-modal").classList.remove("hidden");
}

function openConfirm(title, message, okLabel, onConfirm) {
  $("confirm-title").textContent = title;
  $("confirm-message").textContent = message;
  $("btn-confirm-ok").textContent = okLabel || "Confirm";
  pendingConfirm = onConfirm;
  $("confirm-modal").classList.remove("hidden");
}

function closeModal(modalId) {
  $(modalId).classList.add("hidden");
}

async function deleteTicket(ticketId) {
  if (currentRole !== "admin") {
    showToast("Only the Managing Director can delete a ticket.", "warning");
    return;
  }
  const previous = tickets.slice();
  tickets = tickets.filter((t) => t.id !== ticketId);
  renderApp();
  try {
    await deleteDoc(ticketRef(ticketId));
    showToast(`${ticketId} deleted for everyone.`, "info");
  } catch (err) {
    tickets = previous;
    renderApp();
    showToast(plainWriteError(err), "error");
  }
}

async function runCloudSelfTest() {
  const output = $("selftest-output");
  const button = $("btn-run-selftest");
  output.classList.remove("hidden");
  output.className = "p-3 rounded-xl border text-[11px] leading-relaxed bg-slate-950 border-slate-700 text-slate-300";
  output.textContent = "Writing a private ping, reading it back, then deleting it…";
  button.disabled = true;
  if (!db || !auth?.currentUser) {
    output.className = "p-3 rounded-xl border text-[11px] leading-relaxed bg-red-950/50 border-red-500/40 text-red-200";
    output.textContent = "Sign in first. The self-test does not run for a signed-out browser.";
    button.disabled = false;
    return;
  }
  const ref = diagRef(auth.currentUser.uid);
  try {
    await setDoc(ref, { at: new Date().toISOString(), by: actor().email, ping: true });
    const snap = await getDoc(ref);
    await deleteDoc(ref);
    if (!snap.exists()) throw new Error("The ping write did not show up on a read.");
    output.className = "p-3 rounded-xl border text-[11px] leading-relaxed bg-emerald-950/50 border-emerald-500/40 text-emerald-200";
    output.textContent = "Passed. This login can write and read its own diagnostic record, and the ping was deleted. No ticket was changed.";
    setSync("connected");
  } catch (err) {
    output.className = "p-3 rounded-xl border text-[11px] leading-relaxed bg-red-950/50 border-red-500/40 text-red-200";
    output.textContent = plainWriteError(err);
    if (String(err?.code || "").includes("permission-denied") || String(err?.code || "").includes("unavailable") || String(err?.code || "").includes("not-found")) {
      handleCloudError(err);
    }
  } finally {
    button.disabled = false;
  }
}

async function copyRules() {
  try {
    const response = await fetch("firestore.rules");
    if (!response.ok) throw new Error("missing");
    const text = await response.text();
    if (navigator.clipboard?.writeText) await navigator.clipboard.writeText(text);
    else copyTextFallback(text);
    showToast("Copied the security rules. In Firebase open Databases & Storage → Firestore → Rules, paste over the editor, and click Publish.", "success");
  } catch (_) {
    showToast("Could not copy automatically. Open the firestore.rules file in this project and paste it into Firestore → Rules → Publish.", "warning");
  }
}

function copyTextFallback(text) {
  const area = document.createElement("textarea");
  area.value = text;
  area.style.position = "fixed";
  area.style.opacity = "0";
  document.body.appendChild(area);
  area.select();
  try { document.execCommand("copy"); } catch (_) { /* ignore */ }
  area.remove();
}

function exportBackupJSON() {
  const blob = new Blob([JSON.stringify(tickets, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `mcps-bizops-backup-${new Date().toISOString().slice(0, 10)}.json`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
  showToast("Backup JSON downloaded. Existing cloud tickets were not changed.", "success");
}

function updateTimerUI() {
  const mins = Math.floor(standupSeconds / 60);
  const secs = standupSeconds % 60;
  const display = $("standup-timer-display");
  const bar = $("standup-progress-bar");
  display.textContent = `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
  bar.style.width = `${(standupSeconds / 600) * 100}%`;
  if (standupSeconds <= 120) {
    display.className = "px-3.5 py-2 bg-red-600/25 border border-red-500/60 rounded-xl font-mono text-xl font-bold text-red-200 min-w-[92px] text-center tracking-wider animate-pulse";
    bar.className = "h-full bg-red-400 transition-all duration-1000";
  } else {
    display.className = "px-3.5 py-2 bg-indigo-600/25 border border-indigo-500/50 rounded-xl font-mono text-xl font-bold text-indigo-100 min-w-[92px] text-center tracking-wider";
    bar.className = "h-full bg-indigo-400 transition-all duration-1000";
  }
}

function playSoftChime() {
  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    [523.25, 659.25, 783.99].forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.value = freq;
      gain.gain.setValueAtTime(0.08, ctx.currentTime + i * 0.14);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + i * 0.14 + 0.5);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(ctx.currentTime + i * 0.14);
      osc.stop(ctx.currentTime + i * 0.14 + 0.55);
    });
  } catch (_) { /* autoplay can block the chime */ }
}

function toggleStandupTimer() {
  const button = $("btn-timer-toggle");
  if (isTimerRunning) {
    clearInterval(standupInterval);
    isTimerRunning = false;
    button.textContent = "Resume";
    return;
  }
  isTimerRunning = true;
  button.textContent = "Pause";
  standupInterval = setInterval(() => {
    if (standupSeconds > 0) {
      standupSeconds -= 1;
      updateTimerUI();
      return;
    }
    clearInterval(standupInterval);
    isTimerRunning = false;
    button.textContent = "Start Timer";
    playSoftChime();
    showToast("10-minute standup is done.", "info");
  }, 1000);
}

function resetStandupTimer() {
  clearInterval(standupInterval);
  isTimerRunning = false;
  standupSeconds = 600;
  $("btn-timer-toggle").textContent = "Start Timer";
  updateTimerUI();
}

function setViewMode(mode) {
  currentView = mode;
  const boardOn = mode === "board";
  $("btn-view-board").className = boardOn
    ? "min-h-11 px-3 rounded-lg text-xs font-semibold bg-slate-800 text-white shadow-sm transition flex items-center gap-1.5"
    : "min-h-11 px-3 rounded-lg text-xs font-medium text-slate-400 hover:text-slate-200 transition flex items-center gap-1.5";
  $("btn-view-list").className = boardOn
    ? "min-h-11 px-3 rounded-lg text-xs font-medium text-slate-400 hover:text-slate-200 transition flex items-center gap-1.5"
    : "min-h-11 px-3 rounded-lg text-xs font-semibold bg-slate-800 text-white shadow-sm transition flex items-center gap-1.5";
  $("btn-mob-view-board").className = boardOn
    ? "min-h-11 rounded-xl text-xs font-semibold bg-slate-800 text-white border border-slate-700 flex items-center justify-center gap-1.5"
    : "min-h-11 rounded-xl text-xs font-medium bg-surface-950 text-slate-400 border border-slate-800 flex items-center justify-center gap-1.5";
  $("btn-mob-view-list").className = boardOn
    ? "min-h-11 rounded-xl text-xs font-medium bg-surface-950 text-slate-400 border border-slate-800 flex items-center justify-center gap-1.5"
    : "min-h-11 rounded-xl text-xs font-semibold bg-slate-800 text-white border border-slate-700 flex items-center justify-center gap-1.5";
  renderApp();
}

function toggleBlockerFilter() {
  filterBlockersOnly = !filterBlockersOnly;
  const button = $("btn-filter-blockers");
  button.className = filterBlockersOnly
    ? "col-span-2 sm:col-span-1 min-h-11 px-3 bg-red-600 text-white rounded-xl text-xs font-bold whitespace-nowrap flex items-center justify-center gap-1.5 transition shadow"
    : "col-span-2 sm:col-span-1 min-h-11 px-3 bg-surface-950 border border-slate-800 text-slate-300 hover:border-red-500/50 rounded-xl text-xs font-medium whitespace-nowrap flex items-center justify-center gap-1.5 transition";
  renderApp();
}

function resetFilters() {
  $("search-input").value = "";
  if ($("filter-po")) $("filter-po").value = "";
  $("filter-dept").value = "ALL";
  $("filter-coord").value = "ALL";
  $("filter-priority").value = "ALL";
  filterBlockersOnly = false;
  filterSlaOnly = false;
  filterOverdueOnly = false;
  standupFocusMode = false;
  const slaButton = $("btn-filter-sla");
  if (slaButton) slaButton.className = "col-span-2 sm:col-span-1 min-h-11 px-3 bg-surface-950 border border-slate-800 text-slate-300 hover:border-amber-500/50 rounded-xl text-xs font-medium whitespace-nowrap flex items-center justify-center gap-1.5 transition";
  mobileActiveColumn = "ALL";
  $("btn-filter-blockers").className = "col-span-2 sm:col-span-1 min-h-11 px-3 bg-surface-950 border border-slate-800 text-slate-300 hover:border-red-500/50 rounded-xl text-xs font-medium whitespace-nowrap flex items-center justify-center gap-1.5 transition";
  renderApp();
}

function renderTypeOptions(selected, allowBlank) {
  const blank = allowBlank
    ? `<option value="">Type: —</option>`
    : `<option value="" disabled selected>Select a type</option>`;
  $("form-ticket-type").innerHTML = blank + TICKET_TYPES.map((row) => `<option value="${row.id}">${escapeHtml(row.label)}</option>`).join("");
  $("form-ticket-type").required = !allowBlank;
  if (selected) $("form-ticket-type").value = selected;
}

function fillSelects() {
  $("form-proof-type").innerHTML = PROOF_TYPES.map((id) => `<option value="${id}">${escapeHtml(PROOF_LABELS[id] || id)}</option>`).join("");
  renderTypeOptions("", false);
  $("filter-coord").innerHTML = `<option value="ALL">All Coordinators</option>` + COORDINATORS.map((c) => `<option value="${c.id}">${escapeHtml(c.label)}</option>`).join("");
  $("form-coordinator").innerHTML = COORDINATORS.map((c) => `<option value="${c.id}">${escapeHtml(c.label)}</option>`).join("");
  $("form-stage").innerHTML = COLUMNS.map((c) => `<option value="${c.id}">${escapeHtml(c.full)}</option>`).join("");
  const deptOptions = DEPARTMENTS.map((dept) => `<option value="${dept}">${escapeHtml(dept[0] + dept.slice(1).toLowerCase())}</option>`).join("");
  $("form-source-dept").innerHTML = deptOptions;
  $("form-target-dept").innerHTML = deptOptions;
  $("form-target-dept").value = "TECH";
}

function handleWorkspaceClick(event) {
  const quickAdd = event.target.closest("[data-quick-add]");
  if (quickAdd) {
    openTicketModal(null, quickAdd.dataset.quickAdd);
    return;
  }
  const actionBtn = event.target.closest("[data-action]");
  if (!actionBtn) return;
  const { action, id } = actionBtn.dataset;
  if (action === "move") openMoveModal(id);
  else if (action === "edit") openTicketModal(id);
  else if (action === "delete") {
    openConfirm(`Delete ${id}?`, "This removes the ticket for every staff member. Only the Managing Director can do this.", "Delete", () => deleteTicket(id));
  }
}

async function doSignIn() {
  const email = $("signin-email").value.trim();
  const password = $("signin-password").value;
  const button = $("signin-submit");
  button.disabled = true;
  try {
    await signInWithEmailAndPassword(auth, email, password);
  } catch (err) {
    showInlineError(plainAuthError(err));
  } finally {
    button.disabled = false;
  }
}

async function doForgot() {
  const email = $("signin-email")?.value.trim();
  if (!email) {
    showInlineError("Type your email first, then ask for the reset link.");
    return;
  }
  try {
    await sendPasswordResetEmail(auth, email);
    showToast("If that email has an account, Firebase will send a reset link. Check the inbox.", "info");
  } catch (err) {
    showInlineError(plainAuthError(err));
  }
}

async function doClaim() {
  const button = $("btn-claim-admin");
  const name = ($("claim-name")?.value || "Managing Director").trim().slice(0, 79) || "Managing Director";
  const user = auth.currentUser;
  const email = user.email.toLowerCase();
  if (!isMdClaimEmail(email)) {
    showToast("Only the Managing Director's own login can claim this board.", "warning");
    return;
  }
  button.disabled = true;
  try {
    await setDoc(bootRef(), {
      email,
      adminUid: user.uid,
      displayName: name,
      claimedAt: new Date().toISOString()
    });
    try {
      await setDoc(allowRef(email), {
        email,
        role: "admin",
        displayName: name,
        createdAt: new Date().toISOString()
      });
    } catch (err) {
      console.error(err);
    }
    currentDisplayName = name;
    showToast("You are the Managing Director for this board. Add the coordinators from Staff after their logins exist.", "success");
  } catch (err) {
    const code = String(err?.code || "");
    if (code.includes("already-exists") || code.includes("permission-denied")) {
      showToast("Managing Director access was already claimed. Ask that person to add your email on the Staff list.", "warning");
    } else {
      showToast(plainWriteError(err), "error");
    }
    button.disabled = false;
  }
}

async function doSignOut() {
  stopListeners();
  appEntered = false;
  currentRole = null;
  currentDisplayName = "";
  tickets = [];
  gateMode = "";
  try { await signOut(auth); } catch (_) { /* local state is already cleared */ }
  showGate("signin");
  setSync("signedout");
}

function openPoSummary() {
  $("mobile-drawer").classList.add("hidden");
  $("po-summary-modal").classList.remove("hidden");
  renderPoSummary();
}

function renderPoSummary() {
  const body = $("po-summary-body");
  if (!body) return;
  const activeField = document.activeElement;
  if (activeField && activeField.closest("#po-summary-body") && activeField.matches("input, textarea")) return;
  const rows = summarizePurchaseOrders(visibleTickets(), poRecords);
  const write = canWriteRole();
  const banner = poListenError
    ? `<p class="rounded-xl border border-amber-500/40 bg-amber-950/40 p-3 text-amber-100">${escapeHtml(poListenError)}</p>`
    : "";
  if (!rows.length) {
    body.innerHTML = `${banner}<p class="text-slate-400">No sales orders yet. Tickets with an SO Number show up here, and a coordinator can set the contract value.</p>`;
    return;
  }
  body.innerHTML = banner + rows.map((row) => {
    const active = normalizePoNumber($("filter-po").value).toLowerCase() === row.poNumber.toLowerCase();
    const title = row.missing ? "SO missing" : row.poNumber;
    const statusClass = row.status === "Complete"
      ? "bg-emerald-500/15 text-emerald-200 border-emerald-500/40"
      : "bg-slate-800 text-slate-200 border-slate-600";
    const contractLine = row.contractValue === null
      ? "Not set"
      : formatPeso(row.contractValue);
    const unbilledLine = row.unbilled === null ? "Set a contract value" : formatPeso(row.unbilled);
    const warning = row.over
      ? `<p class="text-[11px] font-semibold text-red-200 bg-red-950/50 border border-red-500/40 rounded-lg px-2 py-1.5">Billed exceeds contract value plus approved variation orders.</p>`
      : "";
    const pending = row.pendingVo > 0
      ? `<p class="text-[11px] text-amber-200">P1 variation orders still awaiting a client reference: ${formatPeso(row.pendingVo)}. They are not in the approved total yet.</p>`
      : "";
    const editor = write && !row.missing
      ? `<form data-po-form="${escapeHtml(row.poNumber)}" class="grid grid-cols-1 sm:grid-cols-[1fr_1fr_auto] gap-2 pt-1">
          <label class="block text-[11px] text-slate-300">Client
            <input data-po-client type="text" maxlength="199" value="${escapeHtml(row.client || "")}" class="mt-1 w-full bg-surface-950 border border-slate-700 rounded-xl px-3 text-slate-100">
          </label>
          <label class="block text-[11px] text-slate-300">Contract value (VAT-inclusive, ₱)
            <input data-po-value type="number" min="0" step="0.01" inputmode="decimal" value="${row.contractValue === null ? "" : String(row.contractValue)}" class="mt-1 w-full bg-surface-950 border border-slate-700 rounded-xl px-3 text-slate-100">
          </label>
          <button type="submit" class="sm:self-end min-h-11 px-3 bg-brand-600 hover:bg-brand-500 text-white rounded-xl text-xs font-bold">Save</button>
        </form>`
      : (write ? `<p class="text-[11px] text-slate-500">Add an SO Number on the ticket before a contract value can be stored.</p>` : `<p class="text-[11px] text-slate-500">View only.</p>`);
    const updated = row.updatedBy ? `<p class="text-[10px] text-slate-500">Contract last set by ${escapeHtml(row.updatedBy)}</p>` : "";
    return `<article class="bg-surface-950 border ${active ? "border-sky-500/50" : "border-slate-800"} rounded-2xl p-3 space-y-2">
      <div class="flex items-start justify-between gap-2">
        <div>
          <h4 class="text-sm font-bold text-white">${escapeHtml(title)}</h4>
          <p class="text-[11px] text-slate-400">${row.client ? escapeHtml(row.client) : "No client yet"} · ${row.ticketCount} ticket${row.ticketCount === 1 ? "" : "s"}</p>
        </div>
        <span class="px-2 py-0.5 rounded-full text-[10px] font-bold border ${statusClass}">${escapeHtml(row.status)}</span>
      </div>
      <p class="text-[11px] text-slate-300">${escapeHtml(row.stageLabel)}</p>
      <dl class="grid grid-cols-2 gap-x-3 gap-y-1.5">
        <div><dt class="text-[10px] uppercase tracking-wide text-slate-500">Contract value (VAT-inclusive, ₱)</dt><dd class="font-mono text-slate-100">${escapeHtml(contractLine)}</dd></div>
        <div><dt class="text-[10px] uppercase tracking-wide text-slate-500">Approved VOs (VAT-inclusive, ₱)</dt><dd class="font-mono text-slate-100">${formatPeso(row.approvedVo)}</dd></div>
        <div><dt class="text-[10px] uppercase tracking-wide text-slate-500">Billed to date</dt><dd class="font-mono text-emerald-200">${formatPeso(row.billed)}</dd></div>
        <div><dt class="text-[10px] uppercase tracking-wide text-slate-500">DP billed</dt><dd class="font-mono text-sky-200">${formatPeso(row.dpBilled || 0)}</dd></div>
        <div><dt class="text-[10px] uppercase tracking-wide text-slate-500">DP recouped</dt><dd class="font-mono text-sky-100">${formatPeso(row.dpRecouped || 0)}</dd></div>
        <div><dt class="text-[10px] uppercase tracking-wide text-slate-500">Retention billed</dt><dd class="font-mono text-fuchsia-200">${formatPeso(row.retentionBilled)}</dd></div>
        <div class="col-span-2"><dt class="text-[10px] uppercase tracking-wide text-slate-500">Unbilled (contract + approved VOs − billed)</dt><dd class="font-mono text-slate-100">${escapeHtml(unbilledLine)}</dd></div>
      </dl>
      ${warning}
      ${pending}
      <p class="text-[10px] text-slate-500">Complete only when every billable ticket on this SO Number is in Stage 5. Billed to date includes Stage 5 downpayment, progress billing, supply, PMS, repair, and P1 amounts, minus DP recouped. Retention stays inside the progress-billing part and is also shown on its own.</p>
      ${updated}
      ${editor}
    </article>`;
  }).join("");
}

async function savePoContract(poNumber, client, rawValue) {
  if (!canWriteRole()) {
    showToast("You have view-only access.", "warning");
    return;
  }
  const po = normalizePoNumber(poNumber);
  const id = poDocId(po);
  if (!id) {
    showToast("That SO Number cannot be stored. Avoid the ~ character.", "warning");
    return;
  }
  const contractValue = Number(String(rawValue).trim());
  if (!isValidAmount(contractValue)) {
    showToast("Contract value (VAT-inclusive, ₱) must be zero or more.", "warning");
    return;
  }
  try {
    await setDoc(doc(db, "artifacts", APP_ID, "public", "data", "pos", id), {
      poNumber: po,
      client: String(client || "").trim().slice(0, 199),
      contractValue,
      updatedAt: new Date().toISOString(),
      updatedBy: actor().email
    });
    showToast(`Saved the contract value for ${po}.`, "success");
  } catch (err) {
    showToast(plainWriteError(err), "error");
  }
}

function setActiveModule(mod) {
  currentModule = mod === "projects" ? "projects" : "tickets";
  const projOn = currentModule === "projects";
  $("tickets-workspace")?.classList.toggle("hidden", projOn);
  $("projects-view")?.classList.toggle("hidden", !projOn);

  const btnT = $("btn-mod-tickets");
  const btnP = $("btn-mod-projects");
  if (btnT) {
    btnT.setAttribute("aria-selected", String(!projOn));
    btnT.className = !projOn
      ? "min-h-10 px-2.5 sm:px-3.5 rounded-lg text-xs font-semibold bg-slate-800 text-white shadow-sm transition flex items-center gap-1.5 whitespace-nowrap"
      : "min-h-10 px-2.5 sm:px-3.5 rounded-lg text-xs font-medium text-slate-400 hover:text-slate-200 transition flex items-center gap-1.5 whitespace-nowrap";
  }
  if (btnP) {
    btnP.setAttribute("aria-selected", String(projOn));
    btnP.className = projOn
      ? "min-h-10 px-2.5 sm:px-3.5 rounded-lg text-xs font-semibold bg-[#1B1B72] text-white shadow-sm transition flex items-center gap-1.5 whitespace-nowrap"
      : "min-h-10 px-2.5 sm:px-3.5 rounded-lg text-xs font-medium text-slate-400 hover:text-slate-200 transition flex items-center gap-1.5 whitespace-nowrap";
  }
  if (projOn) projectsModule.render();
}

function jumpToTicketsByJo(joNumber) {
  setActiveModule("tickets");
  resetFilters();
  if ($("search-input")) $("search-input").value = joNumber || "";
  renderApp();
  showToast(`Filtered Ticket Board for ${joNumber}`, "info");
}

const projectsModule = initProjectsModule({
  $,
  firestore: { collection, doc, onSnapshot, setDoc, updateDoc, deleteDoc, writeBatch },
  getDb: () => db,
  getAppId: () => APP_ID,
  getRole: () => currentRole,
  getActor: () => demoModeActive ? { email: demoUserEmail, name: currentDisplayName || demoUserEmail } : actor(),
  showToast,
  plainWriteError,
  jumpToTicketsByJo,
  isDemoMode: () => demoModeActive
});

function bindEvents() {
  $("gate-card").addEventListener("submit", (event) => {
    if (event.target.id === "signin-form") {
      event.preventDefault();
      doSignIn();
    }
  });
  $("gate-card").addEventListener("click", (event) => {
    if (event.target.closest("#btn-forgot")) doForgot();
    if (event.target.closest("#btn-claim-admin")) doClaim();
    if (event.target.closest("#btn-gate-signout")) doSignOut();
  });

  $("btn-mod-tickets")?.addEventListener("click", () => setActiveModule("tickets"));
  $("btn-mod-projects")?.addEventListener("click", () => setActiveModule("projects"));
  projectsModule.bindEvents();
  $("btn-signout").addEventListener("click", doSignOut);
  $("btn-signout-mobile").addEventListener("click", doSignOut);
  $("btn-new-desktop").addEventListener("click", () => openTicketModal());
  $("btn-new-mobile").addEventListener("click", () => openTicketModal());
  $("btn-mobile-menu").addEventListener("click", () => $("mobile-drawer").classList.toggle("hidden"));

  const openDiag = () => {
    $("mobile-drawer").classList.add("hidden");
    $("diagnostics-modal").classList.remove("hidden");
    setSync(document.getElementById("sync-label").textContent === "Connected to cloud" ? "connected" : currentSyncState());
  };
  $("btn-sync-status").addEventListener("click", openDiag);
  $("btn-diagnostics-desktop").addEventListener("click", openDiag);
  $("btn-diagnostics-mobile").addEventListener("click", openDiag);
  $("btn-open-fix-banner").addEventListener("click", openDiag);

  const openStaff = () => {
    $("mobile-drawer").classList.add("hidden");
    $("staff-modal").classList.remove("hidden");
  };
  $("btn-staff").addEventListener("click", openStaff);
  $("btn-staff-mobile").addEventListener("click", openStaff);

  const openSOP = () => {
    $("mobile-drawer").classList.add("hidden");
    $("sop-modal").classList.remove("hidden");
  };
  $("btn-sop-desktop").addEventListener("click", openSOP);
  $("btn-sop-mobile").addEventListener("click", openSOP);

  const toggleStandup = () => {
    $("mobile-drawer").classList.add("hidden");
    $("standup-banner").classList.toggle("hidden");
  };
  $("btn-standup-desktop").addEventListener("click", toggleStandup);
  $("btn-standup-mobile").addEventListener("click", toggleStandup);
  $("btn-standup-close").addEventListener("click", () => {
    $("standup-banner").classList.add("hidden");
    standupFocusMode = false;
    renderApp();
  });
  $("btn-timer-toggle").addEventListener("click", toggleStandupTimer);
  $("btn-timer-reset").addEventListener("click", resetStandupTimer);
  $("btn-standup-focus").addEventListener("click", (event) => {
    standupFocusMode = !standupFocusMode;
    event.currentTarget.className = standupFocusMode
      ? "min-h-11 px-3 bg-amber-500 text-slate-950 rounded-lg text-xs font-bold transition flex items-center gap-1.5 shadow"
      : "min-h-11 px-3 bg-surface-800 hover:bg-surface-700 text-indigo-200 border border-indigo-500/40 rounded-lg text-xs font-semibold transition flex items-center gap-1.5";
    renderApp();
  });

  $("btn-view-board").addEventListener("click", () => setViewMode("board"));
  $("btn-view-list").addEventListener("click", () => setViewMode("list"));
  $("btn-mob-view-board").addEventListener("click", () => { setViewMode("board"); $("mobile-drawer").classList.add("hidden"); });
  $("btn-mob-view-list").addEventListener("click", () => { setViewMode("list"); $("mobile-drawer").classList.add("hidden"); });

  $("kpi-active").addEventListener("click", resetFilters);
  $("kpi-p1").addEventListener("click", () => {
    $("filter-priority").value = $("filter-priority").value === "P1" ? "ALL" : "P1";
    renderApp();
  });
  $("kpi-blocked").addEventListener("click", toggleBlockerFilter);
  $("kpi-done").addEventListener("click", () => { mobileActiveColumn = "DONE"; renderApp(); });
  $("search-input").addEventListener("input", renderApp);
  $("filter-po").addEventListener("input", renderApp);
  $("btn-po-summary").addEventListener("click", openPoSummary);
  $("filter-dept").addEventListener("change", renderApp);
  $("filter-coord").addEventListener("change", renderApp);
  $("filter-priority").addEventListener("change", renderApp);
  $("btn-filter-blockers").addEventListener("click", toggleBlockerFilter);
  $("btn-filter-sla").addEventListener("click", () => {
    filterSlaOnly = !filterSlaOnly;
    $("btn-filter-sla").className = filterSlaOnly
      ? "col-span-2 sm:col-span-1 min-h-11 px-3 bg-amber-500 text-slate-950 rounded-xl text-xs font-bold whitespace-nowrap flex items-center justify-center gap-1.5 transition"
      : "col-span-2 sm:col-span-1 min-h-11 px-3 bg-surface-950 border border-slate-800 text-slate-300 hover:border-amber-500/50 rounded-xl text-xs font-medium whitespace-nowrap flex items-center justify-center gap-1.5 transition";
    renderApp();
  });
  $("btn-filter-overdue")?.addEventListener("click", () => {
    filterOverdueOnly = !filterOverdueOnly;
    renderApp();
  });
  $("btn-toggle-kpis").addEventListener("click", () => {
    const open = $("kpi-section").classList.toggle("is-open");
    $("btn-toggle-kpis").textContent = open ? "Hide stats" : "Show stats";
    $("btn-toggle-kpis").setAttribute("aria-expanded", String(open));
  });
  $("btn-toggle-filters").addEventListener("click", () => {
    const open = $("filter-controls").classList.toggle("is-open");
    $("btn-toggle-filters").textContent = open ? "Hide filters" : "Show filters";
    $("btn-toggle-filters").setAttribute("aria-expanded", String(open));
  });
  $("btn-show-archived").addEventListener("click", () => {
    if (currentRole !== "admin") return;
    showArchived = !showArchived;
    $("btn-show-archived").textContent = showArchived ? "Hide archived" : "Show archived";
    renderApp();
  });
  $("btn-clear-dry-run").addEventListener("click", clearDryRun);
  $("btn-clear-filters").addEventListener("click", resetFilters);
  $("mobile-col-tabs").addEventListener("click", (event) => {
    const button = event.target.closest("[data-mob-col]");
    if (!button) return;
    mobileActiveColumn = button.dataset.mobCol;
    renderApp();
  });

  $("board-container").addEventListener("click", handleWorkspaceClick);
  $("list-view").addEventListener("click", handleWorkspaceClick);
  $("board-container").addEventListener("dragstart", (event) => {
    if (event.target.closest("button, select, a, input, label")) {
      event.preventDefault();
      return;
    }
    const card = event.target.closest("[data-ticket-card]");
    if (!card || card.getAttribute("draggable") !== "true") return;
    draggedTicketId = card.dataset.ticketCard;
    event.dataTransfer.setData("text/plain", draggedTicketId);
    card.classList.add("ticket-dragging");
  });
  $("board-container").addEventListener("dragend", (event) => {
    const card = event.target.closest("[data-ticket-card]");
    if (card) card.classList.remove("ticket-dragging");
    draggedTicketId = null;
  });
  const onStageSelect = (event) => {
    const select = event.target.closest("[data-inline-stage]");
    if (!select) return;
    moveTicketToStage(select.dataset.inlineStage, select.value);
  };
  $("board-container").addEventListener("change", onStageSelect);
  $("list-view").addEventListener("change", onStageSelect);
  let resizeTimer = null;
  const LG_BREAKPOINT = 1024;
  let lastLayoutWidth = window.innerWidth;
  let lastLg = window.innerWidth >= LG_BREAKPOINT;
  window.addEventListener("resize", () => {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(() => {
      const width = window.innerWidth;
      const lg = width >= LG_BREAKPOINT;
      if (width === lastLayoutWidth && lg === lastLg) return;
      lastLayoutWidth = width;
      lastLg = lg;
      if (appEntered) renderApp();
    }, 150);
  });

  $("ticket-form").addEventListener("submit", handleTicketSubmit);
  $("btn-save-ticket").addEventListener("click", () => $("ticket-form").requestSubmit());
  $("form-source-dept").addEventListener("change", () => {
    editingChecklist = mergeChecklist($("form-source-dept").value, editingChecklist, $("form-ticket-type").value);
    renderFormChecklist();
    refreshFormHint();
  });
  $("form-stage").addEventListener("change", () => { syncStageSections(); refreshFormHint(); });
  $("form-priority").addEventListener("change", () => { syncStageSections(); refreshFormHint(); });
  $("form-ticket-type").addEventListener("change", () => {
    editingChecklist = mergeChecklist($("form-source-dept").value, editingChecklist, $("form-ticket-type").value);
    renderFormChecklist();
    syncStageSections();
    refreshFormHint();
  });
  $("form-proof-type").addEventListener("change", () => { syncStageSections(); refreshFormHint(); });
  ["form-po", "form-amount", "form-client-approval", "form-completion-note"].forEach((id) => {
    $(id).addEventListener("input", () => { syncStageSections(); refreshFormHint(); });
  });
  $("form-retention").addEventListener("change", refreshFormHint);
  $("form-checklist-items").addEventListener("change", (event) => {
    const box = event.target.closest("[data-check-idx]");
    if (!box) return;
    const idx = Number(box.dataset.checkIdx);
    if (editingChecklist[idx]) editingChecklist[idx].done = box.checked;
    renderFormChecklist();
    refreshFormHint();
  });
  $("form-dp-collected").addEventListener("change", (event) => {
    if (event.target.checked && !$("form-dp-collected-at").value) $("form-dp-collected-at").value = todayISO();
    refreshFormHint();
  });
  $("form-coca").addEventListener("change", (event) => {
    if (event.target.checked && !$("form-coca-date").value) $("form-coca-date").value = todayISO();
  });
  $("form-rfb").addEventListener("change", (event) => {
    if (event.target.checked && !$("form-rfb-date").value) $("form-rfb-date").value = todayISO();
  });

  $("move-modal-options").addEventListener("click", (event) => {
    const button = event.target.closest("[data-exec-move]");
    if (!button) return;
    closeModal("move-modal");
    moveTicketToStage(button.dataset.moveTicket, button.dataset.execMove);
  });
  $("btn-gate-close").addEventListener("click", () => closeModal("gate-modal"));
  $("btn-gate-edit").addEventListener("click", () => {
    const pending = pendingGate;
    closeModal("gate-modal");
    if (pending) openTicketModal(pending.id, pending.stage);
  });

  $("btn-run-selftest").addEventListener("click", runCloudSelfTest);
  $("btn-copy-rules").addEventListener("click", copyRules);
  $("btn-export-json").addEventListener("click", exportBackupJSON);
  $("btn-seed-demo").addEventListener("click", () => {
    if (currentRole !== "admin") {
      showToast("Only the Managing Director can load sample tickets.", "warning");
      return;
    }
    openConfirm(
      "Load sample tickets?",
      `This adds sample tickets for ${SAMPLE_PO} (several types) plus a contract value of ${formatPeso(SAMPLE_CONTRACT_VALUE)}. It does not change or delete tickets already on the board.`,
      "Load samples",
      async () => {
        for (const draft of sampleDrafts()) {
          try {
            const result = await persistTicket(null, draft);
            if (!result.ok) {
              showToast(result.gate.hint || result.gate.missing.join(", "), "error");
              return;
            }
          } catch (err) {
            showToast(plainWriteError(err), "error");
            return;
          }
        }
        try {
          await setDoc(doc(db, "artifacts", APP_ID, "public", "data", "pos", poDocId(SAMPLE_PO)), {
            poNumber: SAMPLE_PO,
            client: "Vertis North Tower",
            contractValue: SAMPLE_CONTRACT_VALUE,
            updatedAt: new Date().toISOString(),
            updatedBy: actor().email
          });
        } catch (err) {
          showToast(plainWriteError(err), "error");
          return;
        }
        closeModal("diagnostics-modal");
        showToast(`Sample tickets added for ${SAMPLE_PO}. Existing tickets were left as they were.`, "success");
      }
    );
  });

  $("staff-form").addEventListener("submit", addStaff);
  $("staff-list").addEventListener("click", (event) => {
    const button = event.target.closest("[data-remove-staff]");
    if (!button) return;
    const email = button.dataset.removeStaff;
    openConfirm(`Remove ${email}?`, "They will keep their Firebase login, but the board will stop opening for them.", "Remove", async () => {
      try {
        await deleteDoc(allowRef(email));
        showToast(`${email} removed from the staff list.`, "info");
      } catch (err) {
        showToast(plainWriteError(err), "error");
      }
    });
  });

  document.querySelectorAll(".sop-tab").forEach((tab) => {
    tab.addEventListener("click", () => {
      const target = tab.dataset.sopTab;
      document.querySelectorAll(".sop-tab").forEach((item) => {
        item.className = "sop-tab min-h-11 px-3 text-xs font-medium border-b-2 border-transparent text-slate-400 hover:text-slate-200 whitespace-nowrap";
      });
      tab.className = "sop-tab min-h-11 px-3 text-xs font-bold border-b-2 border-brand-500 text-brand-400 whitespace-nowrap";
      document.querySelectorAll(".sop-panel").forEach((panel) => panel.classList.add("hidden"));
      $(`sop-panel-${target}`).classList.remove("hidden");
    });
  });

  $("btn-confirm-cancel").addEventListener("click", () => { pendingConfirm = null; closeModal("confirm-modal"); });
  $("btn-confirm-ok").addEventListener("click", () => {
    const callback = pendingConfirm;
    pendingConfirm = null;
    closeModal("confirm-modal");
    if (callback) callback();
  });

  document.querySelectorAll("[data-close-modal]").forEach((button) => {
    button.addEventListener("click", () => closeModal(button.dataset.closeModal));
  });
  ["ticket-modal", "move-modal", "diagnostics-modal", "sop-modal", "confirm-modal", "gate-modal", "staff-modal", "po-summary-modal"].forEach((id) => {
    const el = $(id);
    el.addEventListener("click", (event) => { if (event.target === el) closeModal(id); });
  });
  document.addEventListener("keydown", (event) => {
    if (event.key !== "Escape") return;
    ["ticket-modal", "move-modal", "diagnostics-modal", "sop-modal", "confirm-modal", "gate-modal", "staff-modal", "po-summary-modal"].forEach(closeModal);
  });
  $("po-summary-body").addEventListener("submit", (event) => {
    const form = event.target.closest("[data-po-form]");
    if (!form) return;
    event.preventDefault();
    savePoContract(form.dataset.poForm, form.querySelector("[data-po-client]").value, form.querySelector("[data-po-value]").value);
  });
}

function currentSyncState() {
  const label = $("sync-label").textContent;
  return Object.keys(SYNC).find((key) => SYNC[key].label === label) || "connecting";
}

async function clearDryRun() {
  if (currentRole !== "admin") {
    showToast("Only the Managing Director can archive dry-run tickets.", "warning");
    return;
  }
  const tests = tickets.filter((ticket) => ticket.isTest === true && ticket.archived !== true);
  if (!tests.length) {
    showToast("There are no dry-run tickets to archive.", "info");
    return;
  }
  const blob = new Blob([JSON.stringify(tests, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `mcps-dry-run-${new Date().toISOString().slice(0, 10)}.json`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
  const typed = window.prompt("The dry-run backup downloaded. Type CLEAR to archive those test tickets. Live tickets stay on the board.");
  if (typed !== "CLEAR") {
    showToast("Archive cancelled. The backup file was still saved.", "warning");
    return;
  }
  const now = new Date().toISOString();
  let archived = 0;
  for (const ticket of tests) {
    if (ticket.isTest !== true) continue;
    try {
      await updateDoc(ticketRef(ticket.id), {
        archived: true,
        archivedAt: now,
        archivedBy: actor().email,
        updatedAt: now,
        updatedByEmail: actor().email,
        updatedByName: actor().name
      });
      archived += 1;
    } catch (err) {
      showToast(plainWriteError(err), "error");
      return;
    }
  }
  showToast(`Archived ${archived} dry-run ticket${archived === 1 ? "" : "s"}. Live tickets were not changed.`, "success");
}

function boot() {
  fillSelects();
  bindEvents();
  const isLocal = location.hostname === "localhost" || location.hostname === "127.0.0.1";
  const demoRoleParam = isLocal ? new URLSearchParams(location.search).get("demoRole") : null;
  if (demoRoleParam && ["admin", "coordinator", "eng_manager", "pic", "finance", "viewer"].includes(demoRoleParam)) {
    demoModeActive = true;
    const demoEmails = {
      admin: "admin@example.test",
      coordinator: "coord@example.test",
      eng_manager: "engmgr@example.test",
      pic: "pic1@example.test",
      finance: "finance@example.test",
      viewer: "viewer@example.test"
    };
    demoUserEmail = demoEmails[demoRoleParam];
    enterApp(demoRoleParam, `Demo ${roleLabel(demoRoleParam)}`);
    const modParam = new URLSearchParams(location.search).get("module");
    if (modParam === "projects" || modParam === "tickets") setActiveModule(modParam);
    return;
  }
  const project = $("diag-project");
  if (project) project.textContent = firebaseConfig.projectId || "—";
  if (configStatus() !== "ready") {
    setSync("noconfig");
    showGate("noconfig");
    return;
  }
  try {
    const app = initializeApp(firebaseConfig);
    auth = getAuth(app);
    db = getFirestore(app);
    if (USE_EMULATOR) {
      connectAuthEmulator(auth, "http://127.0.0.1:9099", { disableWarnings: true });
      connectFirestoreEmulator(db, "127.0.0.1", 8080);
    }
  } catch (err) {
    console.error(err);
    setSync("badconfig");
    showGate("badconfig");
    return;
  }
  setSync("signedout");
  showGate("loading");
  onAuthStateChanged(auth, (user) => {
    if (!user) {
      stopListeners();
      appEntered = false;
      currentRole = null;
      tickets = [];
      showGate("signin");
      setSync("signedout");
      return;
    }
    watchAccess(user);
  });
}

  setInterval(() => {
    if (appEntered) refreshSlaBadges();
  }, 60000);
  boot();
