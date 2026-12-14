import "@fontsource/geist-mono/400.css";
import "@fontsource/geist-mono/500.css";
import "@fontsource/geist-mono/600.css";
import "@fontsource/geist-mono/700.css";
import { FitAddon, init as initGhostty, Terminal } from "ghostty-web";
import { sha256 } from "@noble/hashes/sha2.js";
import {
  checkSupport,
  clearMovedDataDisk,
  createKernel,
  dataDiskInfo,
  opfsAvailable,
  resetDataDisk,
} from "unkernel/web";
import imageVersion from "../scripts/image-version?raw";

const DISTRO_URL = `/distros/debian-${imageVersion.trim()}.erofs`;
const DISK_LOCK_NAME = "overlord-unkernel-data-disk";
const FONT_SIZE_KEY = "overlord-font-size";
const DEVICE_ID_KEY = "overlord-device-id";
const LAST_USER_KEY = "overlord-last-user";
const MIN_FONT_SIZE = 12;
const MAX_FONT_SIZE = 28;
const DEFAULT_LOGIN_TITLE =
  '<span class="overlord-brand">Overlord</span> - Initial username: ' +
  '<span class="highlight">overlord0</span>, password: ' +
  '<span class="highlight">overlord0</span>';
const CONFETTI_COLORS = [
  "#ffd700", "#ffec8b", "#ff6b6b", "#4ecdc4", "#45b7d1",
  "#96ceb4", "#ffeaa7", "#dfe6e9", "#fd79a8", "#a29bfe",
];

// DOM elements
const els = {
  instructionsBtn: document.getElementById("instructions-btn"),
  titleText: document.getElementById("title-text"),
  progressContainer: document.getElementById("progress-container"),
  progressFill: document.getElementById("progress-fill"),
  progressText: document.getElementById("progress-text"),
  serverBadge: document.getElementById("server-badge"),
  fingerprintBtn: document.getElementById("fingerprint-btn"),
  fontDecreaseBtn: document.getElementById("font-decrease"),
  fontIncreaseBtn: document.getElementById("font-increase"),
  statusDot: document.getElementById("status-dot"),
  statusText: document.getElementById("status-text"),
  switchUserBtn: document.getElementById("switch-user-btn"),
  btnRestart: document.getElementById("btn-restart"),
  btnResetDisk: document.getElementById("btn-reset-disk"),
  banner: document.getElementById("banner"),
  terminalContainer: document.getElementById("terminal-container"),
  instructionsPane: document.getElementById("instructions-pane"),
  instructionsContent: document.getElementById("instructions-content"),
  resizeHandle: document.getElementById("resize-handle"),
  terminalWrapper: document.getElementById("terminal-wrapper"),
  terminalHost: document.getElementById("terminal-host"),
  loginOverlay: document.getElementById("login-overlay"),
  loginForm: document.getElementById("login-form"),
  loginCloseBtn: document.getElementById("login-close-btn"),
  loginSubtitle: document.getElementById("login-subtitle"),
  loginError: document.getElementById("login-error"),
  loginSubmit: document.getElementById("login-submit"),
  loginCancelHint: document.getElementById("login-cancel-hint"),
  usernameInput: document.getElementById("username"),
  passwordInput: document.getElementById("password"),
  fingerprintDialog: document.getElementById("fingerprint-dialog"),
  fingerprintValue: document.getElementById("fingerprint-value"),
  fingerprintCloseBtn: document.getElementById("fingerprint-close-btn"),
  fingerprintCopyBtn: document.getElementById("fingerprint-copy-btn"),
  confirmDialog: document.getElementById("confirm-dialog"),
  confirmTitle: document.getElementById("confirm-title"),
  confirmBody: document.getElementById("confirm-body"),
  confirmCancel: document.getElementById("confirm-cancel"),
  confirmOk: document.getElementById("confirm-ok"),
};

// State
let vm = null;
let vmReady = false;
let bootSeq = 0;
let shell = null;
let currentUser = null;
let canDismissLogin = false;
let diskLock = null;
let term = null;
let fitAddon = null;
let termInputDisposable = null;
let termResizeDisposable = null;
let termTitleDisposable = null;
let bootOutputUnsub = null;
let instructionsData = null;
let maxOverlordLevel = 15;
let instructionsPaneVisible = false;
let cachedFingerprint = null;
let fingerprintPrevFocus = null;

const ghosttyReady = initGhostty();

let currentFontSize = (() => {
  const saved = Number(localStorage.getItem(FONT_SIZE_KEY));
  if (Number.isFinite(saved) && saved >= MIN_FONT_SIZE && saved <= MAX_FONT_SIZE) {
    return saved;
  }
  return 16;
})();

function setStatus(state, text) {
  els.statusDot.className = `status-dot ${state}`;
  els.statusText.textContent = text;
}

function showBanner(msg, { isError = false } = {}) {
  els.banner.textContent = msg;
  els.banner.classList.toggle("error", isError);
  els.banner.classList.remove("hidden");
}

