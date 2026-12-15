(() => {
  const LANGUAGE_KEY = "focusBomberLanguage";
  const SUPPORTED = new Set(["ko", "en", "ro"]);

  function resolvedAutoLanguage() {
    const language = chrome.i18n.getUILanguage().toLowerCase();
    if (language.startsWith("en")) return "en";
    if (language.startsWith("ro")) return "ro";
    return "ko";
  }

  function applyPlaceholders(entry, substitutions) {
    const values = Array.isArray(substitutions) ? substitutions : substitutions == null ? [] : [substitutions];
    let text = entry.message;
    for (const [name, placeholder] of Object.entries(entry.placeholders || {})) {
      const match = /^\$(\d+)$/.exec(placeholder.content);
      const value = match ? values[Number(match[1]) - 1] ?? "" : placeholder.content;
      text = text.replaceAll(`$${name.toUpperCase()}$`, String(value));
    }
    return text;
  }

  async function createLocalization() {
    const stored = await chrome.storage.local.get({ [LANGUAGE_KEY]: "auto" });
    const preference = stored[LANGUAGE_KEY];
    const language = SUPPORTED.has(preference) ? preference : resolvedAutoLanguage();
    let catalog = null;

    if (preference !== "auto") {
      const response = await fetch(chrome.runtime.getURL(`_locales/${language}/messages.json`));
      if (response.ok) catalog = await response.json();
    }

    return {
      key: LANGUAGE_KEY,
      preference: SUPPORTED.has(preference) ? preference : "auto",
      language,
      msg(key, substitutions) {
        const entry = catalog?.[key];
        if (entry) return applyPlaceholders(entry, substitutions);
        return chrome.i18n.getMessage(key, substitutions) || key;
      }
    };
  }

  globalThis.FocusBomberLocalization = { LANGUAGE_KEY, create: createLocalization };
  globalThis.FocusBomberLocalizationReady = createLocalization();
})();
