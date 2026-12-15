const RULES_KEY = "focusBomberRules";
const USAGE_KEY = "focusBomberUsage";
const VISITS_KEY = "focusBomberVisits";
const BLOCKED_KEY = "focusBomberBlocked";
let editingRuleId = null;
let localization = null;

const $ = (selector) => document.querySelector(selector);
let msg = (key, substitutions) => chrome.i18n.getMessage(key, substitutions) || key;

function localizeDocument() {
  document.documentElement.lang = localization?.language || "ko";
  document.querySelectorAll("[data-i18n]").forEach((element) => {
    element.textContent = msg(element.dataset.i18n);
  });
  document.querySelectorAll("[data-i18n-title]").forEach((element) => {
    element.title = msg(element.dataset.i18nTitle);
  });
  document.querySelectorAll("[data-i18n-aria-label]").forEach((element) => {
    element.setAttribute("aria-label", msg(element.dataset.i18nAriaLabel));
  });
}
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
  return msg("durationMinutesSeconds", [String(minutes), String(rest).padStart(2, "0")]);
}

function normalizedType(rule) {
  if (rule.limitType) return rule.limitType;
  return rule.limitSeconds === 0 ? "blocked" : "time";
}

function formatLimit(rule, usedSeconds, usedVisits) {
  const type = normalizedType(rule);
  if (type === "blocked") return msg("blockedEdit");
  if (type === "visits") return msg("visitsUsageEdit", [String(usedVisits), String(rule.limitVisits)]);
  return msg("timeUsageEdit", [formatTime(usedSeconds), formatTime(rule.limitSeconds)]);
}

function updateLimitFields() {
  const type = $("#limit-type").value;
  const valueLabel = $("#limit-value-label");
  const input = $("#limit-value");
  const settings = {
    time: { label: msg("dailyTimeLimit"), unit: msg("minutesUnit"), help: msg("timeLimitHelp"), min: 1, max: 1440, fallback: 30 },
    visits: { label: msg("dailyVisitLimit"), unit: msg("visitsUnit"), help: msg("visitLimitHelp"), min: 1, max: 999, fallback: 3 }
  };
  const setting = settings[type];
  valueLabel.classList.toggle("disabled", !setting);
  input.disabled = !setting;
  input.required = Boolean(setting);
  if (!setting) {
    $("#limit-label").textContent = msg("dailyLimit");
    $("#limit-unit").textContent = "";
    $("#limit-help").textContent = msg("alwaysBlockedHelp");
    return;
  }
  $("#limit-label").textContent = setting.label;
  $("#limit-unit").textContent = setting.unit;
  $("#limit-help").textContent = setting.help;
  input.min = setting.min;
  input.max = setting.max;
  const current = Number(input.value);
  if (!Number.isFinite(current) || current < setting.min || current > setting.max) input.value = setting.fallback;
}

