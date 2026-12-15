(() => {
  if (window.__focusBomberLoaded) return;
  window.__focusBomberLoaded = true;

  const RULES_KEY = "focusBomberRules";
  const USAGE_KEY = "focusBomberUsage";
  const VISITS_KEY = "focusBomberVisits";
  const BLOCKED_KEY = "focusBomberBlocked";
  const LANGUAGE_KEY = "focusBomberLanguage";
  const today = () => {
    const d = new Date();
    return [d.getFullYear(), String(d.getMonth() + 1).padStart(2, "0"), String(d.getDate()).padStart(2, "0")].join("-");
  };
  const hostnameMatches = (host, pattern) => host === pattern || host.endsWith(`.${pattern}`);
  const keyFor = (id) => `${today()}:${id}`;
  let msg = (key, substitutions) => chrome.i18n.getMessage(key, substitutions) || key;
  const isActive = () => document.visibilityState === "visible" && document.hasFocus();
  const sendAudio = (action) => chrome.runtime.sendMessage({ type: "focus-bomber-audio", action }).catch(() => {});
  let rule = null;
  let usedSeconds = 0;
  let usedVisits = 0;
  let tickCount = 0;
  let attacked = false;
  let attackQueued = false;
  let interactionsLocked = false;
  let hud = null;
  const FORMATION = [
    { x: "0px", bottom: "0px", size: "190px", lane: 0 },
    { x: "-250px", bottom: "250px", size: "145px", lane: -.27 },
    { x: "250px", bottom: "-250px", size: "145px", lane: .27 },
    { x: "-500px", bottom: "500px", size: "125px", lane: -.54 },
    { x: "500px", bottom: "-500px", size: "125px", lane: .54 }
  ];
  const BLOCKED_INTERACTION_EVENTS = [
    "click", "auxclick", "dblclick", "mousedown", "mouseup", "pointerdown", "pointerup",
    "touchstart", "touchmove", "touchend", "wheel", "contextmenu", "keydown", "keyup",
    "beforeinput", "submit", "dragstart", "drop"
  ];

  function blockInteraction(event) {
    if (!interactionsLocked) return;
    event.preventDefault();
    event.stopImmediatePropagation();
  }

  BLOCKED_INTERACTION_EVENTS.forEach((eventName) => {
    addEventListener(eventName, blockInteraction, { capture: true, passive: false });
  });

  function lockInteractions() {
    if (interactionsLocked) return;
    interactionsLocked = true;
    document.activeElement?.blur?.();
    const blocker = document.createElement("div");
    blocker.id = "focus-bomber-interaction-blocker";
    blocker.setAttribute("aria-hidden", "true");
    document.documentElement.append(blocker);
  }

  function ruleType(item) {
    if (item.limitType) return item.limitType;
    return item.limitSeconds === 0 ? "blocked" : "time";
  }

  async function refreshLocalization() {
    const localized = await FocusBomberLocalization.create();
    msg = localized.msg;
    if (rule) showHud();
  }

  async function initialize() {
    const state = await chrome.storage.local.get({ [RULES_KEY]: [], [USAGE_KEY]: {}, [VISITS_KEY]: {}, [BLOCKED_KEY]: {} });
    const host = location.hostname.replace(/^www\./, "");
    rule = state[RULES_KEY].find((item) => item.enabled && hostnameMatches(host, item.pattern)) || null;
    if (!rule) {
      hud?.remove();
      hud = null;
      return;
    }
    const type = ruleType(rule);
    usedSeconds = state[USAGE_KEY][keyFor(rule.id)] || 0;
    usedVisits = state[VISITS_KEY][keyFor(rule.id)] || 0;
    showHud();
    if (state[BLOCKED_KEY][keyFor(rule.id)] || type === "blocked") {
      queueAttack(1400);
      return;
    }
    if (type === "visits") {
      const response = await chrome.runtime.sendMessage({
        type: "focus-bomber-register-visit",
        ruleId: rule.id,
        date: today()
      }).catch(() => null);
      usedVisits = response?.count ?? usedVisits;
      showHud();
      if (usedVisits > rule.limitVisits) queueAttack(1400);
      return;
    }
    if (usedSeconds >= rule.limitSeconds) queueAttack(1400);
  }

  function showHud() {
    if (!hud) {
      hud = document.createElement("div");
      hud.id = "focus-bomber-hud";
      hud.innerHTML = '<span class="fb-dot"></span><span class="fb-time"></span>';
      document.documentElement.append(hud);
    }
    const type = ruleType(rule);
    if (type === "blocked") {
      hud.querySelector(".fb-time").textContent = msg("alwaysBlocked");
      return;
    }
    if (type === "visits") {
      hud.querySelector(".fb-time").textContent = msg("visitHud", [String(usedVisits), String(rule.limitVisits)]);
      return;
    }
    const remaining = Math.max(0, rule.limitSeconds - usedSeconds);
    hud.querySelector(".fb-time").textContent = msg("timeHud", [String(Math.floor(remaining / 60)), String(remaining % 60).padStart(2, "0")]);
  }

  async function persistUsage() {
    if (!rule) return;
    const state = await chrome.storage.local.get({ [USAGE_KEY]: {} });
    state[USAGE_KEY][keyFor(rule.id)] = usedSeconds;
    await chrome.storage.local.set({ [USAGE_KEY]: state[USAGE_KEY] });
  }

  async function markBlocked() {
    if (!rule) return;
    const state = await chrome.storage.local.get({ [USAGE_KEY]: {}, [BLOCKED_KEY]: {} });
    if (ruleType(rule) === "time") {
      usedSeconds = Math.max(usedSeconds, rule.limitSeconds);
      state[USAGE_KEY][keyFor(rule.id)] = usedSeconds;
    }
    state[BLOCKED_KEY][keyFor(rule.id)] = true;
    await chrome.storage.local.set({ [USAGE_KEY]: state[USAGE_KEY], [BLOCKED_KEY]: state[BLOCKED_KEY] });
  }

  setInterval(() => {
    if (!rule || ruleType(rule) !== "time" || attacked || !isActive()) return;
    usedSeconds += 1;
    showHud();
    if (++tickCount % 5 === 0) persistUsage();
    if (usedSeconds >= rule.limitSeconds) {
      persistUsage();
      launchAttack();
    }
  }, 1000);

  addEventListener("pagehide", () => {
    persistUsage();
    if (attacked) sendAudio("stop");
  });
  addEventListener("blur", persistUsage);
  addEventListener("pageshow", (event) => {
    if (!event.persisted) return;
    attacked = false;
    attackQueued = false;
    initialize();
  });
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== "local") return;
    if (changes[LANGUAGE_KEY]) refreshLocalization();
    if (changes[RULES_KEY] || changes[USAGE_KEY] || changes[VISITS_KEY] || changes[BLOCKED_KEY]) initialize();
  });
  chrome.runtime.onMessage.addListener((message) => {
    const host = location.hostname.replace(/^www\./, "");
    if (message?.type === "focus-bomber-test" && message.rule && hostnameMatches(host, message.rule.pattern)) {
      rule = message.rule;
      launchAttack();
    }
  });

  function wrapText() {
    const blocked = new Set(["SCRIPT", "STYLE", "NOSCRIPT", "TEXTAREA", "OPTION", "SVG", "CANVAS"]);
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT, {
      acceptNode(node) {
        const parent = node.parentElement;
        if (!parent || blocked.has(parent.tagName) || parent.closest("#focus-bomber-stage,#focus-bomber-hud,.fb-fragment") || !node.data.trim()) return NodeFilter.FILTER_REJECT;
        const style = getComputedStyle(parent);
        return style.display === "none" || style.visibility === "hidden" ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT;
      }
    });
    const nodes = [];
    while (walker.nextNode() && nodes.length < 6000) nodes.push(walker.currentNode);
    for (const node of nodes) {
      const fragment = document.createDocumentFragment();
      for (const token of node.data.split(/(\s+)/)) {
        if (/^\s+$/.test(token)) fragment.append(document.createTextNode(token));
        else if (token) {
          const span = document.createElement("span");
          span.className = "fb-fragment";
          span.textContent = token;
          fragment.append(span);
        }
      }
      node.replaceWith(fragment);
    }
  }

  function restoreStaleAttackState() {
    document.documentElement.classList.remove("fb-page-cleared");
    document.querySelectorAll("#focus-bomber-stage,.fb-pixel-bomb,.fb-pixel-burst,.fb-particle,.fb-smoke").forEach((element) => element.remove());
    const possibleTargets = document.querySelectorAll('.fb-fragment,a,button,input,select,textarea,[role="button"],img,picture,video,canvas,iframe');
    possibleTargets.forEach((element) => {
      const hiddenByBomber = element.dataset.focusBomberHit === "1" ||
        (element.style.getPropertyValue("visibility") === "hidden" && element.style.getPropertyPriority("visibility") === "important");
      if (!hiddenByBomber) return;
      element.getAnimations().forEach((animation) => animation.cancel());
      element.style.removeProperty("visibility");
      element.style.removeProperty("--fb-x");
      element.style.removeProperty("--fb-y");
      element.style.removeProperty("--fb-r");
      delete element.dataset.focusBomberHit;
    });
  }

  function queueAttack(delay = 0) {
    if (attacked || attackQueued) return;
    lockInteractions();
    attackQueued = true;
    setTimeout(() => {
      attackQueued = false;
      launchAttack();
    }, delay);
  }

  function collectTargets() {
    const selector = '.fb-fragment,a,button,input,select,textarea,[role="button"],img,picture,video,canvas,iframe';
    const candidates = [...new Set(document.querySelectorAll(selector))];
    const visible = candidates.map((el) => {
      if (el.closest("#focus-bomber-stage,#focus-bomber-hud")) return false;
      const rect = el.getBoundingClientRect();
      if (!(rect.width > 2 && rect.height > 2 && rect.bottom > 0 && rect.right > 0 && rect.top < innerHeight && rect.left < innerWidth)) return false;
      const x = Math.min(innerWidth, Math.max(0, rect.left + rect.width / 2));
      const y = Math.min(innerHeight, Math.max(0, rect.top + rect.height / 2));
      const progress = Math.max(0, Math.min(1, ((x / innerWidth) + (1 - y / innerHeight)) / 2));
      const lanePosition = x / innerWidth + y / innerHeight - 1;
      let planeIndex = 0;
      let laneDistance = Infinity;
      FORMATION.forEach((plane, index) => {
        const distance = Math.abs(lanePosition - plane.lane);
        if (distance < laneDistance) {
          laneDistance = distance;
          planeIndex = index;
        }
      });
      return { target: el, progress, planeIndex, laneDistance };
    }).filter(Boolean);
    const lanes = FORMATION.map((_, planeIndex) => {
      const sorted = visible
        .filter((item) => item.planeIndex === planeIndex && item.laneDistance <= .18)
        .sort((a, b) => a.progress - b.progress || a.laneDistance - b.laneDistance);
      if (sorted.length <= 40) return sorted;
      return Array.from({ length: 40 }, (__, index) => sorted[Math.floor(index * (sorted.length - 1) / 39)]);
    });
    return lanes.flat().sort((a, b) => a.progress - b.progress);
  }

  function pixelFighter() {
    const source = chrome.runtime.getURL("assets/aircraft-fighter.png");
    return `<img src="${source}" alt="" draggable="false">`;
  }

  function pixelExplosion(x, y) {
    sendAudio("impact");
    const burst = document.createElement("i");
    burst.className = "fb-pixel-burst";
    burst.style.left = `${x}px`;
    burst.style.top = `${y}px`;
    document.documentElement.append(burst);
    setTimeout(() => burst.remove(), 560);
    for (let i = 0; i < 16; i += 1) {
      const particle = document.createElement("i");
      particle.className = "fb-particle";
      particle.style.left = `${x}px`;
      particle.style.top = `${y}px`;
      particle.style.background = i % 3 ? "#ffad25" : "#f14524";
      document.documentElement.append(particle);
      const angle = (Math.PI * 2 * i) / 16 + Math.random() * .25;
      const distance = 28 + Math.random() * 58;
      particle.animate([
        { transform: "translate(0,0) scale(1)", opacity: 1 },
        { transform: `translate(${Math.cos(angle) * distance}px,${Math.sin(angle) * distance}px) scale(.7)`, opacity: 1, offset: .65 },
        { transform: `translate(${Math.cos(angle) * distance * 1.25}px,${Math.sin(angle) * distance * 1.25 + 20}px) scale(.2)`, opacity: 0 }
      ], { duration: 620 + Math.random() * 240, easing: "steps(7,end)" }).onfinish = () => particle.remove();
    }
    const smoke = document.createElement("i");
    smoke.className = "fb-smoke";
    smoke.style.left = `${x}px`;
    smoke.style.top = `${y}px`;
    document.documentElement.append(smoke);
    setTimeout(() => smoke.remove(), 1250);
  }

  function destroyTarget(target) {
    if (!target.isConnected) return;
    const rect = target.getBoundingClientRect();
    const x = Math.min(innerWidth - 12, Math.max(12, rect.left + rect.width / 2));
    const y = Math.min(innerHeight - 12, Math.max(12, rect.top + rect.height / 2));
    pixelExplosion(x, y);
    const dx = (Math.random() - .5) * 360;
    const dy = -80 - Math.random() * 240;
    target.dataset.focusBomberHit = "1";
    target.animate([
      { transform: "translate(0,0) rotate(0) scale(1)", opacity: 1, filter: "none" },
      { transform: "translate(0,0) rotate(0) scale(1.08)", opacity: 1, filter: "brightness(2) saturate(2)", offset: .16 },
      { transform: `translate(${dx}px,${dy}px) rotate(${(Math.random() - .5) * 240}deg) scale(.15)`, opacity: 0, filter: "contrast(2)" }
    ], { duration: 760, easing: "steps(9,end)", fill: "forwards" }).onfinish = () => target.style.setProperty("visibility", "hidden", "important");
  }

  function dropBomb(target, delay, planeIndex) {
    setTimeout(() => {
      if (!target.isConnected) return;
      const rect = target.getBoundingClientRect();
      const x = Math.min(innerWidth - 12, Math.max(12, rect.left + rect.width / 2));
      const y = Math.min(innerHeight - 12, Math.max(12, rect.top + rect.height / 2));
      const planes = [...document.querySelectorAll(".fb-plane")];
      const plane = planes[planeIndex % planes.length];
      const planeRect = plane?.getBoundingClientRect();
      const startX = planeRect ? planeRect.left + planeRect.width * .52 : x;
      const startY = planeRect ? planeRect.top + planeRect.height * .54 : -28;
      const bomb = document.createElement("i");
      bomb.className = "fb-pixel-bomb";
      bomb.style.left = `${startX - 8}px`;
      bomb.style.top = `${startY - 12}px`;
      document.documentElement.append(bomb);
      const dx = x - startX;
      const dy = y - startY;
      const travel = Math.max(320, Math.min(880, Math.hypot(dx, dy) * .72));
      bomb.animate([
        { transform: "translate(0,0) rotate(-32deg) scale(.65)", filter: "brightness(1.4)" },
        { transform: `translate(${dx * .55}px,${dy * .55}px) rotate(140deg) scale(.9)`, offset: .55 },
        { transform: `translate(${dx}px,${dy}px) rotate(300deg) scale(1.15)`, filter: "brightness(.7)" }
      ], { duration: travel, easing: "steps(16,end)" }).onfinish = () => {
        bomb.remove();
        destroyTarget(target);
      };
    }, delay);
  }

  function clearAndClose(stage) {
    sendAudio("complete");
    document.documentElement.classList.add("fb-page-cleared");
    const flash = document.createElement("div");
    flash.className = "fb-screen-flash";
    const curtain = document.createElement("div");
    curtain.className = "fb-curtain";
    const complete = document.createElement("div");
    complete.className = "fb-complete";
    complete.textContent = msg("missionComplete", "5");
    stage.append(flash, curtain, complete);
    let remaining = 5;
    const countdown = setInterval(() => {
      remaining -= 1;
      if (remaining > 0) complete.textContent = msg("missionComplete", String(remaining));
      else clearInterval(countdown);
    }, 1000);
    setTimeout(() => chrome.runtime.sendMessage({ type: "focus-bomber-close-tab" }), 5200);
  }

  function launchAttack() {
    if (attacked) return;
    lockInteractions();
    attacked = true;
    restoreStaleAttackState();
    markBlocked();
    sendAudio("start");
    hud?.remove();
    wrapText();
    const stage = document.createElement("div");
    stage.id = "focus-bomber-stage";
    const planes = FORMATION.map((slot, index) => `<div class="fb-plane" data-plane="${index}" style="--fb-x:${slot.x};--fb-bottom:${slot.bottom};--fb-size:${slot.size}">${pixelFighter()}</div>`).join("");
    stage.innerHTML = `<div id="focus-bomber-warning">${msg("attackWarning")}</div><div id="focus-bomber-formation">${planes}</div>`;
    document.documentElement.append(stage);
    const targets = collectTargets();
    targets.forEach(({ target, progress, planeIndex }, index) => {
      const pathDelay = 700 + progress * 7350;
      dropBomb(target, pathDelay + (index % 3) * 45, planeIndex);
    });
    setTimeout(() => clearAndClose(stage), 9300);
  }

  FocusBomberLocalizationReady.then((localized) => {
    msg = localized.msg;
    initialize();
  });
})();
