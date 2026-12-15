const OFFSCREEN_DOCUMENT = "offscreen.html";
const RULES_KEY = "focusBomberRules";
const VISITS_KEY = "focusBomberVisits";
const CONTENT_SCRIPT_ID = "focus-bomber-authorized-sites";
const VISIT_SESSION_PREFIX = "focusBomberVisitSession";
let creatingOffscreen = null;
let syncingContentScripts = Promise.resolve();
let registeringVisit = Promise.resolve();

const visitUsageKey = (date, ruleId) => `${date}:${ruleId}`;
const visitSessionKey = (tabId, date, ruleId) => `${VISIT_SESSION_PREFIX}:${tabId}:${date}:${ruleId}`;

function permissionOrigins(pattern) {
  const isLocalAddress = pattern === "localhost"
    || /^\d+(?:\.\d+){3}$/.test(pattern)
    || /^\[[0-9a-f:]+\]$/i.test(pattern);
  const wildcard = isLocalAddress ? pattern : `*.${pattern}`;
  return [`http://${wildcard}/*`, `https://${wildcard}/*`];
}

async function syncAuthorizedContentScripts() {
  const { [RULES_KEY]: rules = [] } = await chrome.storage.local.get({ [RULES_KEY]: [] });
  const matches = [];
  for (const rule of rules) {
    if (!rule.enabled) continue;
    const origins = permissionOrigins(rule.pattern);
    if (await chrome.permissions.contains({ origins })) matches.push(...origins);
  }

  const registered = await chrome.scripting.getRegisteredContentScripts({ ids: [CONTENT_SCRIPT_ID] });
  if (registered.length) await chrome.scripting.unregisterContentScripts({ ids: [CONTENT_SCRIPT_ID] });
  if (!matches.length) return;
  await chrome.scripting.registerContentScripts([{
    id: CONTENT_SCRIPT_ID,
    matches: [...new Set(matches)],
    js: ["localization.js", "content.js"],
    css: ["content.css"],
    runAt: "document_idle",
    persistAcrossSessions: true
  }]);
}

function queueContentScriptSync() {
  syncingContentScripts = syncingContentScripts.then(syncAuthorizedContentScripts, syncAuthorizedContentScripts);
  return syncingContentScripts;
}

async function activatePendingRules() {
  const { [RULES_KEY]: rules = [] } = await chrome.storage.local.get({ [RULES_KEY]: [] });
  let changed = false;

  for (const rule of rules) {
    if (!rule.pendingPermission) continue;
    if (!(await chrome.permissions.contains({ origins: permissionOrigins(rule.pattern) }))) continue;
    rule.enabled = true;
    delete rule.pendingPermission;
    changed = true;
  }

  if (changed) await chrome.storage.local.set({ [RULES_KEY]: rules });
  await queueContentScriptSync();
}

async function ensureOffscreenDocument() {
  if (await chrome.offscreen.hasDocument()) return;
  if (!creatingOffscreen) {
    creatingOffscreen = chrome.offscreen.createDocument({
      url: OFFSCREEN_DOCUMENT,
      reasons: ["AUDIO_PLAYBACK"],
      justification: "Play aircraft and explosion effects during a Focus Bomber raid."
    }).finally(() => { creatingOffscreen = null; });
  }
  await creatingOffscreen;
}

async function sendAudio(action, tabId) {
  await ensureOffscreenDocument();
  await chrome.runtime.sendMessage({ type: "focus-bomber-offscreen-audio", action, tabId });
}

async function registerVisit(tabId, date, ruleId) {
  const sessionKey = visitSessionKey(tabId, date, ruleId);
  const session = await chrome.storage.session.get(sessionKey);
  const local = await chrome.storage.local.get({ [VISITS_KEY]: {} });
  const usageKey = visitUsageKey(date, ruleId);
  if (session[sessionKey]) return local[VISITS_KEY][usageKey] || 0;

  const count = (local[VISITS_KEY][usageKey] || 0) + 1;
  local[VISITS_KEY][usageKey] = count;
  await chrome.storage.session.set({ [sessionKey]: true });
  await chrome.storage.local.set({ [VISITS_KEY]: local[VISITS_KEY] });
  return count;
}

function queueVisitRegistration(tabId, date, ruleId) {
  const task = registeringVisit.then(() => registerVisit(tabId, date, ruleId));
  registeringVisit = task.catch(() => {});
  return task;
}

chrome.runtime.onMessage.addListener((message, sender) => {
  if (message?.type === "focus-bomber-sync-sites") {
    return queueContentScriptSync().then(() => ({ ok: true }));
  }
  if (message?.type === "focus-bomber-audio" && sender.tab?.id) {
    sendAudio(message.action, sender.tab.id).catch(() => {});
    return;
  }
  if (message?.type === "focus-bomber-register-visit" && sender.tab?.id && message.date && message.ruleId) {
    return queueVisitRegistration(sender.tab.id, message.date, message.ruleId).then((count) => ({ count }));
  }
  if (message?.type === "focus-bomber-close-tab" && sender.tab?.id) {
    sendAudio("stop", sender.tab.id).catch(() => {});
    chrome.tabs.remove(sender.tab.id).catch(() => {});
  }
});

chrome.tabs.onRemoved.addListener((tabId) => {
  sendAudio("stop", tabId).catch(() => {});
  chrome.storage.session.get(null).then((state) => {
    const prefix = `${VISIT_SESSION_PREFIX}:${tabId}:`;
    const keys = Object.keys(state).filter((key) => key.startsWith(prefix));
    if (keys.length) return chrome.storage.session.remove(keys);
  }).catch(() => {});
});

chrome.runtime.onInstalled.addListener(() => queueContentScriptSync().catch(() => {}));
chrome.runtime.onStartup.addListener(() => queueContentScriptSync().catch(() => {}));
chrome.permissions.onAdded.addListener(() => activatePendingRules().catch(() => {}));
chrome.storage.onChanged.addListener((changes, area) => {
  if (area === "local" && changes[RULES_KEY]) queueContentScriptSync().catch(() => {});
});