function hideBanner() {
  els.banner.classList.add("hidden");
  els.banner.classList.remove("error");
}

function isSnapshotMode() {
  return Boolean(diskLock && !diskLock.persistent);
}

function acquireDiskLock() {
  if (typeof navigator === "undefined" || !navigator.locks) {
    return Promise.resolve({ persistent: true, release: () => {} });
  }
  return new Promise((resolve) => {
    navigator.locks.request(DISK_LOCK_NAME, { ifAvailable: true }, (lock) => {
      if (!lock) {
        resolve({ persistent: false, release: () => {} });
        return;
      }
      let releaseFn = null;
      const held = new Promise((done) => {
        releaseFn = done;
      });
      resolve({
        persistent: true,
        release: () => {
          if (releaseFn) {
            const fn = releaseFn;
            releaseFn = null;
            fn();
          }
        },
      });
      return held;
    });
  });
}

function migrateIdbToOpfs(onProgress) {
  return new Promise((resolve, reject) => {
    const worker = new Worker(
      new URL("./opfs-migrate-worker.js", import.meta.url),
      { type: "module" }
    );
    const cleanup = () => worker.terminate();
    worker.addEventListener("message", (event) => {
      const msg = event.data;
      if (msg?.type === "progress") {
        onProgress?.(msg);
      } else if (msg?.type === "done") {
        cleanup();
        resolve(msg.result);
      } else if (msg?.type === "error") {
        cleanup();
        const err = new Error(msg.message || "OPFS migration failed");
        err.name = msg.name || "Error";
        reject(err);
      }
    });
    worker.addEventListener("error", (event) => {
      cleanup();
      reject(event.error || new Error(event.message || "OPFS migration worker failed"));
    });
    worker.postMessage({ start: true });
  });
}

async function resolveDiskBackend() {
  if (!(await opfsAvailable())) return "idb";
  try {
    const [opfsInfo, idbInfo] = await Promise.all([
      dataDiskInfo({ backend: "opfs" }),
      dataDiskInfo({ backend: "idb" }),
    ]);

    if (opfsInfo.complete) {
      if (idbInfo.fenced && (idbInfo.blocks ?? 0) > 0) {
        clearMovedDataDisk().catch((err) => console.warn("clearMovedDataDisk:", err));
      }
      return "opfs";
    }

    if (idbInfo.exists && idbInfo.complete && !idbInfo.fenced) {
      setStatus("connecting", "Migrating saved disk to OPFS…");
      await migrateIdbToOpfs(({ done, total }) => {
        if (total > 0) {
          const pct = Math.min(100, Math.round((done / total) * 100));
          setStatus("connecting", `Migrating disk (${pct}%)…`);
        }
      });
      clearMovedDataDisk().catch((err) => console.warn("clearMovedDataDisk:", err));
    }

    return "opfs";
  } catch (err) {
    console.warn("OPFS unavailable or migration failed, falling back to IndexedDB:", err);
    return "idb";
  }
}

function updateLoginSubmitState({ authenticating = false } = {}) {
  if (authenticating) {
    els.loginSubmit.disabled = true;
    els.loginSubmit.textContent = "Authenticating…";
  } else {
    els.loginSubmit.disabled = !vmReady;
    els.loginSubmit.textContent = "Connect";
  }
}

function setControlsEnabled(enabled) {
  els.btnRestart.disabled = !enabled;
  const snapshot = isSnapshotMode();
  els.btnResetDisk.disabled = !enabled || snapshot;
  els.btnResetDisk.title = snapshot
    ? "Another tab owns the persistent disk. Close the other tab and click Restart VM first."
    : "Wipe saved Linux disk and reboot fresh";
}

function updateFontButtons() {
  els.fontDecreaseBtn.disabled = currentFontSize <= MIN_FONT_SIZE;
  els.fontIncreaseBtn.disabled = currentFontSize >= MAX_FONT_SIZE;
  els.instructionsPane.style.fontSize = `${currentFontSize}px`;
}

function applyFontSize(size) {
  currentFontSize = Math.min(MAX_FONT_SIZE, Math.max(MIN_FONT_SIZE, size));
  localStorage.setItem(FONT_SIZE_KEY, String(currentFontSize));
  if (term) {
    term.options.fontSize = currentFontSize;
    syncTerminalSize();
  }
  updateFontButtons();
}

function syncTerminalSize() {
  if (!fitAddon || !term) return;
  try {
    fitAddon.fit();
    if (shell) shell.resize(term.cols, term.rows);
  } catch {
    // ignore fit errors while hidden
  }
}

