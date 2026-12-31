/* ==========================================================================
   G&L MOTORS E.A.S. — ERP Flotte, Paiements Journaliers, GPS, Contrats & Finance
   Tarif journalier fixe non négociable : 50.000 PYG / jour
   Multi-langue (ES / FR / EN) + Synchronisation Serveur Cloud (/api/erp)
   ========================================================================== */

const DAILY_RATE = 50000;
const STORAGE_KEY = "glmotors_erp_state_v1";
const AUTH_KEY = "gl_admin_auth";
const AUTH_VALUE = "BigLuck_OK";
const ADMIN_PASS = "BigLuck";
const ADMIN_LANG_KEY = "gl_admin_lang";
const CLOUD_API_URL = "/api/erp";

// ==========================================================================
// 1. MULTI-LANGUAGE ENGINE (Español / Français / English)
// ==========================================================================
function detectAdminLang() {
  const saved = localStorage.getItem(ADMIN_LANG_KEY);
  if (saved && ADMIN_I18N[saved]) return saved;
  const nav = (navigator.language || "es").toLowerCase();
  if (nav.startsWith("fr")) return "fr";
  if (nav.startsWith("en")) return "en";
  return "es"; // Default to Spanish for Paraguay
}

let currentAdminLang = detectAdminLang();

function t(key, vars = {}) {
  const dict = ADMIN_I18N[currentAdminLang] || ADMIN_I18N.es;
  let text = dict[key] || ADMIN_I18N.es[key] || key;
  for (const [k, v] of Object.entries(vars)) {
    text = text.replace(new RegExp(`\\{${k}\\}`, "g"), v);
  }
  return text;
}

function setAdminLang(lang, manual = false) {
  if (!ADMIN_I18N[lang]) return;
  currentAdminLang = lang;
  if (manual) localStorage.setItem(ADMIN_LANG_KEY, lang);
  document.documentElement.lang = lang;
  applyAdminI18n();
  renderAll();
}

function applyAdminI18n() {
  document.querySelectorAll("[data-a18n]").forEach((el) => {
    const key = el.getAttribute("data-a18n");
    if (key) el.textContent = t(key);
  });
  document.querySelectorAll("[data-a18n-html]").forEach((el) => {
    const key = el.getAttribute("data-a18n-html");
    if (key) el.innerHTML = t(key);
  });
  document.querySelectorAll("[data-a18n-ph]").forEach((el) => {
    const key = el.getAttribute("data-a18n-ph");
    if (key) el.placeholder = t(key);
  });
  document.querySelectorAll(".admin-lang-btn").forEach((btn) => {
    const isSel = btn.getAttribute("data-lang-btn") === currentAdminLang;
    if (isSel) {
      btn.classList.add("bg-black", "text-white", "shadow-xs");
      btn.classList.remove("text-gray-600", "hover:text-gray-900");
    } else {
      btn.classList.remove("bg-black", "text-white", "shadow-xs");
      btn.classList.add("text-gray-600", "hover:text-gray-900");
    }
  });
  refreshCloudStatusLabel();
}

// ==========================================================================
// 2. DATE HELPERS (Local Paraguay-safe YYYY-MM-DD, zero UTC shift)
// ==========================================================================
function toLocalIso(date) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function getTodayIso() {
  return toLocalIso(new Date());
}

function parseLocalIso(isoStr) {
  const [y, m, d] = isoStr.split("-").map(Number);
  return new Date(y, m - 1, d, 12, 0, 0);
}

function addDaysIso(isoStr, days) {
  const dt = parseLocalIso(isoStr);
  dt.setDate(dt.getDate() + days);
  return toLocalIso(dt);
}

function getDaysRange(startIso, endIso) {
  const result = [];
  if (!startIso || !endIso || startIso > endIso) return result;
  let cur = startIso;
  let guard = 0;
  while (cur <= endIso && guard < 1500) {
    result.push(cur);
    cur = addDaysIso(cur, 1);
    guard++;
  }
  return result;
}

function diffDaysInclusive(startIso, endIso) {
  if (!startIso || !endIso || startIso > endIso) return 0;
  const a = parseLocalIso(startIso);
  const b = parseLocalIso(endIso);
  return Math.round((b - a) / 86400000) + 1;
}

function formatDateFr(isoStr) {
  if (!isoStr) return "—";
  const [y, m, d] = isoStr.split("-");
  return `${d}/${m}/${y}`;
}

function formatGs(amount) {
  const n = Math.round(Number(amount) || 0);
  const sign = n < 0 ? "-" : "";
  const abs = Math.abs(n).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ".");
  return `${sign}₲ ${abs}`;
}

function escapeHtml(str) {
  return String(str || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

// ==========================================================================
// 3. STATE & REAL SERVER CLOUD SYNC (/api/erp + LocalStorage + IndexedDB)
// ==========================================================================
function createDefaultState() {
  return {
    version: 1,
    updatedAt: 0,
    initialCash: 0,
    initialTransferencia: 0,
    bikes: [
      {
        id: "bike-buler-1",
        name: "Buler Faiter Rojo 150cc",
        plate: "—",
        year: 2025,
        chassis: "",
        gpsId: "GPS-01",
        image: "assets/images/buler-faiter.png",
        status: "available",
        maintenanceReason: "",
        maintenanceSince: null
      },
      {
        id: "bike-desert-2",
        name: "Star New Desert Rojo 150cc",
        plate: "—",
        year: 2024,
        chassis: "",
        gpsId: "GPS-02",
        image: "assets/images/star-desert-rojo.png",
        status: "available",
        maintenanceReason: "",
        maintenanceSince: null
      },
      {
        id: "bike-enduro-3",
        name: "Enduro Star Negra 150cc",
        plate: "—",
        year: 2024,
        chassis: "",
        gpsId: "GPS-03",
        image: "assets/images/enduro-star-negra.png",
        status: "available",
        maintenanceReason: "",
        maintenanceSince: null
      },
      {
        id: "bike-xvr-4",
        name: "XVR Grise et Verte 150cc",
        plate: "—",
        year: 2025,
        chassis: "",
        gpsId: "GPS-04",
        image: "assets/images/xvr-150.png",
        status: "available",
        maintenanceReason: "",
        maintenanceSince: null
      },
      {
        id: "bike-boxer-5",
        name: "Boxer Azul 150cc",
        plate: "—",
        year: 2024,
        chassis: "",
        gpsId: "GPS-05",
        image: "assets/images/boxer-azul.png",
        status: "available",
        maintenanceReason: "",
        maintenanceSince: null
      }
    ],
    rentals: [],
    repuestos: []
  };
}

let erpState = loadLocalState();
let currentPeriod = "monthly";
let currentFleetFilter = "all";
let currentTimelineTab = "active";
let currentHistoryFilter = "all"; // all | rentals | gastos
let activeDocsRentalId = null;
let calendarRentalId = null;
let calendarYear = new Date().getFullYear();
let calendarMonth = new Date().getMonth(); // 0-indexed
let cloudSyncState = "checking"; // checking | ok | saving | pulling | not_configured | offline

// Camera scanner, pending onboarding docs & invoice scan state
let cameraStream = null;
let cameraFacingMode = "environment";
let cameraSession = null;
let cameraCapturedDataUrl = "";
let cameraMultiPages = [];
let pendingOnboardingDocs = [];
let pendingRepuestoScan = null;
let pendingRepuestoAiAnalyzed = false;

// Invoice Vault modal state
let invoicesVaultTab = "gastos"; // gastos | clients
let invoicesVaultScope = "month"; // month | all
let invoicesVaultSelectedKey = "";
let vaultToastTimer = null;

let growthChart = null;
let ratioChart = null;
let repuestosChart = null;

function loadLocalState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && Array.isArray(parsed.bikes)) {
        return {
          ...createDefaultState(),
          ...parsed,
          bikes: parsed.bikes || [],
          rentals: parsed.rentals || [],
          repuestos: parsed.repuestos || []
        };
      }
    }
  } catch (err) {
    console.warn("LocalStorage read error:", err);
  }
  return createDefaultState();
}

function setCloudStatus(stateKey) {
  cloudSyncState = stateKey;
  refreshCloudStatusLabel();
}

function refreshCloudStatusLabel() {
  const dot = document.getElementById("cloud-sync-dot");
  const txt = document.getElementById("cloud-sync-label");
  const banner = document.getElementById("cloud-setup-banner");
  const setupBox = document.getElementById("cloud-setup-instructions");

  const map = {
    checking: { cls: "bg-amber-400 animate-pulse", key: "sync_checking" },
    ok: { cls: "bg-emerald-500", key: "sync_ok" },
    saving: { cls: "bg-amber-400 animate-pulse", key: "sync_saving" },
    pulling: { cls: "bg-blue-400 animate-pulse", key: "sync_pulling" },
    not_configured: { cls: "bg-red-500 animate-pulse", key: "sync_not_configured" },
    offline: { cls: "bg-slate-400", key: "sync_offline" }
  };
  const cfg = map[cloudSyncState] || map.offline;
  if (dot) dot.className = `w-2 h-2 rounded-full inline-block ${cfg.cls}`;
  if (txt) txt.textContent = t(cfg.key);

  if (banner) {
    if (cloudSyncState === "not_configured") banner.classList.remove("hidden");
    else banner.classList.add("hidden");
  }
  if (setupBox) {
    if (cloudSyncState === "ok") setupBox.classList.add("hidden");
    else setupBox.classList.remove("hidden");
  }
}

let cloudPushTimer = null;
let isSyncingNow = false;

function saveState(skipCloudPush = false) {
  erpState.updatedAt = Date.now();
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(erpState));
  } catch (err) {
    console.error("LocalStorage quota warning:", err);
  }
  renderAll();

  if (!skipCloudPush) {
    setCloudStatus("saving");
    clearTimeout(cloudPushTimer);
    cloudPushTimer = setTimeout(() => {
      pushToCloud();
    }, 250);
  }
}

async function pushToCloud() {
  if (isSyncingNow) return;
  isSyncingNow = true;
  try {
    // Strip redundant heavy dataUrls for files safely archived in isolated /api/file keys
    const slimState = {
      ...erpState,
      rentals: (erpState.rentals || []).map((r) => ({
        ...r,
        documents: (r.documents || []).map((d) =>
          d.cloudFileId ? { ...d, dataUrl: "" } : d
        )
      })),
      repuestos: (erpState.repuestos || []).map((rep) =>
        rep.invoiceScan && rep.invoiceScan.cloudFileId
          ? { ...rep, invoiceScan: { ...rep.invoiceScan, dataUrl: "" } }
          : rep
      )
    };

    let res = await fetch(CLOUD_API_URL, {
      method: "PUT",
      cache: "no-store",
      headers: {
        "Content-Type": "application/json",
        "x-admin-pass": ADMIN_PASS
      },
      body: JSON.stringify({ data: slimState })
    });

    if (res.status === 503) {
      setCloudStatus("not_configured");
      return;
    }

    // Fallback safety for legacy un-migrated big inline dataUrls so finances/fleet always sync
    if (res.status === 413) {
      const lightweightState = {
        ...slimState,
        rentals: slimState.rentals.map((r) => ({
          ...r,
          documents: (r.documents || []).map((d) => ({
            ...d,
            dataUrl: d.dataUrl && d.dataUrl.length > 60000 ? "" : d.dataUrl
          }))
        }))
      };
      res = await fetch(CLOUD_API_URL, {
        method: "PUT",
        cache: "no-store",
        headers: {
          "Content-Type": "application/json",
          "x-admin-pass": ADMIN_PASS
        },
        body: JSON.stringify({ data: lightweightState })
      });
    }

    if (res.ok) {
      setCloudStatus("ok");
    } else {
      setCloudStatus("offline");
    }
  } catch (err) {
    setCloudStatus("offline");
  } finally {
    isSyncingNow = false;
  }
}

async function syncFromCloud(manual = false) {
  if (isSyncingNow) return;
  if (manual) setCloudStatus("pulling");
  isSyncingNow = true;
  try {
    const res = await fetch(CLOUD_API_URL, {
      method: "GET",
      cache: "no-store",
      headers: { "x-admin-pass": ADMIN_PASS }
    });

    if (res.status === 503) {
      setCloudStatus("not_configured");
      return;
    }
    if (!res.ok) {
      if (manual) setCloudStatus("offline");
      return;
    }

    const payload = await res.json();
    const remoteErp = payload?.data;

    if (remoteErp && Array.isArray(remoteErp.bikes)) {
      if ((remoteErp.updatedAt || 0) > (erpState.updatedAt || 0)) {
        erpState = {
          ...createDefaultState(),
          ...remoteErp,
          bikes: remoteErp.bikes || [],
          rentals: remoteErp.rentals || [],
          repuestos: remoteErp.repuestos || []
        };
        localStorage.setItem(STORAGE_KEY, JSON.stringify(erpState));
        renderAll();
        setCloudStatus("ok");
      } else if ((erpState.updatedAt || 0) > (remoteErp.updatedAt || 0)) {
        // Local device has newer edits: push them up to Cloud right away
        isSyncingNow = false;
        await pushToCloud();
        return;
      } else {
        setCloudStatus("ok");
      }
    } else {
      // Cloud DB is fresh & empty -> seed it with our current state
      if (erpState.updatedAt === 0) erpState.updatedAt = Date.now();
      isSyncingNow = false;
      await pushToCloud();
      return;
    }
  } catch (err) {
    setCloudStatus("offline");
  } finally {
    isSyncingNow = false;
  }
}

