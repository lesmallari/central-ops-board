// MCPS Projects & Per-JO Job Costing Module
// MCPS terminology: Sales Engr.; GPM, Quoted GPM %, Actual GPM %.

export const PROJECT_STATUSES = [
  "Awarded / Pre-Mobilization",
  "Procurement / Fabrication",
  "Mobilized / On-Going",
  "Testing & Commissioning",
  "For Closeout / Submittals",
  "Completed — Retention Watch",
  "Completed — Paid / Under Warranty",
  "Closed",
  "On Hold / Blocked",
  "Canceled"
];

export const COMPLETED_WARRANTY_STATUSES = [
  "Completed — Retention Watch",
  "Completed — Paid / Under Warranty"
];

export const INACTIVE_PROJECT_STATUSES = [
  ...COMPLETED_WARRANTY_STATUSES,
  "Closed",
  "Canceled"
];

export function requiresCloseoutProof(status) {
  return COMPLETED_WARRANTY_STATUSES.includes(status) || status === "Closed";
}

export const SCOPE_TYPES = [
  "Supply Only",
  "Supply & Installation",
  "Panel Fabrication",
  "PMS / Service",
  "Repair / P1"
];

export const BLOCKER_OWNERS = ["Client", "Supplier", "Internal", "Accounting"];
export const PROJECT_PROOF_TYPES = ["DR", "COCA", "Service Report"];
export const PROJECT_PROOF_STATUSES = ["Pending", "Submitted", "Signed"];

export const PROGRESS_FIELDS = [
  "status", "percentComplete", "nextMilestone", "nextMilestoneDate",
  "blockerReason", "blockerOwner", "adjustedEndDate",
  "proofType", "proofStatus", "proofDate", "proofLink",
  "remarks", "updatedAt", "updatedBy"
];

export function isCostingRole(role) {
  return role === "admin" || role === "finance";
}

export function canEditProjectFields(role, project, userEmail) {
  const email = String(userEmail || "").toLowerCase();
  const isOwnerPic = Boolean(
    role === "pic" &&
    project &&
    typeof project.picEmail === "string" &&
    project.picEmail.toLowerCase() === email
  );
  const canCreate = role === "admin" || role === "coordinator";
  const canEditMaster = role === "admin" || role === "coordinator";
  const canEditPic = role === "admin" || role === "coordinator" || role === "eng_manager";
  const canEditProgress = role === "admin" || role === "coordinator" || role === "eng_manager" || isOwnerPic;
  const canDelete = role === "admin";
  const canViewCosting = isCostingRole(role);
  const canEditCosting = isCostingRole(role);
  const canDeleteCosting = role === "admin";
  return {
    canCreate,
    canEditMaster,
    canEditPic,
    canEditProgress,
    canDelete,
    canViewCosting,
    canEditCosting,
    canDeleteCosting,
    isOwnerPic
  };
}

export function isProjectActive(project) {
  return Boolean(project) && !INACTIVE_PROJECT_STATUSES.includes(project.status);
}

export function todayIsoManila(now = new Date()) {
  const ms = now.getTime() + 8 * 3600 * 1000;
  return new Date(ms).toISOString().slice(0, 10);
}

export function isProjectDelayed(project, todayIso = todayIsoManila()) {
  if (!project || !isProjectActive(project)) return false;
  const orig = String(project.originalEndDate || "").trim();
  const adj = String(project.adjustedEndDate || "").trim();
  if (orig && adj && adj > orig) return true;
  const effectiveEnd = adj || orig;
  if (effectiveEnd && effectiveEnd < todayIso) {
    return true;
  }
  return false;
}

export function daysSinceUpdated(project, nowMs = Date.now()) {
  if (!project || !project.updatedAt) return null;
  const ts = Date.parse(project.updatedAt);
  if (Number.isNaN(ts)) return null;
  return Math.floor((nowMs - ts) / (24 * 3600 * 1000));
}

export function isProjectStale(project, nowMs = Date.now()) {
  if (!project || !isProjectActive(project)) return false;
  const days = daysSinceUpdated(project, nowMs);
  return days !== null && days > 7;
}

function projectAlertKind(delayed, stale) {
  if (delayed) return "delayed";
  if (stale) return "stale";
  return "";
}

function projectAlertRowClass(delayed, stale) {
  const kind = projectAlertKind(delayed, stale);
  if (kind === "delayed") return "mcps-proj-delayed";
  if (kind === "stale") return "mcps-proj-stale";
  return "";
}

function projectAlertPillsHtml(delayed, stale, days) {
  const kind = projectAlertKind(delayed, stale);
  if (kind === "delayed") {
    return `<span class="mcps-proj-pill-delayed inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-bold">Delayed</span>`;
  }
  if (kind === "stale") {
    return `<span class="mcps-proj-pill-stale inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-bold">${days}d stale</span>`;
  }
  return "";
}

export function daysUntilDate(dateStr, todayIso = todayIsoManila()) {
  const s = String(dateStr || "").trim();
  if (!s) return null;
  const target = Date.parse(`${s}T00:00:00Z`);
  const base = Date.parse(`${todayIso}T00:00:00Z`);
  if (Number.isNaN(target) || Number.isNaN(base)) return null;
  return Math.round((target - base) / (24 * 3600 * 1000));
}

export function isWarrantyExpiring(project, todayIso = todayIsoManila()) {
  if (!project || !project.warrantyExpiryDate) return false;
  const d = daysUntilDate(project.warrantyExpiryDate, todayIso);
  return d !== null && d >= 0 && d <= 60;
}

export function computeActualGpmPct(costing) {
  if (!costing) return null;
  const rev = (Number(costing.contractValueVatEx) || 0) + (Number(costing.approvedVOs) || 0);
  if (rev <= 0) return null;
  const actualCost =
    (Number(costing.actualMaterials) || 0) +
    (Number(costing.actualLabor) || 0) +
    (Number(costing.actualSubcon) || 0) +
    (Number(costing.actualOverhead) || 0);
  return Number((((rev - actualCost) / rev) * 100).toFixed(2));
}


export function isBudgetViewRole(role) {
  return role === "eng_manager";
}

export function computeBudgetBurn(costing) {
  const budget = Number(costing?.budgetedCogs) || 0;
  const actualTotal =
    (Number(costing?.actualMaterials) || 0) +
    (Number(costing?.actualLabor) || 0) +
    (Number(costing?.actualSubcon) || 0) +
    (Number(costing?.actualOverhead) || 0);
  if (budget <= 0) return { actualTotal, budgetBurnPct: null, budgetStatus: "" };
  const budgetBurnPct = Math.round((actualTotal / budget) * 100);
  const budgetStatus = budgetBurnPct <= 85 ? "on_track" : budgetBurnPct <= 100 ? "watch" : "over_budget";
  return { actualTotal, budgetBurnPct, budgetStatus };
}

export function budgetStatusLabel(status, burnPct) {
  const burn = typeof burnPct === "number" ? " \u00b7 " + burnPct + "%" : "";
  if (status === "on_track") return "On Track" + burn;
  if (status === "watch") return ">85% Watch" + burn;
  if (status === "over_budget") return "Over Budget" + burn;
  return "No Budget Set";
}

export function budgetStatusPillClass(status) {
  if (status === "on_track") return "bg-emerald-50 text-emerald-700 border-emerald-200";
  if (status === "watch") return "bg-amber-50 text-amber-800 border-amber-300";
  if (status === "over_budget") return "bg-[#BE2026] text-white border-[#BE2026]";
  return "bg-slate-100 text-slate-500 border-slate-200";
}

export function buildBudgetSyncDocs(project, costing, actorEmail, nowIso) {
  const burn = computeBudgetBurn(costing);
  return {
    budget: {
      joNo: project.joNumber || "",
      budgetedCogs: Number(costing.budgetedCogs) || 0,
      actualMaterials: Number(costing.actualMaterials) || 0,
      actualLabor: Number(costing.actualLabor) || 0,
      actualSubcon: Number(costing.actualSubcon) || 0,
      actualOverhead: Number(costing.actualOverhead) || 0,
      actualTotal: burn.actualTotal,
      budgetBurnPct: burn.budgetBurnPct,
      budgetStatus: burn.budgetStatus,
      updatedAt: nowIso,
      updatedBy: actorEmail
    },
    projectBudget: {
      budgetStatus: burn.budgetStatus,
      budgetBurnPct: burn.budgetBurnPct,
      updatedAt: nowIso,
      updatedBy: actorEmail
    }
  };
}