function mountTerminal() {
  if (termInputDisposable) {
    termInputDisposable.dispose();
    termInputDisposable = null;
  }
  if (termResizeDisposable) {
    termResizeDisposable.dispose();
    termResizeDisposable = null;
  }
  if (termTitleDisposable) {
    termTitleDisposable.dispose();
    termTitleDisposable = null;
  }
  if (term) {
    try {
      term.write("\x1b[?1049l\x1b[2J\x1b[3J\x1b[H");
      term.dispose();
    } catch {
      // ignore dispose errors
    }
    term = null;
  }
  els.terminalHost.innerHTML = "";

  term = new Terminal({
    cursorBlink: true,
    fontSize: currentFontSize,
    fontFamily: '"Geist Mono", ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace',
    theme: {
      background: "#1e1e1e",
      foreground: "#d4d4d4",
    },
    scrollback: 10000,
  });
  fitAddon = new FitAddon();
  term.loadAddon(fitAddon);
  term.open(els.terminalHost);
  fitAddon.fit();
  term.write("\x1b[2J\x1b[3J\x1b[H");
  if (typeof fitAddon.observeResize === "function") {
    fitAddon.observeResize();
  }
  if (typeof term.onResize === "function") {
    termResizeDisposable = term.onResize(({ cols, rows }) => {
      if (shell) shell.resize(cols, rows);
    });
  }
  if (typeof term.onTitleChange === "function") {
    termTitleDisposable = term.onTitleChange((title) => {
      if (!shell) return;
      const match = title.match(/^(overlord(?:[0-9]|1[0-5]))@overlord$/);
      if (match && match[1] !== currentUser) {
        applyActiveUserUI(match[1]);
      }
    });
  }
  termInputDisposable = term.onData((data) => {
    if (shell) {
      shell.write(data).catch((err) => console.error("Terminal input failed:", err));
    }
  });
}

function stopBootOutput() {
  if (!bootOutputUnsub) return;
  const unsub = bootOutputUnsub;
  bootOutputUnsub = null;
  try {
    unsub();
  } catch {
    // ignore
  }
}

function attachBootOutput(kernel) {
  stopBootOutput();
  const decoder = new TextDecoder();
  bootOutputUnsub = kernel.onOutput((bytes) => {
    if (vm !== kernel || !term) return;
    const text = decoder.decode(bytes, { stream: true });
    if (!text) return;
    term.write(`\x1b[90m${text.replace(/\r?\n/g, "\r\n")}\x1b[0m`);
  });
}

async function syncKernel(kernel, timeoutMs = 2000) {
  if (!kernel || isSnapshotMode()) return;
  try {
    await Promise.race([
      kernel.sync(),
      new Promise((resolve) => setTimeout(resolve, timeoutMs)),
    ]);
  } catch {
    // ignore sync errors
  }
}

async function stopKernel(kernel, { sync = true } = {}) {
  if (!kernel) return;
  if (sync) await syncKernel(kernel);
  try {
    await kernel.stop();
  } catch {
    // ignore stop errors
  }
}

function getOrCreateDeviceId() {
  try {
    let id = localStorage.getItem(DEVICE_ID_KEY);
    if (!id) {
      if (typeof crypto?.randomUUID === "function") {
        id = crypto.randomUUID();
      } else {
        const bytes = new Uint8Array(16);
        crypto.getRandomValues(bytes);
        id = Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
      }
      localStorage.setItem(DEVICE_ID_KEY, id);
    }
    return id;
  } catch {
    return "";
  }
}

function getWebglRenderer() {
  try {
    const canvas = document.createElement("canvas");
    const gl = canvas.getContext("webgl") || canvas.getContext("experimental-webgl");
    if (!gl) return "";
    const dbg = gl.getExtension("WEBGL_debug_renderer_info");
    if (!dbg) return "";
    return `${gl.getParameter(dbg.UNMASKED_VENDOR_WEBGL) || ""}|${gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) || ""}`;
  } catch {
    return "";
  }
}

function computeFingerprint() {
  if (cachedFingerprint) return cachedFingerprint;
  const parts = [
    getOrCreateDeviceId(),
    navigator.userAgent || "",
    navigator.language || "",
    String(navigator.hardwareConcurrency || ""),
    String(navigator.deviceMemory || ""),
    `${screen.width}x${screen.height}x${screen.colorDepth}`,
    Intl.DateTimeFormat().resolvedOptions().timeZone || "",
    navigator.platform || "",
    getWebglRenderer(),
  ];
  const digest = sha256(new TextEncoder().encode(parts.join("|")));
  cachedFingerprint = Array.from(digest)
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
  return cachedFingerprint;
}

