// Übersetzungen: Sprachauswahl, Texte mit Platzhaltern und Pluralformen, Anwenden auf das Markup.
// Die Texte selbst liegen in js/i18n/<sprache>.js und müssen vorher geladen sein.
(function (global) {
  'use strict';

  const FALLBACK_TEXTS = 'de'; // vollständige Quellsprache, springt bei fehlenden Schlüsseln ein
  const FALLBACK_LANG = 'en'; // wenn keine der Browsersprachen verfügbar ist

  const catalogs = global.MeetingLocales || {};
  const base = (tag) => String(tag).toLowerCase().split('-')[0];
  let lang = FALLBACK_TEXTS;
  let locale = lang;
  let plural = new Intl.PluralRules(locale);

  // Erste Browsersprache, für die es Texte gibt.
  function pickLanguage(preferred) {
    return preferred.map(base).find((l) => Object.hasOwn(catalogs, l)) || FALLBACK_LANG;
  }

  // Regionale Variante des Browsers für Zahlen und Uhrzeiten (z. B. de-AT), sonst die Sprache selbst.
  function pickLocale(language, preferred) {
    const match = preferred.find((tag) => base(tag) === language);
    try {
      return Intl.getCanonicalLocales(match || language)[0];
    } catch {
      return language;
    }
  }

  function setLanguage(language, preferred = []) {
    lang = language;
    locale = pickLocale(language, preferred);
    plural = new Intl.PluralRules(locale);
  }

  const lookup = (key) => catalogs[lang]?.[key] ?? catalogs[FALLBACK_TEXTS]?.[key];

  // Ersetzt {name} durch params.name. Mit params.n wird zuerst die passende Pluralform
  // (key.one, key.other, …) gesucht.
  function t(key, params = {}) {
    const text =
      ('n' in params ? lookup(`${key}.${plural.select(params.n)}`) ?? lookup(`${key}.other`) : undefined) ??
      lookup(key) ??
      key;
    return text.replace(/\{(\w+)\}/g, (all, name) => (name in params ? params[name] : all));
  }

  // Setzt Text mit Auszeichnung: <name>…</name> füllt das vorhandene Kindelement mit
  // data-i18n-slot="name". So kann jede Sprache die Reihenfolge selbst wählen, ohne innerHTML.
  function fillSlots(el, text) {
    const slots = new Map([...el.querySelectorAll('[data-i18n-slot]')].map((s) => [s.dataset.i18nSlot, s]));
    const nodes = [];
    let pos = 0;
    for (const m of text.matchAll(/<(\w+)>(.*?)<\/\1>/g)) {
      const slot = slots.get(m[1]);
      nodes.push(text.slice(pos, m.index));
      if (slot) slot.textContent = m[2];
      nodes.push(slot || m[2]);
      pos = m.index + m[0].length;
    }
    nodes.push(text.slice(pos));
    el.replaceChildren(...nodes);
  }

  // data-i18n="key" setzt den Text, data-i18n-attr="placeholder:key" ein Attribut.
  function apply(root) {
    for (const el of root.querySelectorAll('[data-i18n]')) {
      const text = t(el.dataset.i18n);
      if (el.querySelector('[data-i18n-slot]')) fillSlots(el, text);
      else el.textContent = text;
    }
    for (const el of root.querySelectorAll('[data-i18n-attr]')) {
      const [attr, key] = el.dataset.i18nAttr.split(':');
      el.setAttribute(attr, t(key));
    }
  }

  const api = {
    pickLanguage,
    setLanguage,
    t,
    apply,
    get lang() { return lang; },
    get locale() { return locale; },
    get languages() { return Object.keys(catalogs); },
    nameOf: (language) => catalogs[language]['lang.name'],
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else global.MeetingI18n = api;
})(typeof window !== 'undefined' ? window : globalThis);
