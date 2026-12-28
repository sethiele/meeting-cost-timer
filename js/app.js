(function () {
  'use strict';

  const C = window.MeetingCost;
  const S = window.MeetingShare;
  const I = window.MeetingI18n;
  const t = I.t;
  const $ = (id) => document.getElementById(id);

  // Gesamter Zustand lebt nur im Speicher – es wird nichts persistiert.
  const state = {
    phase: 'setup', // 'setup' | 'running' | 'stopped'
    title: '', // optionaler Meetingtitel, wird beim Start übernommen
    startedAt: null,
    endedAt: null,
    participants: [], // { id, name, count, rate, joinedAt, leftAt }
    nextId: 1,
    readonly: false, // geöffnet über einen Teilen-Link
    anonymous: false, // Teilen-Link ohne Namen und Einzelsätze
  };

  let fmt;
  let ticker = null;
  let wakeLock = null;
  let lastSharedUrl = null; // zuletzt kopierter Teilen-Link, um veraltete Links zu erkennen

  const money = (v) => fmt.format(v);
  const clock = (ts) => new Date(ts).toLocaleTimeString(I.locale, { hour: '2-digit', minute: '2-digit' });
  const now = () => (state.phase === 'stopped' ? state.endedAt : Date.now());

  // Fester Text über seinen Schlüssel; beim Sprachwechsel übersetzt I.apply() ihn automatisch neu.
  function setText(el, key) {
    el.dataset.i18n = key;
    el.textContent = t(key);
  }

  function setCurrency(code) {
    fmt = new Intl.NumberFormat(I.locale, { style: 'currency', currency: code });
    renderAll();
  }

  function setLanguage(language) {
    I.setLanguage(language, navigator.languages);
    document.documentElement.lang = I.lang;
    $('language').value = I.lang;
    I.apply(document);
    $('version').textContent = t('app.version', { version });
    setCurrency($('currency').value);
  }

  // ---------- Anzeige ----------

  function renderDisplay() {
    const ts = now();
    const started = state.startedAt !== null;
    const total = started ? C.totalCost(state.participants, state.startedAt, ts) : 0;
    const elapsed = started ? ts - state.startedAt : 0;

    $('cost').textContent = money(total);
    $('time').textContent = C.formatDuration(elapsed);

    if (state.phase === 'stopped') {
      $('rate-meta').textContent = t('display.ended');
      $('people-meta').textContent = '';
    } else {
      const rate = C.currentHourlyRate(state.participants, ts);
      const heads = C.activeHeadcount(state.participants, ts);
      $('rate-meta').textContent = t('display.rates', { hour: money(rate), minute: money(rate / 60) });
      $('people-meta').textContent = t('display.people', { n: heads });
    }

    if (state.phase === 'running') {
      document.title = `${money(total)} · ${C.formatDuration(elapsed)}`;
    }
  }

  function statusText(p) {
    if (state.phase === 'setup') return t('people.fromStart');
    const from = clock(p.joinedAt === null ? state.startedAt : Math.max(p.joinedAt, state.startedAt));
    if (p.leftAt !== null) return t('people.left', { from, to: clock(p.leftAt) });
    return t('people.presentSince', { from });
  }

  function renderList() {
    const list = $('list');
    list.textContent = '';
    $('empty').hidden = state.participants.length > 0;

    for (const p of state.participants) {
      const li = document.createElement('li');
      li.className = 'person' + (p.leftAt !== null ? ' left' : '');

      const name = document.createElement('div');
      name.className = 'p-name';
      name.textContent = p.name;
      if (p.count > 1) {
        const badge = document.createElement('span');
        badge.className = 'badge';
        badge.textContent = `× ${p.count}`;
        name.append(' ', badge);
      }

      const rate = document.createElement('div');
      rate.className = 'p-rate';
      rate.textContent = t(p.count > 1 ? 'people.ratePerPerson' : 'people.rate', { rate: money(p.rate) });

      const status = document.createElement('div');
      status.className = 'p-status';
      status.textContent = statusText(p);

      const cost = document.createElement('div');
      cost.className = 'p-cost';
      cost.dataset.id = p.id;

      li.append(name, rate, status, cost);

      if (state.phase !== 'stopped' && p.leftAt === null && !state.readonly) {
        const btn = document.createElement('button');
        btn.className = 'remove';
        btn.textContent = t(state.phase === 'setup' ? 'people.delete' : 'people.remove');
        btn.addEventListener('click', () => removeParticipant(p.id));
        li.append(btn);
      }
      list.append(li);
    }
    updateListCosts();
  }

  function updateListCosts() {
    const ts = now();
    for (const el of $('list').querySelectorAll('.p-cost')) {
      const p = state.participants.find((x) => x.id === Number(el.dataset.id));
      el.textContent = state.startedAt === null ? '–' : money(C.participantCost(p, state.startedAt, ts));
    }
  }

  function renderPhase() {
    const { phase, readonly } = state;
    document.body.dataset.phase = phase;
    setText($('status'), { setup: 'status.setup', running: 'status.running', stopped: 'status.stopped' }[phase]);
    $('start-controls').hidden = phase !== 'setup';
    $('stop').hidden = phase !== 'running' || readonly;
    $('present').hidden = phase === 'setup';
    $('share-toggle').hidden = phase === 'setup' || readonly;
    if (phase === 'setup') setShareOpen(false);
    $('add-form').hidden = phase === 'stopped' || readonly;
    $('participants').hidden = readonly && state.anonymous;
    $('reset').hidden = readonly;
    $('p-since-wrap').hidden = phase !== 'running';
    $('summary').hidden = phase !== 'stopped';
    $('title-wrap').hidden = phase !== 'setup';
    $('meeting-title').textContent = state.title;
    $('meeting-title').hidden = phase === 'setup' || !state.title;
    if (phase !== 'running') document.title = state.title ? `${state.title} · ${t('app.title')}` : t('app.title');
    if (phase === 'stopped') renderSummary();
  }

  function renderSummary() {
    const elapsed = state.endedAt - state.startedAt;
    const total = C.totalCost(state.participants, state.startedAt, state.endedAt);
    $('sum-cost').textContent = money(total);
    $('sum-time').textContent = C.formatDuration(elapsed);
    $('sum-range').textContent = `${clock(state.startedAt)} – ${clock(state.endedAt)}`;
    $('sum-per-minute').textContent = elapsed > 0 ? money(total / (elapsed / 60000)) : money(0);
  }

  function renderRatePreview() {
    const amount = Number($('p-amount').value);
    const hours = Number($('p-hours').value);
    const rate = $('p-amount').value === '' ? 0 : C.hourlyRate($('p-mode').value, amount, hours);
    $('p-rate-preview').textContent = Number.isFinite(rate) ? t('people.ratePreview', { rate: money(rate) }) : '';
  }

  function shareUrl() {
    const snapshot = {
      title: state.title,
      startedAt: state.startedAt,
      endedAt: state.endedAt,
      currency: $('currency').value,
      participants: state.participants,
    };
    const code = S.encode(snapshot, { anonymous: $('share-anon').checked });
    return `${location.href.split('#')[0]}#s=${code}`;
  }

  // Hält Link-Feld und Hinweis „veraltet“ aktuell; nach jeder Zustandsänderung aufrufen.
  function renderShare() {
    if (state.readonly || state.phase === 'setup') {
      $('share-stale').hidden = true;
      return;
    }
    const url = shareUrl();
    $('share-url').value = url;
    $('share-privacy').hidden = $('share-anon').checked;
    $('share-stale').hidden = lastSharedUrl === null || lastSharedUrl === url;
  }

  function renderAll() {
    renderPhase();
    renderList();
    renderDisplay();
    renderRatePreview();
    renderShare();
  }

  // ---------- Aktionen ----------

  function addParticipant(e) {
    e.preventDefault();
    const count = Math.max(1, Math.floor(Number($('p-count').value)));
    const rate = C.hourlyRate($('p-mode').value, Number($('p-amount').value), Number($('p-hours').value));
    if (!Number.isFinite(rate) || rate < 0) return;

    const id = state.nextId++;
    const joinNow = state.phase === 'running' && $('p-since').value === 'now';
    state.participants.push({
      id,
      name: $('p-name').value.trim() || t('people.defaultName', { id }),
      count,
      rate,
      joinedAt: joinNow ? Date.now() : null,
      leftAt: null,
    });

    $('p-name').value = '';
    $('p-count').value = 1;
    $('p-amount').value = '';
    $('p-name').focus();
    renderRatePreview();
    renderList();
    renderDisplay();
    renderShare();
  }

  function removeParticipant(id) {
    const idx = state.participants.findIndex((p) => p.id === id);
    if (idx === -1) return;
    if (state.phase === 'setup') {
      state.participants.splice(idx, 1);
    } else {
      // Bisherige Kosten bleiben erhalten, ab jetzt zählt die Person nicht mehr.
      state.participants[idx].leftAt = Date.now();
    }
    renderList();
    renderDisplay();
    renderShare();
  }

  function showStartError(key) {
    if (key) setText($('start-error'), key);
    $('start-error').hidden = !key;
  }

  function start() {
    const mode = document.querySelector('input[name="start-mode"]:checked').value;
    let startedAt = Date.now();
    if (mode === 'time') {
      const ts = C.parseTimeToday($('start-time').value, new Date());
      if (ts === null) return showStartError('start.errorMissing');
      if (ts > Date.now()) return showStartError('start.errorFuture');
      startedAt = ts;
    }
    showStartError(null);
    state.title = $('title-input').value.trim();
    state.startedAt = startedAt;
    state.phase = 'running';
    ticker = setInterval(tick, 50);
    requestWakeLock();
    renderAll();
  }

  function stop() {
    state.endedAt = Date.now();
    state.phase = 'stopped';
    clearInterval(ticker);
    releaseWakeLock();
    renderAll();
  }

  function reset() {
    exitPresentation();
    state.phase = 'setup';
    state.title = '';
    $('title-input').value = '';
    state.startedAt = null;
    state.endedAt = null;
    state.participants = [];
    state.nextId = 1;
    lastSharedUrl = null;
    $('start-time').value = currentTimeValue();
    renderAll();
  }

  let lastListUpdate = 0;
  function tick() {
    renderDisplay();
    const ts = Date.now();
    if (ts - lastListUpdate > 250) {
      updateListCosts();
      lastListUpdate = ts;
    }
  }

  function copySummary() {
    const lines = [
      ...(state.title ? [t('copy.title', { title: state.title })] : []),
      t('copy.cost', { cost: $('sum-cost').textContent }),
      t('copy.time', { time: $('sum-time').textContent, range: $('sum-range').textContent }),
      t('copy.perMinute', { cost: $('sum-per-minute').textContent }),
    ];
    // Bei anonym geteilten Links sind die Einträge nur Zeitabschnitte, keine Personen.
    if (!state.anonymous) {
      lines.push(
        '',
        ...state.participants.map(
          (p) =>
            `${p.name}${p.count > 1 ? ` × ${p.count}` : ''}: ` +
            money(C.participantCost(p, state.startedAt, state.endedAt))
        )
      );
    }
    navigator.clipboard.writeText(lines.join('\n')).then(
      () => flash($('copy'), 'copy.done'),
      () => flash($('copy'), 'copy.failed')
    );
  }

  // Kurze Rückmeldung auf einem Button; danach wieder sein eigener Text in der aktuellen Sprache.
  function flash(btn, key) {
    btn.textContent = t(key);
    setTimeout(() => (btn.textContent = t(btn.dataset.i18n)), 1500);
  }

  // ---------- Teilen ----------

  function setShareOpen(open) {
    $('share').hidden = !open;
    $('share-toggle').setAttribute('aria-expanded', String(open));
    setText($('share-toggle'), open ? 'share.close' : 'share.open');
  }

  function openShare() {
    setShareOpen(true);
    renderShare();
    $('share').scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }

  function copyShareUrl() {
    const url = shareUrl();
    $('share-url').value = url;
    navigator.clipboard.writeText(url).then(
      () => {
        lastSharedUrl = url;
        renderShare();
        flash($('share-copy'), 'copy.done');
      },
      () => {
        // z. B. ohne Clipboard-Berechtigung: Link markieren, damit man ihn selbst kopieren kann.
        $('share-url').select();
        flash($('share-copy'), 'share.copyManually');
      }
    );
  }

  function showBanner(key, isError) {
    setText($('banner'), key);
    $('banner').classList.toggle('error', isError);
    $('banner').hidden = false;
  }

  // Öffnet die App über einen Teilen-Link (#s=…) schreibgeschützt.
  function loadSharedState() {
    if (!location.hash.startsWith('#s=')) return;
    let shared;
    try {
      shared = S.decode(location.hash.slice(3));
    } catch {
      showBanner('share.invalid', true);
      try {
        history.replaceState(null, '', location.href.split('#')[0]);
      } catch {
        // file:// erlaubt replaceState nicht überall – dann bleibt der Hash einfach stehen.
      }
      return;
    }

    state.readonly = true;
    state.anonymous = shared.anonymous;
    state.title = shared.title;
    state.startedAt = shared.startedAt;
    state.endedAt = shared.endedAt;
    state.participants = shared.participants;
    state.nextId = shared.participants.length + 1;
    state.phase = shared.endedAt === null ? 'running' : 'stopped';
    if ([...$('currency').options].some((o) => o.value === shared.currency)) {
      $('currency').value = shared.currency;
    }
    showBanner('share.readonly', false);
    if (state.phase === 'running') {
      ticker = setInterval(tick, 50);
      requestWakeLock();
    }
  }

  // ---------- Präsentation / Bildschirm ----------

  function togglePresentation() {
    if (document.body.classList.contains('present')) return exitPresentation();
    document.body.classList.add('present');
    setText($('present'), 'present.close');
    document.documentElement.requestFullscreen?.().catch(() => {});
  }

  function exitPresentation() {
    document.body.classList.remove('present');
    setText($('present'), 'present.open');
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
  }

  // Verhindert, dass der Bildschirm während des Meetings ausgeht.
  async function requestWakeLock() {
    try {
      wakeLock = await navigator.wakeLock?.request('screen');
    } catch {
      wakeLock = null;
    }
  }

  function releaseWakeLock() {
    wakeLock?.release().catch(() => {});
    wakeLock = null;
  }

  function currentTimeValue() {
    const d = new Date();
    return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  }

  // ---------- Verdrahtung ----------

  $('language').append(...I.languages.map((l) => new Option(I.nameOf(l), l)));
  $('language').addEventListener('change', (e) => setLanguage(e.target.value));
  $('currency').addEventListener('change', (e) => setCurrency(e.target.value));
  $('add-form').addEventListener('submit', addParticipant);
  $('start').addEventListener('click', start);
  $('stop').addEventListener('click', stop);
  $('reset').addEventListener('click', reset);
  $('copy').addEventListener('click', copySummary);
  $('present').addEventListener('click', togglePresentation);
  $('share-toggle').addEventListener('click', () => ($('share').hidden ? openShare() : setShareOpen(false)));
  $('share-stale-open').addEventListener('click', openShare);
  $('share-copy').addEventListener('click', copyShareUrl);
  $('share-anon').addEventListener('change', renderShare);
  $('share-url').addEventListener('focus', () => $('share-url').select());
  // Wer den Link per Tastatur oder Kontextmenü kopiert, hat ihn ebenfalls geteilt.
  $('share-url').addEventListener('copy', () => {
    lastSharedUrl = $('share-url').value;
    renderShare();
  });
  $('share-file').hidden = location.protocol !== 'file:';

  $('p-mode').addEventListener('change', () => {
    const annual = $('p-mode').value === 'annual';
    setText($('p-amount-label'), annual ? 'people.annual' : 'people.hourly');
    $('p-hours-wrap').hidden = !annual;
    $('p-hours').required = annual;
    renderRatePreview();
  });
  $('p-amount').addEventListener('input', renderRatePreview);
  $('p-hours').addEventListener('input', renderRatePreview);

  $('start-time').value = currentTimeValue();
  $('start-time').addEventListener('focus', () => {
    document.querySelector('input[name="start-mode"][value="time"]').checked = true;
  });

  document.addEventListener('fullscreenchange', () => {
    if (!document.fullscreenElement && document.body.classList.contains('present')) exitPresentation();
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && document.body.classList.contains('present')) exitPresentation();
  });
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && state.phase === 'running') requestWakeLock();
  });
  // Nichts wird gespeichert – daher vor versehentlichem Neuladen warnen.
  window.addEventListener('beforeunload', (e) => {
    if (state.phase === 'running' && !state.readonly) e.preventDefault();
  });
  // Ein neuer Teilen-Link im selben Tab ändert nur den Hash – dann neu laden.
  window.addEventListener('hashchange', () => {
    if (location.hash.startsWith('#s=')) location.reload();
  });

  // 'dev' = nicht aus einem Release gebaut (z. B. lokal aus dem Repo): deutlich kennzeichnen.
  const version = window.APP_VERSION || 'dev';
  $('version').hidden = false;
  $('dev-banner').hidden = version !== 'dev';

  loadSharedState();
  setLanguage(I.pickLanguage(navigator.languages));
})();
