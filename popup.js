const RULES_KEY = "focusBomberRules";
const USAGE_KEY = "focusBomberUsage";
const BLOCKED_KEY = "focusBomberBlocked";
let editingRuleId = null;

const $ = (selector) => document.querySelector(selector);
const today = () => {
  const date = new Date();
  return [date.getFullYear(), String(date.getMonth() + 1).padStart(2, "0"), String(date.getDate()).padStart(2, "0")].join("-");
};
const usageKey = (ruleId) => `${today()}:${ruleId}`;

function permissionOrigins(pattern) {
  const isLocalAddress = pattern === "localhost"
    || /^\d+(?:\.\d+){3}$/.test(pattern)
    || /^\[[0-9a-f:]+\]$/i.test(pattern);
  const wildcard = isLocalAddress ? pattern : `*.${pattern}`;
  return [`http://${wildcard}/*`, `https://${wildcard}/*`];
}

async function hasSitePermission(pattern) {
  return chrome.permissions.contains({ origins: permissionOrigins(pattern) });
}

async function requestSitePermission(pattern) {
  return chrome.permissions.request({ origins: permissionOrigins(pattern) });
}

async function removeSitePermission(pattern) {
  return chrome.permissions.remove({ origins: permissionOrigins(pattern) });
}

function showPermissionStatus(message = "") {
  const status = $("#permission-status");
  status.textContent = message;
  status.classList.toggle("visible", Boolean(message));
}

async function syncAuthorizedSites() {
  await chrome.runtime.sendMessage({ type: "focus-bomber-sync-sites" });
}

function normalizeSite(value) {
  const trimmed = value.trim().toLowerCase();
  if (!trimmed) return "";
  try {
    return new URL(trimmed.includes("://") ? trimmed : `https://${trimmed}`).hostname.replace(/^www\./, "");
  } catch {
    return trimmed.replace(/^https?:\/\//, "").split("/")[0].replace(/^www\./, "");
  }
}

function formatTime(seconds) {
  const minutes = Math.floor(seconds / 60);
  const rest = seconds % 60;
  return `${minutes}분 ${String(rest).padStart(2, "0")}초`;
}

function formatLimit(rule, used) {
  if (rule.limitSeconds === 0) return "항상 차단 · 클릭하여 변경";
  return `${formatTime(used)} / ${formatTime(rule.limitSeconds)} · 클릭하여 변경`;
}

async function loadState() {
  return chrome.storage.local.get({ [RULES_KEY]: [], [USAGE_KEY]: {}, [BLOCKED_KEY]: {} });
}

async function ensureCurrentTabIsRunning() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab?.id || !tab.url?.startsWith("http")) return;
  try {
    const [{ result: alreadyRunning }] = await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      func: () => Boolean(window.__focusBomberLoaded)
    });
    if (alreadyRunning) return;
    await chrome.scripting.insertCSS({ target: { tabId: tab.id }, files: ["content.css"] });
    await chrome.scripting.executeScript({ target: { tabId: tab.id }, files: ["content.js"] });
  } catch {
    // Restricted browser pages cannot receive content scripts.
  }
}

async function render() {
  const state = await loadState();
  const root = $("#rules");
  root.replaceChildren();
  if (!state[RULES_KEY].length) {
    const empty = document.createElement("div");
    empty.className = "empty";
    empty.textContent = "아직 설정한 사이트가 없습니다.";
    root.append(empty);
    return;
  }

  for (const rule of state[RULES_KEY]) {
    const item = $("#rule-template").content.firstElementChild.cloneNode(true);
    const used = state[USAGE_KEY][usageKey(rule.id)] || 0;
    item.querySelector(".hostname").textContent = rule.pattern;
    item.querySelector(".usage").textContent = formatLimit(rule, used);
    item.querySelector(".rule-main").addEventListener("click", () => {
      editingRuleId = rule.id;
      $("#site").value = rule.pattern;
      $("#minutes").value = rule.limitSeconds / 60;
      $("#rule-form .primary").textContent = "제한시간 변경";
      $("#minutes").focus();
      $("#minutes").select();
    });
    const enabled = item.querySelector(".enabled");
    enabled.checked = rule.enabled;
    enabled.addEventListener("change", async () => {
      if (enabled.checked && !(await requestSitePermission(rule.pattern))) {
        enabled.checked = false;
        showPermissionStatus(`${rule.pattern} 접근 권한이 허용되지 않았습니다.`);
        return;
      }
      rule.enabled = enabled.checked;
      await chrome.storage.local.set({ [RULES_KEY]: state[RULES_KEY] });
      if (!enabled.checked) await removeSitePermission(rule.pattern);
      await syncAuthorizedSites();
      if (enabled.checked) await ensureCurrentTabIsRunning();
    });
    const testButton = item.querySelector(".test");
    const permitted = await hasSitePermission(rule.pattern);
    if (!permitted) {
      testButton.textContent = "접근 허용";
      testButton.title = `${rule.pattern}에서 타이머를 실행하도록 허용`;
      testButton.classList.add("permission");
    }
    testButton.addEventListener("click", async () => {
      if (!permitted) {
        if (!(await requestSitePermission(rule.pattern))) {
          showPermissionStatus(`${rule.pattern} 접근 권한이 허용되지 않았습니다.`);
          return;
        }
        rule.enabled = true;
        await chrome.storage.local.set({ [RULES_KEY]: state[RULES_KEY] });
        await syncAuthorizedSites();
        await ensureCurrentTabIsRunning();
        render();
        return;
      }
      const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
      if (tab?.id) chrome.tabs.sendMessage(tab.id, { type: "focus-bomber-test", rule }).catch(() => {});
      window.close();
    });
    item.querySelector(".delete").addEventListener("click", async () => {
      await chrome.storage.local.set({ [RULES_KEY]: state[RULES_KEY].filter((candidate) => candidate.id !== rule.id) });
      await removeSitePermission(rule.pattern);
      await syncAuthorizedSites();
      render();
    });
    root.append(item);
  }
}