function launchConfetti() {
  const confettiCount = 200;
  for (let wave = 0; wave < 3; wave++) {
    setTimeout(() => {
      const centerX = 50 + (Math.random() * 30 - 15);
      const centerY = 30 + (Math.random() * 20 - 10);
      for (let i = 0; i < confettiCount / 3; i++) {
        const confetti = document.createElement("div");
        const size = Math.random() * 12 + 6;
        confetti.style.cssText = `
          position: fixed;
          width: ${size}px;
          height: ${size}px;
          background: ${CONFETTI_COLORS[Math.floor(Math.random() * CONFETTI_COLORS.length)]};
          left: ${centerX}vw;
          top: ${centerY}vh;
          opacity: 1;
          pointer-events: none;
          z-index: 9999;
          border-radius: ${Math.random() > 0.5 ? "50%" : "0"};
        `;
        document.body.appendChild(confetti);

        const angle = Math.random() * Math.PI * 2;
        const velocity = Math.random() * 60 + 40;
        const endX = Math.cos(angle) * velocity;
        const endY = Math.sin(angle) * velocity + 80;
        const duration = Math.random() * 2000 + 3000;
        const rotation = Math.random() * 1080 - 540;

        confetti.animate(
          [
            { transform: "translate(0, 0) rotate(0deg) scale(1)", opacity: 1 },
            { transform: `translate(${endX}vw, ${endY}vh) rotate(${rotation}deg) scale(0.3)`, opacity: 0 },
          ],
          { duration, easing: "cubic-bezier(0.25, 0.46, 0.45, 0.94)" }
        ).onfinish = () => confetti.remove();
      }
    }, wave * 600);
  }
}

function escapeHtml(text) {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function formatInstructionText(text) {
  let html = escapeHtml(text.trim());
  html = html.replace(/https?:\/\/[^\s<]+/g, (raw) => {
    const match = raw.match(/^(.*?)([.,);!?]*)$/);
    const url = match ? match[1] : raw;
    const trailing = match ? match[2] : "";
    return `<a href="${url}" target="_blank" rel="noopener noreferrer" class="instruction-link">${url}</a>${trailing}`;
  });
  html = html.replace(
    /\b([a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,})\b/g,
    '<a href="mailto:$1" class="instruction-link">$1</a>'
  );
  return html.replace(/\n/g, "<br>");
}

function getSavedLastUser() {
  try {
    const saved = localStorage.getItem(LAST_USER_KEY) || "";
    return /^overlord([0-9]|1[0-5])$/.test(saved) ? saved : "";
  } catch {
    return "";
  }
}

function saveLastUser(username) {
  try {
    if (/^overlord([0-9]|1[0-5])$/.test(username)) {
      localStorage.setItem(LAST_USER_KEY, username);
    }
  } catch {
    // ignore storage errors
  }
}

function clearLastUser() {
  try {
    localStorage.removeItem(LAST_USER_KEY);
  } catch {
    // ignore storage errors
  }
}

function getOverlordLevel(username) {
  const match = username.match(/^overlord(\d+)$/);
  return match ? parseInt(match[1], 10) : null;
}

function updateProgressUI(username) {
  const level = getOverlordLevel(username);
  els.titleText.classList.remove("gold");
  els.progressFill.classList.remove("gold");
  els.progressText.classList.remove("gold");

  if (level === null) {
    els.titleText.innerHTML = DEFAULT_LOGIN_TITLE;
    els.progressContainer.classList.remove("visible");
    return;
  }

  const ratio = Math.min(1, level / maxOverlordLevel);
  const r = Math.round(39 + (255 - 39) * ratio);
  const g = Math.round(201 + (215 - 201) * ratio);
  const b = Math.round(63 + (0 - 63) * ratio);
  const color = `rgb(${r}, ${g}, ${b})`;
  const glow = level === maxOverlordLevel ? `text-shadow: 0 0 10px ${color};` : "";
  els.titleText.innerHTML = `<span style="color: ${color}; ${glow}">${escapeHtml(username)}</span>`;

  els.progressFill.style.width = `${(level / maxOverlordLevel) * 100}%`;
  els.progressText.textContent = `${level}/${maxOverlordLevel}`;
  els.progressContainer.classList.add("visible");

  if (level === maxOverlordLevel) {
    els.titleText.classList.add("gold");
    els.progressFill.classList.add("gold");
    els.progressText.classList.add("gold");
    launchConfetti();
  }
}

function renderInstructionsForUser(username) {
  if (!instructionsData) return;

  const lines = instructionsData.split("\n");
  let general = "";
  let specific = "";
  let section = "general";
  let found = false;

  for (const line of lines) {
    const match = line.match(/^===========(\w+)=+$/);
    if (match) {
      if (match[1] === username) {
        section = "user";
        found = true;
      } else if (found) {
        break;
      } else {
        section = "other";
      }
    } else if (section === "general") {
      general += line + "\n";
    } else if (section === "user") {
      specific += line + "\n";
    }
  }

  if (found) {
    const generalHtml = formatInstructionText(general);
    const userHtml = formatInstructionText(specific);
    els.instructionsContent.innerHTML =
      `Hi, <span class="username-highlight">${escapeHtml(username)}</span>. ${generalHtml}` +
      "<hr>" +
      userHtml;
    els.instructionsBtn.classList.remove("hidden");
  } else {
    els.instructionsBtn.classList.add("hidden");
    setInstructionsVisible(false);
  }
}