// IndexedDB for full-resolution local archive of uploaded files
function openFilesDb() {
  return new Promise((resolve, reject) => {
    if (!window.indexedDB) return reject(new Error("No IndexedDB"));
    const req = indexedDB.open("glmotors_files_db", 1);
    req.onupgradeneeded = (e) => {
      const db = e.target.result;
      if (!db.objectStoreNames.contains("files")) {
        db.createObjectStore("files", { keyPath: "id" });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function saveFileToIdb(docId, fullDataUrl) {
  try {
    const db = await openFilesDb();
    const tx = db.transaction("files", "readwrite");
    tx.objectStore("files").put({ id: docId, dataUrl: fullDataUrl });
  } catch {}
}

async function getFileFromIdb(docId) {
  try {
    const db = await openFilesDb();
    return new Promise((resolve) => {
      const tx = db.transaction("files", "readonly");
      const req = tx.objectStore("files").get(docId);
      req.onsuccess = () => resolve(req.result?.dataUrl || null);
      req.onerror = () => resolve(null);
    });
  } catch {
    return null;
  }
}

// ==========================================================================
// 4. AUTHENTICATION LOCK SCREEN ("BigLuck")
// ==========================================================================
function isAuthenticated() {
  return (
    sessionStorage.getItem(AUTH_KEY) === AUTH_VALUE ||
    localStorage.getItem(AUTH_KEY) === AUTH_VALUE
  );
}

function checkAuthOnLoad() {
  const overlay = document.getElementById("admin-lock-overlay");
  if (isAuthenticated() && overlay) {
    overlay.classList.add("hidden");
  }
}

function unlockAdminOverlay(e) {
  e.preventDefault();
  const input = document.getElementById("overlay-password-input");
  const err = document.getElementById("overlay-password-error");
  const val = (input?.value || "").trim();

  if (val === ADMIN_PASS) {
    sessionStorage.setItem(AUTH_KEY, AUTH_VALUE);
    localStorage.setItem(AUTH_KEY, AUTH_VALUE);
    document.getElementById("admin-lock-overlay")?.classList.add("hidden");
    if (err) err.classList.add("hidden");
    syncFromCloud(true);
  } else {
    if (err) err.classList.remove("hidden");
    if (input) {
      input.value = "";
      input.focus();
    }
  }
}

function lockAdmin() {
  sessionStorage.removeItem(AUTH_KEY);
  localStorage.removeItem(AUTH_KEY);
  document.getElementById("admin-lock-overlay")?.classList.remove("hidden");
  const input = document.getElementById("overlay-password-input");
  if (input) {
    input.value = "";
    input.focus();
  }
}

// ==========================================================================
// 5. RENTAL PAYMENT EVALUATION ENGINE
// ==========================================================================
function analyzeRentalPayments(rental) {
  const today = getTodayIso();
  const payments = rental.payments || {};

  if (rental.status === "future") {
    return {
      totalDaysElapsed: 0,
      paidCashDays: 0,
      paidTransferDays: 0,
      paidCashAmount: 0,
      paidTransferAmount: 0,
      totalPaidAmount: 0,
      todayStatus: "future",
      unpaidDates: [],
      unpaidCount: 0,
      unpaidAmount: 0,
      gpsAlert: false,
      dayLogs: []
    };
  }

  const endBoundary =
    rental.status === "completed" && rental.endDate
      ? (rental.endDate < today ? rental.endDate : today)
      : today;

  const days = getDaysRange(rental.startDate, endBoundary);
  let paidCashDays = 0;
  let paidTransferDays = 0;
  const unpaidDates = [];
  const dayLogs = [];

  for (const dateStr of days) {
    const entry = payments[dateStr];
    if (entry && entry.status === "paid") {
      if (entry.method === "cash") paidCashDays++;
      else paidTransferDays++;
      dayLogs.push({ date: dateStr, status: "paid", method: entry.method, amount: entry.amount || DAILY_RATE });
    } else if (entry && entry.status === "unpaid") {
      unpaidDates.push(dateStr);
      dayLogs.push({ date: dateStr, status: "unpaid", method: null, amount: DAILY_RATE });
    } else {
      if (dateStr < today || rental.status === "completed") {
        unpaidDates.push(dateStr);
        dayLogs.push({ date: dateStr, status: "unpaid", method: null, amount: DAILY_RATE });
      } else {
        dayLogs.push({ date: dateStr, status: "pending", method: null, amount: DAILY_RATE });
      }
    }
  }

  let todayStatus = "none";
  if (rental.status === "active" && rental.startDate <= today) {
    const tEntry = payments[today];
    if (tEntry?.status === "paid") todayStatus = "paid";
    else if (tEntry?.status === "unpaid") todayStatus = "unpaid";
    else todayStatus = "pending_today";
  }

  const paidCashAmount = paidCashDays * DAILY_RATE;
  const paidTransferAmount = paidTransferDays * DAILY_RATE;
  const unpaidCount = unpaidDates.length;
  const unpaidAmount = unpaidCount * DAILY_RATE;

  return {
    totalDaysElapsed: days.length,
    paidCashDays,
    paidTransferDays,
    paidCashAmount,
    paidTransferAmount,
    totalPaidAmount: paidCashAmount + paidTransferAmount,
    todayStatus,
    unpaidDates,
    unpaidCount,
    unpaidAmount,
    gpsAlert: unpaidCount >= 2,
    dayLogs
  };
}

// ==========================================================================
// 6. FINANCIAL METRICS & AGGREGATIONS
// ==========================================================================
function computeAllFinancials() {
  const today = getTodayIso();

  let totalPaidCash = 0;
  let totalPaidTransfer = 0;
  let totalUnpaidAmount = 0;
  let totalUnpaidDays = 0;
  const unpaidClientsList = [];
  const allRevenueEvents = [];
  const uniqueClients = new Set();

  for (const rental of erpState.rentals) {
    if (rental.clientName) {
      uniqueClients.add((rental.clientCi || rental.clientName).trim().toLowerCase());
    }
    const analysis = analyzeRentalPayments(rental);
    totalPaidCash += analysis.paidCashAmount;
    totalPaidTransfer += analysis.paidTransferAmount;
    totalUnpaidAmount += analysis.unpaidAmount;
    totalUnpaidDays += analysis.unpaidCount;

    for (const log of analysis.dayLogs) {
      if (log.status === "paid") {
        allRevenueEvents.push({
          date: log.date,
          amount: log.amount,
          method: log.method
        });
      }
    }

    if (analysis.unpaidCount > 0) {
      const bike = erpState.bikes.find((b) => b.id === rental.bikeId);
      unpaidClientsList.push({ rental, bike, analysis });
    }
  }

  unpaidClientsList.sort((a, b) => b.analysis.unpaidCount - a.analysis.unpaidCount);

  let totalRepuestosCash = 0;
  let totalRepuestosTransfer = 0;
  for (const rep of erpState.repuestos) {
    const amt = Number(rep.amount) || 0;
    if (rep.method === "transferencia") totalRepuestosTransfer += amt;
    else totalRepuestosCash += amt;
  }

  const cashBalance = (Number(erpState.initialCash) || 0) + totalPaidCash - totalRepuestosCash;
  const transferBalance = (Number(erpState.initialTransferencia) || 0) + totalPaidTransfer - totalRepuestosTransfer;
  const totalBalance = cashBalance + transferBalance;

  let rentedCount = 0;
  let availableCount = 0;
  let maintenanceCount = 0;
  let downtimeLossTotal = 0;

  for (const bike of erpState.bikes) {
    const activeRental = erpState.rentals.find((r) => r.bikeId === bike.id && r.status === "active");
    if (bike.status === "maintenance") {
      maintenanceCount++;
      const since = bike.maintenanceSince || today;
      const daysDown = Math.max(1, diffDaysInclusive(since, today));
      downtimeLossTotal += daysDown * DAILY_RATE;
    } else if (activeRental || bike.status === "rented") {
      rentedCount++;
    } else {
      availableCount++;
    }
  }

  const inServiceCount = rentedCount + availableCount;
  const periodStartIso = getPeriodStartIso(currentPeriod);
  const periodRev = allRevenueEvents
    .filter((ev) => !periodStartIso || ev.date >= periodStartIso)
    .reduce((acc, ev) => acc + ev.amount, 0);

  const periodRep = erpState.repuestos
    .filter((rep) => !periodStartIso || (rep.date || today) >= periodStartIso)
    .reduce((acc, rep) => acc + (Number(rep.amount) || 0), 0);

  return {
    cashIn: totalPaidCash,
    cashOut: totalRepuestosCash,
    cashBalance,
    transferIn: totalPaidTransfer,
    transferOut: totalRepuestosTransfer,
    transferBalance,
    totalBalance,
    rentedCount,
    availableCount,
    inServiceCount,
    maintenanceCount,
    downtimeLossTotal,
    totalUnpaidAmount,
    totalUnpaidDays,
    unpaidClientsList,
    uniqueClientsCount: uniqueClients.size,
    allRevenueEvents,
    periodStartIso,
    periodRev,
    periodRep,
    periodNet: periodRev - periodRep
  };
}

function getPeriodStartIso(period) {
  const today = getTodayIso();
  if (period === "daily") return today;
  if (period === "weekly") return addDaysIso(today, -6);
  if (period === "monthly") return addDaysIso(today, -29);
  return null;
}

// ==========================================================================
// 7. RENDERING UI (PARTIE 1 + PARTIE 2)
// ==========================================================================
function renderAll() {
  const stats = computeAllFinancials();
  renderPart1Finance(stats);
  renderDnitFiscalModule();
  renderPart2Alerts(stats);
  renderFleetGrid();
  renderTimelineRentals();
  populateSelectDropdowns();
  renderHistorySection();
  const calModal = document.getElementById("monthly-calendar-modal");
  if (calModal && !calModal.classList.contains("hidden") && calendarRentalId) {
    renderMonthlyCalendar();
  }
}

function renderPart1Finance(stats) {
  document.getElementById("bank-cash-balance").textContent = formatGs(stats.cashBalance);
  document.getElementById("bank-cash-in").textContent = `+ ${formatGs(stats.cashIn)}`;
  document.getElementById("bank-cash-out").textContent = `- ${formatGs(stats.cashOut)}`;

  document.getElementById("bank-transfer-balance").textContent = formatGs(stats.transferBalance);
  document.getElementById("bank-transfer-in").textContent = `+ ${formatGs(stats.transferIn)}`;
  document.getElementById("bank-transfer-out").textContent = `- ${formatGs(stats.transferOut)}`;

  document.getElementById("bank-total-balance").textContent = formatGs(stats.totalBalance);
  document.getElementById("daily-runrate-pill").textContent = `${formatGs(stats.rentedCount * DAILY_RATE)} ${t("active_day_flow")}`;

  const totalInflows = stats.cashIn + stats.transferIn;
  let cashPct = 50;
  let bankPct = 50;
  if (totalInflows > 0) {
    cashPct = Math.round((stats.cashIn / totalInflows) * 100);
    bankPct = 100 - cashPct;
  } else if (stats.cashBalance + stats.transferBalance > 0) {
    const posCash = Math.max(0, stats.cashBalance);
    const posBank = Math.max(0, stats.transferBalance);
    const sumPos = posCash + posBank || 1;
    cashPct = Math.round((posCash / sumPos) * 100);
    bankPct = 100 - cashPct;
  }
  document.getElementById("ratio-bar-cash").style.width = `${cashPct}%`;
  document.getElementById("ratio-bar-bank").style.width = `${bankPct}%`;
  document.getElementById("ratio-label-cash").textContent = `${t("ratio_cash")} : ${cashPct}%`;
  document.getElementById("ratio-label-bank").textContent = `${t("ratio_bank")} : ${bankPct}%`;

  document.getElementById("stat-rented-count").textContent = stats.rentedCount;
  document.getElementById("stat-available-count").textContent = stats.availableCount;
  const totalBikes = erpState.bikes.length || 1;
  const occRate = Math.round((stats.rentedCount / totalBikes) * 100);
  document.getElementById("stat-occupancy-rate").textContent = `${t("kpi_occ_rate")} ${occRate}% (${erpState.bikes.length} ${t("kpi_bikes_total")})`;

  document.getElementById("stat-in-service-count").textContent = stats.inServiceCount;
  document.getElementById("stat-out-service-count").textContent = stats.maintenanceCount;
  document.getElementById("stat-downtime-loss").textContent = formatGs(stats.downtimeLossTotal);

  document.getElementById("stat-unpaid-amount").textContent = formatGs(stats.totalUnpaidAmount);
  document.getElementById("stat-unpaid-count").textContent = stats.totalUnpaidDays;
  document.getElementById("stat-unpaid-clients").textContent = stats.unpaidClientsList.length;

  document.getElementById("stat-clients-served").textContent = stats.uniqueClientsCount;
  document.getElementById("stat-period-net").textContent = formatGs(stats.periodNet);

  ["daily", "weekly", "monthly", "total"].forEach((p) => {
    const btn = document.getElementById(`period-btn-${p}`);
    if (!btn) return;
    btn.className =
      p === currentPeriod
        ? "period-btn px-3.5 py-1.5 rounded-full text-xs font-bold transition-all cursor-pointer bg-black text-white shadow-sm"
        : "period-btn px-3.5 py-1.5 rounded-full text-xs font-bold transition-all cursor-pointer text-gray-600 hover:text-gray-900";
  });

  document.getElementById("period-revenue").textContent = formatGs(stats.periodRev);
  document.getElementById("period-repuestos").textContent = formatGs(stats.periodRep);
  document.getElementById("period-profit").textContent = formatGs(stats.periodNet);
  const ratioStr =
    stats.periodRep > 0
      ? `${(stats.periodRev / stats.periodRep).toFixed(2)}x (${Math.round((stats.periodNet / Math.max(1, stats.periodRev)) * 100)}% ${t("margin_word")})`
      : stats.periodRev > 0
      ? t("ratio_inf")
      : "—";
  document.getElementById("period-ratio").textContent = ratioStr;

  renderCharts(stats);

  const repContainer = document.getElementById("repuestos-list");
  const sortedRep = [...erpState.repuestos].sort((a, b) => (b.date || "").localeCompare(a.date || ""));
  document.getElementById("repuestos-count-badge").textContent = `${sortedRep.length} ${t("repuestos_count_suffix")}`;

  if (sortedRep.length === 0) {
    repContainer.innerHTML = `<div class="text-xs text-gray-400 italic py-2">${escapeHtml(t("no_repuestos"))}</div>`;
  } else {
    repContainer.innerHTML = sortedRep
      .slice(0, 15)
      .map((rep) => {
        const bike = erpState.bikes.find((b) => b.id === rep.bikeId);
        const methodBadge =
          rep.method === "transferencia"
            ? `<span class="text-indigo-700 bg-indigo-50 px-1.5 py-0.5 rounded font-bold">🏦 ${escapeHtml(t("ratio_bank"))}</span>`
            : `<span class="text-emerald-700 bg-emerald-50 px-1.5 py-0.5 rounded font-bold">💵 ${escapeHtml(t("ratio_cash"))}</span>`;
        const scanBadge =
          rep.invoiceScan
            ? `<button type="button" onclick="viewRepuestoInvoiceScan('${rep.id}')" title="${escapeHtml(t("dnit_btn_view_scan"))}" class="text-[10px] px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 font-bold cursor-pointer hover:bg-amber-200">🧾</button>`
            : "";
        return `
          <div class="flex-shrink-0 w-60 rounded-2xl border border-gray-200 bg-gray-50 p-3 text-xs space-y-1.5">
            <div class="flex items-center justify-between gap-2">
              <span class="font-bold text-gray-900 truncate">${escapeHtml(rep.description)}</span>
              <div class="flex items-center gap-1 shrink-0">
                ${scanBadge}
                <button type="button" onclick="deleteRepuesto('${rep.id}')" class="text-gray-400 hover:text-red-600 cursor-pointer">✕</button>
              </div>
            </div>
            <div class="flex items-center justify-between">
              <span class="font-black text-amber-700">${formatGs(rep.amount)}</span>
              ${methodBadge}
            </div>
            <div class="text-[10px] text-gray-500 flex justify-between">
              <span class="truncate max-w-[120px]">${bike ? escapeHtml(bike.name) : escapeHtml(t("general_workshop"))}</span>
              <span>${formatDateFr(rep.date)}</span>
            </div>
          </div>
        `;
      })
      .join("");
  }
}

function setFinancialPeriod(period) {
  currentPeriod = period;
  renderAll();
}

function buildTimeSeriesBuckets(stats) {
  const today = getTodayIso();
  let dates = [];

  if (currentPeriod === "daily") {
    for (let i = 6; i >= 0; i--) dates.push(addDaysIso(today, -i));
  } else if (currentPeriod === "weekly") {
    for (let i = 13; i >= 0; i--) dates.push(addDaysIso(today, -i));
  } else if (currentPeriod === "monthly") {
    for (let i = 29; i >= 0; i--) dates.push(addDaysIso(today, -i));
  } else {
    const allDates = [
      ...stats.allRevenueEvents.map((e) => e.date),
      ...erpState.repuestos.map((r) => r.date),
      ...erpState.rentals.map((r) => r.startDate)
    ].filter(Boolean);
    const minDate = allDates.length > 0 ? allDates.sort()[0] : addDaysIso(today, -14);
    dates = getDaysRange(minDate <= today ? minDate : today, today);
    if (dates.length > 60) dates = dates.slice(-60);
  }

  const revByDate = {};
  const repByDate = {};
  for (const ev of stats.allRevenueEvents) revByDate[ev.date] = (revByDate[ev.date] || 0) + ev.amount;
  for (const r of erpState.repuestos) {
    const d = r.date || today;
    repByDate[d] = (repByDate[d] || 0) + (Number(r.amount) || 0);
  }

  const labels = dates.map((d) => {
    const [, m, day] = d.split("-");
    return `${day}/${m}`;
  });
  const revSeries = dates.map((d) => revByDate[d] || 0);
  const repSeries = dates.map((d) => repByDate[d] || 0);
  const cumNetSeries = [];
  let runningNet = 0;

  for (let i = 0; i < dates.length; i++) {
    runningNet += revSeries[i] - repSeries[i];
    cumNetSeries.push(runningNet);
  }

  return { labels, revSeries, repSeries, cumNetSeries };
}

function renderCharts(stats) {
  if (typeof Chart === "undefined") return;
  const series = buildTimeSeriesBuckets(stats);

  if (growthChart) growthChart.destroy();
  if (ratioChart) ratioChart.destroy();
  if (repuestosChart) repuestosChart.destroy();

  const ctxGrowth = document.getElementById("chart-growth")?.getContext("2d");
  if (ctxGrowth) {
    growthChart = new Chart(ctxGrowth, {
      type: "line",
      data: {
        labels: series.labels,
        datasets: [
          {
            label: t("chart_lbl_rev"),
            data: series.revSeries,
            borderColor: "#199E5E",
            backgroundColor: "rgba(25, 158, 94, 0.12)",
            fill: true,
            tension: 0.35,
            borderWidth: 2.5
          },
          {
            label: t("chart_lbl_cumnet"),
            data: series.cumNetSeries,
            borderColor: "#0f172a",
            borderDash: [5, 4],
            fill: false,
            tension: 0.35,
            borderWidth: 2
          }
        ]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: { legend: { display: true, labels: { boxWidth: 10, font: { size: 10 } } } },
        scales: { y: { beginAtZero: true, ticks: { font: { size: 10 } } }, x: { ticks: { font: { size: 10 } } } }
      }
    });
  }

  const ctxRatio = document.getElementById("chart-ratio")?.getContext("2d");
  if (ctxRatio) {
    ratioChart = new Chart(ctxRatio, {
      type: "bar",
      data: {
        labels: series.labels,
        datasets: [
          {
            label: t("chart_lbl_rev_short"),
            data: series.revSeries,
            backgroundColor: "rgba(52, 209, 134, 0.75)",
            borderRadius: 6
          },
          {
            label: t("chart_lbl_rep"),
            data: series.repSeries,
            backgroundColor: "rgba(239, 68, 68, 0.75)",
            borderRadius: 6
          }
        ]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: { legend: { display: true, labels: { boxWidth: 10, font: { size: 10 } } } },
        scales: { y: { beginAtZero: true, ticks: { font: { size: 10 } } }, x: { ticks: { font: { size: 10 } } } }
      }
    });
  }

  const ctxRep = document.getElementById("chart-repuestos")?.getContext("2d");
  if (ctxRep) {
    repuestosChart = new Chart(ctxRep, {
      type: "line",
      data: {
        labels: series.labels,
        datasets: [
          {
            label: t("chart_lbl_rep"),
            data: series.repSeries,
            borderColor: "#d97706",
            backgroundColor: "rgba(217, 119, 6, 0.15)",
            fill: true,
            tension: 0.3,
            borderWidth: 2.5
          }
        ]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: { legend: { display: true, labels: { boxWidth: 10, font: { size: 10 } } } },
        scales: { y: { beginAtZero: true, ticks: { font: { size: 10 } } }, x: { ticks: { font: { size: 10 } } } }
      }
    });
  }
}

// ==========================================================================
// 8. PARTIE 2: ALERTES NIVEAU 1 & NIVEAU 2 (COUPURE GPS)
// ==========================================================================
function renderPart2Alerts(stats) {
  const container = document.getElementById("alerts-center");
  const today = getTodayIso();
  const blocks = [];

  const gpsAlerts = stats.unpaidClientsList.filter((item) => item.analysis.gpsAlert);
  for (const item of gpsAlerts) {
    const { rental, bike, analysis } = item;
    const phoneClean = (rental.clientPhone || "").replace(/\D/g, "");
    const waMsg = encodeURIComponent(
      `Hola ${rental.clientName}, tenés ${analysis.unpaidCount} días de alquiler impagos (${formatGs(analysis.unpaidAmount)}) en G&L MOTORS por la moto ${bike?.name || ""}. Por contrato, procedemos al corte remoto por GPS si no se regulariza de inmediato.`
    );
    blocks.push(`
      <div class="alert-gps-pulse rounded-3xl bg-red-600 text-white p-5 shadow-lg border-2 border-red-400">
        <div class="flex flex-wrap items-center justify-between gap-4">
          <div class="space-y-1 flex-1 min-w-[260px]">
            <div class="flex items-center gap-2 flex-wrap">
              <span class="px-2.5 py-0.5 rounded-full bg-yellow-300 text-black text-[11px] font-black uppercase tracking-wider">
                ${escapeHtml(t("alert_gps_badge"))} (${analysis.unpaidCount} ${escapeHtml(t("alert_gps_unpaid_word"))})
              </span>
              ${rental.gpsCutTriggered ? `<span class="px-2 py-0.5 rounded-full bg-black/40 text-white text-[10px] font-bold">${escapeHtml(t("alert_gps_already_cut"))}</span>` : ""}
            </div>
            <h3 class="text-base sm:text-lg font-black">
              ${escapeHtml(rental.clientName)} • ${escapeHtml(bike?.name || "Moto")} (${escapeHtml(bike?.gpsId || "GPS")}) — ${escapeHtml(t("alert_gps_debt"))} ${formatGs(analysis.unpaidAmount)}
            </h3>
            <p class="text-xs text-red-100 font-medium">
              ${escapeHtml(t("alert_gps_msg_1"))} <strong>${analysis.unpaidCount}</strong> ${escapeHtml(t("alert_gps_msg_2"))} ${escapeHtml(bike?.plate || "N/A")}).
            </p>
          </div>
          <div class="flex flex-wrap items-center gap-2">
            <button type="button" onclick="toggleGpsCut('${rental.id}')" class="px-3.5 py-2 rounded-full bg-black hover:bg-gray-900 text-yellow-300 text-xs font-extrabold cursor-pointer transition-all">
              ${escapeHtml(rental.gpsCutTriggered ? t("btn_gps_cut_done") : t("btn_gps_cut_mark"))}
            </button>
            ${phoneClean ? `<a href="https://wa.me/${phoneClean}?text=${waMsg}" target="_blank" class="px-3.5 py-2 rounded-full bg-[#25D366] hover:bg-[#1ebe5a] text-white text-xs font-extrabold">💬 WhatsApp</a>` : ""}
            <button type="button" onclick="openUnpaidDetailsModal()" class="px-3.5 py-2 rounded-full bg-white text-red-700 hover:bg-red-50 text-xs font-extrabold cursor-pointer">
              ${escapeHtml(t("btn_settle"))}
            </button>
          </div>
        </div>
      </div>
    `);
  }

  const pendingTodayRentals = erpState.rentals.filter((r) => {
    if (r.status !== "active") return false;
    return analyzeRentalPayments(r).todayStatus === "pending_today";
  });

  for (const rental of pendingTodayRentals) {
    const bike = erpState.bikes.find((b) => b.id === rental.bikeId);
    blocks.push(`
      <div class="rounded-2xl bg-red-50 border-2 border-red-400 p-4 shadow-sm flex flex-wrap items-center justify-between gap-3">
        <div class="flex items-center gap-3">
          <div class="w-10 h-10 rounded-full bg-red-600 text-white flex items-center justify-center font-black text-lg flex-shrink-0">!</div>
          <div>
            <p class="text-xs font-extrabold text-red-700 uppercase tracking-wider">${escapeHtml(t("alert_today_title"))} (${formatDateFr(today)})</p>
            <p class="text-sm font-bold text-gray-900">
              <span class="text-red-700">${escapeHtml(t("alert_today_q_1"))} ${escapeHtml(rental.clientName)} ${escapeHtml(t("alert_today_q_2"))}</span>
              <span class="text-gray-600 font-medium">(${escapeHtml(bike?.name || "Moto")} — ₲ 50.000)</span>
            </p>
          </div>
        </div>
        <div class="flex flex-wrap items-center gap-2">
          <button type="button" onclick="markDayPayment('${rental.id}', '${today}', 'paid', 'cash')" class="px-3.5 py-2 rounded-full bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold cursor-pointer shadow-xs">
            ${escapeHtml(t("btn_yes_cash"))}
          </button>
          <button type="button" onclick="markDayPayment('${rental.id}', '${today}', 'paid', 'transferencia')" class="px-3.5 py-2 rounded-full bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold cursor-pointer shadow-xs">
            ${escapeHtml(t("btn_yes_transfer"))}
          </button>
          <button type="button" onclick="markDayPayment('${rental.id}', '${today}', 'unpaid', null)" class="px-3.5 py-2 rounded-full bg-red-600 hover:bg-red-700 text-white text-xs font-bold cursor-pointer shadow-xs">
            ${escapeHtml(t("btn_no_unpaid"))}
          </button>
        </div>
      </div>
    `);
  }

  if (blocks.length === 0) {
    container.innerHTML = `
      <div class="rounded-2xl bg-emerald-50 border border-emerald-200 px-4 py-3 text-xs font-semibold text-emerald-900 flex items-center gap-2">
        <span>✅</span>
        <span>${escapeHtml(t("alerts_all_ok"))} (${formatDateFr(today)})</span>
      </div>
    `;
  } else {
    container.innerHTML = blocks.join("");
  }
}

// ==========================================================================
// 9. GRILLE DES MOTOS & GESTION OPÉRATIONNELLE
// ==========================================================================
function setFleetFilter(filter) {
  currentFleetFilter = filter;
  renderFleetGrid();
}

function renderFleetGrid() {
  const today = getTodayIso();

  ["all", "rented", "available", "maintenance"].forEach((f) => {
    const btn = document.getElementById(`fleet-filter-${f}`);
    if (!btn) return;
    btn.className =
      f === currentFleetFilter
        ? "fleet-filter-btn px-3.5 py-2 rounded-full text-xs font-bold cursor-pointer transition-all bg-black text-white shadow-sm"
        : "fleet-filter-btn px-3.5 py-2 rounded-full text-xs font-bold cursor-pointer transition-all bg-white border border-gray-200 text-gray-700 hover:bg-gray-100";
  });

  const grid = document.getElementById("fleet-grid");
  const enrichedBikes = erpState.bikes.map((bike) => {
    const activeRental = erpState.rentals.find((r) => r.bikeId === bike.id && r.status === "active");
    const derivedStatus = bike.status === "maintenance" ? "maintenance" : activeRental ? "rented" : "available";
    return { bike, activeRental, derivedStatus };
  });

  const filtered = enrichedBikes.filter((item) => currentFleetFilter === "all" || item.derivedStatus === currentFleetFilter);
  document.getElementById("fleet-count-label").textContent = `${filtered.length} ${t("fleet_shown")}`;

  if (filtered.length === 0) {
    grid.innerHTML = `<div class="col-span-full rounded-3xl bg-white border border-gray-200 p-8 text-center text-sm text-gray-500">${escapeHtml(t("fleet_empty"))}</div>`;
    return;
  }

  grid.innerHTML = filtered
    .map(({ bike, activeRental, derivedStatus }) => {
      if (derivedStatus === "rented" && activeRental) {
        const analysis = analyzeRentalPayments(activeRental);
        const docsCount = (activeRental.documents || []).length;
        const daysRented = diffDaysInclusive(activeRental.startDate, today);
        const recentDays = [];
        for (let i = 6; i >= 0; i--) {
          const d = addDaysIso(today, -i);
          if (d >= activeRental.startDate) recentDays.push(d);
        }

        const todayBanner =
          analysis.todayStatus === "paid"
            ? `<div class="rounded-xl bg-emerald-50 border border-emerald-200 px-3 py-2 text-xs font-bold text-emerald-800 flex items-center justify-between gap-2">
                <span>${escapeHtml(t("paid_today_ok"))} (${activeRental.payments[today]?.method === "transferencia" ? `🏦 ${escapeHtml(t("ratio_bank"))}` : `💵 ${escapeHtml(t("ratio_cash"))}`})</span>
                <div class="flex items-center gap-2">
                  <button type="button" onclick="printDailyReceipt('${activeRental.id}', '${today}')" title="${escapeHtml(t("dnit_btn_receipt"))}" class="px-2 py-0.5 rounded-full bg-white border border-emerald-200 text-[10px] font-bold text-emerald-800 hover:bg-emerald-100 cursor-pointer">🧾 ${escapeHtml(t("dnit_btn_receipt"))}</button>
                  <button type="button" onclick="markDayPayment('${activeRental.id}', '${today}', 'unpaid', null)" class="text-[10px] underline text-gray-500 hover:text-red-600 cursor-pointer">${escapeHtml(t("btn_correct"))}</button>
                </div>
              </div>`
            : `<div class="rounded-xl bg-red-50 border-2 border-red-400 p-3 space-y-2">
                <div class="flex items-center justify-between">
                  <span class="text-xs font-black text-red-700">
                    ${escapeHtml(analysis.todayStatus === "unpaid" ? t("unpaid_today_badge") : t("paid_today_q"))} (₲ 50.000)
                  </span>
                </div>
                <div class="grid grid-cols-3 gap-1.5">
                  <button type="button" onclick="markDayPayment('${activeRental.id}', '${today}', 'paid', 'cash')" class="py-1.5 px-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-bold cursor-pointer">${escapeHtml(t("btn_yes_cash_sm"))}</button>
                  <button type="button" onclick="markDayPayment('${activeRental.id}', '${today}', 'paid', 'transferencia')" class="py-1.5 px-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-[11px] font-bold cursor-pointer">${escapeHtml(t("btn_yes_transf_sm"))}</button>
                  <button type="button" onclick="markDayPayment('${activeRental.id}', '${today}', 'unpaid', null)" class="py-1.5 px-2 rounded-lg bg-red-600 hover:bg-red-700 text-white text-[11px] font-bold cursor-pointer">${escapeHtml(t("btn_no_sm"))}</button>
                </div>
              </div>`;

        const gpsWarning = analysis.gpsAlert
          ? `<div class="rounded-xl bg-red-600 text-white px-3 py-2 text-[11px] font-black flex items-center justify-between gap-2">
              <span>🚨 ${analysis.unpaidCount} ${escapeHtml(t("alert_gps_unpaid_word"))} (${formatGs(analysis.unpaidAmount)}) — ${escapeHtml(t("gps_strip_cut"))}</span>
              <button type="button" onclick="toggleGpsCut('${activeRental.id}')" class="px-2 py-0.5 rounded bg-black text-yellow-300 text-[10px] cursor-pointer">${escapeHtml(activeRental.gpsCutTriggered ? t("gps_strip_btn_done") : t("gps_strip_btn"))}</button>
            </div>`
          : analysis.unpaidCount === 1
          ? `<div class="rounded-xl bg-amber-100 text-amber-900 px-3 py-1.5 text-[11px] font-bold">
              ${escapeHtml(t("one_unpaid_warn"))} (${formatGs(analysis.unpaidAmount)})
            </div>`
          : "";

        const dayPillsHtml = recentDays
          .map((d) => {
            const p = activeRental.payments?.[d];
            const [, mm, dd] = d.split("-");
            let cls = "bg-gray-100 text-gray-600 border-gray-200";
            let icon = "•";
            if (p?.status === "paid" && p.method === "cash") {
              cls = "bg-emerald-100 text-emerald-800 border-emerald-300";
              icon = "💵";
            } else if (p?.status === "paid" && p.method === "transferencia") {
              cls = "bg-indigo-100 text-indigo-800 border-indigo-300";
              icon = "🏦";
            } else if (p?.status === "unpaid" || d < today) {
              cls = "bg-red-100 text-red-700 border-red-300";
              icon = "✕";
            }
            return `
              <button type="button" onclick="cycleDayPayment('${activeRental.id}', '${d}')" title="${formatDateFr(d)}" class="flex flex-col items-center px-1.5 py-1 rounded-lg border text-[10px] font-bold cursor-pointer hover:scale-105 transition-transform ${cls}">
                <span>${dd}/${mm}</span>
                <span>${icon}</span>
              </button>
            `;
          })
          .join("");

        return `
          <div class="rounded-3xl bg-white border ${analysis.gpsAlert ? "border-red-500 ring-2 ring-red-200" : "border-gray-200"} shadow-sm overflow-hidden flex flex-col justify-between p-5 space-y-4">
            <div class="space-y-3">
              <div class="flex items-start justify-between gap-3">
                <div class="flex items-center gap-3">
                  <img src="${escapeHtml(bike.image || "assets/images/logo-gl-motors.jpg")}" alt="${escapeHtml(bike.name)}" class="w-14 h-14 rounded-2xl object-contain bg-gray-50 border border-gray-100 p-1" />
                  <div>
                    <span class="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 text-[10px] font-black uppercase">
                      ${escapeHtml(t("status_rented"))} (${daysRented}${t("word_day_short")})
                    </span>
                    <h3 class="font-extrabold text-base text-gray-900 leading-snug mt-0.5">${escapeHtml(bike.name)}</h3>
                    <p class="text-[11px] text-gray-500">${escapeHtml(t("lbl_plate"))} <strong>${escapeHtml(bike.plate || "—")}</strong> • ${escapeHtml(bike.gpsId || "GPS")}</p>
                  </div>
                </div>
                <button type="button" onclick="openEditBikeModal('${bike.id}')" class="text-xs text-gray-400 hover:text-gray-800 p-1 cursor-pointer">✏️</button>
              </div>

              <div class="rounded-2xl bg-gray-50 border border-gray-100 p-3 text-xs space-y-1">
                <div class="flex justify-between">
                  <span class="text-gray-500">${escapeHtml(t("lbl_client"))}</span>
                  <span class="font-extrabold text-gray-900">${escapeHtml(activeRental.clientName)}</span>
                </div>
                <div class="flex justify-between">
                  <span class="text-gray-500">${escapeHtml(t("lbl_ci_tel"))}</span>
                  <span class="font-semibold text-gray-800">${escapeHtml(activeRental.clientCi)} • ${escapeHtml(activeRental.clientPhone)}</span>
                </div>
                <div class="flex justify-between">
                  <span class="text-gray-500">${escapeHtml(t("lbl_rented_since"))}</span>
                  <span class="font-bold text-gray-900">${formatDateFr(activeRental.startDate)}</span>
                </div>
                <div class="flex justify-between">
                  <span class="text-gray-500">${escapeHtml(t("lbl_total_paid"))}</span>
                  <span class="font-black text-emerald-700">${formatGs(analysis.totalPaidAmount)}</span>
                </div>
              </div>

              ${gpsWarning}
              ${todayBanner}

              <div>
                <p class="text-[10px] font-bold uppercase tracking-wider text-gray-400 mb-1.5">${escapeHtml(t("last_7_days"))}</p>
                <div class="flex flex-wrap items-stretch gap-1">
                  ${dayPillsHtml}
                  <button type="button" onclick="openMonthlyCalendarModal('${activeRental.id}')" title="${escapeHtml(t("cal_open_tooltip"))}" aria-label="${escapeHtml(t("cal_open_tooltip"))}" class="flex items-center justify-center px-2.5 py-1 rounded-lg border-2 border-dashed border-gray-300 bg-white hover:border-black hover:bg-gray-50 text-gray-800 text-sm font-black cursor-pointer transition-all">+</button>
                </div>
              </div>
            </div>

            <div class="pt-3 border-t border-gray-100 grid grid-cols-2 gap-2">
              <button type="button" onclick="openContractDocsModal('${activeRental.id}')" class="py-2 px-3 rounded-xl bg-gray-900 hover:bg-gray-800 text-white text-[11px] font-bold cursor-pointer">
                ${escapeHtml(t("btn_contract_docs"))} (${docsCount})
              </button>
              <button type="button" onclick="endRentalAndSwitchPrompt('${activeRental.id}')" class="py-2 px-3 rounded-xl bg-amber-50 hover:bg-amber-100 border border-amber-200 text-amber-900 text-[11px] font-bold cursor-pointer">
                ${escapeHtml(t("btn_end_switch"))}
              </button>
              <button type="button" onclick="openBikeHistoryModal('${bike.id}')" class="py-1.5 px-3 rounded-xl bg-gray-100 hover:bg-gray-200 text-gray-700 text-[11px] font-semibold cursor-pointer">
                ${escapeHtml(t("btn_bike_history"))}
              </button>
              <button type="button" onclick="openMaintenanceModal('${bike.id}')" class="py-1.5 px-3 rounded-xl bg-red-50 hover:bg-red-100 text-red-700 text-[11px] font-semibold cursor-pointer">
                ${escapeHtml(t("btn_out_service"))}
              </button>
            </div>
          </div>
        `;
      }

      if (derivedStatus === "maintenance") {
        const since = bike.maintenanceSince || today;
        const daysDown = Math.max(1, diffDaysInclusive(since, today));
        const lossEst = daysDown * DAILY_RATE;

        return `
          <div class="rounded-3xl bg-white border-2 border-amber-300 shadow-sm overflow-hidden flex flex-col justify-between p-5 space-y-4">
            <div class="space-y-3">
              <div class="flex items-start justify-between gap-3">
                <div class="flex items-center gap-3">
                  <img src="${escapeHtml(bike.image || "assets/images/logo-gl-motors.jpg")}" alt="${escapeHtml(bike.name)}" class="w-14 h-14 rounded-2xl object-contain bg-gray-50 border border-gray-100 p-1 opacity-75" />
                  <div>
                    <span class="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-red-100 text-red-800 text-[10px] font-black uppercase">
                      ${escapeHtml(t("status_maintenance"))} (${daysDown}${t("word_day_short")})
                    </span>
                    <h3 class="font-extrabold text-base text-gray-900 leading-snug mt-0.5">${escapeHtml(bike.name)}</h3>
                    <p class="text-[11px] text-gray-500">${escapeHtml(t("lbl_plate"))} <strong>${escapeHtml(bike.plate || "—")}</strong> • ${escapeHtml(bike.gpsId || "GPS")}</p>
                  </div>
                </div>
                <button type="button" onclick="openEditBikeModal('${bike.id}')" class="text-xs text-gray-400 hover:text-gray-800 p-1 cursor-pointer">✏️</button>
              </div>

              <div class="rounded-2xl bg-amber-50 border border-amber-200 p-3.5 text-xs space-y-1.5">
                <p class="font-bold text-amber-900">${escapeHtml(t("maint_reason"))} ${escapeHtml(bike.maintenanceReason || "—")}</p>
                <p class="text-amber-800">${escapeHtml(t("maint_since"))} <strong>${formatDateFr(since)}</strong></p>
                <p class="font-black text-red-700 pt-1 border-t border-amber-200">${escapeHtml(t("maint_loss"))} - ${formatGs(lossEst)}</p>
              </div>
            </div>

            <div class="pt-3 border-t border-gray-100 grid grid-cols-2 gap-2">
              <button type="button" onclick="returnBikeToService('${bike.id}')" class="col-span-2 py-2.5 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold cursor-pointer">
                ${escapeHtml(t("btn_back_service"))}
              </button>
              <button type="button" onclick="openRepuestoModal('${bike.id}')" class="py-1.5 px-3 rounded-xl bg-amber-100 hover:bg-amber-200 text-amber-900 text-[11px] font-bold cursor-pointer">
                ${escapeHtml(t("btn_add_repuesto_card"))}
              </button>
              <button type="button" onclick="openBikeHistoryModal('${bike.id}')" class="py-1.5 px-3 rounded-xl bg-gray-100 hover:bg-gray-200 text-gray-700 text-[11px] font-semibold cursor-pointer">
                ${escapeHtml(t("btn_bike_history"))}
              </button>
            </div>
          </div>
        `;
      }

      return `
        <div class="rounded-3xl bg-white border border-gray-200 shadow-sm overflow-hidden flex flex-col justify-between p-5 space-y-4">
          <div class="space-y-3">
            <div class="flex items-start justify-between gap-3">
              <div class="flex items-center gap-3">
                <img src="${escapeHtml(bike.image || "assets/images/logo-gl-motors.jpg")}" alt="${escapeHtml(bike.name)}" class="w-14 h-14 rounded-2xl object-contain bg-gray-50 border border-gray-100 p-1" />
                <div>
                  <span class="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-blue-100 text-blue-800 text-[10px] font-black uppercase">
                    ${escapeHtml(t("status_available"))}
                  </span>
                  <h3 class="font-extrabold text-base text-gray-900 leading-snug mt-0.5">${escapeHtml(bike.name)}</h3>
                  <p class="text-[11px] text-gray-500">${escapeHtml(t("lbl_plate"))} <strong>${escapeHtml(bike.plate || "—")}</strong> • ${escapeHtml(bike.gpsId || "GPS")}</p>
                </div>
              </div>
              <button type="button" onclick="openEditBikeModal('${bike.id}')" class="text-xs text-gray-400 hover:text-gray-800 p-1 cursor-pointer">✏️</button>
            </div>

            <div class="rounded-2xl bg-blue-50/50 border border-blue-100 p-3 text-xs text-gray-600">
              ${escapeHtml(t("avail_desc"))}
            </div>
          </div>

          <div class="pt-3 border-t border-gray-100 grid grid-cols-2 gap-2">
            <button type="button" onclick="openRentalModal('${bike.id}', 'active')" class="col-span-2 py-2.5 px-3 rounded-xl bg-[#199E5E] hover:bg-[#14824d] text-white text-xs font-bold cursor-pointer">
              ${escapeHtml(t("btn_start_rental"))}
            </button>
            <button type="button" onclick="openBikeHistoryModal('${bike.id}')" class="py-1.5 px-3 rounded-xl bg-gray-100 hover:bg-gray-200 text-gray-700 text-[11px] font-semibold cursor-pointer">
              ${escapeHtml(t("btn_bike_history"))}
            </button>
            <button type="button" onclick="openMaintenanceModal('${bike.id}')" class="py-1.5 px-3 rounded-xl bg-red-50 hover:bg-red-100 text-red-700 text-[11px] font-semibold cursor-pointer">
              ${escapeHtml(t("btn_out_service"))}
            </button>
          </div>
        </div>
      `;
    })
    .join("");
}

// ==========================================================================
// 10. TIMELINE & POLICE LOOKUP
// ==========================================================================
function setTimelineTab(tab) {
  currentTimelineTab = tab;
  renderTimelineRentals();
}

function renderTimelineRentals() {
  ["active", "future", "completed"].forEach((tab) => {
    const btn = document.getElementById(`timeline-tab-${tab}`);
    if (!btn) return;
    btn.className =
      tab === currentTimelineTab
        ? "timeline-tab-btn px-3.5 py-1.5 rounded-full text-xs font-bold cursor-pointer transition-all bg-black text-white shadow-sm"
        : "timeline-tab-btn px-3.5 py-1.5 rounded-full text-xs font-bold cursor-pointer transition-all text-gray-600 hover:text-gray-900";
  });

  const list = document.getElementById("rentals-timeline-list");
  const filtered = erpState.rentals
    .filter((r) => r.status === currentTimelineTab)
    .sort((a, b) => (b.startDate || "").localeCompare(a.startDate || ""));

  if (filtered.length === 0) {
    list.innerHTML = `<div class="text-xs text-gray-500 text-center py-6 bg-gray-50 rounded-2xl">${escapeHtml(t("timeline_empty"))}</div>`;
    return;
  }

  list.innerHTML = filtered
    .map((r) => {
      const bike = erpState.bikes.find((b) => b.id === r.bikeId);
      const analysis = analyzeRentalPayments(r);
      const docsCount = (r.documents || []).length;

      return `
        <div class="rounded-2xl border border-gray-200 bg-gray-50/70 p-4 flex flex-wrap items-center justify-between gap-4">
          <div class="space-y-1">
            <div class="flex items-center gap-2 flex-wrap">
              <span class="font-extrabold text-sm text-gray-900">${escapeHtml(r.clientName)}</span>
              <span class="text-xs text-gray-500">C.I. ${escapeHtml(r.clientCi)}</span>
              <span class="px-2 py-0.5 rounded-full bg-white border border-gray-200 text-[11px] font-bold text-gray-800">${escapeHtml(bike?.name || "Moto")} (${escapeHtml(bike?.plate || "—")})</span>
            </div>
            <p class="text-xs text-gray-600">
              ${escapeHtml(t("lbl_period"))} <strong>${formatDateFr(r.startDate)}</strong> → <strong>${r.endDate ? formatDateFr(r.endDate) : escapeHtml(t("lbl_ongoing"))}</strong>
              • ${escapeHtml(t("label_collected"))} <strong class="text-emerald-700">${formatGs(analysis.totalPaidAmount)}</strong>
              ${analysis.unpaidAmount > 0 ? `• <strong class="text-red-600">${escapeHtml(t("lbl_unpaid_short"))} ${formatGs(analysis.unpaidAmount)}</strong>` : ""}
            </p>
          </div>
          <div class="flex flex-wrap items-center gap-2">
            ${
              r.status === "future"
                ? `<button type="button" onclick="activateFutureRental('${r.id}')" class="px-3 py-1.5 rounded-full bg-emerald-600 text-white text-xs font-bold cursor-pointer">${escapeHtml(t("btn_start_now"))}</button>`
                : ""
            }
            <button type="button" onclick="openContractDocsModal('${r.id}')" class="px-3 py-1.5 rounded-full bg-gray-900 text-white text-xs font-bold cursor-pointer hover:bg-gray-800">
              ${escapeHtml(t("btn_contract_docs"))} (${docsCount})
            </button>
            <button type="button" onclick="deleteRental('${r.id}')" class="p-1.5 rounded-full text-gray-400 hover:text-red-600 cursor-pointer text-xs">🗑️</button>
          </div>
        </div>
      `;
    })
    .join("");
}

function setHistoryFilter(filter) {
  currentHistoryFilter = filter;
  renderHistorySection();
}

function clearHistoryDate() {
  const inp = document.getElementById("history-date-input");
  if (inp) inp.value = "";
  renderHistorySection();
}

function renderHistorySection() {
  ["all", "rentals", "gastos"].forEach((f) => {
    const btn = document.getElementById(`hist-filter-${f}`);
    if (!btn) return;
    btn.className =
      f === currentHistoryFilter
        ? "hist-filter-btn px-3.5 py-1.5 rounded-full text-xs font-semibold cursor-pointer transition-all bg-white text-gray-900 shadow-xs"
        : "hist-filter-btn px-3.5 py-1.5 rounded-full text-xs font-semibold cursor-pointer transition-all text-gray-500 hover:text-gray-900";
  });

  const container = document.getElementById("history-results");
  if (!container) return;

  const targetDate = document.getElementById("history-date-input")?.value || "";
  const bikeFilter = document.getElementById("history-bike-select")?.value || "";
  const textFilter = (document.getElementById("history-text-input")?.value || "").trim().toLowerCase();

  const items = [];

  if (currentHistoryFilter === "all" || currentHistoryFilter === "rentals") {
    for (const r of erpState.rentals) {
      const bike = erpState.bikes.find((b) => b.id === r.bikeId);
      if (bikeFilter && r.bikeId !== bikeFilter) continue;
      if (targetDate) {
        if (r.startDate > targetDate) continue;
        if (r.endDate && r.endDate < targetDate) continue;
      }
      if (textFilter) {
        const hay = `${r.clientName} ${r.clientCi} ${r.clientPhone} ${bike?.name || ""} ${bike?.plate || ""}`.toLowerCase();
        if (!hay.includes(textFilter)) continue;
      }
      items.push({ type: "rental", sortDate: r.startDate || "", data: r, bike });
    }
  }

  if (currentHistoryFilter === "all" || currentHistoryFilter === "gastos") {
    for (const g of erpState.repuestos) {
      const bike = erpState.bikes.find((b) => b.id === g.bikeId);
      if (bikeFilter && g.bikeId !== bikeFilter) continue;
      if (targetDate && (g.date || "") !== targetDate) continue;
      if (textFilter) {
        const hay = `${g.description} ${g.category || "Repuesto"} ${bike?.name || ""} ${bike?.plate || ""}`.toLowerCase();
        if (!hay.includes(textFilter)) continue;
      }
      items.push({ type: "gasto", sortDate: g.date || "", data: g, bike });
    }
  }

  items.sort((a, b) => (b.sortDate || "").localeCompare(a.sortDate || ""));

  if (items.length === 0) {
    container.innerHTML = `<div class="px-5 py-8 text-center text-xs text-gray-400 italic">${escapeHtml(t("hist_empty"))}</div>`;
    return;
  }

  container.innerHTML = items
    .map((item) => {
      if (item.type === "rental") {
        const r = item.data;
        const bike = item.bike;
        const analysis = analyzeRentalPayments(r);
        const docsCount = (r.documents || []).length;
        const statusPill =
          r.status === "active"
            ? `<span class="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 text-[10px] font-bold">${escapeHtml(t("opt_status_active"))}</span>`
            : r.status === "future"
            ? `<span class="px-2 py-0.5 rounded-full bg-blue-100 text-blue-800 text-[10px] font-bold">${escapeHtml(t("opt_status_future"))}</span>`
            : `<span class="px-2 py-0.5 rounded-full bg-gray-100 text-gray-700 text-[10px] font-bold">${escapeHtml(t("opt_status_completed"))}</span>`;

        return `
          <div class="p-4 flex flex-wrap items-center justify-between gap-3 hover:bg-[#FAFAFC] transition-colors">
            <div class="flex items-center gap-3 min-w-[220px]">
              <div class="w-10 h-10 rounded-2xl bg-[#F5F5F7] flex items-center justify-center text-lg flex-shrink-0">🏍️</div>
              <div class="space-y-0.5">
                <div class="flex items-center gap-2 flex-wrap">
                  <span class="font-bold text-sm text-gray-900">${escapeHtml(r.clientName)}</span>
                  <span class="text-[11px] text-gray-400">C.I. ${escapeHtml(r.clientCi)}</span>
                  ${statusPill}
                </div>
                <p class="text-xs text-gray-500">
                  ${escapeHtml(bike?.name || "Moto")} (${escapeHtml(bike?.plate || "—")}) • ${formatDateFr(r.startDate)} → ${r.endDate ? formatDateFr(r.endDate) : escapeHtml(t("lbl_ongoing"))}
                </p>
                <p class="text-[11px] font-semibold">
                  <span class="text-emerald-700">${formatGs(analysis.totalPaidAmount)}</span>
                  ${analysis.unpaidAmount > 0 ? `<span class="text-red-600 ml-2">• ${escapeHtml(t("lbl_unpaid_short"))} ${formatGs(analysis.unpaidAmount)}</span>` : ""}
                </p>
              </div>
            </div>
            <div class="flex flex-wrap items-center gap-1.5">
              <button type="button" onclick="openEditRentalModal('${r.id}')" class="px-3 py-1.5 rounded-full bg-[#F5F5F7] hover:bg-gray-200 text-gray-900 text-[11px] font-semibold cursor-pointer">
                ✏️ ${escapeHtml(t("btn_edit"))}
              </button>
              <button type="button" onclick="openMonthlyCalendarModal('${r.id}')" class="px-3 py-1.5 rounded-full bg-[#F5F5F7] hover:bg-gray-200 text-gray-900 text-[11px] font-semibold cursor-pointer">
                📅 ${escapeHtml(t("btn_calendar"))}
              </button>
              <button type="button" onclick="openContractDocsModal('${r.id}')" class="px-3 py-1.5 rounded-full bg-gray-900 hover:bg-gray-800 text-white text-[11px] font-semibold cursor-pointer">
                📁 (${docsCount})
              </button>
            </div>
          </div>
        `;
      }

      // Gasto item
      const g = item.data;
      const bike = item.bike;
      const catLabel = g.category || "Repuesto";
      const methodLabel = g.method === "transferencia" ? `🏦 ${t("ratio_bank")}` : `💵 ${t("ratio_cash")}`;
      const scanBtn = g.invoiceScan
        ? `<button type="button" onclick="viewRepuestoInvoiceScan('${g.id}')" class="px-2.5 py-1.5 rounded-full bg-amber-100 hover:bg-amber-200 text-amber-900 text-[11px] font-bold cursor-pointer">🧾</button>`
        : "";
      return `
        <div class="p-4 flex flex-wrap items-center justify-between gap-3 hover:bg-[#FAFAFC] transition-colors">
          <div class="flex items-center gap-3 min-w-[220px]">
            <div class="w-10 h-10 rounded-2xl bg-amber-50 flex items-center justify-center text-lg flex-shrink-0">💸</div>
            <div class="space-y-0.5">
              <div class="flex items-center gap-2 flex-wrap">
                <span class="font-bold text-sm text-gray-900">${escapeHtml(g.description)}</span>
                <span class="px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 text-[10px] font-bold">${escapeHtml(catLabel)}</span>
                ${g.invoiceNumber ? `<span class="text-[10px] text-gray-400 font-semibold">#${escapeHtml(g.invoiceNumber)}</span>` : ""}
              </div>
              <p class="text-xs text-gray-500">
                ${bike ? escapeHtml(bike.name) : escapeHtml(t("general_workshop"))} • ${formatDateFr(g.date)} • ${escapeHtml(methodLabel)}${g.supplierName ? ` • ${escapeHtml(g.supplierName)}` : ""}
              </p>
            </div>
          </div>
          <div class="flex items-center gap-2">
            <span class="font-bold text-sm text-amber-700 tabular-nums">- ${formatGs(g.amount)}</span>
            ${scanBtn}
            <button type="button" onclick="openEditRepuestoModal('${g.id}')" class="px-3 py-1.5 rounded-full bg-[#F5F5F7] hover:bg-gray-200 text-gray-900 text-[11px] font-semibold cursor-pointer">
              ✏️ ${escapeHtml(t("btn_edit"))}
            </button>
            <button type="button" onclick="deleteRepuesto('${g.id}')" class="p-1.5 rounded-full text-gray-400 hover:text-red-600 cursor-pointer text-xs">🗑️</button>
          </div>
        </div>
      `;
    })
    .join("");
}

// ==========================================================================
// 11. ACTIONS MÉTIER & MODALES
// ==========================================================================
function markDayPayment(rentalId, dateStr, status, method) {
  const rental = erpState.rentals.find((r) => r.id === rentalId);
  if (!rental) return;
  if (!rental.payments) rental.payments = {};
  rental.payments[dateStr] = {
    status,
    method: status === "paid" ? method : null,
    amount: DAILY_RATE,
    updatedAt: Date.now()
  };
  saveState();
}

function cycleDayPayment(rentalId, dateStr) {
  const rental = erpState.rentals.find((r) => r.id === rentalId);
  if (!rental) return;
  const cur = rental.payments?.[dateStr];
  if (!cur || cur.status !== "paid") {
    markDayPayment(rentalId, dateStr, "paid", "cash");
  } else if (cur.method === "cash") {
    markDayPayment(rentalId, dateStr, "paid", "transferencia");
  } else {
    markDayPayment(rentalId, dateStr, "unpaid", null);
  }
}

function settleAllClientUnpaid(rentalId, method) {
  const rental = erpState.rentals.find((r) => r.id === rentalId);
  if (!rental) return;
  const analysis = analyzeRentalPayments(rental);
  if (!rental.payments) rental.payments = {};
  for (const d of analysis.unpaidDates) {
    rental.payments[d] = { status: "paid", method, amount: DAILY_RATE, updatedAt: Date.now() };
  }
  rental.gpsCutTriggered = false;
  saveState();
  openUnpaidDetailsModal();
}

function toggleGpsCut(rentalId) {
  const rental = erpState.rentals.find((r) => r.id === rentalId);
  if (!rental) return;
  rental.gpsCutTriggered = !rental.gpsCutTriggered;
  saveState();
}

function endRentalAndSwitchPrompt(rentalId) {
  const rental = erpState.rentals.find((r) => r.id === rentalId);
  if (!rental) return;
  const bike = erpState.bikes.find((b) => b.id === rental.bikeId);
  const analysis = analyzeRentalPayments(rental);

  let warnMsg = t("confirm_end_rental", { client: rental.clientName, bike: bike?.name || "Moto" });
  if (analysis.unpaidAmount > 0) {
    warnMsg += t("confirm_end_unpaid_warn", { amount: formatGs(analysis.unpaidAmount) });
  }
  if (!confirm(warnMsg)) return;

  rental.status = "completed";
  rental.endDate = getTodayIso();
  if (bike) bike.status = "available";
  saveState();

  if (confirm(t("confirm_start_next"))) {
    openRentalModal(bike?.id || "", "active");
  }
}

function activateFutureRental(rentalId) {
  const rental = erpState.rentals.find((r) => r.id === rentalId);
  if (!rental) return;
  const conflict = erpState.rentals.find((r) => r.bikeId === rental.bikeId && r.status === "active");
  if (conflict) {
    alert(t("alert_conflict_future", { client: conflict.clientName }));
    return;
  }
  rental.status = "active";
  rental.startDate = getTodayIso();
  const bike = erpState.bikes.find((b) => b.id === rental.bikeId);
  if (bike) bike.status = "rented";
  saveState();
}

function deleteRental(rentalId) {
  if (!confirm(t("confirm_delete_rental"))) return;
  const rental = erpState.rentals.find((r) => r.id === rentalId);
  if (rental && rental.status === "active") {
    const bike = erpState.bikes.find((b) => b.id === rental.bikeId);
    if (bike) bike.status = "available";
  }
  erpState.rentals = erpState.rentals.filter((r) => r.id !== rentalId);
  saveState();
}

function openModal(id) {
  document.getElementById(id)?.classList.remove("hidden");
  document.body.style.overflow = "hidden";
}

function closeModal(id) {
  document.getElementById(id)?.classList.add("hidden");
  const openOverlay = Array.from(document.querySelectorAll(".fixed.inset-0")).some(
    (el) => el.id !== "admin-lock-overlay" && !el.classList.contains("hidden")
  );
  if (!openOverlay) {
    document.body.style.overflow = "";
  }
}

function populateSelectDropdowns() {
  const bikeOptions = erpState.bikes
    .map((b) => `<option value="${b.id}">${escapeHtml(b.name)} (${escapeHtml(b.plate || "—")})</option>`)
    .join("");

  const histBikeSel = document.getElementById("history-bike-select");
  if (histBikeSel) {
    const prev = histBikeSel.value;
    histBikeSel.innerHTML = `<option value="">${escapeHtml(t("police_all_bikes"))}</option>${bikeOptions}`;
    histBikeSel.value = prev;
  }

  const editRentalBikeSel = document.getElementById("edit-rental-bike");
  if (editRentalBikeSel) {
    const prev = editRentalBikeSel.value;
    editRentalBikeSel.innerHTML = bikeOptions;
    if (prev) editRentalBikeSel.value = prev;
  }

  const repBikeSel = document.getElementById("repuesto-bike-select");
  if (repBikeSel) {
    repBikeSel.innerHTML = `<option value="">${escapeHtml(t("general_workshop"))}</option>${bikeOptions}`;
  }
}

function openUnpaidDetailsModal() {
  const stats = computeAllFinancials();
  const body = document.getElementById("unpaid-modal-body");

  if (stats.unpaidClientsList.length === 0) {
    body.innerHTML = `
      <div class="rounded-2xl bg-emerald-50 border border-emerald-200 p-6 text-center text-sm font-bold text-emerald-800">
        ${escapeHtml(t("modal_unpaid_empty"))}
      </div>
    `;
  } else {
    body.innerHTML = stats.unpaidClientsList
      .map(({ rental, bike, analysis }) => {
        const phoneClean = (rental.clientPhone || "").replace(/\D/g, "");
        return `
          <div class="rounded-2xl bg-white border ${analysis.gpsAlert ? "border-red-500 ring-2 ring-red-100" : "border-gray-200"} p-4 space-y-3">
            <div class="flex flex-wrap items-start justify-between gap-2">
              <div>
                <div class="flex items-center gap-2 flex-wrap">
                  <span class="font-extrabold text-base text-gray-900">${escapeHtml(rental.clientName)}</span>
                  <span class="text-xs text-gray-500">C.I. ${escapeHtml(rental.clientCi)}</span>
                  ${analysis.gpsAlert ? `<span class="px-2 py-0.5 rounded-full bg-red-600 text-white text-[10px] font-black">🚨 ${escapeHtml(t("gps_strip_cut"))}</span>` : ""}
                </div>
                <p class="text-xs text-gray-600 mt-0.5">${escapeHtml(bike?.name || "Moto")} • Tel : ${escapeHtml(rental.clientPhone)}</p>
                <p class="text-[11px] text-gray-500 mt-1">
                  ${escapeHtml(t("modal_unpaid_days"))} (${analysis.unpaidCount}) : ${analysis.unpaidDates.map(formatDateFr).join(", ")}
                </p>
              </div>
              <div class="text-right">
                <p class="text-xl font-black text-red-600">${formatGs(analysis.unpaidAmount)}</p>
                <p class="text-[10px] text-gray-400">${escapeHtml(t("modal_unpaid_owed"))}</p>
              </div>
            </div>
            <div class="flex flex-wrap items-center gap-2 pt-2 border-t border-gray-100">
              <button type="button" onclick="settleAllClientUnpaid('${rental.id}', 'cash')" class="px-3 py-1.5 rounded-full bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold cursor-pointer">
                ${escapeHtml(t("btn_settle_cash"))}
              </button>
              <button type="button" onclick="settleAllClientUnpaid('${rental.id}', 'transferencia')" class="px-3 py-1.5 rounded-full bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold cursor-pointer">
                ${escapeHtml(t("btn_settle_transfer"))}
              </button>
              ${phoneClean ? `<a href="https://wa.me/${phoneClean}" target="_blank" class="px-3 py-1.5 rounded-full bg-[#25D366] text-white text-xs font-bold">💬 WhatsApp</a>` : ""}
            </div>
          </div>
        `;
      })
      .join("");
  }

  openModal("unpaid-modal");
}

function openAddBikeModal() {
  document.getElementById("bike-modal-title").textContent = t("modal_bike_add");
  document.getElementById("bike-form-id").value = "";
  document.getElementById("bike-form-name").value = "";
  document.getElementById("bike-form-plate").value = "";
  document.getElementById("bike-form-year").value = "2025";
  document.getElementById("bike-form-chassis").value = "";
  document.getElementById("bike-form-gps").value = `GPS-0${erpState.bikes.length + 1}`;
  openModal("add-bike-modal");
}

function openEditBikeModal(bikeId) {
  const bike = erpState.bikes.find((b) => b.id === bikeId);
  if (!bike) return;
  document.getElementById("bike-modal-title").textContent = t("modal_bike_edit");
  document.getElementById("bike-form-id").value = bike.id;
  document.getElementById("bike-form-name").value = bike.name || "";
  document.getElementById("bike-form-plate").value = bike.plate === "—" ? "" : bike.plate || "";
  document.getElementById("bike-form-year").value = bike.year || 2025;
  document.getElementById("bike-form-chassis").value = bike.chassis || "";
  document.getElementById("bike-form-gps").value = bike.gpsId || "";
  document.getElementById("bike-form-image").value = bike.image || "assets/images/logo-gl-motors.jpg";
  openModal("add-bike-modal");
}

function submitBikeForm(e) {
  e.preventDefault();
  const id = document.getElementById("bike-form-id").value;
  const bikeData = {
    name: document.getElementById("bike-form-name").value.trim(),
    plate: document.getElementById("bike-form-plate").value.trim() || "—",
    year: Number(document.getElementById("bike-form-year").value) || 2025,
    chassis: document.getElementById("bike-form-chassis").value.trim(),
    gpsId: document.getElementById("bike-form-gps").value.trim(),
    image: document.getElementById("bike-form-image").value
  };

  if (id) {
    const existing = erpState.bikes.find((b) => b.id === id);
    if (existing) Object.assign(existing, bikeData);
  } else {
    erpState.bikes.push({
      id: `bike-${Date.now()}`,
      ...bikeData,
      status: "available",
      maintenanceReason: "",
      maintenanceSince: null
    });
  }
  closeModal("add-bike-modal");
  saveState();
}

function populateExistingClientsDropdown() {
  const sel = document.getElementById("rental-existing-client");
  if (!sel) return;
  const seen = new Map();
  for (const r of erpState.rentals) {
    if (!r.clientName) continue;
    const key = (r.clientCi || r.clientName).trim().toLowerCase();
    if (!seen.has(key)) seen.set(key, r);
  }
  const opts = [...seen.values()].map(
    (c, idx) => `<option value="${escapeHtml(c.id)}">${escapeHtml(c.clientName)} (${escapeHtml(c.clientCi || "—")})</option>`
  );
  sel.innerHTML = `<option value="">${escapeHtml(t("opt_new_client"))}</option>${opts.join("")}`;
}

function prefillExistingClient() {
  const selId = document.getElementById("rental-existing-client")?.value;
  if (!selId) {
    document.getElementById("rental-client-name").value = "";
    document.getElementById("rental-client-ci").value = "";
    document.getElementById("rental-client-phone").value = "";
    document.getElementById("rental-client-address").value = "";
    return;
  }
  const ref = erpState.rentals.find((r) => r.id === selId);
  if (!ref) return;
  document.getElementById("rental-client-name").value = ref.clientName || "";
  document.getElementById("rental-client-ci").value = ref.clientCi || "";
  document.getElementById("rental-client-phone").value = ref.clientPhone || "";
  document.getElementById("rental-client-address").value = ref.clientAddress || "";
}

function openRentalModal(defaultBikeId = "", defaultType = "active") {
  const sel = document.getElementById("rental-bike-select");
  const typeSel = document.getElementById("rental-type-select");
  const dateInp = document.getElementById("rental-start-date");

  sel.innerHTML = erpState.bikes
    .map((b) => {
      const hasActive = erpState.rentals.some((r) => r.bikeId === b.id && r.status === "active");
      return `<option value="${b.id}">${escapeHtml(b.name)} ${hasActive ? escapeHtml(t("word_occupied")) : escapeHtml(t("word_free"))}</option>`;
    })
    .join("");

  populateExistingClientsDropdown();
  if (defaultBikeId) sel.value = defaultBikeId;
  if (typeSel) typeSel.value = defaultType;
  if (dateInp) dateInp.value = getTodayIso();

  document.getElementById("rental-client-name").value = "";
  document.getElementById("rental-client-ci").value = "";
  document.getElementById("rental-client-phone").value = "";
  document.getElementById("rental-client-address").value = "";
  document.getElementById("rental-first-pay-status").value = "pending";
  document.getElementById("rental-deposit").value = "0";
  pendingOnboardingDocs = [];
  renderOnboardingDocsList();

  openModal("rental-modal");
}

function submitRentalForm(e) {
  e.preventDefault();
  const bikeId = document.getElementById("rental-bike-select").value;
  let status = document.getElementById("rental-type-select").value;
  const startDate = document.getElementById("rental-start-date").value || getTodayIso();

  const existingActive = erpState.rentals.find((r) => r.bikeId === bikeId && r.status === "active");
  if (status === "active" && existingActive) {
    if (!confirm(t("confirm_force_future", { client: existingActive.clientName }))) return;
    status = "future";
  }

  const firstPay = document.getElementById("rental-first-pay-status").value;
  const payments = {};
  if (status === "active" && (firstPay === "paid_cash" || firstPay === "paid_transferencia")) {
    payments[startDate] = {
      status: "paid",
      method: firstPay === "paid_cash" ? "cash" : "transferencia",
      amount: DAILY_RATE,
      updatedAt: Date.now()
    };
  }

  const newRental = {
    id: `rent-${Date.now()}`,
    bikeId,
    clientName: document.getElementById("rental-client-name").value.trim(),
    clientCi: document.getElementById("rental-client-ci").value.trim(),
    clientPhone: document.getElementById("rental-client-phone").value.trim(),
    clientAddress: document.getElementById("rental-client-address").value.trim(),
    depositAmount: Number(document.getElementById("rental-deposit").value) || 0,
    startDate,
    endDate: null,
    dailyRate: DAILY_RATE,
    status,
    gpsCutTriggered: false,
    payments,
    documents: [...pendingOnboardingDocs]
  };

  pendingOnboardingDocs = [];
  erpState.rentals.push(newRental);
  if (status === "active") {
    const bike = erpState.bikes.find((b) => b.id === bikeId);
    if (bike) {
      bike.status = "rented";
      bike.maintenanceReason = "";
      bike.maintenanceSince = null;
    }
  }

  closeModal("rental-modal");
  saveState();
  openContractDocsModal(newRental.id);
}

function resetRepuestoFiscalFields() {
  const s = document.getElementById("repuesto-supplier");
  const r = document.getElementById("repuesto-ruc");
  const n = document.getElementById("repuesto-invoice-num");
  const tb = document.getElementById("repuesto-timbrado");
  const st = document.getElementById("repuesto-ocr-status");
  if (s) s.value = "";
  if (r) r.value = "";
  if (n) n.value = "";
  if (tb) tb.value = "";
  if (st) {
    st.textContent = "";
    st.className = "hidden rounded-xl px-3 py-2 text-[11px] font-semibold";
  }
}

function openRepuestoModal(defaultBikeId = "") {
  populateSelectDropdowns();
  document.getElementById("repuesto-modal-title").textContent = t("modal_rep_title");
  document.getElementById("repuesto-form-id").value = "";
  document.getElementById("repuesto-category").value = "Repuesto";
  const sel = document.getElementById("repuesto-bike-select");
  if (sel) sel.value = defaultBikeId || "";
  document.getElementById("repuesto-desc").value = "";
  document.getElementById("repuesto-amount").value = "";
  document.getElementById("repuesto-method").value = "cash";
  document.getElementById("repuesto-date").value = getTodayIso();
  resetRepuestoFiscalFields();
  pendingRepuestoScan = null;
  pendingRepuestoAiAnalyzed = false;
  renderRepuestoScanPreview();
  openModal("repuesto-modal");
}

function openEditRepuestoModal(repId) {
  const rep = erpState.repuestos.find((r) => r.id === repId);
  if (!rep) return;
  populateSelectDropdowns();
  document.getElementById("repuesto-modal-title").textContent = t("modal_rep_edit_title");
  document.getElementById("repuesto-form-id").value = rep.id;
  document.getElementById("repuesto-category").value = rep.category || "Repuesto";
  document.getElementById("repuesto-bike-select").value = rep.bikeId || "";
  document.getElementById("repuesto-desc").value = rep.description || "";
  document.getElementById("repuesto-amount").value = rep.amount || 0;
  document.getElementById("repuesto-method").value = rep.method || "cash";
  document.getElementById("repuesto-date").value = rep.date || getTodayIso();
  resetRepuestoFiscalFields();
  document.getElementById("repuesto-supplier").value = rep.supplierName || "";
  document.getElementById("repuesto-ruc").value = rep.supplierRuc || "";
  document.getElementById("repuesto-invoice-num").value = rep.invoiceNumber || "";
  document.getElementById("repuesto-timbrado").value = rep.timbrado || "";
  pendingRepuestoScan = rep.invoiceScan ? { ...rep.invoiceScan } : null;
  pendingRepuestoAiAnalyzed = Boolean(rep.aiAnalyzed);
  renderRepuestoScanPreview();
  openModal("repuesto-modal");
}

function submitRepuestoForm(e) {
  e.preventDefault();
  const id = document.getElementById("repuesto-form-id").value;
  const payload = {
    category: document.getElementById("repuesto-category").value || "Repuesto",
    bikeId: document.getElementById("repuesto-bike-select").value,
    description: document.getElementById("repuesto-desc").value.trim(),
    amount: Number(document.getElementById("repuesto-amount").value) || 0,
    method: document.getElementById("repuesto-method").value,
    date: document.getElementById("repuesto-date").value || getTodayIso(),
    supplierName: document.getElementById("repuesto-supplier").value.trim(),
    supplierRuc: document.getElementById("repuesto-ruc").value.trim(),
    invoiceNumber: document.getElementById("repuesto-invoice-num").value.trim(),
    timbrado: document.getElementById("repuesto-timbrado").value.trim(),
    invoiceScan: pendingRepuestoScan ? { ...pendingRepuestoScan } : null,
    aiAnalyzed: pendingRepuestoAiAnalyzed
  };

  if (id) {
    const existing = erpState.repuestos.find((r) => r.id === id);
    if (existing) Object.assign(existing, payload);
  } else {
    erpState.repuestos.push({ id: `rep-${Date.now()}`, ...payload });
  }
  pendingRepuestoScan = null;
  pendingRepuestoAiAnalyzed = false;
  closeModal("repuesto-modal");
  saveState();
}

function deleteRepuesto(repId) {
  if (!confirm(t("confirm_delete_rep"))) return;
  const target = erpState.repuestos.find((r) => r.id === repId);
  if (target?.invoiceScan?.cloudFileId) {
    deleteFileFromCloud(target.invoiceScan.cloudFileId);
  }
  erpState.repuestos = erpState.repuestos.filter((r) => r.id !== repId);
  saveState();
}

function openMaintenanceModal(bikeId) {
  document.getElementById("maint-bike-id").value = bikeId;
  document.getElementById("maint-reason").value = "";
  document.getElementById("maint-since").value = getTodayIso();
  openModal("maintenance-modal");
}

function submitMaintenanceForm(e) {
  e.preventDefault();
  const bikeId = document.getElementById("maint-bike-id").value;
  const sinceDate = document.getElementById("maint-since").value || getTodayIso();
  const bike = erpState.bikes.find((b) => b.id === bikeId);
  if (bike) {
    const activeRental = erpState.rentals.find((r) => r.bikeId === bikeId && r.status === "active");
    if (activeRental) {
      if (confirm(t("confirm_maint_close", { client: activeRental.clientName, date: formatDateFr(sinceDate) }))) {
        activeRental.status = "completed";
        activeRental.endDate = sinceDate;
      }
    }
    bike.status = "maintenance";
    bike.maintenanceReason = document.getElementById("maint-reason").value.trim();
    bike.maintenanceSince = sinceDate;
  }
  closeModal("maintenance-modal");
  saveState();
}

function returnBikeToService(bikeId) {
  const bike = erpState.bikes.find((b) => b.id === bikeId);
  if (!bike) return;
  const activeRental = erpState.rentals.find((r) => r.bikeId === bikeId && r.status === "active");
  bike.status = activeRental ? "rented" : "available";
  bike.maintenanceReason = "";
  bike.maintenanceSince = null;
  saveState();
}

function openAdjustBalanceModal(type) {
  document.getElementById("adjust-account-type").value = type;
  document.getElementById("adjust-modal-title").textContent = type === "cash" ? t("modal_adj_cash") : t("modal_adj_bank");
  document.getElementById("adjust-amount-input").value =
    type === "cash" ? erpState.initialCash || 0 : erpState.initialTransferencia || 0;
  openModal("adjust-balance-modal");
}

function submitAdjustBalance(e) {
  e.preventDefault();
  const type = document.getElementById("adjust-account-type").value;
  const val = Number(document.getElementById("adjust-amount-input").value) || 0;
  if (type === "cash") erpState.initialCash = val;
  else erpState.initialTransferencia = val;
  closeModal("adjust-balance-modal");
  saveState();
}

function openBikeHistoryModal(bikeId) {
  const bike = erpState.bikes.find((b) => b.id === bikeId);
  if (!bike) return;
  document.getElementById("bike-history-title").textContent = `${bike.name} (${bike.plate || "—"})`;

  const bikeRentals = erpState.rentals
    .filter((r) => r.bikeId === bikeId)
    .sort((a, b) => (b.startDate || "").localeCompare(a.startDate || ""));
  const bikeReps = erpState.repuestos.filter((rep) => rep.bikeId === bikeId);

  const body = document.getElementById("bike-history-body");
  body.innerHTML = `
    <div class="space-y-2">
      <h4 class="text-xs font-bold uppercase tracking-wider text-gray-500">${escapeHtml(t("timeline_title"))} (${bikeRentals.length})</h4>
      ${
        bikeRentals.length === 0
          ? `<p class="text-xs text-gray-500 italic bg-white p-4 rounded-xl border border-gray-200">${escapeHtml(t("timeline_empty"))}</p>`
          : bikeRentals
              .map((r) => {
                const an = analyzeRentalPayments(r);
                return `
                  <div class="rounded-2xl bg-white border border-gray-200 p-3.5 flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div>
                      <p class="font-extrabold text-gray-900">${escapeHtml(r.clientName)} <span class="font-normal text-gray-500">(C.I. ${escapeHtml(r.clientCi)})</span></p>
                      <p class="text-gray-600">${formatDateFr(r.startDate)} → ${r.endDate ? formatDateFr(r.endDate) : escapeHtml(t("lbl_ongoing"))} • <strong class="text-emerald-700">${formatGs(an.totalPaidAmount)}</strong></p>
                    </div>
                    <button type="button" onclick="closeModal('bike-history-modal'); openContractDocsModal('${r.id}')" class="px-3 py-1.5 rounded-full bg-gray-900 text-white font-bold cursor-pointer">
                      📁 Docs (${(r.documents || []).length})
                    </button>
                  </div>
                `;
              })
              .join("")
      }
    </div>
    <div class="space-y-2 pt-2">
      <h4 class="text-xs font-bold uppercase tracking-wider text-gray-500">${escapeHtml(t("period_repuestos"))} (${bikeReps.length})</h4>
      ${
        bikeReps.length === 0
          ? `<p class="text-xs text-gray-500 italic bg-white p-4 rounded-xl border border-gray-200">${escapeHtml(t("no_repuestos"))}</p>`
          : bikeReps
              .map(
                (rep) => `
                  <div class="rounded-xl bg-white border border-gray-200 px-3.5 py-2.5 flex justify-between text-xs">
                    <span class="font-bold text-gray-800">${escapeHtml(rep.description)} (${formatDateFr(rep.date)})</span>
                    <span class="font-black text-amber-700">${formatGs(rep.amount)} (${rep.method})</span>
                  </div>
                `
              )
              .join("")
      }
    </div>
  `;
  openModal("bike-history-modal");
}

// ==========================================================================
// 12. ESPACE CONTRAT, DOCUMENTS & IMPRESSION CONTRAT PDF
// ==========================================================================
function openContractDocsModal(rentalId) {
  activeDocsRentalId = rentalId;
  const rental = erpState.rentals.find((r) => r.id === rentalId);
  if (!rental) return;
  const bike = erpState.bikes.find((b) => b.id === rental.bikeId);

  document.getElementById("docs-modal-title").textContent = `${rental.clientName} — ${bike?.name || "Moto"}`;
  document.getElementById("docs-client-summary").innerHTML = `
    <div class="text-xs space-y-1">
      <p class="font-extrabold text-sm text-gray-900">${escapeHtml(rental.clientName)} <span class="text-gray-500 font-medium">(C.I. ${escapeHtml(rental.clientCi)})</span></p>
      <p class="text-gray-600">Tel : <strong>${escapeHtml(rental.clientPhone)}</strong> • ${escapeHtml(t("police_address"))} ${escapeHtml(rental.clientAddress || "—")}</p>
      <p class="text-gray-600">Moto : <strong>${escapeHtml(bike?.name || "")}</strong> (${escapeHtml(t("lbl_plate"))} ${escapeHtml(bike?.plate || "—")}) • ${formatDateFr(rental.startDate)}</p>
    </div>
    <button type="button" onclick="printLegalContract('${rental.id}')" class="px-4 py-2.5 rounded-full bg-[#199E5E] hover:bg-[#14824d] text-white text-xs font-extrabold shadow-sm cursor-pointer">
      ${escapeHtml(t("btn_print_contract"))}
    </button>
  `;

  renderDocsFilesList(rental);
  openModal("contract-docs-modal");
}

function renderDocsFilesList(rental) {
  const grid = document.getElementById("docs-files-grid");
  const docs = rental.documents || [];
  if (docs.length === 0) {
    grid.innerHTML = `<div class="col-span-full text-xs text-gray-500 italic bg-white p-6 rounded-2xl border border-gray-200 text-center">${escapeHtml(t("stored_docs_empty"))}</div>`;
    return;
  }

  grid.innerHTML = docs
    .map((doc) => {
      const previewSrc = doc.thumbUrl || doc.dataUrl || "";
      const isImg = (doc.mimeType || "").startsWith("image/") && previewSrc;
      return `
        <div class="rounded-2xl bg-white border border-gray-200 p-3 flex items-center gap-3 shadow-2xs">
          <div class="w-14 h-14 rounded-xl bg-gray-100 border border-gray-200 overflow-hidden flex items-center justify-center flex-shrink-0">
            ${isImg ? `<img src="${previewSrc}" alt="${escapeHtml(doc.name)}" class="w-full h-full object-cover" />` : `<span class="text-2xl">📄</span>`}
          </div>
          <div class="min-w-0 flex-1 text-xs space-y-1">
            <p class="font-extrabold text-gray-900 truncate">${escapeHtml(doc.docType)}</p>
            <p class="text-[11px] text-gray-500 truncate">${escapeHtml(doc.name)}${doc.cloudFileId ? " ☁️" : ""}</p>
            <div class="flex items-center gap-2 pt-1">
              <button type="button" onclick="viewStoredDocument('${rental.id}', '${doc.id}')" class="px-2.5 py-1 rounded-lg bg-gray-900 text-white text-[10px] font-bold cursor-pointer">${escapeHtml(t("btn_view"))}</button>
              <button type="button" onclick="downloadStoredDocument('${rental.id}', '${doc.id}')" class="px-2.5 py-1 rounded-lg bg-emerald-100 text-emerald-900 text-[10px] font-bold cursor-pointer">${escapeHtml(t("btn_download"))}</button>
              <button type="button" onclick="deleteStoredDocument('${rental.id}', '${doc.id}')" class="text-gray-400 hover:text-red-600 text-[11px] cursor-pointer ml-auto">🗑️</button>
            </div>
          </div>
        </div>
      `;
    })
    .join("");
}

function resizeDataUrl(rawDataUrl, mimeType, maxDim, quality) {
  return new Promise((resolve) => {
    if (!String(mimeType || "").startsWith("image/")) {
      resolve(rawDataUrl);
      return;
    }
    const img = new Image();
    img.onload = () => {
      let w = img.width;
      let h = img.height;
      if (w > maxDim || h > maxDim) {
        if (w > h) {
          h = Math.round((h * maxDim) / w);
          w = maxDim;
        } else {
          w = Math.round((w * maxDim) / h);
          h = maxDim;
        }
      }
      const canvas = document.createElement("canvas");
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext("2d");
      ctx.drawImage(img, 0, 0, w, h);
      resolve(canvas.toDataURL("image/jpeg", quality));
    };
    img.onerror = () => resolve(rawDataUrl);
    img.src = rawDataUrl;
  });
}

async function compressImageVariants(fileOrDataUrl, explicitMime) {
  let rawDataUrl = "";
  let mimeType = explicitMime || "image/jpeg";
  if (typeof fileOrDataUrl === "string") {
    rawDataUrl = fileOrDataUrl;
    const m = /^data:([^;]+);base64,/.exec(rawDataUrl);
    if (m) mimeType = m[1];
  } else {
    mimeType = fileOrDataUrl.type || "image/jpeg";
    rawDataUrl = await new Promise((resolve) => {
      const reader = new FileReader();
      reader.onload = (ev) => resolve(ev.target.result);
      reader.readAsDataURL(fileOrDataUrl);
    });
  }

  if (!mimeType.startsWith("image/")) {
    return { rawDataUrl, fullDataUrl: rawDataUrl, thumbUrl: "", fallbackDataUrl: "" };
  }
  const [fullDataUrl, thumbUrl, fallbackDataUrl] = await Promise.all([
    resizeDataUrl(rawDataUrl, mimeType, 1400, 0.78),
    resizeDataUrl(rawDataUrl, mimeType, 220, 0.55),
    resizeDataUrl(rawDataUrl, mimeType, 900, 0.6)
  ]);
  return { rawDataUrl, fullDataUrl, thumbUrl, fallbackDataUrl };
}

function compressImageDataUrl(file) {
  return compressImageVariants(file).then(({ rawDataUrl, fallbackDataUrl }) => ({
    rawDataUrl,
    syncedDataUrl: fallbackDataUrl || rawDataUrl
  }));
}

async function uploadFileToCloud(fileId, fullDataUrl, mimeType, name) {
  try {
    const res = await fetch("/api/file", {
      method: "POST",
      cache: "no-store",
      headers: {
        "Content-Type": "application/json",
        "x-admin-pass": ADMIN_PASS
      },
      body: JSON.stringify({ id: fileId, dataUrl: fullDataUrl, mimeType, name })
    });
    return res.ok;
  } catch {
    return false;
  }
}

async function fetchFileFromCloud(fileId) {
  try {
    const res = await fetch(`/api/file?id=${encodeURIComponent(fileId)}`, {
      method: "GET",
      cache: "no-store",
      headers: { "x-admin-pass": ADMIN_PASS }
    });
    if (!res.ok) return null;
    const data = await res.json();
    if (data?.dataUrl) {
      await saveFileToIdb(fileId, data.dataUrl).catch(() => {});
      return data.dataUrl;
    }
    return null;
  } catch {
    return null;
  }
}

function deleteFileFromCloud(fileId) {
  if (!fileId) return;
  fetch(`/api/file?id=${encodeURIComponent(fileId)}`, {
    method: "DELETE",
    cache: "no-store",
    headers: { "x-admin-pass": ADMIN_PASS }
  }).catch(() => {});
}

async function resolveFileDataUrl(record) {
  if (!record) return null;
  const fromIdb = await getFileFromIdb(record.id).catch(() => null);
  if (fromIdb) return fromIdb;
  if (record.cloudFileId) {
    const fromCloud = await fetchFileFromCloud(record.cloudFileId);
    if (fromCloud) return fromCloud;
  }
  if (record.dataUrl) return record.dataUrl;
  return record.thumbUrl || null;
}

async function persistScannedFileRecord({ idPrefix = "doc", name, docType, mimeType, source }) {
  const fileId = `${idPrefix}-${Date.now()}-${Math.floor(Math.random() * 1000)}`;
  const { fullDataUrl, thumbUrl, fallbackDataUrl } = await compressImageVariants(source, mimeType);
  await saveFileToIdb(fileId, fullDataUrl).catch(() => {});
  const uploaded = await uploadFileToCloud(fileId, fullDataUrl, mimeType || "image/jpeg", name);
  return {
    record: {
      id: fileId,
      name,
      docType,
      mimeType: mimeType || "image/jpeg",
      cloudFileId: uploaded ? fileId : "",
      thumbUrl: thumbUrl || "",
      dataUrl: uploaded ? "" : fallbackDataUrl,
      uploadedAt: new Date().toISOString()
    },
    fullDataUrl
  };
}

async function handleDocumentUpload(e) {
  const files = Array.from(e.target.files || []);
  if (!files.length || !activeDocsRentalId) return;
  const rental = erpState.rentals.find((r) => r.id === activeDocsRentalId);
  if (!rental) return;

  const docType = document.getElementById("upload-doc-type")?.value || "Document";
  if (!rental.documents) rental.documents = [];

  for (const file of files) {
    const { record } = await persistScannedFileRecord({
      idPrefix: "doc",
      name: file.name,
      docType,
      mimeType: file.type || "image/jpeg",
      source: file
    });
    rental.documents.push(record);
  }

  e.target.value = "";
  saveState();
  renderDocsFilesList(rental);
}

async function showDataUrlInViewer(title, mimeType, fileName, dataUrl) {
  if (!dataUrl) {
    alert(t("cloud_file_missing"));
    return;
  }
  document.getElementById("viewer-doc-name").textContent = title;
  const dlBtn = document.getElementById("viewer-doc-download");
  dlBtn.href = dataUrl;
  dlBtn.download = fileName || "document";

  const content = document.getElementById("viewer-doc-content");
  if ((mimeType || "").includes("pdf")) {
    content.innerHTML = `<iframe src="${dataUrl}" class="w-full h-full min-h-[75vh] rounded-xl bg-white"></iframe>`;
  } else {
    content.innerHTML = `<img src="${dataUrl}" alt="${escapeHtml(fileName)}" class="max-h-[82vh] max-w-full object-contain rounded-xl shadow-2xl" />`;
  }
  openModal("doc-viewer-modal");
}

async function viewStoredDocument(rentalId, docId) {
  const rental = erpState.rentals.find((r) => r.id === rentalId);
  const doc = rental?.documents?.find((d) => d.id === docId);
  if (!doc) return;

  const fullDataUrl = await resolveFileDataUrl(doc);
  await showDataUrlInViewer(`${doc.docType} — ${doc.name}`, doc.mimeType, doc.name, fullDataUrl);
}

async function downloadStoredDocument(rentalId, docId) {
  const rental = erpState.rentals.find((r) => r.id === rentalId);
  const doc = rental?.documents?.find((d) => d.id === docId);
  if (!doc) return;

  const fullDataUrl = await resolveFileDataUrl(doc);
  if (!fullDataUrl) {
    alert(t("cloud_file_missing"));
    return;
  }
  const a = document.createElement("a");
  a.href = fullDataUrl;
  a.download = `${rental.clientName.replace(/\s+/g, "_")}_${doc.docType.replace(/\s+/g, "_")}_${doc.name}`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
}

function deleteStoredDocument(rentalId, docId) {
  if (!confirm(t("confirm_delete_doc"))) return;
  const rental = erpState.rentals.find((r) => r.id === rentalId);
  if (!rental) return;
  const target = (rental.documents || []).find((d) => d.id === docId);
  if (target?.cloudFileId) deleteFileFromCloud(target.cloudFileId);
  rental.documents = (rental.documents || []).filter((d) => d.id !== docId);
  saveState();
  renderDocsFilesList(rental);
}

function printLegalContract(rentalId) {
  const rental = erpState.rentals.find((r) => r.id === rentalId);
  if (!rental) return;
  const bike = erpState.bikes.find((b) => b.id === rental.bikeId);

  const w = window.open("", "_blank");
  if (!w) return;

  w.document.write(`
    <!DOCTYPE html>
    <html lang="es">
    <head>
      <meta charset="UTF-8" />
      <title>Contrato de Alquiler - ${escapeHtml(rental.clientName)}</title>
      <style>
        body { font-family: Arial, sans-serif; line-height: 1.5; color: #111; max-width: 800px; margin: 30px auto; padding: 20px; font-size: 13px; }
        h1 { text-align: center; font-size: 18px; border-bottom: 2px solid #000; padding-bottom: 10px; }
        .box { border: 1px solid #ccc; padding: 12px; border-radius: 6px; margin-bottom: 16px; background: #f9f9f9; }
        .sigs { display: flex; justify-content: space-between; margin-top: 60px; }
        .sig { width: 42%; border-top: 1px solid #000; text-align: center; padding-top: 6px; font-weight: bold; }
        @media print { .no-print { display: none; } }
      </style>
    </head>
    <body>
      <div class="no-print" style="margin-bottom:20px; text-align:right;">
        <button onclick="window.print()" style="padding:10px 20px; background:#000; color:#fff; border:none; border-radius:20px; cursor:pointer; font-weight:bold;">🖨️ Imprimir / Guardar PDF</button>
      </div>
      <h1>CONTRATO DE LOCACIÓN DE MOTOCICLETA — G&amp;L MOTORS E.A.S.</h1>
      <div class="box">
        <strong>LOCADOR :</strong> G&amp;L MOTORS E.A.S. (Representante Legal : Adán Andrés Pereira Escobar, C.I. 4.274.384), domiciliada en Av. Gobernador Irala, Cacique Areguá, Paraguay. Tel: +595 985 887 271.<br/>
        <strong>LOCATARIO (CONDUCTOR) :</strong> ${escapeHtml(rental.clientName)} | C.I./Pasaporte N° : <strong>${escapeHtml(rental.clientCi)}</strong> | Tel : ${escapeHtml(rental.clientPhone)} | Domicilio : ${escapeHtml(rental.clientAddress || "A completar")}.
      </div>
      <div class="box">
        <strong>VEHÍCULO ENTREGADO :</strong> ${escapeHtml(bike?.name || "Motocicleta 150cc")} | Placa (Chapa) : <strong>${escapeHtml(bike?.plate || "En trámite")}</strong> | Chasis : ${escapeHtml(bike?.chassis || "S/N")} | Rastreador GPS : ${escapeHtml(bike?.gpsId || "Activo")}.<br/>
        <strong>FECHA DE INICIO :</strong> ${formatDateFr(rental.startDate)} | <strong>GARANTÍA :</strong> ${formatGs(rental.depositAmount || 0)}.
      </div>
      <p><strong>CLÁUSULA PRIMERA (Precio y Pago Diario No Negociable) :</strong> El precio del alquiler diario queda fijado en la suma única de <strong>₲ 50.000 (Guaraníes cincuenta mil) por día</strong>, pagadero diariamente en Efectivo o por Transferencia SIPAP (Banco Mango Alias C.I. 4274384).</p>
      <p><strong>CLÁUSULA SEGUNDA (Control GPS y Recuperación por Mora) :</strong> La motocicleta cuenta con sistema de rastreo satelital y corte de corriente a distancia. En caso de acumular <strong>2 (dos) o más días de pago impagos</strong> sin justificación ni acuerdo previo, G&amp;L MOTORS E.A.S. queda expresamente autorizada a ejecutar el <strong>bloqueo remoto del motor vía GPS</strong> y proceder a la recuperación inmediata del vehículo en la vía pública o domicilio declarado.</p>
      <p><strong>CLÁUSULA TERCERA (Mantenimiento Mecánico Incluido) :</strong> El mantenimiento preventivo (cambio de aceite semanal, frenos, transmisión por desgaste normal) está 100% cubierto en el taller propio de G&amp;L MOTORS. El locatario se compromete a presentar la unidad cada semana para su revisión obligatoria.</p>
      <p><strong>CLÁUSULA CUARTA (Responsabilidad Civil y Tránsito) :</strong> El locatario asume la responsabilidad exclusiva ante multas, infracciones a la Ley N° 5016/2014 o daños causados a terceros durante todo el período que figure bajo su custodia en el registro de G&amp;L MOTORS.</p>
      <div class="sigs">
        <div class="sig">Firma Locador<br/>G&amp;L MOTORS E.A.S.</div>
        <div class="sig">Firma Locatario<br/>${escapeHtml(rental.clientName)} (C.I. ${escapeHtml(rental.clientCi)})</div>
      </div>
    </body>
    </html>
  `);
  w.document.close();
}

// ==========================================================================
// 13. SAUVEGARDE EXPORT / IMPORT JSON
// ==========================================================================
function openBackupModal() {
  openModal("backup-modal");
}

function exportDatabaseJson() {
  const blob = new Blob([JSON.stringify(erpState, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `glmotors_backup_${getTodayIso()}.json`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

function importDatabaseJson(e) {
  const file = e.target.files?.[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = (ev) => {
    try {
      const parsed = JSON.parse(ev.target.result);
      if (!parsed || !Array.isArray(parsed.bikes)) {
        alert("Invalid JSON backup file.");
        return;
      }
      erpState = { ...createDefaultState(), ...parsed };
      saveState();
      closeModal("backup-modal");
    } catch {
      alert("Error reading JSON file.");
    }
  };
  reader.readAsText(file);
}

// ==========================================================================
// 13B. MODULE FISCAL DNIT / SET (RG 90 • LEY 6380/2019) & REÇUS PDF
// ==========================================================================
function getCurrentYm() {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
}

function getDnitMonthData(ym) {
  const targetYm = ym || getCurrentYm();
  const sales = [];
  const purchases = [];

  for (const rental of erpState.rentals) {
    const bike = erpState.bikes.find((b) => b.id === rental.bikeId);
    const payments = rental.payments || {};
    for (const [dateStr, entry] of Object.entries(payments)) {
      if (!dateStr.startsWith(targetYm)) continue;
      if (!entry || entry.status !== "paid") continue;
      const total = Number(entry.amount) || DAILY_RATE;
      const gravada = Math.round(total / 1.1);
      const iva = total - gravada;
      sales.push({
        rentalId: rental.id,
        date: dateStr,
        clientName: rental.clientName || "—",
        clientCi: rental.clientCi || "—",
        bikeName: bike?.name || "Moto 150cc",
        plate: bike?.plate || "—",
        method: entry.method === "transferencia" ? "Transferencia SIPAP" : "Efectivo",
        rawMethod: entry.method === "transferencia" ? "transferencia" : "cash",
        invoiceNumber: entry.invoiceNumber || "",
        invoiceScan: entry.invoiceScan || null,
        total,
        gravada,
        iva
      });
    }
  }

  for (const rep of erpState.repuestos) {
    const d = rep.date || getTodayIso();
    if (!d.startsWith(targetYm)) continue;
    const bike = erpState.bikes.find((b) => b.id === rep.bikeId);
    const total = Number(rep.amount) || 0;
    const gravada = Math.round(total / 1.1);
    const iva = total - gravada;
    purchases.push({
      id: rep.id,
      date: d,
      description: rep.description || "Repuesto",
      supplierName: rep.supplierName || "",
      supplierRuc: rep.supplierRuc || "",
      invoiceNumber: rep.invoiceNumber || "",
      timbrado: rep.timbrado || "",
      invoiceScan: rep.invoiceScan || null,
      bikeName: bike?.name || t("general_workshop"),
      method: rep.method === "transferencia" ? "Transferencia SIPAP" : "Efectivo",
      total,
      gravada,
      iva
    });
  }

  sales.sort((a, b) => a.date.localeCompare(b.date));
  purchases.sort((a, b) => a.date.localeCompare(b.date));

  const totalSales = sales.reduce((s, r) => s + r.total, 0);
  const totalSalesGravada = sales.reduce((s, r) => s + r.gravada, 0);
  const ivaDebito = sales.reduce((s, r) => s + r.iva, 0);

  const totalPurchases = purchases.reduce((s, r) => s + r.total, 0);
  const totalPurchasesGravada = purchases.reduce((s, r) => s + r.gravada, 0);
  const ivaCredito = purchases.reduce((s, r) => s + r.iva, 0);

  const ivaBalance = ivaDebito - ivaCredito;

  return {
    ym: targetYm,
    sales,
    purchases,
    totalSales,
    totalSalesGravada,
    ivaDebito,
    totalPurchases,
    totalPurchasesGravada,
    ivaCredito,
    ivaBalance
  };
}

function renderDnitFiscalModule() {
  const picker = document.getElementById("dnit-month-picker");
  if (!picker) return;
  if (!picker.value) picker.value = getCurrentYm();

  const data = getDnitMonthData(picker.value);

  const elSales = document.getElementById("dnit-sales-total");
  const elCount = document.getElementById("dnit-sales-count");
  const elDebito = document.getElementById("dnit-iva-debito");
  const elCredito = document.getElementById("dnit-iva-credito");
  const elBalance = document.getElementById("dnit-iva-balance");
  const elStatus = document.getElementById("dnit-iva-status");
  const elPreview = document.getElementById("dnit-tx-preview");
  const elBadge = document.getElementById("dnit-invoices-badge");

  if (elSales) elSales.textContent = formatGs(data.totalSales);
  if (elCount) elCount.textContent = `${data.sales.length} ${t("dnit_tx_count_suffix")}`;
  if (elDebito) elDebito.textContent = formatGs(data.ivaDebito);
  if (elCredito) elCredito.textContent = formatGs(data.ivaCredito);
  if (elBalance) elBalance.textContent = formatGs(Math.abs(data.ivaBalance));
  if (elBadge) elBadge.textContent = String(data.purchases.length + data.sales.length);
  if (elStatus) {
    if (data.ivaBalance > 0) {
      elStatus.textContent = t("dnit_iva_to_pay");
      elStatus.className = "text-[11px] text-amber-400 font-medium";
    } else {
      elStatus.textContent = t("dnit_iva_credit_favor");
      elStatus.className = "text-[11px] text-emerald-400 font-medium";
    }
  }

  renderDnitFiscalAlert(data);

  if (elPreview) {
    if (data.sales.length === 0) {
      elPreview.innerHTML = `<p class="px-4 py-5 text-xs text-gray-400 text-center italic">${escapeHtml(t("dnit_no_tx"))}</p>`;
    } else {
      elPreview.innerHTML = `
        <table class="w-full text-left text-xs border-collapse">
          <thead class="bg-gray-50 text-[10px] uppercase tracking-wider text-gray-500 sticky top-0">
            <tr>
              <th class="py-2.5 px-4 font-semibold">Fecha</th>
              <th class="py-2.5 px-3 font-semibold">Cliente / C.I.</th>
              <th class="py-2.5 px-3 font-semibold">Moto</th>
              <th class="py-2.5 px-3 font-semibold">Pago</th>
              <th class="py-2.5 px-3 font-semibold text-right">Gravada 10%</th>
              <th class="py-2.5 px-3 font-semibold text-right">IVA 10%</th>
              <th class="py-2.5 px-3 font-semibold text-right">Total</th>
              <th class="py-2.5 px-4 text-right font-semibold">PDF</th>
            </tr>
          </thead>
          <tbody class="divide-y divide-gray-100">
            ${data.sales
              .map(
                (s) => `
              <tr class="hover:bg-gray-50/80 transition-colors">
                <td class="py-2.5 px-4 whitespace-nowrap tabular-nums text-gray-600">${formatDateFr(s.date)}</td>
                <td class="py-2.5 px-3">
                  <div class="font-semibold text-gray-900">${escapeHtml(s.clientName)}</div>
                  <div class="text-[10px] text-gray-400">C.I. ${escapeHtml(s.clientCi)}</div>
                </td>
                <td class="py-2.5 px-3 text-gray-600 whitespace-nowrap">${escapeHtml(s.bikeName)}</td>
                <td class="py-2.5 px-3 whitespace-nowrap text-gray-600">${escapeHtml(s.method)}</td>
                <td class="py-2.5 px-3 text-right tabular-nums text-gray-600">${formatGs(s.gravada)}</td>
                <td class="py-2.5 px-3 text-right tabular-nums text-gray-600">${formatGs(s.iva)}</td>
                <td class="py-2.5 px-3 text-right tabular-nums font-bold text-gray-900">${formatGs(s.total)}</td>
                <td class="py-2.5 px-4 text-right whitespace-nowrap">
                  <button type="button" onclick="printDailyReceipt('${s.rentalId}', '${s.date}')" class="px-2.5 py-1 rounded-full bg-gray-100 hover:bg-gray-900 hover:text-white text-[10px] font-semibold transition-colors cursor-pointer">
                    🧾 ${escapeHtml(t("dnit_btn_receipt"))}
                  </button>
                </td>
              </tr>`
              )
              .join("")}
          </tbody>
        </table>
      `;
    }
  }

  const elPurchasesPreview = document.getElementById("dnit-purchases-preview");
  if (elPurchasesPreview) {
    if (data.purchases.length === 0) {
      elPurchasesPreview.innerHTML = `<p class="px-4 py-5 text-xs text-gray-400 text-center italic">${escapeHtml(t("dnit_no_purchases"))}</p>`;
    } else {
      elPurchasesPreview.innerHTML = `
        <table class="w-full text-left text-xs border-collapse">
          <thead class="bg-amber-50/70 text-[10px] uppercase tracking-wider text-amber-900 sticky top-0">
            <tr>
              <th class="py-2.5 px-4 font-semibold">Fecha</th>
              <th class="py-2.5 px-3 font-semibold">Concepto / Proveedor</th>
              <th class="py-2.5 px-3 font-semibold">RUC / Factura</th>
              <th class="py-2.5 px-3 font-semibold text-right">IVA 10%</th>
              <th class="py-2.5 px-3 font-semibold text-right">Total</th>
              <th class="py-2.5 px-4 text-right font-semibold">Scan</th>
            </tr>
          </thead>
          <tbody class="divide-y divide-gray-100">
            ${data.purchases
              .map(
                (p) => `
              <tr class="hover:bg-amber-50/40 transition-colors">
                <td class="py-2.5 px-4 whitespace-nowrap tabular-nums text-gray-600">${formatDateFr(p.date)}</td>
                <td class="py-2.5 px-3">
                  <div class="font-semibold text-gray-900">${escapeHtml(p.description)}</div>
                  <div class="text-[10px] text-gray-500">${escapeHtml(p.supplierName || p.bikeName)}</div>
                </td>
                <td class="py-2.5 px-3 whitespace-nowrap text-[11px] text-gray-600">
                  ${p.supplierRuc ? `<div>RUC ${escapeHtml(p.supplierRuc)}</div>` : ""}
                  ${p.invoiceNumber ? `<div class="text-[10px] text-gray-400">#${escapeHtml(p.invoiceNumber)}</div>` : `<span class="text-gray-300">—</span>`}
                </td>
                <td class="py-2.5 px-3 text-right tabular-nums text-gray-600">${formatGs(p.iva)}</td>
                <td class="py-2.5 px-3 text-right tabular-nums font-bold text-amber-800">${formatGs(p.total)}</td>
                <td class="py-2.5 px-4 text-right whitespace-nowrap">
                  ${
                    p.invoiceScan
                      ? `<button type="button" onclick="viewRepuestoInvoiceScan('${p.id}')" class="px-2.5 py-1 rounded-full bg-amber-100 hover:bg-amber-200 text-amber-950 text-[10px] font-bold cursor-pointer">👁️ ${escapeHtml(t("dnit_btn_view_scan"))}</button>`
                      : `<button type="button" onclick="attachScanToExistingRepuesto('${p.id}')" class="px-2.5 py-1 rounded-full bg-gray-900 hover:bg-gray-800 text-white text-[10px] font-bold cursor-pointer">📷 ${escapeHtml(t("dnit_btn_attach_scan"))}</button>`
                  }
                </td>
              </tr>`
              )
              .join("")}
          </tbody>
        </table>
      `;
    }
  }

  const vaultModal = document.getElementById("invoices-vault-modal");
  if (vaultModal && !vaultModal.classList.contains("hidden")) {
    renderInvoicesVault();
  }
}

function renderDnitFiscalAlert(data) {
  const box = document.getElementById("dnit-fiscal-alert-box");
  const strip = document.getElementById("vault-fiscal-alert-strip");
  const debito = data.ivaDebito || 0;
  const credito = data.ivaCredito || 0;
  const diff = Math.abs(debito - credito);

  let boxHtml = "";
  let stripHtml = "";
  let stripCls = "hidden";

  if (credito > debito) {
    // URGENT FISCAL ERROR: Credits > Taxes owed
    const msg = t("fiscal_alert_error_desc", {
      credito: formatGs(credito),
      debito: formatGs(debito),
      diff: formatGs(diff)
    });
    boxHtml = `
      <div class="rounded-2xl bg-red-50 border-2 border-red-400 p-4 flex flex-wrap items-center justify-between gap-3 alert-gps-pulse">
        <div class="flex items-start gap-3 min-w-[240px] flex-1">
          <span class="text-xl leading-none mt-0.5 shrink-0">🚨</span>
          <div>
            <p class="text-xs sm:text-sm font-black text-red-800 tracking-tight">${escapeHtml(t("fiscal_alert_error_title"))}</p>
            <p class="text-xs text-red-900 mt-0.5 leading-relaxed">${escapeHtml(msg)}</p>
          </div>
        </div>
        <button type="button" onclick="openInvoicesVaultModal('gastos')" class="px-4 py-2 rounded-full bg-red-600 hover:bg-red-700 text-white text-xs font-extrabold cursor-pointer shadow-sm shrink-0">
          ${escapeHtml(t("fiscal_alert_error_cta"))}
        </button>
      </div>`;
    stripCls = "px-5 py-2.5 border-b border-red-200 bg-red-50 text-red-900 text-xs font-semibold flex flex-wrap items-center justify-between gap-2 shrink-0";
    stripHtml = `<span>🚨 <strong>${escapeHtml(t("fiscal_alert_error_title"))}</strong> — ${escapeHtml(formatGs(diff))}</span>`;
  } else if (debito > credito) {
    // TAX OPTIMIZATION POSSIBLE: Credits < Taxes owed
    const msg = t("fiscal_alert_opt_desc", {
      credito: formatGs(credito),
      debito: formatGs(debito),
      diff: formatGs(diff)
    });
    boxHtml = `
      <div class="rounded-2xl bg-amber-50 border-2 border-amber-300 p-4 flex flex-wrap items-center justify-between gap-3">
        <div class="flex items-start gap-3 min-w-[240px] flex-1">
          <span class="text-xl leading-none mt-0.5 shrink-0">💡</span>
          <div>
            <p class="text-xs sm:text-sm font-black text-amber-950 tracking-tight">${escapeHtml(t("fiscal_alert_opt_title"))}</p>
            <p class="text-xs text-amber-900 mt-0.5 leading-relaxed">${escapeHtml(msg)}</p>
          </div>
        </div>
        <button type="button" onclick="openFiscalInvoiceScanner()" class="px-4 py-2 rounded-full bg-amber-600 hover:bg-amber-700 text-white text-xs font-extrabold cursor-pointer shadow-sm shrink-0">
          📷 ${escapeHtml(t("fiscal_alert_opt_cta"))}
        </button>
      </div>`;
    stripCls = "px-5 py-2.5 border-b border-amber-200 bg-amber-50 text-amber-950 text-xs font-semibold flex flex-wrap items-center justify-between gap-2 shrink-0";
    stripHtml = `<span>💡 <strong>${escapeHtml(t("fiscal_alert_opt_title"))}</strong> — ${escapeHtml(formatGs(diff))}</span>`;
  } else if (debito > 0 && debito === credito) {
    boxHtml = `
      <div class="rounded-2xl bg-emerald-50 border border-emerald-200 px-4 py-3 text-xs font-bold text-emerald-900 flex items-center gap-2">
        <span>✅</span><span>${escapeHtml(t("fiscal_alert_balanced"))}</span>
      </div>`;
    stripCls = "px-5 py-2 border-b border-emerald-200 bg-emerald-50 text-emerald-900 text-xs font-semibold shrink-0";
    stripHtml = `<span>✅ ${escapeHtml(t("fiscal_alert_balanced"))}</span>`;
  }

  if (box) {
    if (boxHtml) {
      box.classList.remove("hidden");
      box.innerHTML = boxHtml;
    } else {
      box.classList.add("hidden");
      box.innerHTML = "";
    }
  }
  if (strip) {
    strip.className = stripCls;
    strip.innerHTML = stripHtml;
  }
}

// ==========================================================================
// 13B-2. COFFRE-FORT FACTURES (GASTOS & CLIENTS — SCAN + MÉTA-DONNÉES IA)
// ==========================================================================
function openInvoicesVaultModal(defaultTab = "gastos") {
  invoicesVaultTab = defaultTab === "clients" ? "clients" : "gastos";
  invoicesVaultSelectedKey = "";
  renderInvoicesVault();
  openModal("invoices-vault-modal");
}

function setInvoicesVaultTab(tab) {
  invoicesVaultTab = tab === "clients" ? "clients" : "gastos";
  invoicesVaultSelectedKey = "";
  renderInvoicesVault();
}

function setInvoicesVaultScope(scope) {
  invoicesVaultScope = scope === "all" ? "all" : "month";
  invoicesVaultSelectedKey = "";
  renderInvoicesVault();
}

function getVaultItems() {
  const ym = document.getElementById("dnit-month-picker")?.value || getCurrentYm();
  const isMonth = invoicesVaultScope === "month";

  const gastos = (erpState.repuestos || [])
    .filter((rep) => !isMonth || (rep.date || "").startsWith(ym))
    .sort((a, b) => (b.date || "").localeCompare(a.date || ""))
    .map((rep) => ({ key: `gasto:${rep.id}`, rep }));

  const clients = [];
  for (const rental of erpState.rentals || []) {
    const bike = erpState.bikes.find((b) => b.id === rental.bikeId);
    const payments = rental.payments || {};
    for (const [dateStr, entry] of Object.entries(payments)) {
      if (!entry || entry.status !== "paid") continue;
      if (isMonth && !dateStr.startsWith(ym)) continue;
      clients.push({
        key: `client:${rental.id}:${dateStr}`,
        rentalId: rental.id,
        date: dateStr,
        rental,
        bike,
        entry,
        total: Number(entry.amount) || DAILY_RATE
      });
    }
  }
  clients.sort((a, b) => (b.date || "").localeCompare(a.date || ""));

  return { gastos, clients, ym };
}

function renderInvoicesVault() {
  const { gastos, clients, ym } = getVaultItems();

  // Refresh live fiscal alert strip inside modal for the selected month
  renderDnitFiscalAlert(getDnitMonthData(ym));

  // Scope toggle styles
  const sMonth = document.getElementById("vault-scope-month");
  const sAll = document.getElementById("vault-scope-all");
  if (sMonth && sAll) {
    sMonth.className =
      invoicesVaultScope === "month"
        ? "px-3 py-1 rounded-full cursor-pointer transition-all bg-white text-gray-950 shadow-xs"
        : "px-3 py-1 rounded-full cursor-pointer transition-all text-neutral-300 hover:text-white";
    sAll.className =
      invoicesVaultScope === "all"
        ? "px-3 py-1 rounded-full cursor-pointer transition-all bg-white text-gray-950 shadow-xs"
        : "px-3 py-1 rounded-full cursor-pointer transition-all text-neutral-300 hover:text-white";
  }

  // Tab styles & counts
  const tGastos = document.getElementById("vault-tab-gastos");
  const tClients = document.getElementById("vault-tab-clients");
  const cGastos = document.getElementById("vault-count-gastos");
  const cClients = document.getElementById("vault-count-clients");
  if (cGastos) cGastos.textContent = String(gastos.length);
  if (cClients) cClients.textContent = String(clients.length);
  if (tGastos && tClients) {
    tGastos.className =
      invoicesVaultTab === "gastos"
        ? "px-4 py-1.5 rounded-full text-xs font-bold transition-all cursor-pointer bg-white text-gray-950 shadow-xs"
        : "px-4 py-1.5 rounded-full text-xs font-bold transition-all cursor-pointer text-gray-500 hover:text-gray-900";
    tClients.className =
      invoicesVaultTab === "clients"
        ? "px-4 py-1.5 rounded-full text-xs font-bold transition-all cursor-pointer bg-white text-gray-950 shadow-xs"
        : "px-4 py-1.5 rounded-full text-xs font-bold transition-all cursor-pointer text-gray-500 hover:text-gray-900";
  }

  const activeList = invoicesVaultTab === "gastos" ? gastos : clients;
  if (activeList.length > 0 && !activeList.some((it) => it.key === invoicesVaultSelectedKey)) {
    invoicesVaultSelectedKey = activeList[0].key;
  } else if (activeList.length === 0) {
    invoicesVaultSelectedKey = "";
  }

  const listBox = document.getElementById("vault-list-container");
  if (listBox) {
    if (activeList.length === 0) {
      const emptyKey = invoicesVaultTab === "gastos" ? "vault_empty_gastos" : "vault_empty_clients";
      listBox.innerHTML = `<p class="text-xs text-gray-400 italic text-center py-8 px-3">${escapeHtml(t(emptyKey))}</p>`;
    } else if (invoicesVaultTab === "gastos") {
      listBox.innerHTML = gastos
        .map(({ key, rep }) => {
          const isSel = key === invoicesVaultSelectedKey;
          const thumb = rep.invoiceScan?.thumbUrl || rep.invoiceScan?.dataUrl || "";
          const iva = Math.round(Number(rep.amount) || 0) - Math.round((Number(rep.amount) || 0) / 1.1);
          return `
            <button type="button" onclick="selectVaultInvoice('${key}')" class="w-full text-left rounded-2xl p-2.5 flex items-center gap-3 border transition-all cursor-pointer ${
              isSel ? "bg-white border-black shadow-sm ring-1 ring-black" : "bg-white/70 border-gray-200 hover:bg-white hover:border-gray-300"
            }">
              <div class="w-11 h-12 rounded-xl bg-amber-50 border border-amber-100 overflow-hidden shrink-0 flex items-center justify-center">
                ${thumb ? `<img src="${thumb}" alt="Scan" class="w-full h-full object-cover" />` : `<span class="text-base">💸</span>`}
              </div>
              <div class="min-w-0 flex-1 space-y-0.5">
                <div class="flex items-center justify-between gap-2">
                  <p class="font-bold text-xs text-gray-900 truncate">${escapeHtml(rep.supplierName || rep.description || "Gasto")}</p>
                  <span class="font-black text-xs text-amber-800 tabular-nums shrink-0">${formatGs(rep.amount)}</span>
                </div>
                <p class="text-[10px] text-gray-500 truncate">${escapeHtml(rep.description || "—")}</p>
                <div class="flex items-center justify-between text-[10px] text-gray-400">
                  <span>${formatDateFr(rep.date)} ${rep.aiAnalyzed ? "• ✨ IA" : ""}</span>
                  <span class="text-emerald-700 font-semibold">IVA ${formatGs(iva)}</span>
                </div>
              </div>
            </button>`;
        })
        .join("");
    } else {
      listBox.innerHTML = clients
        .map(({ key, rental, bike, date, entry, total }) => {
          const isSel = key === invoicesVaultSelectedKey;
          const thumb = entry.invoiceScan?.thumbUrl || entry.invoiceScan?.dataUrl || "";
          const iva = total - Math.round(total / 1.1);
          return `
            <button type="button" onclick="selectVaultInvoice('${key}')" class="w-full text-left rounded-2xl p-2.5 flex items-center gap-3 border transition-all cursor-pointer ${
              isSel ? "bg-white border-black shadow-sm ring-1 ring-black" : "bg-white/70 border-gray-200 hover:bg-white hover:border-gray-300"
            }">
              <div class="w-11 h-12 rounded-xl bg-emerald-50 border border-emerald-100 overflow-hidden shrink-0 flex items-center justify-center">
                ${thumb ? `<img src="${thumb}" alt="Scan" class="w-full h-full object-cover" />` : `<span class="text-base">🧾</span>`}
              </div>
              <div class="min-w-0 flex-1 space-y-0.5">
                <div class="flex items-center justify-between gap-2">
                  <p class="font-bold text-xs text-gray-900 truncate">${escapeHtml(rental.clientName || "Cliente")}</p>
                  <span class="font-black text-xs text-emerald-800 tabular-nums shrink-0">${formatGs(total)}</span>
                </div>
                <p class="text-[10px] text-gray-500 truncate">${escapeHtml(bike?.name || "Moto")} ${entry.invoiceNumber ? `• #${escapeHtml(entry.invoiceNumber)}` : ""}</p>
                <div class="flex items-center justify-between text-[10px] text-gray-400">
                  <span>${formatDateFr(date)}</span>
                  <span class="text-gray-600 font-semibold">IVA ${formatGs(iva)}</span>
                </div>
              </div>
            </button>`;
        })
        .join("");
    }
  }

  renderVaultDetail(gastos, clients);
}

function selectVaultInvoice(key) {
  invoicesVaultSelectedKey = key;
  renderInvoicesVault();
}

function renderVaultDetail(gastos, clients) {
  const emptyEl = document.getElementById("vault-detail-empty");
  const gastoPanel = document.getElementById("vault-gasto-panel");
  const clientPanel = document.getElementById("vault-client-panel");

  if (!invoicesVaultSelectedKey) {
    emptyEl?.classList.remove("hidden");
    gastoPanel?.classList.add("hidden");
    clientPanel?.classList.add("hidden");
    return;
  }

  if (invoicesVaultTab === "gastos") {
    const item = gastos.find((g) => g.key === invoicesVaultSelectedKey);
    if (!item) {
      emptyEl?.classList.remove("hidden");
      gastoPanel?.classList.add("hidden");
      clientPanel?.classList.add("hidden");
      return;
    }
    const { rep } = item;
    emptyEl?.classList.add("hidden");
    clientPanel?.classList.add("hidden");
    gastoPanel?.classList.remove("hidden");

    document.getElementById("vault-gasto-id").value = rep.id;
    document.getElementById("vault-gasto-supplier").value = rep.supplierName || "";
    document.getElementById("vault-gasto-ruc").value = rep.supplierRuc || "";
    document.getElementById("vault-gasto-invnum").value = rep.invoiceNumber || "";
    document.getElementById("vault-gasto-timbrado").value = rep.timbrado || "";
    document.getElementById("vault-gasto-desc").value = rep.description || "";
    document.getElementById("vault-gasto-category").value = rep.category || "Repuesto";
    document.getElementById("vault-gasto-date").value = rep.date || getTodayIso();
    document.getElementById("vault-gasto-amount").value = Number(rep.amount) || 0;
    document.getElementById("vault-gasto-method").value = rep.method || "cash";
    updateVaultLiveIva("gasto");

    const originBadge = document.getElementById("vault-gasto-origin-badge");
    if (originBadge) {
      if (rep.aiAnalyzed) {
        originBadge.textContent = `✨ ${t("vault_ai_badge")}`;
        originBadge.className = "px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-indigo-100 text-indigo-800";
      } else {
        originBadge.textContent = t("vault_manual_badge");
        originBadge.className = "px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-gray-100 text-gray-600";
      }
    }

    const imgEl = document.getElementById("vault-gasto-scan-img");
    const noScanEl = document.getElementById("vault-gasto-no-scan");
    const zoomBtn = document.getElementById("vault-gasto-zoom-btn");
    const expectedKey = item.key;

    if (rep.invoiceScan) {
      const thumb = rep.invoiceScan.thumbUrl || rep.invoiceScan.dataUrl || "";
      if (thumb) {
        imgEl.src = thumb;
        imgEl.classList.remove("hidden");
        noScanEl.classList.add("hidden");
      } else {
        imgEl.classList.add("hidden");
        noScanEl.classList.remove("hidden");
      }
      zoomBtn.disabled = false;
      zoomBtn.classList.remove("opacity-40");
      resolveFileDataUrl(rep.invoiceScan).then((fullUrl) => {
        if (fullUrl && invoicesVaultSelectedKey === expectedKey) {
          imgEl.src = fullUrl;
          imgEl.classList.remove("hidden");
          noScanEl.classList.add("hidden");
        }
      });
    } else {
      imgEl.classList.add("hidden");
      imgEl.src = "";
      noScanEl.classList.remove("hidden");
      zoomBtn.disabled = true;
      zoomBtn.classList.add("opacity-40");
    }
    return;
  }

  // Client Invoice Detail
  const item = clients.find((c) => c.key === invoicesVaultSelectedKey);
  if (!item) {
    emptyEl?.classList.remove("hidden");
    gastoPanel?.classList.add("hidden");
    clientPanel?.classList.add("hidden");
    return;
  }
  const { rental, bike, date, entry, total } = item;
  emptyEl?.classList.add("hidden");
  gastoPanel?.classList.add("hidden");
  clientPanel?.classList.remove("hidden");

  document.getElementById("vault-client-rental-id").value = rental.id;
  document.getElementById("vault-client-date").value = date;
  document.getElementById("vault-client-meta-name").textContent = `${rental.clientName || "—"} (C.I. ${rental.clientCi || "—"})`;
  document.getElementById("vault-client-meta-sub").textContent = `${bike?.name || "Moto"} (${bike?.plate || "—"}) • ${formatDateFr(date)}`;
  document.getElementById("vault-client-invnum").value = entry.invoiceNumber || "";
  document.getElementById("vault-client-amount").value = total;
  document.getElementById("vault-client-method").value = entry.method === "transferencia" ? "transferencia" : "cash";
  updateVaultLiveIva("client");

  const receiptNo = entry.invoiceNumber || `GL-${date.replace(/-/g, "")}-${rental.id.slice(-4).toUpperCase()}`;
  document.getElementById("vault-client-card-ref").textContent = receiptNo;
  document.getElementById("vault-client-card-total").textContent = formatGs(total);
  document.getElementById("vault-client-card-name").textContent = rental.clientName || "—";
  document.getElementById("vault-client-card-ci").textContent = rental.clientCi || "—";
  document.getElementById("vault-client-card-bike").textContent = bike?.name || "Moto";
  document.getElementById("vault-client-card-date").textContent = formatDateFr(date);

  const originBadge = document.getElementById("vault-client-origin-badge");
  if (originBadge) {
    if (entry.aiAnalyzed) {
      originBadge.textContent = `✨ ${t("vault_ai_badge")}`;
      originBadge.className = "px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-indigo-100 text-indigo-800";
    } else {
      originBadge.textContent = t("vault_manual_badge");
      originBadge.className = "px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-gray-100 text-gray-600";
    }
  }

  const cImg = document.getElementById("vault-client-scan-img");
  const cCard = document.getElementById("vault-client-receipt-card");
  const cZoom = document.getElementById("vault-client-zoom-btn");
  const expectedKey = item.key;

  if (entry.invoiceScan) {
    const thumb = entry.invoiceScan.thumbUrl || entry.invoiceScan.dataUrl || "";
    if (thumb) {
      cImg.src = thumb;
      cImg.classList.remove("hidden");
      cCard.classList.add("hidden");
    }
    cZoom.classList.remove("hidden");
    resolveFileDataUrl(entry.invoiceScan).then((fullUrl) => {
      if (fullUrl && invoicesVaultSelectedKey === expectedKey) {
        cImg.src = fullUrl;
        cImg.classList.remove("hidden");
        cCard.classList.add("hidden");
      }
    });
  } else {
    cImg.classList.add("hidden");
    cImg.src = "";
    cCard.classList.remove("hidden");
    cZoom.classList.add("hidden");
  }
}

function updateVaultLiveIva(kind) {
  const inputId = kind === "gasto" ? "vault-gasto-amount" : "vault-client-amount";
  const gravId = kind === "gasto" ? "vault-gasto-gravada" : "vault-client-gravada";
  const ivaId = kind === "gasto" ? "vault-gasto-iva10" : "vault-client-iva10";
  const total = Math.max(0, Math.round(Number(document.getElementById(inputId)?.value) || 0));
  const gravada = Math.round(total / 1.1);
  const iva = total - gravada;
  const elG = document.getElementById(gravId);
  const elI = document.getElementById(ivaId);
  if (elG) elG.textContent = formatGs(gravada);
  if (elI) elI.textContent = formatGs(iva);
}

function showVaultSavedToast() {
  const toast = document.getElementById("vault-saved-toast");
  if (!toast) return;
  toast.classList.remove("hidden");
  clearTimeout(vaultToastTimer);
  vaultToastTimer = setTimeout(() => toast.classList.add("hidden"), 2500);
}

function saveVaultGastoEdits(e) {
  e.preventDefault();
  const id = document.getElementById("vault-gasto-id").value;
  const rep = erpState.repuestos.find((r) => r.id === id);
  if (!rep) return;

  rep.supplierName = document.getElementById("vault-gasto-supplier").value.trim();
  rep.supplierRuc = document.getElementById("vault-gasto-ruc").value.trim();
  rep.invoiceNumber = document.getElementById("vault-gasto-invnum").value.trim();
  rep.timbrado = document.getElementById("vault-gasto-timbrado").value.trim();
  rep.description = document.getElementById("vault-gasto-desc").value.trim();
  rep.category = document.getElementById("vault-gasto-category").value || "Repuesto";
  rep.date = document.getElementById("vault-gasto-date").value || rep.date;
  rep.amount = Number(document.getElementById("vault-gasto-amount").value) || 0;
  rep.method = document.getElementById("vault-gasto-method").value || "cash";
  rep.aiCorrected = true;

  saveState();
  showVaultSavedToast();
}

function deleteSelectedVaultGasto() {
  const id = document.getElementById("vault-gasto-id").value;
  if (!id) return;
  if (!confirm(t("vault_confirm_del_gasto"))) return;
  const target = erpState.repuestos.find((r) => r.id === id);
  if (target?.invoiceScan?.cloudFileId) {
    deleteFileFromCloud(target.invoiceScan.cloudFileId);
  }
  erpState.repuestos = erpState.repuestos.filter((r) => r.id !== id);
  invoicesVaultSelectedKey = "";
  saveState();
}

function zoomSelectedVaultGastoScan() {
  const id = document.getElementById("vault-gasto-id").value;
  if (id) viewRepuestoInvoiceScan(id);
}

function replaceSelectedVaultGastoScan() {
  const id = document.getElementById("vault-gasto-id").value;
  if (id) attachScanToExistingRepuesto(id);
}

function saveVaultClientEdits(e) {
  e.preventDefault();
  const rentalId = document.getElementById("vault-client-rental-id").value;
  const dateStr = document.getElementById("vault-client-date").value;
  const rental = erpState.rentals.find((r) => r.id === rentalId);
  const entry = rental?.payments?.[dateStr];
  if (!entry) return;

  entry.invoiceNumber = document.getElementById("vault-client-invnum").value.trim();
  entry.amount = Number(document.getElementById("vault-client-amount").value) || DAILY_RATE;
  entry.method = document.getElementById("vault-client-method").value || "cash";
  entry.updatedAt = Date.now();

  saveState();
  showVaultSavedToast();
}

function deleteSelectedVaultClientInvoice() {
  const rentalId = document.getElementById("vault-client-rental-id").value;
  const dateStr = document.getElementById("vault-client-date").value;
  const rental = erpState.rentals.find((r) => r.id === rentalId);
  const entry = rental?.payments?.[dateStr];
  if (!entry) return;
  if (!confirm(t("vault_confirm_del_client"))) return;

  if (entry.invoiceScan?.cloudFileId) {
    deleteFileFromCloud(entry.invoiceScan.cloudFileId);
  }
  const inPeriod = dateStr >= rental.startDate && (!rental.endDate || dateStr <= rental.endDate);
  if (inPeriod) {
    rental.payments[dateStr] = {
      status: "unpaid",
      method: null,
      amount: DAILY_RATE,
      updatedAt: Date.now()
    };
  } else {
    delete rental.payments[dateStr];
  }
  invoicesVaultSelectedKey = "";
  saveState();
}

function printSelectedVaultClientReceipt() {
  const rentalId = document.getElementById("vault-client-rental-id").value;
  const dateStr = document.getElementById("vault-client-date").value;
  if (rentalId && dateStr) printDailyReceipt(rentalId, dateStr);
}

function scanSelectedVaultClientInvoice() {
  const rentalId = document.getElementById("vault-client-rental-id").value;
  const dateStr = document.getElementById("vault-client-date").value;
  const rental = erpState.rentals.find((r) => r.id === rentalId);
  const entry = rental?.payments?.[dateStr];
  if (!entry) return;

  openCameraScanner({
    kind: "invoice",
    docType: "Factura Cliente",
    autoOcr: true,
    onComplete: ({ fileRecord, ocrResult }) => {
      entry.invoiceScan = fileRecord;
      if (ocrResult?.ok && ocrResult.extracted) {
        entry.aiAnalyzed = true;
        if (ocrResult.extracted.invoiceNumber) {
          entry.invoiceNumber = ocrResult.extracted.invoiceNumber;
        }
      }
      entry.updatedAt = Date.now();
      saveState();
    }
  });
}

async function zoomSelectedVaultClientScan() {
  const rentalId = document.getElementById("vault-client-rental-id").value;
  const dateStr = document.getElementById("vault-client-date").value;
  const rental = erpState.rentals.find((r) => r.id === rentalId);
  const entry = rental?.payments?.[dateStr];
  if (!entry?.invoiceScan) return;
  const full = await resolveFileDataUrl(entry.invoiceScan);
  await showDataUrlInViewer(
    `${t("lbl_invoice_scan")} — ${rental.clientName || ""} (${formatDateFr(dateStr)})`,
    entry.invoiceScan.mimeType,
    entry.invoiceScan.name || "factura_cliente.jpg",
    full
  );
}

function downloadCsvFile(filename, rows) {
  const esc = (v) => `"${String(v ?? "").replace(/"/g, '""')}"`;
  const csv = "\uFEFF" + rows.map((r) => r.map(esc).join(";")).join("\r\n");
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

function exportDnitSalesCsv() {
  const ym = document.getElementById("dnit-month-picker")?.value || getCurrentYm();
  const data = getDnitMonthData(ym);
  const rows = [
    ["TIPO_REGISTRO", "FECHA", "NRO_FACTURA", "TIPO_ID", "NRO_ID", "RAZON_SOCIAL", "CONCEPTO", "CONDICION", "MEDIO_PAGO", "GRAVADA_10_PYG", "IVA_10_PYG", "TOTAL_PYG", "IMPUTA_IVA"],
    ...data.sales.map((s) => [
      "1",
      formatDateFr(s.date),
      s.invoiceNumber || "",
      "CI",
      s.clientCi,
      s.clientName,
      `Alquiler diario ${s.bikeName} (${s.plate})`,
      "CONTADO",
      s.method,
      s.gravada,
      s.iva,
      s.total,
      "S"
    ]),
    ["TOTAL", ym, "", "", "", "", "", "", "", data.totalSalesGravada, data.ivaDebito, data.totalSales, ""]
  ];
  downloadCsvFile(`GLMOTORS_DNIT_RG90_VENTAS_${ym}.csv`, rows);
}

function exportDnitPurchasesCsv() {
  const ym = document.getElementById("dnit-month-picker")?.value || getCurrentYm();
  const data = getDnitMonthData(ym);
  const rows = [
    ["TIPO_REGISTRO", "FECHA", "PROVEEDOR", "RUC_PROVEEDOR", "NRO_FACTURA", "TIMBRADO", "CONCEPTO", "MOTO", "MEDIO_PAGO", "GRAVADA_10_PYG", "IVA_10_PYG", "TOTAL_PYG", "IMPUTA_IVA", "SCAN_ADJ"],
    ...data.purchases.map((p) => [
      "2",
      formatDateFr(p.date),
      p.supplierName || "",
      p.supplierRuc || "",
      p.invoiceNumber || "",
      p.timbrado || "",
      p.description,
      p.bikeName,
      p.method,
      p.gravada,
      p.iva,
      p.total,
      "S",
      p.invoiceScan ? "SI" : "NO"
    ]),
    ["TOTAL", ym, "", "", "", "", "", "", "", data.totalPurchasesGravada, data.ivaCredito, data.totalPurchases, "", ""]
  ];
  downloadCsvFile(`GLMOTORS_DNIT_RG90_COMPRAS_${ym}.csv`, rows);
}

function printDnitMonthlyReport() {
  const ym = document.getElementById("dnit-month-picker")?.value || getCurrentYm();
  const data = getDnitMonthData(ym);
  const w = window.open("", "_blank");
  if (!w) return;

  const statusText = data.ivaBalance > 0 ? "Saldo a pagar DNIT (Form. 120)" : "Saldo a favor del contribuyente";

  w.document.write(`
    <!DOCTYPE html>
    <html lang="es">
    <head>
      <meta charset="UTF-8" />
      <title>Informe DNIT RG 90 - ${ym} - G&amp;L MOTORS E.A.S.</title>
      <style>
        body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; color: #111; max-width: 820px; margin: 28px auto; padding: 24px; font-size: 12px; line-height: 1.5; }
        .top { display: flex; justify-content: space-between; align-items: flex-start; border-bottom: 1px solid #e5e7eb; padding-bottom: 16px; margin-bottom: 20px; }
        h1 { font-size: 18px; margin: 0 0 4px; letter-spacing: -0.02em; }
        .muted { color: #6b7280; font-size: 11px; }
        .grid { display: grid; grid-template-columns: repeat(4, 1fr); gap: 12px; margin-bottom: 24px; }
        .tile { background: #f5f5f7; border-radius: 12px; padding: 12px; }
        .tile.dark { background: #111; color: #fff; }
        .tile .lbl { font-size: 10px; color: #6b7280; text-transform: uppercase; letter-spacing: 0.04em; }
        .tile.dark .lbl { color: #9ca3af; }
        .tile .val { font-size: 16px; font-weight: 700; margin-top: 4px; }
        h2 { font-size: 13px; margin: 20px 0 8px; }
        table { width: 100%; border-collapse: collapse; font-size: 11px; }
        th, td { padding: 7px 6px; border-bottom: 1px solid #ececec; text-align: left; }
        th { background: #f9fafb; font-weight: 600; color: #374151; }
        .num { text-align: right; font-variant-numeric: tabular-nums; }
        .note { margin-top: 22px; font-size: 10px; color: #6b7280; border-top: 1px solid #e5e7eb; padding-top: 10px; }
        @media print { .no-print { display: none; } }
      </style>
    </head>
    <body>
      <div class="no-print" style="text-align:right; margin-bottom:14px;">
        <button onclick="window.print()" style="padding:9px 18px; background:#111; color:#fff; border:none; border-radius:999px; cursor:pointer; font-weight:600;">Imprimir / Guardar PDF</button>
      </div>
      <div class="top">
        <div>
          <h1>G&amp;L MOTORS E.A.S.</h1>
          <div class="muted">Av. Gobernador Irala, Cacique Areguá, Paraguay • Rep. Legal: Adán Andrés Pereira Escobar (C.I. 4.274.384)</div>
        </div>
        <div style="text-align:right;">
          <div style="font-weight:700;">Informe Fiscal DNIT / RG 90</div>
          <div class="muted">Período: <strong>${ym}</strong> • Ley N° 6380/2019</div>
        </div>
      </div>
      <div class="grid">
        <div class="tile"><div class="lbl">Total Ventas</div><div class="val">${formatGs(data.totalSales)}</div></div>
        <div class="tile"><div class="lbl">IVA Débito (10%)</div><div class="val">${formatGs(data.ivaDebito)}</div></div>
        <div class="tile"><div class="lbl">IVA Crédito (10%)</div><div class="val">${formatGs(data.ivaCredito)}</div></div>
        <div class="tile dark"><div class="lbl">${statusText}</div><div class="val">${formatGs(Math.abs(data.ivaBalance))}</div></div>
      </div>
      <h2>Libro de Ventas (${data.sales.length} operaciones)</h2>
      <table>
        <thead><tr><th>Fecha</th><th>Cliente</th><th>C.I.</th><th>Concepto</th><th>Pago</th><th class="num">Gravada 10%</th><th class="num">IVA 10%</th><th class="num">Total</th></tr></thead>
        <tbody>
          ${
            data.sales.length
              ? data.sales
                  .map(
                    (s) =>
                      `<tr><td>${formatDateFr(s.date)}</td><td>${escapeHtml(s.clientName)}</td><td>${escapeHtml(s.clientCi)}</td><td>Alquiler ${escapeHtml(s.bikeName)}</td><td>${escapeHtml(s.method)}</td><td class="num">${formatGs(s.gravada)}</td><td class="num">${formatGs(s.iva)}</td><td class="num"><strong>${formatGs(s.total)}</strong></td></tr>`
                  )
                  .join("")
              : `<tr><td colspan="8" class="muted">Sin registros en este período.</td></tr>`
          }
        </tbody>
      </table>
      <h2>Libro de Compras / Repuestos (${data.purchases.length} operaciones)</h2>
      <table>
        <thead><tr><th>Fecha</th><th>Proveedor / RUC</th><th>Factura</th><th>Descripción</th><th>Pago</th><th class="num">Gravada 10%</th><th class="num">IVA 10%</th><th class="num">Total</th></tr></thead>
        <tbody>
          ${
            data.purchases.length
              ? data.purchases
                  .map(
                    (p) =>
                      `<tr><td>${formatDateFr(p.date)}</td><td>${escapeHtml(p.supplierName || "—")}${p.supplierRuc ? `<br/><small>${escapeHtml(p.supplierRuc)}</small>` : ""}</td><td>${escapeHtml(p.invoiceNumber || "—")}${p.timbrado ? `<br/><small>T:${escapeHtml(p.timbrado)}</small>` : ""}</td><td>${escapeHtml(p.description)}${p.invoiceScan ? " [Scan ✓]" : ""}</td><td>${escapeHtml(p.method)}</td><td class="num">${formatGs(p.gravada)}</td><td class="num">${formatGs(p.iva)}</td><td class="num"><strong>${formatGs(p.total)}</strong></td></tr>`
                  )
                  .join("")
              : `<tr><td colspan="8" class="muted">Sin compras registradas en este período.</td></tr>`
          }
        </tbody>
      </table>
      <div class="note">
        Documento de apoyo contable para liquidación mensual Formulario 120 (IVA) y carga de registros RG 90 en el sistema Marangatu de la DNIT (ex SET). Para emisión oficial de facturas electrónicas gratuitas utilizar Ekuatia'i (ekuatia.set.gov.py).
      </div>
    </body>
    </html>
  `);
  w.document.close();
}

function printDailyReceipt(rentalId, dateStr) {
  const rental = erpState.rentals.find((r) => r.id === rentalId);
  if (!rental) return;
  const entry = rental.payments?.[dateStr];
  if (!entry || entry.status !== "paid") return;
  const bike = erpState.bikes.find((b) => b.id === rental.bikeId);
  const total = Number(entry.amount) || DAILY_RATE;
  const gravada = Math.round(total / 1.1);
  const iva = total - gravada;
  const receiptNo = `GL-${dateStr.replace(/-/g, "")}-${rentalId.slice(-4).toUpperCase()}`;
  const methodLabel = entry.method === "transferencia" ? "Transferencia SIPAP (Banco Mango)" : "Efectivo (Cash)";

  const w = window.open("", "_blank");
  if (!w) return;

  w.document.write(`
    <!DOCTYPE html>
    <html lang="es">
    <head>
      <meta charset="UTF-8" />
      <title>Recibo ${receiptNo}</title>
      <style>
        body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; background: #f5f5f7; padding: 30px; color: #111; }
        .card { max-width: 440px; margin: 0 auto; background: #fff; border-radius: 20px; padding: 28px; box-shadow: 0 10px 30px rgba(0,0,0,0.06); }
        .row { display: flex; justify-content: space-between; padding: 9px 0; border-bottom: 1px solid #f0f0f2; font-size: 13px; }
        .total { font-size: 26px; font-weight: 800; letter-spacing: -0.02em; margin: 16px 0 6px; text-align: center; }
        .badge { display: inline-block; background: #e8f8f0; color: #117a49; padding: 4px 12px; border-radius: 999px; font-size: 11px; font-weight: 700; }
        @media print { body { background: #fff; padding: 0; } .card { box-shadow: none; } .no-print { display: none; } }
      </style>
    </head>
    <body>
      <div class="no-print" style="text-align:center; margin-bottom:16px;">
        <button onclick="window.print()" style="padding:10px 22px; background:#111; color:#fff; border:none; border-radius:999px; cursor:pointer; font-weight:600;">Imprimir / Guardar PDF</button>
      </div>
      <div class="card">
        <div style="text-align:center; margin-bottom:18px;">
          <div style="font-weight:800; font-size:17px;">G&amp;L MOTORS E.A.S.</div>
          <div style="font-size:11px; color:#6b7280;">Av. Gobernador Irala, Cacique Areguá • +595 985 887 271</div>
          <div style="margin-top:10px;"><span class="badge">PAGO CONFIRMADO • ${receiptNo}</span></div>
          <div class="total">${formatGs(total)}</div>
          <div style="font-size:11px; color:#6b7280;">Alquiler diario • ${formatDateFr(dateStr)}</div>
        </div>
        <div class="row"><span style="color:#6b7280;">Cliente</span><strong>${escapeHtml(rental.clientName)}</strong></div>
        <div class="row"><span style="color:#6b7280;">C.I. / Pasaporte</span><strong>${escapeHtml(rental.clientCi)}</strong></div>
        <div class="row"><span style="color:#6b7280;">Motocicleta</span><strong>${escapeHtml(bike?.name || "Moto 150cc")}</strong></div>
        <div class="row"><span style="color:#6b7280;">Chapa</span><strong>${escapeHtml(bike?.plate || "—")}</strong></div>
        <div class="row"><span style="color:#6b7280;">Medio de pago</span><strong>${methodLabel}</strong></div>
        <div class="row"><span style="color:#6b7280;">Base gravada 10%</span><span>${formatGs(gravada)}</span></div>
        <div class="row" style="border-bottom:none;"><span style="color:#6b7280;">IVA incluido (10%)</span><span>${formatGs(iva)}</span></div>
        <p style="font-size:10px; color:#9ca3af; text-align:center; margin-top:18px;">
          Comprobante interno de pago — G&amp;L MOTORS E.A.S. • Ley N° 6380/2019.<br/>Factura electrónica oficial disponible vía Ekuatia'i (DNIT).
        </p>
      </div>
    </body>
    </html>
  `);
  w.document.close();
}

async function triggerDailyWhatsAppCheck() {
  if (!confirm(t("wa_check_confirm"))) return;
  try {
    const res = await fetch("/api/daily-check", {
      method: "POST",
      cache: "no-store",
      headers: { "x-admin-pass": ADMIN_PASS }
    });
    const data = await res.json().catch(() => ({}));
    if (res.status === 503 && data?.error === "META_WHATSAPP_NOT_CONFIGURED") {
      alert(t("wa_check_not_cfg"));
      return;
    }
    if (!res.ok) {
      alert(t("wa_check_err"));
      return;
    }
    alert(t("wa_check_done", { drivers: data.sentDrivers || 0, admins: data.sentAdminAlerts || 0 }));
  } catch {
    alert(t("wa_check_err"));
  }
}

// ==========================================================================
// 13C. QUICK RENTAL HUB, MONTHLY PAYMENT CALENDAR & EDIT RENTAL MODAL
// ==========================================================================
function openQuickRentalHubModal() {
  const container = document.getElementById("quick-end-rentals-list");
  if (container) {
    const actives = erpState.rentals.filter((r) => r.status === "active");
    if (actives.length === 0) {
      container.innerHTML = `<p class="text-xs text-gray-400 italic py-4 text-center bg-gray-50 rounded-2xl">${escapeHtml(t("qa_no_active_rentals"))}</p>`;
    } else {
      container.innerHTML = actives
        .map((r) => {
          const bike = erpState.bikes.find((b) => b.id === r.bikeId);
          return `
            <div class="rounded-2xl border border-gray-200 bg-white px-4 py-3 flex items-center justify-between gap-3">
              <div class="min-w-0">
                <p class="font-bold text-sm text-gray-900 truncate">${escapeHtml(r.clientName)}</p>
                <p class="text-xs text-gray-500 truncate">${escapeHtml(bike?.name || "Moto")} • ${formatDateFr(r.startDate)}</p>
              </div>
              <button type="button" onclick="closeModal('quick-rental-hub-modal'); endRentalAndSwitchPrompt('${r.id}')" class="px-3.5 py-2 rounded-full bg-amber-100 hover:bg-amber-200 text-amber-900 text-xs font-bold cursor-pointer whitespace-nowrap">
                ${escapeHtml(t("qa_btn_end_now"))}
              </button>
            </div>
          `;
        })
        .join("");
    }
  }
  openModal("quick-rental-hub-modal");
}

function openMonthlyCalendarModal(rentalId) {
  const rental = erpState.rentals.find((r) => r.id === rentalId);
  if (!rental) return;
  calendarRentalId = rentalId;
  const refIso = rental.status === "completed" && rental.endDate ? rental.endDate : getTodayIso();
  const [y, m] = refIso.split("-").map(Number);
  calendarYear = y;
  calendarMonth = m - 1;
  renderMonthlyCalendar();
  openModal("monthly-calendar-modal");
}

function shiftCalendarMonth(delta) {
  calendarMonth += delta;
  if (calendarMonth < 0) {
    calendarMonth = 11;
    calendarYear--;
  } else if (calendarMonth > 11) {
    calendarMonth = 0;
    calendarYear++;
  }
  renderMonthlyCalendar();
}

function jumpCalendarToday() {
  const now = new Date();
  calendarYear = now.getFullYear();
  calendarMonth = now.getMonth();
  renderMonthlyCalendar();
}

function cycleCalendarDay(rentalId, dateStr) {
  const rental = erpState.rentals.find((r) => r.id === rentalId);
  if (!rental) return;
  if (!rental.payments) rental.payments = {};
  const cur = rental.payments[dateStr];
  const inPeriod =
    dateStr >= rental.startDate && (!rental.endDate || dateStr <= rental.endDate);

  if (!cur) {
    rental.payments[dateStr] = { status: "paid", method: "cash", amount: DAILY_RATE, updatedAt: Date.now() };
  } else if (cur.status === "paid" && cur.method === "cash") {
    rental.payments[dateStr] = { status: "paid", method: "transferencia", amount: DAILY_RATE, updatedAt: Date.now() };
  } else if (cur.status === "paid" && cur.method === "transferencia") {
    rental.payments[dateStr] = { status: "unpaid", method: null, amount: DAILY_RATE, updatedAt: Date.now() };
  } else if (inPeriod) {
    rental.payments[dateStr] = { status: "paid", method: "cash", amount: DAILY_RATE, updatedAt: Date.now() };
  } else {
    delete rental.payments[dateStr];
  }
  saveState();
  renderMonthlyCalendar();
}

function renderMonthlyCalendar() {
  const rental = erpState.rentals.find((r) => r.id === calendarRentalId);
  if (!rental) return;
  const bike = erpState.bikes.find((b) => b.id === rental.bikeId);
  const today = getTodayIso();

  document.getElementById("cal-modal-subtitle").textContent = `${rental.clientName} — ${bike?.name || "Moto"}`;
  const locale = currentAdminLang === "fr" ? "fr-FR" : currentAdminLang === "en" ? "en-US" : "es-ES";
  const monthLabel = new Date(calendarYear, calendarMonth, 1).toLocaleDateString(locale, {
    month: "long",
    year: "numeric"
  });
  document.getElementById("cal-month-label").textContent = monthLabel;

  const weekdaysRow = document.getElementById("cal-weekdays-row");
  if (weekdaysRow) {
    weekdaysRow.innerHTML = t("cal_weekdays")
      .split(",")
      .map((d) => `<div class="py-1">${escapeHtml(d)}</div>`)
      .join("");
  }

  const firstDay = new Date(calendarYear, calendarMonth, 1);
  const startOffset = (firstDay.getDay() + 6) % 7; // Monday = 0
  const daysInMonth = new Date(calendarYear, calendarMonth + 1, 0).getDate();
  const ymPrefix = `${calendarYear}-${String(calendarMonth + 1).padStart(2, "0")}`;

  let monthPaid = 0;
  let monthUnpaid = 0;
  const cells = [];

  for (let i = 0; i < startOffset; i++) {
    cells.push(`<div></div>`);
  }

  for (let day = 1; day <= daysInMonth; day++) {
    const iso = `${ymPrefix}-${String(day).padStart(2, "0")}`;
    const p = rental.payments?.[iso];
    const inPeriod = iso >= rental.startDate && (!rental.endDate || iso <= rental.endDate);
    const isToday = iso === today;

    let cls = "bg-[#FAFAFC] text-gray-400 border-gray-100 hover:border-gray-300";
    let icon = "·";

    if (p?.status === "paid" && p.method === "cash") {
      cls = "bg-emerald-100 text-emerald-900 border-emerald-300";
      icon = "💵";
      monthPaid += Number(p.amount) || DAILY_RATE;
    } else if (p?.status === "paid" && p.method === "transferencia") {
      cls = "bg-indigo-100 text-indigo-900 border-indigo-300";
      icon = "🏦";
      monthPaid += Number(p.amount) || DAILY_RATE;
    } else if (p?.status === "unpaid") {
      cls = "bg-red-100 text-red-700 border-red-300";
      icon = "✕";
      monthUnpaid += DAILY_RATE;
    } else if (inPeriod && iso < today) {
      cls = "bg-red-50 text-red-600 border-red-200";
      icon = "✕";
      monthUnpaid += DAILY_RATE;
    } else if (inPeriod && iso === today) {
      cls = "bg-amber-50 text-amber-800 border-amber-300";
      icon = "?";
    } else if (inPeriod) {
      cls = "bg-white text-gray-700 border-gray-200";
      icon = "•";
    }

    cells.push(`
      <button type="button" onclick="cycleCalendarDay('${rental.id}', '${iso}')" title="${formatDateFr(iso)}" class="flex flex-col items-center justify-center rounded-xl border py-2 px-1 text-[11px] font-bold cursor-pointer hover:scale-[1.04] transition-transform ${cls} ${isToday ? "ring-2 ring-black" : ""}">
        <span>${day}</span>
        <span class="text-xs leading-tight mt-0.5">${icon}</span>
      </button>
    `);
  }

  document.getElementById("cal-days-grid").innerHTML = cells.join("");
  document.getElementById("cal-month-paid-val").textContent = formatGs(monthPaid);
  document.getElementById("cal-month-unpaid-val").textContent = formatGs(monthUnpaid);
}

function openEditRentalModal(rentalId) {
  const rental = erpState.rentals.find((r) => r.id === rentalId);
  if (!rental) return;
  populateSelectDropdowns();
  document.getElementById("edit-rental-id").value = rental.id;
  document.getElementById("edit-rental-bike").value = rental.bikeId || "";
  document.getElementById("edit-rental-status").value = rental.status || "active";
  document.getElementById("edit-rental-name").value = rental.clientName || "";
  document.getElementById("edit-rental-ci").value = rental.clientCi || "";
  document.getElementById("edit-rental-phone").value = rental.clientPhone || "";
  document.getElementById("edit-rental-deposit").value = rental.depositAmount || 0;
  document.getElementById("edit-rental-address").value = rental.clientAddress || "";
  document.getElementById("edit-rental-start").value = rental.startDate || getTodayIso();
  document.getElementById("edit-rental-end").value = rental.endDate || "";
  openModal("edit-rental-modal");
}

function submitEditRentalForm(e) {
  e.preventDefault();
  const id = document.getElementById("edit-rental-id").value;
  const rental = erpState.rentals.find((r) => r.id === id);
  if (!rental) return;

  const oldBikeId = rental.bikeId;
  const newBikeId = document.getElementById("edit-rental-bike").value;
  const newStatus = document.getElementById("edit-rental-status").value;

  rental.bikeId = newBikeId;
  rental.status = newStatus;
  rental.clientName = document.getElementById("edit-rental-name").value.trim();
  rental.clientCi = document.getElementById("edit-rental-ci").value.trim();
  rental.clientPhone = document.getElementById("edit-rental-phone").value.trim();
  rental.depositAmount = Number(document.getElementById("edit-rental-deposit").value) || 0;
  rental.clientAddress = document.getElementById("edit-rental-address").value.trim();
  rental.startDate = document.getElementById("edit-rental-start").value || rental.startDate;
  rental.endDate = document.getElementById("edit-rental-end").value || null;

  // Sync bike statuses cleanly
  [oldBikeId, newBikeId].forEach((bid) => {
    const bike = erpState.bikes.find((b) => b.id === bid);
    if (!bike || bike.status === "maintenance") return;
    const hasActive = erpState.rentals.some((r) => r.bikeId === bid && r.status === "active");
    bike.status = hasActive ? "rented" : "available";
  });

  closeModal("edit-rental-modal");
  saveState();
}

// ==========================================================================
// 13D. BUILT-IN CAMERA SCANNER, ISOLATED CLOUD FILES & GEMINI OCR AUTO-FILL
// ==========================================================================
async function runGeminiOcr(mode, dataUrl) {
  try {
    const res = await fetch("/api/ocr", {
      method: "POST",
      cache: "no-store",
      headers: {
        "Content-Type": "application/json",
        "x-admin-pass": ADMIN_PASS
      },
      body: JSON.stringify({ mode, dataUrl })
    });
    const payload = await res.json().catch(() => ({}));
    if (res.status === 503 && payload?.error === "GEMINI_NOT_CONFIGURED") {
      return { ok: false, reason: "not_configured" };
    }
    if (!res.ok || !payload?.ok) {
      return { ok: false, reason: "failed" };
    }
    return { ok: true, extracted: payload.extracted || {} };
  } catch {
    return { ok: false, reason: "failed" };
  }
}

function setCameraUiMode(mode) {
  const video = document.getElementById("camera-video");
  const preview = document.getElementById("camera-preview-img");
  const guides = document.getElementById("camera-frame-guides");
  const fallback = document.getElementById("camera-fallback-msg");
  const liveCtrl = document.getElementById("camera-controls-live");
  const reviewCtrl = document.getElementById("camera-controls-review");
  const badge = document.getElementById("camera-ocr-badge");

  if (badge) badge.classList.add("hidden");
  if (mode === "review") {
    video?.classList.add("hidden");
    guides?.classList.add("hidden");
    fallback?.classList.add("hidden");
    preview?.classList.remove("hidden");
    liveCtrl?.classList.add("hidden");
    reviewCtrl?.classList.remove("hidden");
  } else {
    preview?.classList.add("hidden");
    video?.classList.remove("hidden");
    guides?.classList.remove("hidden");
    fallback?.classList.add("hidden");
    reviewCtrl?.classList.add("hidden");
    liveCtrl?.classList.remove("hidden");
  }
}

function stopCameraStream() {
  if (cameraStream) {
    cameraStream.getTracks().forEach((tr) => tr.stop());
    cameraStream = null;
  }
  const video = document.getElementById("camera-video");
  if (video) video.srcObject = null;
}

async function startCameraStream() {
  stopCameraStream();
  const video = document.getElementById("camera-video");
  const fallback = document.getElementById("camera-fallback-msg");
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
    fallback?.classList.remove("hidden");
    return;
  }
  try {
    cameraStream = await navigator.mediaDevices.getUserMedia({
      video: {
        facingMode: { ideal: cameraFacingMode },
        width: { ideal: 1600 },
        height: { ideal: 1200 }
      },
      audio: false
    });
    if (video) {
      video.srcObject = cameraStream;
      await video.play().catch(() => {});
    }
    fallback?.classList.add("hidden");
  } catch {
    fallback?.classList.remove("hidden");
  }
}

function openCameraScanner(session) {
  cameraSession = session;
  cameraCapturedDataUrl = "";
  cameraMultiPages = [];
  const isInvoice = session.kind === "invoice";
  const isMulti = Boolean(session.multiPage);

  document.getElementById("cam-modal-title").textContent = isInvoice
    ? t("cam_title_invoice")
    : `${t("cam_title_doc")} — ${session.docType || ""}`;
  document.getElementById("cam-modal-subtitle").textContent = isInvoice
    ? t("cam_sub_invoice")
    : isMulti
    ? t("cam_sub_multipage")
    : t("cam_sub_doc");
  document.getElementById("camera-legal-text").textContent = isInvoice
    ? t("cam_legal_invoice")
    : t("cam_legal_doc");

  const fallbackInp = document.getElementById("camera-file-fallback");
  if (fallbackInp) {
    fallbackInp.multiple = isMulti;
    if (isMulti) fallbackInp.removeAttribute("capture");
    else fallbackInp.setAttribute("capture", "environment");
  }

  const addNextBtn = document.getElementById("camera-add-next-btn");
  const reviewCtrl = document.getElementById("camera-controls-review");
  const useLabel = document.getElementById("camera-use-btn-label");
  if (addNextBtn) addNextBtn.classList.toggle("hidden", !isMulti);
  if (reviewCtrl) {
    reviewCtrl.classList.toggle("grid-cols-3", isMulti);
    reviewCtrl.classList.toggle("grid-cols-2", !isMulti);
  }
  if (useLabel) {
    useLabel.textContent = isMulti ? t("cam_btn_finish_pages") : t("cam_btn_use");
  }

  renderCameraPagesStrip();
  setCameraUiMode("live");
  openModal("camera-scanner-modal");
  startCameraStream();
}

function renderCameraPagesStrip() {
  const bar = document.getElementById("camera-pages-bar");
  const strip = document.getElementById("camera-pages-strip");
  const counter = document.getElementById("camera-pages-counter");
  if (!bar || !strip || !counter) return;

  if (!cameraSession?.multiPage || cameraMultiPages.length === 0) {
    bar.classList.add("hidden");
    strip.innerHTML = "";
    return;
  }

  bar.classList.remove("hidden");
  counter.textContent = `${cameraMultiPages.length} ${t("cam_pages_count")}`;
  strip.innerHTML = cameraMultiPages
    .map(
      (dataUrl, idx) => `
      <div class="relative shrink-0 w-12 h-14 rounded-xl overflow-hidden border border-gray-300 bg-black">
        <img src="${dataUrl}" alt="P${idx + 1}" class="w-full h-full object-cover" />
        <span class="absolute bottom-0 left-0 right-0 bg-black/70 text-white text-[9px] font-bold text-center">P${idx + 1}</span>
        <button type="button" onclick="removeCameraPage(${idx})" class="absolute -top-0.5 -right-0.5 w-4 h-4 rounded-full bg-red-600 text-white text-[9px] font-black flex items-center justify-center cursor-pointer">×</button>
      </div>`
    )
    .join("");
}

function removeCameraPage(idx) {
  cameraMultiPages.splice(idx, 1);
  renderCameraPagesStrip();
}

function addPageAndScanNext() {
  if (cameraCapturedDataUrl) {
    cameraMultiPages.push(cameraCapturedDataUrl);
    cameraCapturedDataUrl = "";
  }
  renderCameraPagesStrip();
  setCameraUiMode("live");
  startCameraStream();
}

function closeCameraScanner() {
  stopCameraStream();
  cameraCapturedDataUrl = "";
  cameraMultiPages = [];
  cameraSession = null;
  renderCameraPagesStrip();
  closeModal("camera-scanner-modal");
}

function switchCameraFacing() {
  cameraFacingMode = cameraFacingMode === "environment" ? "user" : "environment";
  startCameraStream();
}

function triggerCameraFileFallback() {
  const inp = document.getElementById("camera-file-fallback");
  if (inp) {
    inp.value = "";
    inp.click();
  }
}

function handleCameraFallbackFile(e) {
  const files = Array.from(e.target.files || []);
  if (!files.length) return;

  if (cameraSession?.multiPage) {
    const readers = files.map(
      (f) =>
        new Promise((resolve) => {
          const r = new FileReader();
          r.onload = (ev) => resolve(ev.target.result);
          r.onerror = () => resolve(null);
          r.readAsDataURL(f);
        })
    );
    Promise.all(readers).then((results) => {
      for (const dataUrl of results) {
        if (dataUrl) cameraMultiPages.push(dataUrl);
      }
      renderCameraPagesStrip();
      setCameraUiMode("live");
    });
    return;
  }

  const reader = new FileReader();
  reader.onload = (ev) => {
    cameraCapturedDataUrl = ev.target.result;
    stopCameraStream();
    const preview = document.getElementById("camera-preview-img");
    if (preview) preview.src = cameraCapturedDataUrl;
    setCameraUiMode("review");
  };
  reader.readAsDataURL(files[0]);
}

function captureCameraPhoto() {
  const video = document.getElementById("camera-video");
  if (!video || !video.videoWidth || !video.videoHeight) {
    triggerCameraFileFallback();
    return;
  }
  const maxDim = 1600;
  let w = video.videoWidth;
  let h = video.videoHeight;
  if (w > maxDim || h > maxDim) {
    if (w > h) {
      h = Math.round((h * maxDim) / w);
      w = maxDim;
    } else {
      w = Math.round((w * maxDim) / h);
      h = maxDim;
    }
  }
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  canvas.getContext("2d").drawImage(video, 0, 0, w, h);
  cameraCapturedDataUrl = canvas.toDataURL("image/jpeg", 0.85);
  stopCameraStream();

  const preview = document.getElementById("camera-preview-img");
  if (preview) preview.src = cameraCapturedDataUrl;
  setCameraUiMode("review");
}

function retakeCameraPhoto() {
  cameraCapturedDataUrl = "";
  setCameraUiMode("live");
  startCameraStream();
}

async function confirmCameraCapture() {
  if (!cameraSession) return;
  const session = cameraSession;
  const pagesToSave = session.multiPage
    ? [...cameraMultiPages, ...(cameraCapturedDataUrl ? [cameraCapturedDataUrl] : [])]
    : cameraCapturedDataUrl
    ? [cameraCapturedDataUrl]
    : [];

  if (pagesToSave.length === 0) return;

  const badge = document.getElementById("camera-ocr-badge");
  const badgeText = document.getElementById("camera-ocr-badge-text");
  if (badge && badgeText) {
    badgeText.textContent = t("cam_uploading");
    badge.classList.remove("hidden");
  }

  const baseDocType = session.docType || (session.kind === "invoice" ? "Factura RG 90" : "Documento");
  const records = [];
  let firstFullDataUrl = "";

  for (let i = 0; i < pagesToSave.length; i++) {
    const label =
      pagesToSave.length > 1
        ? `${baseDocType} (Pág. ${i + 1}/${pagesToSave.length})`
        : baseDocType;
    const fileName = `${session.kind === "invoice" ? "factura" : "doc"}_${getTodayIso()}_p${i + 1}_${Date.now().toString().slice(-4)}.jpg`;
    const { record, fullDataUrl } = await persistScannedFileRecord({
      idPrefix: session.kind === "invoice" ? "inv" : "doc",
      name: fileName,
      docType: label,
      mimeType: "image/jpeg",
      source: pagesToSave[i]
    });
    if (i === 0) firstFullDataUrl = fullDataUrl;
    records.push(record);
  }

  let ocrResult = null;
  if (session.autoOcr && firstFullDataUrl) {
    if (badgeText) badgeText.textContent = t("cam_ocr_running");
    ocrResult = await runGeminiOcr(session.kind === "invoice" ? "invoice" : "id_card", firstFullDataUrl);
  }

  closeCameraScanner();
  if (typeof session.onComplete === "function") {
    session.onComplete({ fileRecord: records[0], fileRecords: records, ocrResult });
  }
}

function setRepuestoOcrBanner(status, message) {
  const el = document.getElementById("repuesto-ocr-status");
  if (!el) return;
  if (!message) {
    el.className = "hidden rounded-xl px-3 py-2 text-[11px] font-semibold";
    el.textContent = "";
    return;
  }
  const cls =
    status === "ok"
      ? "bg-emerald-50 border border-emerald-200 text-emerald-900"
      : status === "warn"
      ? "bg-amber-50 border border-amber-300 text-amber-950"
      : "bg-gray-100 border border-gray-200 text-gray-700";
  el.className = `rounded-xl px-3 py-2 text-[11px] font-semibold ${cls}`;
  el.textContent = message;
}

function renderRepuestoScanPreview() {
  const box = document.getElementById("repuesto-scan-preview");
  if (!box) return;
  if (!pendingRepuestoScan) {
    box.classList.add("hidden");
    box.innerHTML = "";
    return;
  }
  const thumb = pendingRepuestoScan.thumbUrl || pendingRepuestoScan.dataUrl || "";
  box.classList.remove("hidden");
  box.innerHTML = `
    <div class="flex items-center gap-2.5 min-w-0">
      <div class="w-12 h-12 rounded-xl bg-white border border-gray-200 overflow-hidden flex items-center justify-center shrink-0">
        ${thumb ? `<img src="${thumb}" alt="Scan" class="w-full h-full object-cover" />` : `<span>🧾</span>`}
      </div>
      <div class="min-w-0 text-xs">
        <p class="font-bold text-gray-900 truncate">${escapeHtml(t("lbl_invoice_scan"))}${pendingRepuestoScan.cloudFileId ? " ☁️" : ""}</p>
        <p class="text-[10px] text-emerald-700 font-semibold">${escapeHtml(t("scan_attached_ok"))}</p>
      </div>
    </div>
    <div class="flex items-center gap-1.5 shrink-0">
      <button type="button" onclick="viewPendingRepuestoScan()" class="px-2.5 py-1 rounded-full bg-gray-900 text-white text-[10px] font-bold cursor-pointer">${escapeHtml(t("btn_view"))}</button>
      <button type="button" onclick="removePendingRepuestoScan()" class="px-2.5 py-1 rounded-full bg-red-50 text-red-700 text-[10px] font-bold cursor-pointer">${escapeHtml(t("btn_remove_scan"))}</button>
    </div>
  `;
}

async function viewPendingRepuestoScan() {
  if (!pendingRepuestoScan) return;
  const full = await resolveFileDataUrl(pendingRepuestoScan);
  await showDataUrlInViewer(t("lbl_invoice_scan"), pendingRepuestoScan.mimeType, pendingRepuestoScan.name, full);
}

function removePendingRepuestoScan() {
  pendingRepuestoScan = null;
  renderRepuestoScanPreview();
}

async function viewRepuestoInvoiceScan(repId) {
  const rep = erpState.repuestos.find((r) => r.id === repId);
  if (!rep?.invoiceScan) return;
  const full = await resolveFileDataUrl(rep.invoiceScan);
  await showDataUrlInViewer(
    `${t("lbl_invoice_scan")} — ${rep.description || ""}`,
    rep.invoiceScan.mimeType,
    rep.invoiceScan.name || "factura.jpg",
    full
  );
}

function applyInvoiceOcrToForm(ext) {
  if (!ext || typeof ext !== "object") return;
  if (ext.supplierName) document.getElementById("repuesto-supplier").value = ext.supplierName;
  if (ext.supplierRuc) document.getElementById("repuesto-ruc").value = ext.supplierRuc;
  if (ext.invoiceNumber) document.getElementById("repuesto-invoice-num").value = ext.invoiceNumber;
  if (ext.timbrado) document.getElementById("repuesto-timbrado").value = ext.timbrado;
  if (ext.date && /^\d{4}-\d{2}-\d{2}$/.test(ext.date)) {
    document.getElementById("repuesto-date").value = ext.date;
  }
  const total = Math.round(Number(ext.totalAmount) || 0);
  if (total > 0) document.getElementById("repuesto-amount").value = total;
  if (ext.description) document.getElementById("repuesto-desc").value = ext.description;
  const validCats = ["Repuesto", "Alquiler", "Taller", "GPS / Seguro", "Otro"];
  if (validCats.includes(ext.category)) {
    document.getElementById("repuesto-category").value = ext.category;
  }
  if (ext.paymentMethod === "cash" || ext.paymentMethod === "transferencia") {
    document.getElementById("repuesto-method").value = ext.paymentMethod;
  }
}

function openRepuestoInvoiceCamera() {
  openCameraScanner({
    kind: "invoice",
    docType: "Factura RG 90",
    autoOcr: true,
    onComplete: ({ fileRecord, ocrResult }) => {
      pendingRepuestoScan = fileRecord;
      renderRepuestoScanPreview();
      if (ocrResult?.ok) {
        pendingRepuestoAiAnalyzed = true;
        applyInvoiceOcrToForm(ocrResult.extracted);
        setRepuestoOcrBanner("ok", t("cam_ocr_done"));
      } else if (ocrResult?.reason === "not_configured") {
        setRepuestoOcrBanner("warn", t("cam_ocr_unavailable"));
      } else {
        setRepuestoOcrBanner("neutral", t("cam_ocr_failed"));
      }
    }
  });
}

function openFiscalInvoiceScanner() {
  openRepuestoModal("");
  openRepuestoInvoiceCamera();
}

function attachScanToExistingRepuesto(repId) {
  const rep = erpState.repuestos.find((r) => r.id === repId);
  if (!rep) return;
  openCameraScanner({
    kind: "invoice",
    docType: "Factura RG 90",
    autoOcr: true,
    targetRepuestoId: repId,
    onComplete: ({ fileRecord, ocrResult }) => {
      rep.invoiceScan = fileRecord;
      if (ocrResult?.ok && ocrResult.extracted) {
        rep.aiAnalyzed = true;
        const ext = ocrResult.extracted;
        if (!rep.supplierName && ext.supplierName) rep.supplierName = ext.supplierName;
        if (!rep.supplierRuc && ext.supplierRuc) rep.supplierRuc = ext.supplierRuc;
        if (!rep.invoiceNumber && ext.invoiceNumber) rep.invoiceNumber = ext.invoiceNumber;
        if (!rep.timbrado && ext.timbrado) rep.timbrado = ext.timbrado;
      }
      saveState();
    }
  });
}

function renderOnboardingDocsList() {
  const box = document.getElementById("onboarding-docs-list");
  if (!box) return;
  if (pendingOnboardingDocs.length === 0) {
    box.innerHTML = `<p class="text-[11px] text-gray-400 italic">${escapeHtml(t("onb_docs_empty"))}</p>`;
    return;
  }
  box.innerHTML = pendingOnboardingDocs
    .map((doc, idx) => {
      const thumb = doc.thumbUrl || doc.dataUrl || "";
      return `
        <div class="flex items-center justify-between gap-2 rounded-xl bg-white border border-gray-200 px-2.5 py-1.5 text-xs">
          <div class="flex items-center gap-2 min-w-0">
            <div class="w-8 h-8 rounded-lg bg-gray-100 overflow-hidden shrink-0 flex items-center justify-center">
              ${thumb ? `<img src="${thumb}" alt="Doc" class="w-full h-full object-cover" />` : `<span>📄</span>`}
            </div>
            <span class="font-bold text-gray-800 truncate">${escapeHtml(doc.docType)}${doc.cloudFileId ? " ☁️" : ""}</span>
          </div>
          <button type="button" onclick="removeOnboardingDoc(${idx})" class="text-gray-400 hover:text-red-600 text-xs font-bold cursor-pointer px-1">✕</button>
        </div>
      `;
    })
    .join("");
}

function removeOnboardingDoc(idx) {
  const target = pendingOnboardingDocs[idx];
  if (target?.cloudFileId) deleteFileFromCloud(target.cloudFileId);
  pendingOnboardingDocs.splice(idx, 1);
  renderOnboardingDocsList();
}

function openOnboardingDocCamera(docType, autoOcr, multiPage = false) {
  openCameraScanner({
    kind: "client_doc",
    docType,
    autoOcr: Boolean(autoOcr),
    multiPage: Boolean(multiPage),
    onComplete: ({ fileRecord, fileRecords, ocrResult }) => {
      const list = Array.isArray(fileRecords) && fileRecords.length ? fileRecords : fileRecord ? [fileRecord] : [];
      pendingOnboardingDocs.push(...list);
      renderOnboardingDocsList();
      if (autoOcr && ocrResult?.ok && ocrResult.extracted) {
        const ext = ocrResult.extracted;
        if (ext.fullName) document.getElementById("rental-client-name").value = ext.fullName;
        if (ext.ciNumber) document.getElementById("rental-client-ci").value = ext.ciNumber;
        if (ext.address) document.getElementById("rental-client-address").value = ext.address;
      }
    }
  });
}

function openContractDocCamera() {
  if (!activeDocsRentalId) return;
  const rental = erpState.rentals.find((r) => r.id === activeDocsRentalId);
  if (!rental) return;
  const docType = document.getElementById("upload-doc-type")?.value || "Documento";
  const isIdCard = docType === "Cédula de Identidad";
  const isMulti = docType === "Contrato Firmado" || docType === "Foto Moto Entrega";

  openCameraScanner({
    kind: "client_doc",
    docType,
    autoOcr: isIdCard,
    multiPage: isMulti,
    onComplete: ({ fileRecord, fileRecords }) => {
      if (!rental.documents) rental.documents = [];
      const list = Array.isArray(fileRecords) && fileRecords.length ? fileRecords : fileRecord ? [fileRecord] : [];
      rental.documents.push(...list);
      saveState();
      renderDocsFilesList(rental);
    }
  });
}

// ==========================================================================
// 14. INITIALIZATION & LIVE CROSS-DEVICE AUTO-SYNC
// ==========================================================================
document.addEventListener("DOMContentLoaded", () => {
  checkAuthOnLoad();
  const dnitMonthInp = document.getElementById("dnit-month-picker");
  if (dnitMonthInp) dnitMonthInp.value = getCurrentYm();

  setAdminLang(currentAdminLang, false);
  syncFromCloud(false);

  // Auto-refresh from server when switching back to phone/PC tab
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible" && isAuthenticated()) {
      syncFromCloud(false);
    }
  });
  window.addEventListener("focus", () => {
    if (isAuthenticated()) syncFromCloud(false);
  });

  // Gentle 20s background cloud refresh so both partners stay live-synced
  setInterval(() => {
    if (document.visibilityState === "visible" && isAuthenticated() && cloudSyncState === "ok") {
      syncFromCloud(false);
    }
  }, 20000);
});