$("#rule-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  const pattern = normalizeSite($("#site").value);
  const minutes = Number($("#minutes").value);
  if (!pattern || !Number.isFinite(minutes) || minutes < 0 || minutes > 1440) return;

  showPermissionStatus();
  const state = await loadState();
  const existing = state[RULES_KEY].find((rule) => rule.pattern === pattern);
  if (existing && existing.id === editingRuleId) {
    existing.limitSeconds = Math.round(minutes * 60);
    delete state[BLOCKED_KEY][usageKey(existing.id)];
    await chrome.storage.local.set({ [RULES_KEY]: state[RULES_KEY], [BLOCKED_KEY]: state[BLOCKED_KEY] });
    await syncAuthorizedSites();
    if (existing.enabled) await ensureCurrentTabIsRunning();
    editingRuleId = null;
    $("#rule-form .primary").textContent = "폭격 제한 설정";
    render();
    return;
  }
  if (existing) {
    existing.limitSeconds = Math.round(minutes * 60);
    existing.enabled = false;
    existing.pendingPermission = true;
    delete state[BLOCKED_KEY][usageKey(existing.id)];
  } else {
    state[RULES_KEY].push({
      id: crypto.randomUUID(),
      pattern,
      limitSeconds: Math.round(minutes * 60),
      enabled: false,
      pendingPermission: true
    });
  }
  await chrome.storage.local.set({ [RULES_KEY]: state[RULES_KEY], [BLOCKED_KEY]: state[BLOCKED_KEY] });

  // Chrome may close the extension popup while showing the optional permission
  // prompt. Persist the requested rule first; the background service worker
  // activates it from chrome.permissions.onAdded even if this page is destroyed.
  if (!(await requestSitePermission(pattern))) {
    const latest = await loadState();
    const pending = latest[RULES_KEY].find((rule) => rule.pattern === pattern && rule.pendingPermission);
    if (pending) {
      pending.pendingPermission = false;
      pending.enabled = false;
      await chrome.storage.local.set({ [RULES_KEY]: latest[RULES_KEY] });
    }
    showPermissionStatus(`${pattern}에서 타이머와 폭격 효과를 실행하려면 사이트 접근 권한이 필요합니다.`);
    render();
    return;
  }

  const latest = await loadState();
  const saved = latest[RULES_KEY].find((rule) => rule.pattern === pattern);
  if (saved) {
    saved.enabled = true;
    delete saved.pendingPermission;
    await chrome.storage.local.set({ [RULES_KEY]: latest[RULES_KEY] });
  }
  await syncAuthorizedSites();
  await ensureCurrentTabIsRunning();
  $("#site").value = pattern;
  editingRuleId = null;
  $("#rule-form .primary").textContent = "폭격 제한 설정";
  render();
});

$("#reset-all").addEventListener("click", async () => {
  const state = await loadState();
  const prefix = `${today()}:`;
  const retained = Object.fromEntries(Object.entries(state[USAGE_KEY]).filter(([key]) => !key.startsWith(prefix)));
  const retainedBlocked = Object.fromEntries(Object.entries(state[BLOCKED_KEY]).filter(([key]) => !key.startsWith(prefix)));
  await chrome.storage.local.set({ [USAGE_KEY]: retained, [BLOCKED_KEY]: retainedBlocked });
  render();
});

chrome.tabs.query({ active: true, currentWindow: true }).then(([tab]) => {
  if (!tab?.url?.startsWith("http")) return;
  $("#site").value = normalizeSite(tab.url);
});

render();