export function validateProjectGates(data, { requireMaster = false } = {}) {
  const errors = [];
  if (requireMaster) {
    if (!String(data.joNumber || "").trim()) errors.push("JO / SO No. is required.");
    if (!String(data.client || "").trim()) errors.push("Client name is required.");
    if (!SCOPE_TYPES.includes(data.scopeType)) errors.push("Select a valid Scope Type.");
  }
  if (!PROJECT_STATUSES.includes(data.status)) {
    errors.push("Select a valid project Status.");
  }
  const pct = Number(data.percentComplete);
  if (!Number.isFinite(pct) || pct < 0 || pct > 100) {
    errors.push("% Complete must be between 0 and 100.");
  }
  if (data.status === "On Hold / Blocked") {
    if (!String(data.blockerReason || "").trim()) {
      errors.push("Blocked projects require a Blocker Reason.");
    }
    if (!BLOCKER_OWNERS.includes(data.blockerOwner)) {
      errors.push("Blocked projects require a Blocker Owner (Client, Supplier, Internal, or Accounting).");
    }
  }
  if (requiresCloseoutProof(data.status)) {
    if (data.proofStatus !== "Signed") {
      errors.push("Completed / Closed projects require Closeout Proof Status set to Signed.");
    }
    if (!PROJECT_PROOF_TYPES.includes(data.proofType)) {
      errors.push("Completed / Closed projects require Proof Type (DR, COCA, or Service Report).");
    }
    if (!String(data.proofDate || "").trim()) {
      errors.push("Completed / Closed projects require a signed Proof Date.");
    }
  }
  return errors;
}

// Strictly synthetic dataset for local preview (?demoRole=...) only.
export function createDemoDataset() {
  const now = new Date();
  const daysAgo = (n) => new Date(now.getTime() - n * 86400000).toISOString();
  const daysFromNow = (n) => new Date(now.getTime() + n * 86400000).toISOString().slice(0, 10);
  const projects = [
    {
      id: "JO-DEMO-101",
      joNumber: "JO-26-101",
      client: "Sample Tower Properties Inc.",
      siteLocation: "Makati City",
      scopeType: "Supply & Installation",
      description: "AHU EC Fan Retrofit & VFD Integration (2 Units)",
      picCode: "PIC1",
      picEmail: "pic1@example.test",
      salesEngr: "SE-Alpha",
      startDate: "2026-10-10",
      originalEndDate: daysFromNow(-5),
      adjustedEndDate: daysFromNow(10),
      warrantyExpiryDate: daysFromNow(35),
      linkedTicketIds: ["BIZ-DEMO-1"],
      status: "Mobilized / On-Going",
      percentComplete: 72,
      nextMilestone: "VFD Commissioning & Air Balancing",
      nextMilestoneDate: daysFromNow(4),
      blockerReason: "",
      blockerOwner: "",
      proofType: "",
      proofStatus: "Pending",
      proofDate: "",
      proofLink: "",
      budgetStatus: "over_budget",
      budgetBurnPct: 120,
      remarks: "Site wiring 72% complete; awaiting weekend shutdown slot.",
      updatedAt: daysAgo(1),
      updatedBy: "pic1@example.test"
    },
    {
      id: "JO-DEMO-102",
      joNumber: "JO-26-102",
      client: "Demo Cold Storage Corp.",
      siteLocation: "Laguna Technopark",
      scopeType: "Panel Fabrication",
      description: "DDC Control Panel & BMS Sensors Supply",
      picCode: "PIC2",
      picEmail: "pic2@example.test",
      salesEngr: "SE-Beta",
      startDate: "2026-11-01",
      originalEndDate: daysFromNow(18),
      adjustedEndDate: "",
      warrantyExpiryDate: daysFromNow(380),
      linkedTicketIds: [],
      status: "On Hold / Blocked",
      percentComplete: 40,
      nextMilestone: "FAT Approval",
      nextMilestoneDate: daysFromNow(12),
      blockerReason: "Waiting for client electrical riser schematic sign-off",
      blockerOwner: "Client",
      proofType: "",
      proofStatus: "Pending",
      proofDate: "",
      proofLink: "",
      budgetStatus: "on_track",
      budgetBurnPct: 48,
      remarks: "Fabrication paused pending client schematic.",
      updatedAt: daysAgo(11),
      updatedBy: "coord@example.test"
    },
    {
      id: "JO-DEMO-103",
      joNumber: "JO-26-103",
      client: "Metro Sample Medical Center",
      siteLocation: "BGC, Taguig",
      scopeType: "PMS / Service",
      description: "Quarterly Chiller & Pump BMS Calibration",
      picCode: "PIC1",
      picEmail: "pic1@example.test",
      salesEngr: "SE-Alpha",
      startDate: "2026-11-15",
      originalEndDate: daysFromNow(5),
      adjustedEndDate: "",
      warrantyExpiryDate: daysFromNow(45),
      linkedTicketIds: [],
      status: "For Closeout / Submittals",
      percentComplete: 95,
      nextMilestone: "COCA Sign-off",
      nextMilestoneDate: daysFromNow(2),
      blockerReason: "",
      blockerOwner: "",
      proofType: "COCA",
      proofStatus: "Submitted",
      proofDate: "",
      proofLink: "COCA-DEMO-103.pdf",
      budgetStatus: "watch",
      budgetBurnPct: 91,
      remarks: "System operational; COCA routed to facility engr.",
      updatedAt: daysAgo(2),
      updatedBy: "pic1@example.test"
    },
    {
      id: "JO-DEMO-104",
      joNumber: "JO-26-104",
      client: "Sample Harbor Logistics Inc.",
      siteLocation: "Batangas Port",
      scopeType: "Supply & Installation",
      description: "MCC Retrofit with Retention Billing",
      picCode: "PIC2",
      picEmail: "pic2@example.test",
      salesEngr: "SE-Beta",
      startDate: "2026-08-01",
      originalEndDate: daysFromNow(-20),
      adjustedEndDate: "",
      warrantyExpiryDate: daysFromNow(40),
      linkedTicketIds: [],
      status: "Completed — Retention Watch",
      percentComplete: 100,
      nextMilestone: "Retention collection",
      nextMilestoneDate: daysFromNow(40),
      blockerReason: "",
      blockerOwner: "",
      proofType: "COCA",
      proofStatus: "Signed",
      proofDate: daysFromNow(-18),
      proofLink: "COCA-DEMO-104.pdf",
      budgetStatus: "on_track",
      budgetBurnPct: 78,
      remarks: "Turnover complete; retention still outstanding.",
      updatedAt: daysAgo(12),
      updatedBy: "pic2@example.test"
    },
    {
      id: "JO-DEMO-105",
      joNumber: "JO-26-105",
      client: "Demo Supply Depot Corp.",
      siteLocation: "Cavite Export Zone",
      scopeType: "Supply Only",
      description: "VFD and Sensor Kit — paid on delivery",
      picCode: "PIC1",
      picEmail: "pic1@example.test",
      salesEngr: "SE-Alpha",
      startDate: "2026-09-12",
      originalEndDate: daysFromNow(-8),
      adjustedEndDate: "",
      warrantyExpiryDate: daysFromNow(22),
      linkedTicketIds: [],
      status: "Completed — Paid / Under Warranty",
      percentComplete: 100,
      nextMilestone: "Warranty monitoring",
      nextMilestoneDate: daysFromNow(22),
      blockerReason: "",
      blockerOwner: "",
      proofType: "DR",
      proofStatus: "Signed",
      proofDate: daysFromNow(-7),
      proofLink: "DR-DEMO-105.pdf",
      budgetStatus: "on_track",
      budgetBurnPct: 64,
      remarks: "Full payment collected on signed DR. No retention.",
      updatedAt: daysAgo(9),
      updatedBy: "pic1@example.test"
    }
  ];
  const costing = {
    "JO-DEMO-101": {
      joNumber: "JO-26-101",
      contractValueVatEx: 1200000,
      contractValueVatInc: 1344000,
      dpCollected: 360000,
      approvedVOs: 50000,
      budgetedCogs: 780000,
      actualMaterials: 640000,
      actualLabor: 185000,
      actualSubcon: 110000,
      quotedGpmPct: 35,
      actualGpmPct: 25.2,
      retentionAmount: 120000,
      retentionDueDate: daysFromNow(180),
      updatedAt: daysAgo(1),
      updatedBy: "finance@example.test"
    },
    "JO-DEMO-102": {
      joNumber: "JO-26-102",
      contractValueVatEx: 850000,
      contractValueVatInc: 952000,
      dpCollected: 255000,
      approvedVOs: 0,
      budgetedCogs: 510000,
      actualMaterials: 280000,
      actualLabor: 90000,
      actualSubcon: 40000,
      quotedGpmPct: 40,
      actualGpmPct: 51.76,
      retentionAmount: 85000,
      retentionDueDate: daysFromNow(210),
      updatedAt: daysAgo(3),
      updatedBy: "finance@example.test"
    },
    "JO-DEMO-104": {
      joNumber: "JO-26-104",
      contractValueVatEx: 980000,
      contractValueVatInc: 1097600,
      dpCollected: 294000,
      approvedVOs: 0,
      budgetedCogs: 620000,
      actualMaterials: 310000,
      actualLabor: 140000,
      actualSubcon: 70000,
      quotedGpmPct: 36,
      actualGpmPct: 46.94,
      retentionAmount: 98000,
      retentionDueDate: daysFromNow(40),
      updatedAt: daysAgo(12),
      updatedBy: "finance@example.test"
    },
    "JO-DEMO-105": {
      joNumber: "JO-26-105",
      contractValueVatEx: 420000,
      contractValueVatInc: 470400,
      dpCollected: 420000,
      approvedVOs: 0,
      budgetedCogs: 250000,
      actualMaterials: 210000,
      actualLabor: 0,
      actualSubcon: 0,
      quotedGpmPct: 40,
      actualGpmPct: 50,
      retentionAmount: 0,
      retentionDueDate: "",
      updatedAt: daysAgo(9),
      updatedBy: "finance@example.test"
    }
  };
  return { projects, costing };
}