function setInstructionsVisible(visible) {
  instructionsPaneVisible = visible;
  els.instructionsPane.classList.toggle("hidden", !visible);
  els.instructionsBtn.classList.toggle("active", visible);
  els.terminalContainer.classList.toggle("instructions-visible", visible);
  els.terminalWrapper.classList.toggle("instructions-visible", visible);
  setTimeout(syncTerminalSize, 50);
}

function showLoginOverlay({ prefillUser = "", error = "", keepSession = false } = {}) {
  if (keepSession && shell && currentUser) {
    canDismissLogin = true;
    els.loginCloseBtn.classList.remove("hidden");
    els.loginCancelHint.innerHTML = `Press <code>ESC</code> to return to <code>${escapeHtml(currentUser)}</code>`;
    els.loginCancelHint.classList.remove("hidden");
  } else {
    canDismissLogin = false;
    currentUser = null;
    els.loginCloseBtn.classList.add("hidden");
    els.loginCancelHint.classList.add("hidden");
    els.switchUserBtn.classList.add("hidden");
    els.instructionsBtn.classList.add("hidden");
    setInstructionsVisible(false);
    els.titleText.innerHTML = DEFAULT_LOGIN_TITLE;
    els.progressContainer.classList.remove("visible");
  }

  if (error) {
    els.loginError.textContent = error;
    els.loginError.classList.remove("hidden");
  } else {
    els.loginError.classList.add("hidden");
  }

  els.usernameInput.value = prefillUser;
  els.passwordInput.value = "";
  els.loginOverlay.classList.remove("hidden");
  if (prefillUser) {
    els.passwordInput.focus();
  } else {
    els.usernameInput.focus();
  }
}

function dismissLoginOverlay() {
  if (!canDismissLogin || !shell || !currentUser || els.loginOverlay.classList.contains("hidden")) {
    return;
  }
  canDismissLogin = false;
  els.loginError.classList.add("hidden");
  els.passwordInput.value = "";
  els.loginCloseBtn.classList.add("hidden");
  els.loginCancelHint.classList.add("hidden");
  els.loginOverlay.classList.add("hidden");
  if (term) term.focus();
}

function applyActiveUserUI(username) {
  currentUser = username;
  saveLastUser(username);
  setStatus("connected", `${username}@overlord`);
  updateProgressUI(username);
  renderInstructionsForUser(username);
  if (canDismissLogin) {
    els.loginCancelHint.innerHTML = `Press <code>ESC</code> to return to <code>${escapeHtml(username)}</code>`;
  }
}

async function closeCurrentShell() {
  if (!shell) return;
  const oldShell = shell;
  shell = null;
  try {
    await oldShell.close();
  } catch {
    // ignore close errors
  }
}

async function startUserSession(username) {
  await closeCurrentShell();
  if (!vm || !term) throw new Error("Linux VM is not running");

  stopBootOutput();
  term.write("\x1b[?1049l\x1b[2J\x1b[3J\x1b[H");
  syncTerminalSize();

  const kernel = vm;
  const pty = await kernel.spawn("/bin/bash", ["--login", "-i"], {
    user: username,
    cols: term.cols,
    rows: term.rows,
  });

  if (vm !== kernel) {
    await pty.close();
    return;
  }

  shell = pty;
  canDismissLogin = false;

  els.loginCloseBtn.classList.add("hidden");
  els.loginCancelHint.classList.add("hidden");
  els.loginOverlay.classList.add("hidden");
  els.switchUserBtn.classList.remove("hidden");
  applyActiveUserUI(username);
  if (window.innerWidth > 720 && !instructionsPaneVisible) {
    setInstructionsVisible(true);
  }
  term.focus();

  const oscDecoder = new TextDecoder();
  let oscTail = "";
  const outputDone = pty.output.pipeTo(
    new WritableStream({
      write(bytes) {
        if (vm !== kernel || shell !== pty) return;
        if (term) term.write(bytes);
        const chunk = oscTail + oscDecoder.decode(bytes, { stream: true });
        let matchedUser = null;
        for (const m of chunk.matchAll(/\x1b\][02];(overlord(?:[0-9]|1[0-5]))@overlord(?:\x07|\x1b\\)/g)) {
          matchedUser = m[1];
        }
        oscTail = chunk.length > 64 ? chunk.slice(-64) : chunk;
        if (matchedUser && matchedUser !== currentUser) {
          applyActiveUserUI(matchedUser);
        }
      },
    })
  );
  outputDone.catch((err) => console.error("Terminal output failed:", err));

  pty.ended
    .then(() => {
      if (vm !== kernel || shell !== pty) return;
      const exitedUser = currentUser;
      shell = null;
      const lvl = exitedUser ? getOverlordLevel(exitedUser) : null;
      const nextUser = lvl !== null && lvl < maxOverlordLevel ? `overlord${lvl + 1}` : "";
      setStatus("connected", "VM Ready");
      showLoginOverlay({ prefillUser: nextUser });
    })
    .catch((err) => {
      if (vm === kernel && shell === pty) {
        shell = null;
        showBanner(`Session ended unexpectedly: ${err?.message ?? err}`, { isError: true });
        showLoginOverlay();
      }
    });
}