async function loadState() {
  return chrome.storage.local.get({ [RULES_KEY]: [], [USAGE_KEY]: {}, [VISITS_KEY]: {}, [BLOCKED_KEY]: {} });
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
    await chrome.scripting.executeScript({ target: { tabId: tab.id }, files: ["localization.js", "content.js"] });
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
    empty.textContent = msg("emptySites");
    root.append(empty);
    return;
  }

  for (const rule of state[RULES_KEY]) {
    const item = $("#rule-template").content.firstElementChild.cloneNode(true);
    const usedSeconds = state[USAGE_KEY][usageKey(rule.id)] || 0;
    const usedVisits = state[VISITS_KEY][usageKey(rule.id)] || 0;
    item.querySelector(".hostname").textContent = rule.pattern;
    item.querySelector(".usage").textContent = formatLimit(rule, usedSeconds, usedVisits);
    item.querySelector(".rule-main").addEventListener("click", () => {
      editingRuleId = rule.id;
      $("#site").value = rule.pattern;
      const type = normalizedType(rule);
      $("#limit-type").value = type;
      $("#limit-value").value = type === "visits" ? rule.limitVisits : type === "time" ? rule.limitSeconds / 60 : "";
      updateLimitFields();
      $("#rule-form .primary").textContent = msg("changeLimit");
      if (type !== "blocked") {
        $("#limit-value").focus();
        $("#limit-value").select();
      }
    });
    const enabled = item.querySelector(".enabled");
    enabled.checked = rule.enabled;
    enabled.addEventListener("change", async () => {
      if (enabled.checked && !(await requestSitePermission(rule.pattern))) {
        enabled.checked = false;
        showPermissionStatus(msg("permissionDenied", rule.pattern));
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
      testButton.textContent = msg("allowAccess");
      testButton.title = msg("allowAccessTitle", rule.pattern);
      testButton.classList.add("permission");
    }
    testButton.addEventListener("click", async () => {
      if (!permitted) {
        if (!(await requestSitePermission(rule.pattern))) {
          showPermissionStatus(msg("permissionDenied", rule.pattern));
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
  const limitType = $("#limit-type").value;
  const limitValue = Number($("#limit-value").value);
  const validValue = limitType === "blocked" || (Number.isInteger(limitValue) && limitValue >= 1 && limitValue <= (limitType === "time" ? 1440 : 999));
  if (!pattern || !["time", "visits", "blocked"].includes(limitType) || !validValue) return;

  const applyLimit = (rule) => {
    rule.limitType = limitType;
    if (limitType === "time") {
      rule.limitSeconds = limitValue * 60;
      delete rule.limitVisits;
    } else if (limitType === "visits") {
      rule.limitVisits = limitValue;
      delete rule.limitSeconds;
    } else {
      delete rule.limitSeconds;
      delete rule.limitVisits;
    }
  };

  showPermissionStatus();
  const state = await loadState();
  const existing = state[RULES_KEY].find((rule) => rule.pattern === pattern);
  if (existing && existing.id === editingRuleId) {
    applyLimit(existing);
    delete state[BLOCKED_KEY][usageKey(existing.id)];
    await chrome.storage.local.set({ [RULES_KEY]: state[RULES_KEY], [BLOCKED_KEY]: state[BLOCKED_KEY] });
    await syncAuthorizedSites();
    if (existing.enabled) await ensureCurrentTabIsRunning();
    editingRuleId = null;
    $("#rule-form .primary").textContent = msg("saveRule");
    render();
    return;
  }
  if (existing) {
    applyLimit(existing);
    existing.enabled = false;
    existing.pendingPermission = true;
    delete state[BLOCKED_KEY][usageKey(existing.id)];
  } else {
    const rule = {
      id: crypto.randomUUID(),
      pattern,
      enabled: false,
      pendingPermission: true
    };
    applyLimit(rule);
    state[RULES_KEY].push(rule);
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
    showPermissionStatus(msg("permissionRequired", pattern));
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
  $("#rule-form .primary").textContent = msg("saveRule");
  render();
});

$("#reset-all").addEventListener("click", async () => {
  const state = await loadState();
  const prefix = `${today()}:`;
  const retained = Object.fromEntries(Object.entries(state[USAGE_KEY]).filter(([key]) => !key.startsWith(prefix)));
  const retainedVisits = Object.fromEntries(Object.entries(state[VISITS_KEY]).filter(([key]) => !key.startsWith(prefix)));
  const retainedBlocked = Object.fromEntries(Object.entries(state[BLOCKED_KEY]).filter(([key]) => !key.startsWith(prefix)));
  await chrome.storage.local.set({ [USAGE_KEY]: retained, [VISITS_KEY]: retainedVisits, [BLOCKED_KEY]: retainedBlocked });
  render();
});

chrome.tabs.query({ active: true, currentWindow: true }).then(([tab]) => {
  if (!tab?.url?.startsWith("http")) return;
  $("#site").value = normalizeSite(tab.url);
});

$("#limit-type").addEventListener("change", () => {
  const type = $("#limit-type").value;
  $("#limit-value").value = type === "visits" ? 3 : type === "time" ? 30 : "";
  updateLimitFields();
});

$("#language").addEventListener("change", async () => {
  await chrome.storage.local.set({ [FocusBomberLocalization.LANGUAGE_KEY]: $("#language").value });
  localization = await FocusBomberLocalization.create();
  msg = localization.msg;
  localizeDocument();
  updateLimitFields();
  $("#rule-form .primary").textContent = msg(editingRuleId ? "changeLimit" : "saveRule");
  await render();
});

async function initializePopup() {
  localization = await FocusBomberLocalizationReady;
  msg = localization.msg;
  $("#language").value = localization.preference;
  localizeDocument();
  updateLimitFields();
  await render();
}

initializePopup();
