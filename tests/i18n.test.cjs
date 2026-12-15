const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const locales = ["ko", "en", "ro"];
const catalogs = Object.fromEntries(locales.map((locale) => [
  locale,
  JSON.parse(fs.readFileSync(path.join("_locales", locale, "messages.json"), "utf8")),
]));

const referenceKeys = Object.keys(catalogs.ko).sort();
for (const locale of locales) {
  assert.deepEqual(Object.keys(catalogs[locale]).sort(), referenceKeys, `${locale} locale keys must match Korean`);
  for (const [key, entry] of Object.entries(catalogs[locale])) {
    assert.equal(typeof entry.message, "string", `${locale}.${key} must have a message`);
    assert.notEqual(entry.message.trim(), "", `${locale}.${key} must not be empty`);
    const placeholders = [...entry.message.matchAll(/\$([A-Z][A-Z0-9_]*)\$/g)].map((match) => match[1].toLowerCase()).sort();
    assert.deepEqual(Object.keys(entry.placeholders || {}).sort(), [...new Set(placeholders)], `${locale}.${key} placeholders must match its message`);
  }
}

const manifest = JSON.parse(fs.readFileSync("manifest.json", "utf8"));
assert.equal(manifest.default_locale, "ko");
assert.equal(manifest.name, "__MSG_extensionName__");
assert.equal(manifest.description, "__MSG_extensionDescription__");

const sources = ["popup.html", "popup.js", "content.js"].map((file) => fs.readFileSync(file, "utf8")).join("\n");
for (const match of sources.matchAll(/(?:data-i18n(?:-[a-z-]+)?=["']|msg\(["'])([A-Za-z0-9_]+)/g)) {
  assert.ok(catalogs.ko[match[1]], `Missing locale key referenced by source: ${match[1]}`);
}

console.log("i18n tests: PASS (ko, en, ro)");