async function authenticateAndLogin(username, password) {
  if (!vmReady || !vm) return;
  const user = username.trim();
  els.loginError.classList.add("hidden");
  updateLoginSubmitState({ authenticating: true });

  try {

    const auth = await vm.exec("/usr/local/sbin/overlord-auth", [user], {
      user: "root",
      env: { OVERLORD_PASS: password },
    });

    if (auth.exitCode !== 0) {
      els.loginError.textContent = "Invalid username or password.";
      els.loginError.classList.remove("hidden");
      els.passwordInput.value = "";
      els.passwordInput.focus();
      return;
    }

    await startUserSession(user);
  } catch (err) {
    els.loginError.textContent = err?.message || "Authentication failed.";
    els.loginError.classList.remove("hidden");
  } finally {
    updateLoginSubmitState();
  }
}

async function boot() {
  const myBoot = ++bootSeq;
  vmReady = false;
  updateLoginSubmitState();
  hideBanner();
  setControlsEnabled(false);
  els.loginSubtitle.textContent = "Booting in-browser Linux VM…";
  els.loginSubtitle.classList.remove("ready");

  await closeCurrentShell();
  stopBootOutput();
  if (vm) {
    const oldVm = vm;
    vm = null;
    await stopKernel(oldVm, { sync: true });
  }
  if (myBoot !== bootSeq) return;

  const t0 = performance.now();
  const useWorker = typeof crossOriginIsolated !== "undefined" && crossOriginIsolated;
  setStatus("connecting", "Checking browser support…");

  const termReady = ghosttyReady.then(() => {
    if (myBoot !== bootSeq) return;
    mountTerminal();
    term.write("\x1b[90m[overlord] Loading unkernel.wasm + Debian trixie Overlord image…\x1b[0m\r\n");
  });

  const [support, acquiredLock] = await Promise.all([
    checkSupport(),
    useWorker && !diskLock?.persistent ? acquireDiskLock() : Promise.resolve(diskLock),
  ]);
  diskLock = acquiredLock;
  if (myBoot !== bootSeq) return;

  if (!support.ok) {
    await termReady.catch(() => {});
    if (myBoot !== bootSeq) return;
    setStatus("disconnected", "Unsupported browser");
    els.loginSubtitle.textContent = "Browser missing required WebAssembly JSPI support.";
    showBanner(
      "Your browser is missing required WebAssembly features (such as JSPI): " +
        support.problems.join(" "),
      { isError: true }
    );
    return;
  }

  setStatus("connecting", `Booting Linux (${useWorker ? "worker" : "main"})…`);

  try {
    const diskMode = !useWorker || diskLock?.persistent ? "persistent" : "snapshot";
    const diskBackend =
      useWorker && diskMode === "persistent" ? await resolveDiskBackend() : null;
    if (myBoot !== bootSeq) return;

    const disks = diskBackend
      ? [{ kind: "data", template: "bundled", mode: "persistent", backend: diskBackend }]
      : undefined;

    const [kernel] = await Promise.all([
      createKernel({
        distro: DISTRO_URL,
        worker: useWorker,
        disks,
        onProgress: (p) => {
          if (myBoot === bootSeq) setStatus("connecting", `Stage: ${p.stage}…`);
        },
      }),
      termReady,
    ]);

    if (myBoot !== bootSeq) {
      await stopKernel(kernel, { sync: false });
      return;
    }

    vm = kernel;
    attachBootOutput(vm);

    // Wait for kwbox tty daemon to be ready with a fast no-op exec
    const readyCheck = await vm.exec("/bin/true", [], { user: "root" });
    if (myBoot !== bootSeq) {
      if (vm === kernel) {
        vm = null;
        await stopKernel(kernel, { sync: false });
      }
      return;
    }
    if (readyCheck.exitCode !== 0) {
      throw new Error("VM init did not become ready");
    }

    const elapsed = Math.round(performance.now() - t0);
    const modeLabel = useWorker
      ? diskMode === "snapshot"
        ? "Snapshot"
        : diskBackend === "opfs"
          ? "OPFS"
          : "IDB"
      : "Main";

    vmReady = true;
    updateLoginSubmitState();
    setStatus("connected", `VM Ready (${elapsed} ms · ${modeLabel})`);
    els.loginSubtitle.textContent = `Linux VM ready (${elapsed} ms) — sign in to start`;
    els.loginSubtitle.classList.add("ready");
    setControlsEnabled(true);

    if (useWorker && diskMode === "snapshot") {
      showBanner(
        "Another browser tab already owns the saved Linux disk. This tab is running in temporary snapshot mode — changes here will not be saved. Close the other tab and click Restart VM to use your persistent disk."
      );
    }

    const runningVm = vm;
    runningVm.exited.then(({ code, kind }) => {
      if (vm !== runningVm || myBoot !== bootSeq) return;
      vm = null;
      vmReady = false;
      shell = null;
      updateLoginSubmitState();
      setStatus("disconnected", "VM stopped");
      showBanner(`Linux VM exited (${kind}, code ${code}). Click Restart VM to boot again.`, {
        isError: true,
      });
      els.btnRestart.disabled = false;
      els.btnResetDisk.disabled = isSnapshotMode();
    });
  } catch (err) {
    if (myBoot !== bootSeq) return;
    setStatus("disconnected", "Boot failed");
    els.loginSubtitle.textContent = "Failed to boot Linux VM.";
    showBanner(`Failed to boot Linux VM: ${err?.message ?? err}`, { isError: true });
    els.btnRestart.disabled = false;
    els.btnResetDisk.disabled = isSnapshotMode();
    throw err;
  }
}

