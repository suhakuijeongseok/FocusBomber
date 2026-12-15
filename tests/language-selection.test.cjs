const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");

const source = fs.readFileSync("localization.js", "utf8");
const catalogs = Object.fromEntries(["ko", "en", "ro"].map((locale) => [
  locale,
  JSON.parse(fs.readFileSync(`_locales/${locale}/messages.json`, "utf8")),
]));

async function load(preference, browserLanguage) {
  const context = {
    chrome: {
      i18n: {
        getUILanguage: () => browserLanguage,
        getMessage: (key) => catalogs.ko[key]?.message || key,
      },
      runtime: { getURL: (path) => path },
      storage: { local: { get: async () => ({ focusBomberLanguage: preference }) } },
    },
    fetch: async (url) => ({ ok: true, json: async () => catalogs[url.split("/")[1]] }),
  };
  context.globalThis = context;
  vm.runInNewContext(source, context);
  return context.FocusBomberLocalizationReady;
}

(async () => {
  const automatic = await load("auto", "ro-RO");
  assert.equal(automatic.language, "ro");
  assert.equal(automatic.preference, "auto");

  const english = await load("en", "ko-KR");
  assert.equal(english.language, "en");
  assert.equal(english.msg("languageLabel"), "Language");
  assert.equal(english.msg("visitHud", ["2", "3"]), "Visits today 2/3");

  const romanian = await load("ro", "en-US");
  assert.equal(romanian.msg("languageLabel"), "Limbă");
  assert.equal(romanian.msg("visitHud", ["2", "3"]), "Accesări azi 2/3");
  console.log("language-selection tests: PASS");
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
