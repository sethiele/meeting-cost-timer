// Prüft die Sprachdateien: node scripts/check-i18n.js
// Alle Sprachen brauchen dieselben Schlüssel, Platzhalter und Auszeichnungen wie Deutsch.
'use strict';
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');
const errors = [];

const langs = fs.readdirSync(path.join(root, 'js/i18n')).map((f) => path.basename(f, '.js'));
for (const lang of langs) require(path.join(root, 'js/i18n', lang));
const locales = globalThis.MeetingLocales;
const source = locales.de;
const html = read('index.html');
const app = read('js/app.js');

// Pluralschlüssel: Die Formen (one, few, other, …) hängen von der Sprache ab.
const pluralBases = Object.keys(source).filter((k) => k.endsWith('.other')).map((k) => k.slice(0, -6));
const pluralBase = (key) => pluralBases.find((b) => key.startsWith(`${b}.`));
const marks = (text) => (text.match(/\{\w+\}|<\/?\w+>/g) || []).sort().join(' ');

for (const lang of langs) {
  const texts = locales[lang];
  if (!texts) {
    errors.push(`${lang}: Datei registriert sich nicht als MeetingLocales.${lang}`);
    continue;
  }
  if (!html.includes(`src="js/i18n/${lang}.js"`)) errors.push(`${lang}: <script> fehlt in index.html`);
  const forms = new Intl.PluralRules(lang).resolvedOptions().pluralCategories;
  const expected = new Set([
    ...Object.keys(source).filter((k) => !pluralBase(k)),
    ...pluralBases.flatMap((b) => forms.map((f) => `${b}.${f}`)),
  ]);
  for (const key of expected) {
    if (!texts[key]) errors.push(`${lang}: "${key}" fehlt`);
    else if (marks(texts[key]) !== marks(source[key] ?? source[`${pluralBase(key)}.other`])) {
      errors.push(`${lang}: "${key}" hat andere Platzhalter oder Auszeichnungen als Deutsch`);
    }
  }
  for (const key of Object.keys(texts)) if (!expected.has(key)) errors.push(`${lang}: "${key}" ist unbekannt`);
}

// Im Code verwendete Schlüssel müssen existieren.
const used = [
  ...[...html.matchAll(/data-i18n="([^"]+)"/g)].map((m) => m[1]),
  ...[...html.matchAll(/data-i18n-attr="[^":]+:([^"]+)"/g)].map((m) => m[1]),
  ...[...app.matchAll(/'([a-z]+\.[a-zA-Z]+)'/g)].map((m) => m[1]),
];
for (const key of new Set(used)) {
  if (!source[key] && !pluralBases.includes(key)) errors.push(`Schlüssel "${key}" wird verwendet, fehlt aber in de.js`);
}

if (errors.length) {
  console.error(errors.join('\n'));
  process.exit(1);
}
console.log(`OK: ${langs.join(', ')} (${Object.keys(source).length} Texte)`);