function askConfirm({ title, body, confirmLabel = "Confirm" }) {
  return new Promise((resolve) => {
    const prevFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    els.confirmTitle.textContent = title;
    els.confirmBody.textContent = body;
    els.confirmOk.textContent = confirmLabel;
    els.confirmDialog.classList.remove("hidden");
    els.confirmCancel.focus();

    const cleanup = (result) => {
      els.confirmDialog.classList.add("hidden");
      els.confirmOk.removeEventListener("click", onOk);
      els.confirmCancel.removeEventListener("click", onCancel);
      els.confirmDialog.removeEventListener("click", onBackdrop);
      document.removeEventListener("keydown", onKey);
      prevFocus?.focus();
      resolve(result);
    };
    const onOk = () => cleanup(true);
    const onCancel = () => cleanup(false);
    const onBackdrop = (e) => {
      if (e.target === els.confirmDialog) cleanup(false);
    };
    const onKey = (e) => {
      if (e.key === "Escape") {
        e.preventDefault();
        cleanup(false);
      } else if (e.key === "Tab") {
        e.preventDefault();
        if (document.activeElement === els.confirmCancel) {
          els.confirmOk.focus();
        } else {
          els.confirmCancel.focus();
        }
      }
    };

    els.confirmOk.addEventListener("click", onOk);
    els.confirmCancel.addEventListener("click", onCancel);
    els.confirmDialog.addEventListener("click", onBackdrop);
    document.addEventListener("keydown", onKey);
  });
}

function openFingerprintDialog() {
  fingerprintPrevFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
  const fp = computeFingerprint().substring(0, 12);
  els.fingerprintValue.textContent = fp;
  els.fingerprintDialog.classList.remove("hidden");
  els.fingerprintCloseBtn.focus();
  navigator.clipboard?.writeText(fp).catch(() => {});
}

function closeFingerprintDialog() {
  if (els.fingerprintDialog.classList.contains("hidden")) return;
  els.fingerprintDialog.classList.add("hidden");
  const prev = fingerprintPrevFocus;
  fingerprintPrevFocus = null;
  prev?.focus();
}

function initResizeHandle() {
  let dragging = false;

  els.resizeHandle.addEventListener("pointerdown", (e) => {
    dragging = true;
    els.resizeHandle.classList.add("dragging");
    els.resizeHandle.setPointerCapture(e.pointerId);
    e.preventDefault();
  });

  els.resizeHandle.addEventListener("pointermove", (e) => {
    if (!dragging) return;
    const rect = els.terminalContainer.getBoundingClientRect();
    if (window.innerWidth <= 720) {
      const pct = Math.min(60, Math.max(20, ((rect.bottom - e.clientY) / rect.height) * 100));
      els.instructionsPane.style.height = `${pct}vh`;
    } else {
      const pct = Math.min(45, Math.max(20, ((e.clientX - rect.left) / rect.width) * 100));
      els.instructionsPane.style.width = `${pct}vw`;
    }
    syncTerminalSize();
  });

  const endDrag = (e) => {
    if (!dragging) return;
    dragging = false;
    els.resizeHandle.classList.remove("dragging");
    if (els.resizeHandle.hasPointerCapture(e.pointerId)) {
      els.resizeHandle.releasePointerCapture(e.pointerId);
    }
    syncTerminalSize();
  };

  els.resizeHandle.addEventListener("pointerup", endDrag);
  els.resizeHandle.addEventListener("pointercancel", endDrag);
}

async function loadInstructions() {
  try {
    const res = await fetch("/instructions.txt");
    if (!res.ok) return;
    instructionsData = await res.text();
    for (const match of instructionsData.matchAll(/^===========overlord(\d+)=+$/gm)) {
      const lvl = parseInt(match[1], 10);
      if (lvl > maxOverlordLevel) maxOverlordLevel = lvl;
    }
  } catch (err) {
    console.error("Failed to load instructions:", err);
  }
}