function escapeHtml(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function fmtPhp(val) {
  const n = Number(val);
  if (!Number.isFinite(n)) return "—";
  return "₱" + n.toLocaleString("en-PH", { minimumFractionDigits: 0, maximumFractionDigits: 2 });
}

function statusPillClass(status) {
  switch (status) {
    case "On Hold / Blocked":
      return "bg-[#BE2026]/10 text-[#BE2026] border-[#BE2026]/30";
    case "Completed — Retention Watch":
    case "Completed — Paid / Under Warranty":
    case "Closed":
      return "bg-emerald-50 text-emerald-700 border-emerald-200";
    case "For Closeout / Submittals":
      return "bg-indigo-50 text-[#1B1B72] border-indigo-200";
    case "Testing & Commissioning":
      return "bg-sky-50 text-sky-700 border-sky-200";
    case "Canceled":
      return "bg-slate-100 text-slate-500 border-slate-200";
    default:
      return "bg-[#1B1B72]/10 text-[#1B1B72] border-[#1B1B72]/25";
  }
}

function proofPillClass(status) {
  if (status === "Signed") return "bg-emerald-50 text-emerald-700 border-emerald-200";
  if (status === "Submitted") return "bg-amber-50 text-amber-800 border-amber-200";
  return "bg-slate-100 text-slate-600 border-slate-200";
}

export function initProjectsModule(ctx) {
  const {
    $,
    firestore,
    getDb,
    getAppId,
    getRole,
    getActor,
    showToast,
    plainWriteError,
    jumpToTicketsByJo,
    isDemoMode
  } = ctx;

  let projects = [];
  let costingById = new Map();
  let budgetsById = new Map();
  let unsubProjects = null;
  let unsubCosting = null;
  let unsubBudgets = null;
  let activeProjectId = null;
  let modalTab = "details";
  let tableView = "compact";

  const filters = {
    search: "",
    status: "ACTIVE",
    scopeType: "ALL",
    pic: "ALL",
    myOnly: false,
    staleOnly: false,
    delayedOnly: false
  };

  function projectsCol() {
    return firestore.collection(getDb(), "artifacts", getAppId(), "public", "data", "projects");
  }
  function projectDoc(id) {
    return firestore.doc(getDb(), "artifacts", getAppId(), "public", "data", "projects", id);
  }
  function costingCol() {
    return firestore.collection(getDb(), "artifacts", getAppId(), "public", "data", "project_costing");
  }
  function costingDoc(id) {
    return firestore.doc(getDb(), "artifacts", getAppId(), "public", "data", "project_costing", id);
  }
  function budgetsCol() {
    return firestore.collection(getDb(), "artifacts", getAppId(), "public", "data", "project_budgets");
  }
  function budgetsDoc(id) {
    return firestore.doc(getDb(), "artifacts", getAppId(), "public", "data", "project_budgets", id);
  }

  function stopListeners() {
    if (unsubProjects) unsubProjects();
    if (unsubCosting) unsubCosting();
    if (unsubBudgets) unsubBudgets();
    unsubProjects = null;
    unsubCosting = null;
    unsubBudgets = null;
    projects = [];
    costingById = new Map();
    budgetsById = new Map();
  }

  function loadDemoData() {
    const demo = createDemoDataset();
    projects = demo.projects;
    costingById = new Map();
    budgetsById = new Map();
    if (isCostingRole(getRole())) {
      Object.entries(demo.costing).forEach(([id, row]) => costingById.set(id, row));
    }
    if (isBudgetViewRole(getRole())) {
      Object.entries(demo.costing).forEach(([id, row]) => {
        const proj = demo.projects.find((x) => x.id === id) || { joNumber: row.joNumber };
        budgetsById.set(id, { id, ...buildBudgetSyncDocs(proj, row, "demo", row.updatedAt).budget });
      });
    }
    render();
  }

  function startListeners() {
    stopListeners();
    if (isDemoMode()) {
      loadDemoData();
      return;
    }
    unsubProjects = firestore.onSnapshot(projectsCol(), (snap) => {
      const rows = [];
      snap.forEach((docSnap) => rows.push({ id: docSnap.id, ...docSnap.data() }));
      rows.sort((a, b) => String(a.joNumber || "").localeCompare(String(b.joNumber || "")));
      projects = rows;
      render();
    }, (err) => {
      console.error("Projects listener error:", err);
      showToast("Projects could not be loaded: " + plainWriteError(err), "error");
    });

    // STRICTLY never query project_costing unless role is admin or finance
    // Never query project_budgets unless the role is eng_manager.
    // admin/finance read project_costing, which already holds the budget fields.
    if (isBudgetViewRole(getRole())) {
      unsubBudgets = firestore.onSnapshot(budgetsCol(), (snap) => {
        const next = new Map();
        snap.forEach((docSnap) => next.set(docSnap.id, { id: docSnap.id, ...docSnap.data() }));
        budgetsById = next;
        render();
      }, (err) => {
        console.error("Budget listener error:", err);
      });
    }

    if (isCostingRole(getRole())) {
      unsubCosting = firestore.onSnapshot(costingCol(), (snap) => {
        const next = new Map();
        snap.forEach((docSnap) => next.set(docSnap.id, { id: docSnap.id, ...docSnap.data() }));
        costingById = next;
        render();
      }, (err) => {
        console.error("Costing listener error:", err);
      });
    }
  }

  function filteredProjects() {
    const q = filters.search.trim().toLowerCase();
    const myEmail = (getActor().email || "").toLowerCase();
    return projects.filter((p) => {
      if (filters.status === "ACTIVE" && !isProjectActive(p)) return false;
      if (filters.status !== "ALL" && filters.status !== "ACTIVE" && p.status !== filters.status) return false;
      if (filters.scopeType !== "ALL" && p.scopeType !== filters.scopeType) return false;
      if (filters.pic !== "ALL" && (p.picCode || "").toUpperCase() !== filters.pic) return false;
      if (filters.myOnly && String(p.picEmail || "").toLowerCase() !== myEmail) return false;
      if (filters.staleOnly && !isProjectStale(p)) return false;
      if (filters.delayedOnly && !isProjectDelayed(p)) return false;
      if (q) {
        const hay = [p.joNumber, p.client, p.siteLocation, p.description, p.picCode, p.salesEngr]
          .join(" ")
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }

  function renderKpis() {
    const role = getRole();
    const showCosting = isCostingRole(role);
    const active = projects.filter(isProjectActive);
    const delayed = active.filter((p) => isProjectDelayed(p));
    const stale = active.filter((p) => isProjectStale(p));
    const warranty = projects.filter((p) => isWarrantyExpiring(p));

    if ($("proj-kpi-active")) $("proj-kpi-active").textContent = String(active.length);
    if ($("proj-kpi-delayed")) $("proj-kpi-delayed").textContent = String(delayed.length);
    if ($("proj-kpi-stale")) $("proj-kpi-stale").textContent = String(stale.length);
    if ($("proj-kpi-warranty")) $("proj-kpi-warranty").textContent = String(warranty.length);

    const lowGpmCard = $("proj-kpi-lowgpm-card");
    if (lowGpmCard) {
      lowGpmCard.classList.toggle("hidden", !showCosting);
      if (showCosting) {
        let lowCount = 0;
        for (const p of active) {
          const c = costingById.get(p.id);
          const gpm = c ? (typeof c.actualGpmPct === "number" ? c.actualGpmPct : computeActualGpmPct(c)) : null;
          if (gpm !== null && gpm < 30) lowCount += 1;
        }
        $("proj-kpi-lowgpm").textContent = String(lowCount);
      }
    }
  }

  function syncFilterControls() {
    const role = getRole();
    const newBtn = $("btn-new-project");
    if (newBtn) newBtn.classList.toggle("hidden", !(role === "admin" || role === "coordinator"));

    const picSelect = $("proj-filter-pic");
    if (picSelect) {
      const current = picSelect.value || filters.pic;
      const codes = [...new Set(projects.map((p) => (p.picCode || "").toUpperCase()).filter(Boolean))].sort();
      picSelect.innerHTML =
        `<option value="ALL">All PICs</option>` +
        codes.map((c) => `<option value="${escapeHtml(c)}">${escapeHtml(c)}</option>`).join("");
      picSelect.value = codes.includes(current) ? current : "ALL";
      filters.pic = picSelect.value;
    }

    const myBtn = $("proj-btn-my");
    if (myBtn) {
      myBtn.classList.toggle("bg-[#1B1B72]", filters.myOnly);
      myBtn.classList.toggle("text-white", filters.myOnly);
      myBtn.classList.toggle("bg-slate-100", !filters.myOnly);
      myBtn.classList.toggle("text-slate-700", !filters.myOnly);
    }
    const staleBtn = $("proj-chip-stale");
    if (staleBtn) {
      staleBtn.classList.toggle("bg-[#BE2026]", filters.staleOnly);
      staleBtn.classList.toggle("text-white", filters.staleOnly);
      staleBtn.classList.toggle("bg-red-50", !filters.staleOnly);
      staleBtn.classList.toggle("text-[#BE2026]", !filters.staleOnly);
    }
    const delayedBtn = $("proj-chip-delayed");
    if (delayedBtn) {
      delayedBtn.classList.toggle("bg-[#BE2026]", filters.delayedOnly);
      delayedBtn.classList.toggle("text-white", filters.delayedOnly);
      delayedBtn.classList.toggle("bg-amber-50", !filters.delayedOnly);
      delayedBtn.classList.toggle("text-amber-800", !filters.delayedOnly);
    }
    const columnsBtn = $("proj-btn-columns");
    if (columnsBtn) {
      const compact = tableView === "compact";
      columnsBtn.textContent = compact ? "All Columns" : "Compact View";
      columnsBtn.setAttribute("aria-pressed", compact ? "false" : "true");
    }
  }

  function compactShowsBudget(role) {
    return isCostingRole(role) || isBudgetViewRole(role);
  }

  function visibleColumnCount(role) {
    if (tableView !== "compact") return 14;
    return compactShowsBudget(role) ? 8 : 7;
  }

  function renderTableHead(role) {
    const head = $("proj-table-head");
    if (!head) return;
    if (tableView === "compact") {
      const budgetTh = compactShowsBudget(role)
        ? `<th class="px-2.5 py-2.5 font-semibold">${isCostingRole(role) ? "Budget / GPM" : "Budget"}</th>`
        : "";
      head.innerHTML = `
        <th class="px-2.5 py-2.5 font-semibold">JO #</th>
        <th class="px-2.5 py-2.5 font-semibold">Client / Site</th>
        <th class="px-2.5 py-2.5 font-semibold">PIC</th>
        <th class="px-2.5 py-2.5 font-semibold">Status</th>
        <th class="px-2.5 py-2.5 font-semibold">%</th>
        <th class="px-2.5 py-2.5 font-semibold">Target End</th>
        <th class="px-2.5 py-2.5 font-semibold">Next Milestone</th>
        ${budgetTh}
      `;
      return;
    }
    head.innerHTML = `
      <th class="px-3 py-2.5 font-semibold whitespace-nowrap">JO / SO No.</th>
      <th class="px-3 py-2.5 font-semibold">Client &amp; Site</th>
      <th class="px-3 py-2.5 font-semibold whitespace-nowrap">Scope Type</th>
      <th class="px-3 py-2.5 font-semibold whitespace-nowrap">PIC</th>
      <th class="px-3 py-2.5 font-semibold whitespace-nowrap">Sales Engr.</th>
      <th class="px-3 py-2.5 font-semibold whitespace-nowrap">Status</th>
      <th class="px-3 py-2.5 font-semibold whitespace-nowrap">% Complete</th>
      <th class="px-3 py-2.5 font-semibold whitespace-nowrap">End / Adj.</th>
      <th class="px-3 py-2.5 font-semibold">Next Milestone / Blocker</th>
      <th class="px-3 py-2.5 font-semibold whitespace-nowrap">Closeout Proof</th>
      <th class="px-3 py-2.5 font-semibold whitespace-nowrap">Budget Status</th>
      <th class="px-3 py-2.5 font-semibold whitespace-nowrap">Last Updated</th>
      <th class="px-3 py-2.5 font-semibold whitespace-nowrap">Warranty</th>
      <th class="px-3 py-2.5 font-semibold whitespace-nowrap">Actions</th>
    `;
  }

  function syncTableChrome() {
    const compact = tableView === "compact";
    const scroll = $("proj-table-scroll");
    const hint = $("proj-hscroll-hint");
    if (scroll) {
      scroll.classList.toggle("is-compact", compact);
      scroll.classList.toggle("is-all", !compact);
      scroll.setAttribute(
        "aria-label",
        compact ? "Projects table, compact view" : "Projects table, scroll sideways for more columns"
      );
    }
    if (!hint) return;
    const overflowing = Boolean(
      !compact &&
      scroll &&
      scroll.scrollWidth > scroll.clientWidth + 1
    );
    hint.classList.toggle("hidden", !overflowing);
  }

  function render() {
    renderKpis();
    syncFilterControls();
    const rows = filteredProjects();
    const role = getRole();
    const myEmail = getActor().email;
    const showCosting = isCostingRole(role);
    const compact = tableView === "compact";

    const countEl = $("proj-result-count");
    if (countEl) countEl.textContent = `${rows.length} of ${projects.length} projects`;

    renderTableHead(role);
    syncTableChrome();

    const tbody = $("proj-table-body");
    const cards = $("proj-mobile-cards");
    if (!tbody || !cards) return;

    if (!rows.length) {
      tbody.innerHTML = `<tr><td colspan="${visibleColumnCount(role)}" class="px-4 py-10 text-center text-sm text-slate-500">No projects match the current filters.</td></tr>`;
      cards.innerHTML = `<div class="p-6 text-center text-sm text-slate-500 bg-slate-50 rounded-xl border border-slate-200">No projects match the current filters.</div>`;
      return;
    }

    tbody.innerHTML = rows.map((p) => {
      const delayed = isProjectDelayed(p);
      const stale = isProjectStale(p);
      const days = daysSinceUpdated(p);
      const warExp = isWarrantyExpiring(p);
      const perms = canEditProjectFields(role, p, myEmail);
      const pct = Math.max(0, Math.min(100, Number(p.percentComplete) || 0));
      const cost = showCosting ? costingById.get(p.id) : null;
      const actualGpm = cost ? (typeof cost.actualGpmPct === "number" ? cost.actualGpmPct : computeActualGpmPct(cost)) : null;
      const alertClass = projectAlertRowClass(delayed, stale);
      const alertPills = projectAlertPillsHtml(delayed, stale, days);

      const endHtml = `
        <div class="text-xs font-mono ${delayed ? "text-[#BE2026] font-bold" : "text-slate-700"}">${escapeHtml(p.originalEndDate || "—")}</div>
        ${p.adjustedEndDate ? `<div class="text-[11px] font-mono ${delayed ? "text-[#BE2026]" : "text-slate-500"}">Adj: ${escapeHtml(p.adjustedEndDate)}</div>` : ""}
      `;

      const milestoneHtml = p.status === "On Hold / Blocked"
        ? `<div class="text-xs font-semibold text-[#BE2026]">${escapeHtml(p.blockerOwner || "Blocked")}</div><div class="text-[11px] text-slate-600 line-clamp-2">${escapeHtml(p.blockerReason || "—")}</div>`
        : `<div class="text-xs text-slate-800 line-clamp-2">${escapeHtml(p.nextMilestone || p.remarks || "—")}</div>${p.nextMilestoneDate ? `<div class="text-[11px] font-mono text-slate-500">${escapeHtml(p.nextMilestoneDate)}</div>` : ""}`;

      const proofHtml = `<span class="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold border ${proofPillClass(p.proofStatus)}">${escapeHtml(p.proofStatus || "Pending")}${p.proofType ? ` · ${escapeHtml(p.proofType)}` : ""}</span>`;

      const updatedHtml = stale && !delayed
        ? `<span class="mcps-proj-pill-stale inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-bold">${days}d stale</span>`
        : `<span class="text-xs font-mono text-slate-600">${p.updatedAt ? escapeHtml(String(p.updatedAt).slice(0, 10)) : "—"}</span>`;

      const warrantyHtml = warExp
        ? `<span class="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-semibold bg-amber-100 text-amber-900 border border-amber-300">${escapeHtml(p.warrantyExpiryDate)}</span>`
        : `<span class="text-xs font-mono text-slate-500">${escapeHtml(p.warrantyExpiryDate || "—")}</span>`;

      const gpmPill = showCosting && actualGpm !== null
        ? `<div class="mt-1"><span class="inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-bold ${actualGpm < 30 ? "bg-[#BE2026] text-white" : "bg-emerald-50 text-emerald-700 border border-emerald-200"}">Actual GPM ${actualGpm.toFixed(1)}%</span></div>`
        : "";

      const actionLabel = perms.canEditProgress ? "Update" : (perms.canEditCosting ? "Costing" : (isBudgetViewRole(role) ? "Budget" : "View"));
      const cellPad = compact ? "px-2.5 py-2.5" : "px-3 py-3";
      const statusHtml = `<span class="proj-status-pill inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-semibold border ${statusPillClass(p.status)}">${escapeHtml(p.status)}</span>${alertPills ? ` ${alertPills}` : ""}`;

      if (compact) {
        const budgetCell = compactShowsBudget(role)
          ? `<td class="${cellPad}">${budgetPillHtml(p)}${showCosting ? gpmPill : ""}</td>`
          : "";
        return `
        <tr data-proj-row="${escapeHtml(p.id)}" class="border-b border-slate-100 hover:bg-slate-50/80 transition align-top ${alertClass}">
          <td class="${cellPad} font-mono text-xs font-bold text-[#1B1B72]">${escapeHtml(p.joNumber)}</td>
          <td class="${cellPad}">
            <div class="text-xs font-semibold text-slate-900">${escapeHtml(p.client)}</div>
            <div class="text-[11px] text-slate-500">${escapeHtml(p.siteLocation || "—")}</div>
          </td>
          <td class="${cellPad} text-xs font-bold text-slate-800">${escapeHtml(p.picCode || "—")}</td>
          <td class="${cellPad}">${statusHtml}</td>
          <td class="${cellPad}">
            <div class="text-[11px] font-mono font-semibold text-slate-700 mb-1">${pct}%</div>
            <div class="w-full h-2 bg-slate-200 rounded-full overflow-hidden">
              <div class="h-full bg-[#1B1B72] rounded-full" style="width:${pct}%"></div>
            </div>
          </td>
          <td class="${cellPad}">${endHtml}</td>
          <td class="${cellPad}">${milestoneHtml}</td>
          ${budgetCell}
        </tr>`;
      }

      return `
        <tr data-proj-row="${escapeHtml(p.id)}" class="border-b border-slate-100 hover:bg-slate-50/80 transition align-top ${alertClass}">
          <td class="px-3 py-3 font-mono text-xs font-bold text-[#1B1B72] whitespace-nowrap">
            ${escapeHtml(p.joNumber)}
            ${gpmPill}
          </td>
          <td class="px-3 py-3 min-w-[180px]">
            <div class="text-xs font-semibold text-slate-900">${escapeHtml(p.client)}</div>
            <div class="text-[11px] text-slate-500">${escapeHtml(p.siteLocation || "—")}</div>
          </td>
          <td class="px-3 py-3 text-xs text-slate-700 whitespace-nowrap">${escapeHtml(p.scopeType || "—")}</td>
          <td class="px-3 py-3 whitespace-nowrap">
            <div class="text-xs font-bold text-slate-800">${escapeHtml(p.picCode || "—")}</div>
            <div class="text-[10px] text-slate-500 truncate max-w-[140px]">${escapeHtml(p.picEmail || "")}</div>
          </td>
          <td class="px-3 py-3 text-xs text-slate-700 whitespace-nowrap">${escapeHtml(p.salesEngr || "—")}</td>
          <td class="px-3 py-3 whitespace-nowrap">${statusHtml}</td>
          <td class="px-3 py-3 min-w-[96px]">
            <div class="flex items-center justify-between text-[11px] font-mono font-semibold text-slate-700 mb-1"><span>${pct}%</span></div>
            <div class="w-full h-2 bg-slate-200 rounded-full overflow-hidden">
              <div class="h-full bg-[#1B1B72] rounded-full" style="width:${pct}%"></div>
            </div>
          </td>
          <td class="px-3 py-3 whitespace-nowrap">${endHtml}</td>
          <td class="px-3 py-3 max-w-[200px]">${milestoneHtml}</td>
          <td class="px-3 py-3 whitespace-nowrap">${proofHtml}</td>
          <td class="px-3 py-3 whitespace-nowrap">${budgetPillHtml(p)}</td>
          <td class="px-3 py-3 whitespace-nowrap">${updatedHtml}</td>
          <td class="px-3 py-3 whitespace-nowrap">${warrantyHtml}</td>
          <td class="px-3 py-3 whitespace-nowrap">
            <div class="flex items-center gap-1.5">
              <button type="button" data-proj-open="${escapeHtml(p.id)}" class="px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-[#1B1B72] hover:bg-[#141459] text-white transition">${actionLabel}</button>
              <button type="button" data-proj-tickets="${escapeHtml(p.joNumber)}" class="px-2 py-1.5 rounded-lg text-xs font-medium bg-slate-100 hover:bg-slate-200 text-slate-700 border border-slate-200 transition" title="View matching tickets on Ticket Board">Tickets</button>
            </div>
          </td>
        </tr>`;
    }).join("");

    requestAnimationFrame(syncTableChrome);

    cards.innerHTML = rows.map((p) => {
      const delayed = isProjectDelayed(p);
      const stale = isProjectStale(p);
      const days = daysSinceUpdated(p);
      const warExp = isWarrantyExpiring(p);
      const perms = canEditProjectFields(role, p, myEmail);
      const pct = Math.max(0, Math.min(100, Number(p.percentComplete) || 0));
      const cost = showCosting ? costingById.get(p.id) : null;
      const actualGpm = cost ? (typeof cost.actualGpmPct === "number" ? cost.actualGpmPct : computeActualGpmPct(cost)) : null;
      const actionLabel = perms.canEditProgress ? "Update Progress" : (perms.canEditCosting ? "Costing" : (isBudgetViewRole(role) ? "Budget vs. Actual" : "View Details"));
      const alertClass = projectAlertRowClass(delayed, stale);
      const alertPills = projectAlertPillsHtml(delayed, stale, days);

      return `
        <article class="bg-white border border-slate-200 rounded-xl p-3.5 shadow-sm space-y-2.5 ${alertClass}">
          <div class="flex items-start justify-between gap-2">
            <div class="min-w-0">
              <div class="flex flex-wrap items-center gap-1.5">
                <span class="font-mono text-xs font-bold text-[#1B1B72]">${escapeHtml(p.joNumber)}</span>
                <span class="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-semibold border ${statusPillClass(p.status)}">${escapeHtml(p.status)}</span>
                ${alertPills}
              </div>
              <h3 class="text-sm font-bold text-slate-900 mt-1 break-words">${escapeHtml(p.client)}</h3>
              <p class="text-xs text-slate-500 break-words">${escapeHtml(p.siteLocation || "—")} · ${escapeHtml(p.scopeType || "—")}</p>
            </div>
          </div>
          <div class="grid grid-cols-2 gap-2 text-xs bg-slate-50 rounded-lg p-2.5 border border-slate-100">
            <div><span class="text-[10px] uppercase tracking-wider text-slate-400 block">PIC</span><span class="font-semibold text-slate-800">${escapeHtml(p.picCode || "—")}</span></div>
            <div><span class="text-[10px] uppercase tracking-wider text-slate-400 block">Sales Engr.</span><span class="font-semibold text-slate-800">${escapeHtml(p.salesEngr || "—")}</span></div>
            <div><span class="text-[10px] uppercase tracking-wider text-slate-400 block">End / Adj. End</span><span class="font-mono ${delayed ? "text-[#BE2026] font-bold" : "text-slate-700"}">${escapeHtml(p.adjustedEndDate || p.originalEndDate || "—")}</span></div>
            <div><span class="text-[10px] uppercase tracking-wider text-slate-400 block">Closeout Proof</span><span class="font-semibold text-slate-700">${escapeHtml(p.proofStatus || "Pending")}${p.proofType ? ` (${escapeHtml(p.proofType)})` : ""}</span></div>
            <div class="col-span-2"><span class="text-[10px] uppercase tracking-wider text-slate-400 block mb-0.5">Budget Status</span>${budgetPillHtml(p)}</div>
          </div>
          <div>
            <div class="flex items-center justify-between text-xs font-semibold text-slate-700 mb-1">
              <span>Progress</span>
              <span class="font-mono">${pct}%</span>
            </div>
            <div class="w-full h-2 bg-slate-200 rounded-full overflow-hidden">
              <div class="h-full bg-[#1B1B72] rounded-full" style="width:${pct}%"></div>
            </div>
          </div>
          ${p.status === "On Hold / Blocked"
            ? `<div class="text-xs bg-red-50 border border-red-200 rounded-lg p-2 text-[#BE2026]"><strong>Blocked (${escapeHtml(p.blockerOwner || "—")}):</strong> ${escapeHtml(p.blockerReason || "—")}</div>`
            : (p.nextMilestone || p.remarks ? `<p class="text-xs text-slate-600 line-clamp-2">${escapeHtml(p.nextMilestone || p.remarks)}</p>` : "")}
          <div class="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-slate-100">
            <div class="flex flex-wrap items-center gap-1.5 text-[11px] text-slate-500">
              ${warExp ? `<span class="px-1.5 py-0.5 rounded bg-amber-100 text-amber-900 font-semibold">Warranty: ${escapeHtml(p.warrantyExpiryDate)}</span>` : ""}
              ${showCosting && actualGpm !== null ? `<span class="px-1.5 py-0.5 rounded font-bold ${actualGpm < 30 ? "bg-[#BE2026] text-white" : "bg-emerald-50 text-emerald-700"}">Actual GPM ${actualGpm.toFixed(1)}%</span>` : ""}
            </div>
            <div class="flex items-center gap-2 ml-auto">
              <button type="button" data-proj-tickets="${escapeHtml(p.joNumber)}" class="min-h-10 px-3 rounded-lg text-xs font-medium bg-slate-100 text-slate-700 border border-slate-200">Tickets</button>
              <button type="button" data-proj-open="${escapeHtml(p.id)}" class="min-h-10 px-3 rounded-lg text-xs font-semibold bg-[#1B1B72] text-white">${actionLabel}</button>
            </div>
          </div>
        </article>`;
    }).join("");
  }


  function budgetPillHtml(p) {
    const status = p.budgetStatus || "";
    return `<span data-budget-pill class="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-semibold border ${budgetStatusPillClass(status)}">${escapeHtml(budgetStatusLabel(status, p.budgetBurnPct))}</span>`;
  }

  function setModalTab(tab) {
    const showCosting = isCostingRole(getRole()) && Boolean(activeProjectId);
    const showBudget = isBudgetViewRole(getRole()) && Boolean(activeProjectId);
    if (tab === "costing" && showCosting) modalTab = "costing";
    else if (tab === "budget" && showBudget) modalTab = "budget";
    else modalTab = "details";
    const activeCls = "px-3.5 py-2 rounded-lg text-xs font-semibold bg-[#1B1B72] text-white transition";
    const idleCls = "px-3.5 py-2 rounded-lg text-xs font-semibold bg-slate-200 text-slate-700 hover:bg-slate-300 transition";
    $("proj-tab-details").className = modalTab === "details" ? activeCls : idleCls;
    const costTabBtn = $("proj-tab-costing");
    costTabBtn.className = showCosting ? (modalTab === "costing" ? activeCls : idleCls) : "hidden";
    const budgetTabBtn = $("proj-tab-budget");
    if (budgetTabBtn) budgetTabBtn.className = showBudget ? (modalTab === "budget" ? activeCls : idleCls) : "hidden";

    $("proj-panel-details").classList.toggle("hidden", modalTab !== "details");
    $("proj-panel-costing").classList.toggle("hidden", modalTab !== "costing" || !showCosting);
    $("proj-panel-budget")?.classList.toggle("hidden", modalTab !== "budget" || !showBudget);
  }

  function renderBudgetPanel(project) {
    const panel = $("proj-panel-budget");
    if (!panel || !isBudgetViewRole(getRole()) || !project) return;
    const b = budgetsById.get(project.id);
    const set = (id, text) => { const el = $(id); if (el) el.textContent = text; };
    if (!b) {
      set("bv-budget", "—");
      set("bv-mat", "—");
      set("bv-lab", "—");
      set("bv-sub", "—");
      set("bv-oh", "—");
      set("bv-total", "—");
      set("bv-variance", "—");
      set("bv-burn", "—");
      const pill = $("bv-status");
      if (pill) {
        pill.textContent = "No Budget Set";
        pill.className = "inline-flex items-center px-2.5 py-1 rounded-full text-xs font-bold border " + budgetStatusPillClass("");
      }
      return;
    }
    const budget = Number(b.budgetedCogs) || 0;
    const total = Number(b.actualTotal) || 0;
    set("bv-budget", fmtPhp(budget));
    set("bv-mat", fmtPhp(b.actualMaterials));
    set("bv-lab", fmtPhp(b.actualLabor));
    set("bv-sub", fmtPhp(b.actualSubcon));
    set("bv-oh", fmtPhp(b.actualOverhead));
    set("bv-total", fmtPhp(total));
    set("bv-variance", fmtPhp(budget - total));
    set("bv-burn", typeof b.budgetBurnPct === "number" ? b.budgetBurnPct + "%" : "—");
    const pill = $("bv-status");
    if (pill) {
      pill.textContent = budgetStatusLabel(b.budgetStatus || "", b.budgetBurnPct);
      pill.className = "inline-flex items-center px-2.5 py-1 rounded-full text-xs font-bold border " + budgetStatusPillClass(b.budgetStatus || "");
    }
  }

  function updateGateFieldVisibility() {
    const status = $("pf-status").value;
    $("pf-blocker-wrap").classList.toggle("hidden", status !== "On Hold / Blocked");
    const needsProof = requiresCloseoutProof(status);
    $("pf-proof-hint").classList.toggle("hidden", !needsProof);
  }

  function refreshLiveGpmPreview() {
    if (!isCostingRole(getRole())) return;
    const revEx = Number($("cf-vat-ex").value) || 0;
    const vos = Number($("cf-vos").value) || 0;
    const mat = Number($("cf-mat").value) || 0;
    const lab = Number($("cf-lab").value) || 0;
    const sub = Number($("cf-sub").value) || 0;
    const oh = Number($("cf-oh")?.value) || 0;
    const gpm = computeActualGpmPct({
      contractValueVatEx: revEx,
      approvedVOs: vos,
      actualMaterials: mat,
      actualLabor: lab,
      actualSubcon: sub,
      actualOverhead: oh
    });
    const badge = $("cf-actual-gpm-badge");
    if (!badge) return;
    if (gpm === null) {
      badge.textContent = "Actual GPM %: —";
      badge.className = "inline-flex items-center px-2.5 py-1 rounded-full text-xs font-bold bg-slate-100 text-slate-600";
    } else if (gpm < 30) {
      badge.textContent = `Actual GPM %: ${gpm.toFixed(2)}% (Below 30%)`;
      badge.className = "inline-flex items-center px-2.5 py-1 rounded-full text-xs font-bold bg-[#BE2026] text-white";
    } else {
      badge.textContent = `Actual GPM %: ${gpm.toFixed(2)}%`;
      badge.className = "inline-flex items-center px-2.5 py-1 rounded-full text-xs font-bold bg-emerald-100 text-emerald-800";
    }
  }

  function openProjectModal(projectId = null) {
    activeProjectId = projectId;
    const role = getRole();
    const myEmail = getActor().email;
    const project = projectId ? projects.find((p) => p.id === projectId) : null;
    const perms = canEditProjectFields(role, project, myEmail);
    const isNew = !project;

    if (isNew && !perms.canCreate) {
      showToast("Only Admin and Coordinators can create new projects.", "warning");
      return;
    }

    $("proj-modal-title").textContent = isNew ? "New Project" : `${project.joNumber} — ${project.client}`;
    $("proj-modal-subtitle").textContent = isNew
      ? "Enter master project details and initial status."
      : `Role: ${role} · ${perms.canEditMaster ? "Full Ops edit" : (perms.canEditPic ? "Progress + PIC reassignment" : (perms.canEditProgress ? "Progress update (assigned PIC)" : "Read-only Ops"))}`;

    $("proj-form-errors").classList.add("hidden");
    $("proj-form-errors").textContent = "";

    // Fill details fields
    $("pf-jo").value = project?.joNumber || "";
    $("pf-client").value = project?.client || "";
    $("pf-site").value = project?.siteLocation || "";
    $("pf-scope").value = project?.scopeType || "Supply & Installation";
    $("pf-sales").value = project?.salesEngr || "";
    $("pf-desc").value = project?.description || "";
    $("pf-pic-code").value = project?.picCode || "";
    $("pf-pic-email").value = project?.picEmail || "";
    $("pf-start").value = project?.startDate || "";
    $("pf-orig-end").value = project?.originalEndDate || "";
    $("pf-warranty").value = project?.warrantyExpiryDate || "";

    $("pf-status").value = project?.status || "Awarded / Pre-Mobilization";
    $("pf-pct").value = project?.percentComplete ?? 0;
    $("pf-adj-end").value = project?.adjustedEndDate || "";
    $("pf-milestone").value = project?.nextMilestone || "";
    $("pf-milestone-date").value = project?.nextMilestoneDate || "";
    $("pf-blocker-owner").value = project?.blockerOwner || "";
    $("pf-blocker-reason").value = project?.blockerReason || "";
    $("pf-proof-type").value = project?.proofType || "";
    $("pf-proof-status").value = project?.proofStatus || "Pending";
    $("pf-proof-date").value = project?.proofDate || "";
    $("pf-proof-link").value = project?.proofLink || "";
    $("pf-remarks").value = project?.remarks || "";

    // Enforce field-level permissions
    const masterIds = ["pf-jo", "pf-client", "pf-site", "pf-scope", "pf-sales", "pf-desc", "pf-start", "pf-orig-end", "pf-warranty"];
    masterIds.forEach((id) => { $(id).disabled = !(isNew ? perms.canCreate : perms.canEditMaster); });

    const picIds = ["pf-pic-code", "pf-pic-email"];
    picIds.forEach((id) => { $(id).disabled = !(isNew ? perms.canCreate : perms.canEditPic); });

    const progressIds = [
      "pf-status", "pf-pct", "pf-adj-end", "pf-milestone", "pf-milestone-date",
      "pf-blocker-owner", "pf-blocker-reason", "pf-proof-type", "pf-proof-status",
      "pf-proof-date", "pf-proof-link", "pf-remarks"
    ];
    progressIds.forEach((id) => { $(id).disabled = !(isNew ? perms.canCreate : perms.canEditProgress); });

    $("btn-proj-save").classList.toggle("hidden", !(isNew ? perms.canCreate : perms.canEditProgress));
    $("btn-proj-delete").classList.toggle("hidden", isNew || !perms.canDelete);
    const ticketsBtn = $("btn-proj-tickets");
    if (ticketsBtn) {
      ticketsBtn.classList.toggle("hidden", isNew);
      ticketsBtn.dataset.projTickets = project?.joNumber || "";
    }

    const roNotice = $("proj-readonly-notice");
    if (roNotice) {
      const showNotice = !isNew && !perms.canEditProgress;
      roNotice.classList.toggle("hidden", !showNotice);
      if (showNotice) {
        roNotice.textContent = role === "pic"
          ? "This project is assigned to another PIC. You can only update progress on projects assigned to your email."
          : "Ops project fields are read-only for your role.";
      }
    }

    // Fill Costing & GPM panel strictly for admin/finance
    if (isCostingRole(role) && project) {
      const c = costingById.get(project.id) || {};
      $("cf-vat-ex").value = c.contractValueVatEx ?? "";
      $("cf-vat-inc").value = c.contractValueVatInc ?? "";
      $("cf-dp").value = c.dpCollected ?? "";
      $("cf-vos").value = c.approvedVOs ?? "";
      $("cf-budget-cogs").value = c.budgetedCogs ?? "";
      $("cf-mat").value = c.actualMaterials ?? "";
      $("cf-lab").value = c.actualLabor ?? "";
      $("cf-sub").value = c.actualSubcon ?? "";
      if ($("cf-oh")) $("cf-oh").value = c.actualOverhead ?? "";
      $("cf-quoted-gpm").value = c.quotedGpmPct ?? "";
      $("cf-retention-amt").value = c.retentionAmount ?? "";
      $("cf-retention-due").value = c.retentionDueDate ?? "";
      $("btn-cost-delete").classList.toggle("hidden", role !== "admin" || !costingById.has(project.id));
      refreshLiveGpmPreview();
    }

    if (isBudgetViewRole(role) && project) renderBudgetPanel(project);

    updateGateFieldVisibility();
    setModalTab("details");
    $("project-modal").classList.remove("hidden");
  }

  async function saveProject(event) {
    event.preventDefault();
    const role = getRole();
    const actor = getActor();
    const existing = activeProjectId ? projects.find((p) => p.id === activeProjectId) : null;
    const isNew = !existing;
    const perms = canEditProjectFields(role, existing, actor.email);

    const progressPayload = {
      status: $("pf-status").value,
      percentComplete: Number($("pf-pct").value) || 0,
      nextMilestone: $("pf-milestone").value.trim(),
      nextMilestoneDate: $("pf-milestone-date").value,
      blockerReason: $("pf-blocker-reason").value.trim(),
      blockerOwner: $("pf-blocker-owner").value,
      adjustedEndDate: $("pf-adj-end").value,
      proofType: $("pf-proof-type").value,
      proofStatus: $("pf-proof-status").value,
      proofDate: $("pf-proof-date").value,
      proofLink: $("pf-proof-link").value.trim(),
      remarks: $("pf-remarks").value.trim(),
      updatedAt: new Date().toISOString(),
      updatedBy: actor.email
    };

    const masterPayload = {
      joNumber: $("pf-jo").value.trim(),
      client: $("pf-client").value.trim(),
      siteLocation: $("pf-site").value.trim(),
      scopeType: $("pf-scope").value,
      description: $("pf-desc").value.trim(),
      picCode: $("pf-pic-code").value.trim().toUpperCase(),
      picEmail: $("pf-pic-email").value.trim().toLowerCase(),
      salesEngr: $("pf-sales").value.trim(),
      startDate: $("pf-start").value,
      originalEndDate: $("pf-orig-end").value,
      warrantyExpiryDate: $("pf-warranty").value,
      linkedTicketIds: existing?.linkedTicketIds || []
    };

    const validationTarget = isNew || perms.canEditMaster
      ? { ...masterPayload, ...progressPayload }
      : { ...existing, ...progressPayload };

    const errors = validateProjectGates(validationTarget, { requireMaster: isNew || perms.canEditMaster });
    if (errors.length) {
      $("proj-form-errors").textContent = errors.join(" ");
      $("proj-form-errors").classList.remove("hidden");
      return;
    }

    if (isDemoMode()) {
      const id = isNew ? ("JO-DEMO-" + (projects.length + 101)) : existing.id;
      const merged = isNew
        ? { id, ...masterPayload, ...progressPayload }
        : (perms.canEditMaster
          ? { ...existing, ...masterPayload, ...progressPayload }
          : (perms.canEditPic
            ? { ...existing, ...progressPayload, picCode: masterPayload.picCode, picEmail: masterPayload.picEmail }
            : { ...existing, ...progressPayload }));
      if (isNew) projects.push(merged);
      else projects = projects.map((p) => (p.id === id ? merged : p));
      $("project-modal").classList.add("hidden");
      render();
      showToast("Demo project updated locally.", "success");
      return;
    }

    try {
      if (isNew) {
        const id = masterPayload.joNumber.replace(/[^a-zA-Z0-9_-]/g, "-") + "-" + Date.now().toString(36);
        await firestore.setDoc(projectDoc(id), { ...masterPayload, ...progressPayload });
        showToast(`Created project ${masterPayload.joNumber}.`, "success");
      } else if (perms.canEditMaster) {
        await firestore.updateDoc(projectDoc(existing.id), { ...masterPayload, ...progressPayload });
        showToast(`Updated project ${masterPayload.joNumber}.`, "success");
      } else if (perms.canEditPic) {
        await firestore.updateDoc(projectDoc(existing.id), {
          ...progressPayload,
          picCode: masterPayload.picCode,
          picEmail: masterPayload.picEmail
        });
        showToast(`Updated progress & PIC for ${existing.joNumber}.`, "success");
      } else if (perms.canEditProgress) {
        await firestore.updateDoc(projectDoc(existing.id), progressPayload);
        showToast(`Updated progress for ${existing.joNumber}.`, "success");
      }
      $("project-modal").classList.add("hidden");
    } catch (err) {
      showToast(plainWriteError(err), "error");
    }
  }

  async function deleteCurrentProject() {
    if (!activeProjectId || getRole() !== "admin") return;
    const existing = projects.find((p) => p.id === activeProjectId);
    if (!existing) return;
    if (!window.confirm(`Delete project ${existing.joNumber} (${existing.client})? This cannot be undone.`)) return;
    if (isDemoMode()) {
      projects = projects.filter((p) => p.id !== existing.id);
      $("project-modal").classList.add("hidden");
      render();
      return;
    }
    try {
      await firestore.deleteDoc(projectDoc(existing.id));
      $("project-modal").classList.add("hidden");
      showToast(`Deleted project ${existing.joNumber}.`, "success");
    } catch (err) {
      showToast(plainWriteError(err), "error");
    }
  }

  async function saveCosting(event) {
    event.preventDefault();
    if (!isCostingRole(getRole()) || !activeProjectId) return;
    const existing = projects.find((p) => p.id === activeProjectId);
    if (!existing) return;

    const payload = {
      joNumber: existing.joNumber,
      contractValueVatEx: Number($("cf-vat-ex").value) || 0,
      contractValueVatInc: Number($("cf-vat-inc").value) || 0,
      dpCollected: Number($("cf-dp").value) || 0,
      approvedVOs: Number($("cf-vos").value) || 0,
      budgetedCogs: Number($("cf-budget-cogs").value) || 0,
      actualMaterials: Number($("cf-mat").value) || 0,
      actualLabor: Number($("cf-lab").value) || 0,
      actualSubcon: Number($("cf-sub").value) || 0,
      actualOverhead: Number($("cf-oh")?.value) || 0,
      contractValue: Number($("cf-vat-ex").value) || 0,
      quotedGpmPct: Number($("cf-quoted-gpm").value) || 0,
      retentionAmount: Number($("cf-retention-amt").value) || 0,
      retentionDueDate: $("cf-retention-due").value || "",
      updatedAt: new Date().toISOString(),
      updatedBy: getActor().email
    };
    const actualGpm = computeActualGpmPct(payload);
    payload.actualGpmPct = actualGpm ?? 0;

    const nowIso = payload.updatedAt;
    const sync = buildBudgetSyncDocs(existing, payload, getActor().email, nowIso);

    if (isDemoMode()) {
      costingById.set(existing.id, { id: existing.id, ...payload });
      projects = projects.map((row) => row.id === existing.id ? { ...row, ...sync.projectBudget } : row);
      render();
      showToast("Demo costing saved locally.", "success");
      return;
    }
    try {
      const batch = firestore.writeBatch(getDb());
      batch.set(costingDoc(existing.id), payload, { merge: true });
      batch.set(budgetsDoc(existing.id), sync.budget);
      batch.update(projectDoc(existing.id), sync.projectBudget);
      await batch.commit();
      showToast(`Saved Costing & GPM for ${existing.joNumber}.`, "success");
    } catch (err) {
      showToast(plainWriteError(err), "error");
    }
  }

  async function deleteCurrentCosting() {
    if (getRole() !== "admin" || !activeProjectId) return;
    if (!window.confirm("Delete this project's costing record?")) return;
    if (isDemoMode()) {
      costingById.delete(activeProjectId);
      $("btn-cost-delete").classList.add("hidden");
      render();
      return;
    }
    try {
      await firestore.deleteDoc(costingDoc(activeProjectId));
      showToast("Costing record deleted.", "success");
    } catch (err) {
      showToast(plainWriteError(err), "error");
    }
  }

  function bindEvents() {
    // Populate dropdowns
    if ($("proj-filter-status")) {
      $("proj-filter-status").innerHTML =
        `<option value="ACTIVE">Active Jobs</option><option value="ALL">All Statuses</option>` +
        PROJECT_STATUSES.map((s) => `<option value="${escapeHtml(s)}">${escapeHtml(s)}</option>`).join("");
    }
    if ($("proj-filter-scope")) {
      $("proj-filter-scope").innerHTML =
        `<option value="ALL">All Scope Types</option>` +
        SCOPE_TYPES.map((s) => `<option value="${escapeHtml(s)}">${escapeHtml(s)}</option>`).join("");
    }
    if ($("pf-scope")) {
      $("pf-scope").innerHTML = SCOPE_TYPES.map((s) => `<option value="${escapeHtml(s)}">${escapeHtml(s)}</option>`).join("");
    }
    if ($("pf-status")) {
      $("pf-status").innerHTML = PROJECT_STATUSES.map((s) => `<option value="${escapeHtml(s)}">${escapeHtml(s)}</option>`).join("");
    }
    if ($("pf-blocker-owner")) {
      $("pf-blocker-owner").innerHTML =
        `<option value="">Select owner…</option>` +
        BLOCKER_OWNERS.map((s) => `<option value="${escapeHtml(s)}">${escapeHtml(s)}</option>`).join("");
    }
    if ($("pf-proof-type")) {
      $("pf-proof-type").innerHTML =
        `<option value="">None</option>` +
        PROJECT_PROOF_TYPES.map((s) => `<option value="${escapeHtml(s)}">${escapeHtml(s)}</option>`).join("");
    }
    if ($("pf-proof-status")) {
      $("pf-proof-status").innerHTML = PROJECT_PROOF_STATUSES.map((s) => `<option value="${escapeHtml(s)}">${escapeHtml(s)}</option>`).join("");
    }

    $("proj-search")?.addEventListener("input", (e) => { filters.search = e.target.value; render(); });
    $("proj-filter-status")?.addEventListener("change", (e) => { filters.status = e.target.value; render(); });
    $("proj-filter-scope")?.addEventListener("change", (e) => { filters.scopeType = e.target.value; render(); });
    $("proj-filter-pic")?.addEventListener("change", (e) => { filters.pic = e.target.value; render(); });
    $("proj-btn-my")?.addEventListener("click", () => { filters.myOnly = !filters.myOnly; render(); });
    $("proj-chip-stale")?.addEventListener("click", () => { filters.staleOnly = !filters.staleOnly; render(); });
    $("proj-chip-delayed")?.addEventListener("click", () => { filters.delayedOnly = !filters.delayedOnly; render(); });
    $("proj-btn-columns")?.addEventListener("click", () => {
      tableView = tableView === "compact" ? "all" : "compact";
      render();
    });
    $("btn-new-project")?.addEventListener("click", () => openProjectModal(null));
    window.addEventListener("resize", () => syncTableChrome());

    $("projects-view")?.addEventListener("click", (e) => {
      const tickBtn = e.target.closest("[data-proj-tickets]");
      if (tickBtn) {
        jumpToTicketsByJo(tickBtn.dataset.projTickets);
        return;
      }
      const openBtn = e.target.closest("[data-proj-open]");
      if (openBtn) {
        openProjectModal(openBtn.dataset.projOpen);
        return;
      }
      const row = e.target.closest("[data-proj-row]");
      if (row) openProjectModal(row.dataset.projRow);
    });

    $("btn-proj-tickets")?.addEventListener("click", () => {
      const jo = $("btn-proj-tickets")?.dataset.projTickets;
      if (!jo) return;
      $("project-modal")?.classList.add("hidden");
      jumpToTicketsByJo(jo);
    });

    $("pf-status")?.addEventListener("change", updateGateFieldVisibility);
    $("proj-tab-details")?.addEventListener("click", () => setModalTab("details"));
    $("proj-tab-costing")?.addEventListener("click", () => setModalTab("costing"));
    $("proj-tab-budget")?.addEventListener("click", () => setModalTab("budget"));
    $("project-form")?.addEventListener("submit", saveProject);
    $("btn-proj-delete")?.addEventListener("click", deleteCurrentProject);
    $("costing-form")?.addEventListener("submit", saveCosting);
    $("btn-cost-delete")?.addEventListener("click", deleteCurrentCosting);

    ["cf-vat-ex", "cf-vos", "cf-mat", "cf-lab", "cf-sub", "cf-oh"].forEach((id) => {
      $(id)?.addEventListener("input", () => {
        if (id === "cf-vat-ex" && !$("cf-vat-inc").value) {
          const v = Number($("cf-vat-ex").value);
          if (Number.isFinite(v) && v > 0) $("cf-vat-inc").value = (v * 1.12).toFixed(2);
        }
        refreshLiveGpmPreview();
      });
    });
  }

  return {
    bindEvents,
    startListeners,
    stopListeners,
    render,
    openProjectModal
  };
}