async function loadServerName() {
  try {
    const res = await fetch("/server-name.txt", { cache: "no-store" });
    if (!res.ok) return;
    const name = (await res.text()).trim();
    if (name && !name.startsWith("<")) {
      els.serverBadge.textContent = name;
      els.serverBadge.classList.remove("hidden");
    }
  } catch {
    // optional
  }
}

// Event listeners
els.loginForm.addEventListener("submit", (e) => {
  e.preventDefault();
  authenticateAndLogin(els.usernameInput.value, els.passwordInput.value);
});

els.instructionsBtn.addEventListener("click", () => {
  setInstructionsVisible(!instructionsPaneVisible);
  if (term) term.focus();
});

els.switchUserBtn.addEventListener("click", () => {
  const lvl = currentUser ? getOverlordLevel(currentUser) : null;
  const nextUser = lvl !== null && lvl < maxOverlordLevel ? `overlord${lvl + 1}` : "";
  showLoginOverlay({ prefillUser: nextUser, keepSession: true });
});

els.loginCloseBtn.addEventListener("click", dismissLoginOverlay);

els.loginOverlay.addEventListener("click", (e) => {
  if (e.target === els.loginOverlay && canDismissLogin) {
    dismissLoginOverlay();
  }
});

els.fontDecreaseBtn.addEventListener("click", () => applyFontSize(currentFontSize - 2));
els.fontIncreaseBtn.addEventListener("click", () => applyFontSize(currentFontSize + 2));

els.fingerprintBtn.addEventListener("click", openFingerprintDialog);
els.fingerprintCloseBtn.addEventListener("click", closeFingerprintDialog);

els.fingerprintDialog.addEventListener("click", (e) => {
  if (e.target === els.fingerprintDialog) {
    closeFingerprintDialog();
  }
});

els.fingerprintCopyBtn.addEventListener("click", async () => {
  const fp = computeFingerprint().substring(0, 12);
  try {
    await navigator.clipboard.writeText(fp);
    els.fingerprintCopyBtn.style.filter =
      "brightness(0) saturate(100%) invert(58%) sepia(85%) saturate(1352%) hue-rotate(75deg)";
    setTimeout(() => {
      els.fingerprintCopyBtn.style.filter = "";
      closeFingerprintDialog();
    }, 1000);
  } catch {
    // ignore
  }
});

document.addEventListener("keydown", (e) => {
  if (
    !els.fingerprintDialog.classList.contains("hidden") &&
    (e.key === "Escape" || e.key === "q" || e.key === "Q")
  ) {
    e.preventDefault();
    closeFingerprintDialog();
    return;
  }
  if (
    e.key === "Escape" &&
    els.confirmDialog.classList.contains("hidden") &&
    !els.loginOverlay.classList.contains("hidden") &&
    canDismissLogin
  ) {
    e.preventDefault();
    dismissLoginOverlay();
  }
});

els.btnRestart.addEventListener("click", () => {
  showLoginOverlay();
  boot().catch(() => {});
});

els.btnResetDisk.addEventListener("click", async () => {
  if (isSnapshotMode()) {
    showBanner(
      "Cannot factory reset the shared disk while another tab owns it. Close the other tab and click Restart VM first."
    );
    return;
  }
  const ok = await askConfirm({
    title: "Factory Reset VM?",
    body:
      "This will completely wipe your browser's persistent Linux disk and reboot Overlord from scratch.\n\n" +
      "Warning: Any files you created (including in /tmp or Hall of Victory) and bash history will be permanently erased.",
    confirmLabel: "Factory Reset",
  });
  if (!ok) return;

  ++bootSeq;
  clearLastUser();
  vmReady = false;
  updateLoginSubmitState();
  showLoginOverlay();
  setControlsEnabled(false);
  await closeCurrentShell();
  stopBootOutput();
  if (vm) {
    const oldVm = vm;
    vm = null;
    await stopKernel(oldVm, { sync: false });
  }
  setStatus("connecting", "Factory resetting VM disk…");
  const results = await Promise.allSettled([
    resetDataDisk({ backend: "opfs" }),
    resetDataDisk({ backend: "idb" }),
  ]);
  for (const res of results) {
    if (res.status === "rejected" && res.reason?.name !== "OpfsUnavailableError") {
      console.warn("resetDataDisk:", res.reason);
    }
  }
  boot().catch(() => {});
});

document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "hidden" && vm && !isSnapshotMode()) {
    vm.sync().catch(() => {});
  }
});

window.addEventListener("resize", syncTerminalSize);

// Initialize
updateFontButtons();
initResizeHandle();
loadInstructions();
loadServerName();
const savedUser = getSavedLastUser();
if (savedUser) {
  els.usernameInput.value = savedUser;
  els.passwordInput.focus();
} else {
  els.usernameInput.focus();
}
boot().catch(() => {});
