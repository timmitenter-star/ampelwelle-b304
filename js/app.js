(function () {
  'use strict';

  const Data = window.AmpelData;
  const Engine = window.AmpelEngine;
  const GpsTracker = window.GpsTracker;

  let lights = Data.loadLights();
  let settings = Data.loadSettings();
  let gpsState = {
    lat: null,
    lon: null,
    speedKmh: 0,
    headingDeg: null,
    accuracyM: null,
    isSimulated: false
  };
  let lastAutoDir = 'east';
  let wakeLock = null;

  // Manueller Stoppuhr-Zustand
  const recorder = {
    direction: 'east', // 'east' | 'west' | 'both'
    activePhase: null, // 'red' | 'green' | null
    phaseStartMs: 0,
    measuredRedSec: null,
    measuredGreenSec: null,
    anchorGreenMs: null
  };

  // DOM Referenzen
  const el = {
    gpsDot: document.getElementById('gpsStatusDot'),
    gpsText: document.getElementById('gpsStatusText'),
    alertBanner: document.getElementById('alertBanner'),
    btnToggleSim: document.getElementById('btnToggleSim'),
    simLabel: document.getElementById('simLabel'),
    simControls: document.getElementById('simControls'),
    simSpeedSlider: document.getElementById('simSpeedSlider'),
    simSpeedVal: document.getElementById('simSpeedVal'),
    simPosSlider: document.getElementById('simPosSlider'),
    simPosLabel: document.getElementById('simPosLabel'),
    btnWakeLock: document.getElementById('btnWakeLock'),
    wakeLabel: document.getElementById('wakeLabel'),

    hudSpeed: document.getElementById('hudSpeed'),
    dirBtns: document.querySelectorAll('.dir-btn'),

    heroCard: document.getElementById('heroCard'),
    heroEyebrow: document.getElementById('heroEyebrow'),
    heroName: document.getElementById('heroName'),
    heroMeta: document.getElementById('heroMeta'),
    heroDistance: document.getElementById('heroDistance'),
    heroLamp: document.getElementById('heroLamp'),
    heroPhaseLabel: document.getElementById('heroPhaseLabel'),
    heroCountdown: document.getElementById('heroCountdown'),
    heroProgress: document.getElementById('heroProgress'),
    heroCycleInfo: document.getElementById('heroCycleInfo'),
    greenWaveBox: document.getElementById('greenWaveBox'),
    gwIcon: document.getElementById('gwIcon'),
    gwHeadline: document.getElementById('gwHeadline'),
    gwDetail: document.getElementById('gwDetail'),
    btnHeroSyncGreen: document.getElementById('btnHeroSyncGreen'),
    btnHeroSyncRed: document.getElementById('btnHeroSyncRed'),
    chkCorridorSync: document.getElementById('chkCorridorSync'),
    heroTemplateHint: document.getElementById('heroTemplateHint'),
    upcomingList: document.getElementById('upcomingList'),

    recLightSelect: document.getElementById('recLightSelect'),
    recDirBtns: document.querySelectorAll('.rec-dir-btn'),
    btnRecNearest: document.getElementById('btnRecNearest'),
    btnNewLightFromGps: document.getElementById('btnNewLightFromGps'),
    recStateBadge: document.getElementById('recStateBadge'),
    recTimer: document.getElementById('recTimer'),
    recMeasuredRed: document.getElementById('recMeasuredRed'),
    recMeasuredGreen: document.getElementById('recMeasuredGreen'),
    btnTapRed: document.getElementById('btnTapRed'),
    btnTapGreen: document.getElementById('btnTapGreen'),
    btnRecReset: document.getElementById('btnRecReset'),
    btnRecSave: document.getElementById('btnRecSave'),
    recInputRed: document.getElementById('recInputRed'),
    recInputGreen: document.getElementById('recInputGreen'),
    btnSetLightGpsHere: document.getElementById('btnSetLightGpsHere'),
    btnSaveManualDurations: document.getElementById('btnSaveManualDurations'),

    corridorTrack: document.getElementById('corridorTrack'),
    lightSearch: document.getElementById('lightSearch'),
    lightSort: document.getElementById('lightSort'),
    lightsList: document.getElementById('lightsList'),
    btnAddLightModal: document.getElementById('btnAddLightModal'),
    btnExportJson: document.getElementById('btnExportJson'),
    inputImportJson: document.getElementById('inputImportJson'),
    btnResetDefaults: document.getElementById('btnResetDefaults'),

    editModal: document.getElementById('editModal'),
    modalTitle: document.getElementById('modalTitle'),
    btnCloseModal: document.getElementById('btnCloseModal'),
    editLightForm: document.getElementById('editLightForm'),
    editId: document.getElementById('editId'),
    editName: document.getElementById('editName'),
    editRed: document.getElementById('editRed'),
    editGreen: document.getElementById('editGreen'),
    editRedWest: document.getElementById('editRedWest'),
    editGreenWest: document.getElementById('editGreenWest'),
    editSpeedLimit: document.getElementById('editSpeedLimit'),
    editDirection: document.getElementById('editDirection'),
    editLat: document.getElementById('editLat'),
    editLon: document.getElementById('editLon'),
    editNotes: document.getElementById('editNotes'),
    btnModalFillGps: document.getElementById('btnModalFillGps'),
    btnDeleteLight: document.getElementById('btnDeleteLight'),

    toast: document.getElementById('toast')
  };

  let currentHeroLightId = null;
  let toastTimeout = null;

  function showToast(message) {
    el.toast.textContent = message;
    el.toast.classList.remove('hidden');
    clearTimeout(toastTimeout);
    toastTimeout = setTimeout(() => {
      el.toast.classList.add('hidden');
    }, 2600);
  }

  function getActiveDirection() {
    if (settings.directionMode === 'east' || settings.directionMode === 'west') {
      return settings.directionMode;
    }
    if (gpsState.speedKmh >= 4 && gpsState.headingDeg !== null) {
      lastAutoDir = Engine.detectCorridorDirection(gpsState.headingDeg, lastAutoDir);
    }
    return lastAutoDir;
  }

  function formatDist(meters) {
    if (meters === null || meters === undefined || Number.isNaN(meters)) return '— m';
    if (meters >= 1000) return `${(meters / 1000).toFixed(2)} km`;
    return `${Math.round(meters)} m`;
  }

  function ensureLightPhases(light) {
    if (!light.phases) {
      light.phases = {
        east: {
          redSec: Number(light.redSec) || 40,
          greenSec: Number(light.greenSec) || 30,
          anchorTimestamp: light.anchorTimestamp || null
        },
        west: {
          redSec: Number(light.redSec) || 40,
          greenSec: Number(light.greenSec) || 30,
          anchorTimestamp: light.anchorTimestamp || null
        }
      };
    }
    return light.phases;
  }

  function syncLightNow(lightId, phase) {
    const idx = lights.findIndex((l) => l.id === lightId);
    if (idx === -1) return;
    const now = Date.now();
    const light = lights[idx];
    const activeDir = getActiveDirection();
    const phases = ensureLightPhases(light);
    const dirPhase = phases[activeDir];
    const corridorSyncEnabled = settings.corridorSync !== false;
    const anchorShiftMs = corridorSyncEnabled
      ? Engine.computePhaseShiftMs(light, phase, now, activeDir)
      : 0;

    const newAnchor = phase === 'green'
      ? now
      : now - (Number(dirPhase.greenSec) || 30) * 1000;

    dirPhase.anchorTimestamp = newAnchor;
    light.anchorTimestamp = newAnchor;
    light.isTemplate = false;
    light.lastSyncedAt = now;

    let shiftedOthers = 0;
    if (corridorSyncEnabled && anchorShiftMs !== 0) {
      for (const other of lights) {
        if (other.id !== light.id) {
          const otherPhases = ensureLightPhases(other);
          const targetOther = otherPhases[activeDir];
          if (targetOther.anchorTimestamp) {
            targetOther.anchorTimestamp += anchorShiftMs;
            if (activeDir === 'east') other.anchorTimestamp = targetOther.anchorTimestamp;
            shiftedOthers++;
          }
        }
      }
    }

    Data.saveLights(lights);
    renderAll();

    const phaseLabel = phase === 'green' ? 'GRÜN' : 'ROT';
    if (corridorSyncEnabled && shiftedOthers > 0) {
      const shiftSec = Math.round(-anchorShiftMs / 1000);
      const sign = shiftSec > 0 ? `+${shiftSec}` : `${shiftSec}`;
      showToast(`🔗 Block-Sync (${phaseLabel}): Alle ${shiftedOthers + 1} Ampeln um ${sign} s angepasst!`);
    } else {
      showToast(`${light.name}: Jetzt ${phaseLabel} synchronisiert!`);
    }
  }

  // ---- GPS Tracker Setup ----
  const tracker = new GpsTracker(
    (update) => {
      gpsState = update;
      el.alertBanner.classList.add('hidden');
      if (update.isSimulated) {
        el.gpsDot.className = 'brand-dot ok';
        el.gpsText.textContent = 'Demo-Modus (simulierte B304-Fahrt)';
      } else {
        el.gpsDot.className = 'brand-dot ok';
        const acc = update.accuracyM ? `±${Math.round(update.accuracyM)}m` : 'aktiv';
        el.gpsText.textContent = `GPS aktiv (${acc})`;
      }
      renderHud();
      renderCorridorStrip();
    },
    (err) => {
      el.gpsDot.className = 'brand-dot err';
      el.gpsText.textContent = 'GPS Hinweis';
      el.alertBanner.textContent = err.message;
      el.alertBanner.classList.remove('hidden');
    }
  );

  // ---- Rendering: Drive HUD ----
  function renderHud() {
    const now = Date.now();
    const activeDir = getActiveDirection();

    // Update Auto-Button label to show detected direction
    const autoBtn = document.getElementById('dirAuto');
    autoBtn.textContent = `Auto (${activeDir === 'east' ? '→ Ost' : '← West'})`;

    el.hudSpeed.textContent = Math.round(gpsState.speedKmh || 0);

    const userPos = gpsState.lat !== null ? { lat: gpsState.lat, lon: gpsState.lon } : null;
    const upcoming = Engine.getUpcomingLights(lights, userPos, activeDir, gpsState.headingDeg);

    if (!upcoming.length) {
      currentHeroLightId = null;
      el.heroName.textContent = 'Keine Ampel vorhanden';
      return;
    }

    const primary = upcoming[0];
    const light = primary.light;
    currentHeroLightId = light.id;

    const state = Engine.getLightStateAt(light, now, activeDir);
    const gw = Engine.computeGreenWave(light, primary.distance ?? 200, gpsState.speedKmh || 0, now, activeDir);

    el.heroEyebrow.textContent = primary.distance !== null && primary.distance <= 35
      ? 'AKTUELLE AMPEL'
      : 'NÄCHSTE AMPEL VORAUS';
    el.heroName.textContent = light.name;
    el.heroMeta.textContent = `${light.area || 'B304'} · Tempo ${light.speedLimitKmh || 50} km/h${light.isTemplate ? ' · Vorlage' : ''}`;
    el.heroDistance.textContent = formatDist(primary.distance);

    // Lamp & Phase visuals
    el.heroCard.classList.remove('is-green', 'is-red', 'is-yellow');
    const lamps = el.heroLamp.querySelectorAll('.lamp');
    lamps.forEach((l) => l.classList.remove('on'));

    el.heroPhaseLabel.className = 'phase-label';
    el.heroProgress.className = 'cycle-progress-fill';

    if (state.known) {
      if (state.phase === 'green') {
        el.heroCard.classList.add('is-green');
        el.heroLamp.querySelector('.lamp.green').classList.add('on');
        el.heroPhaseLabel.textContent = 'GRÜN';
        el.heroPhaseLabel.classList.add('green');
        el.heroProgress.classList.add('green');
      } else if (state.phase === 'yellow') {
        el.heroCard.classList.add('is-yellow');
        el.heroLamp.querySelector('.lamp.yellow').classList.add('on');
        el.heroPhaseLabel.textContent = 'BALD ROT';
        el.heroPhaseLabel.classList.add('yellow');
        el.heroProgress.classList.add('yellow');
      } else {
        el.heroCard.classList.add('is-red');
        el.heroLamp.querySelector('.lamp.red').classList.add('on');
        el.heroPhaseLabel.textContent = 'ROT';
        el.heroPhaseLabel.classList.add('red');
        el.heroProgress.classList.add('red');
      }
      el.heroCountdown.innerHTML = `${Math.ceil(state.remainingSec)}<span class="sec-unit">s</span>`;
      el.heroProgress.style.width = `${Math.min(100, Math.max(0, state.progressPct)).toFixed(1)}%`;
      el.heroCycleInfo.textContent = `Grün ${state.greenSec}s · Rot ${state.redSec}s · Zyklus ${state.cycleSec}s`;
    } else {
      el.heroPhaseLabel.textContent = 'NICHT EINGEMESSEN';
      el.heroCountdown.innerHTML = `--<span class="sec-unit">s</span>`;
      el.heroProgress.style.width = '0%';
      el.heroCycleInfo.textContent = 'Zyklus noch unbekannt';
    }

    el.greenWaveBox.className = `green-wave-box ${gw.status}`;
    el.gwIcon.textContent = gw.icon;
    el.gwHeadline.textContent = gw.headline;
    el.gwDetail.textContent = gw.detail;

    el.heroTemplateHint.textContent = light.isTemplate
      ? 'Hinweis: Start-Vorlage aktiv – einfach beim nächsten Wechsel 1× auf Sync tippen!'
      : 'Sync aktiv – falls die Ampel umgeschaltet hat, jederzeit mit 1 Tipp korrigieren.';

    // Render nächste 4 Ampeln darunter
    const nextOnes = upcoming.slice(1, 5);
    el.upcomingList.innerHTML = '';
    for (const item of nextOnes) {
      const l = item.light;
      const st = Engine.getLightStateAt(l, now, activeDir);
      const speedEval = gpsState.speedKmh >= 8 ? gpsState.speedKmh : (l.speedLimitKmh || 50);
      const etaSec = item.distance !== null ? Math.round(item.distance / (speedEval / 3.6)) : null;
      const arrSt = etaSec !== null ? Engine.getLightStateAt(l, now + etaSec * 1000, activeDir) : null;

      const row = document.createElement('div');
      row.className = 'upcoming-item';

      const arrText = arrSt && arrSt.known
        ? `Ankunft in ~${etaSec}s: ${arrSt.isGreenWindow ? '🟢 Grün' : '🔴 Rot'}`
        : `Zyklus: ${l.greenSec}s Grün / ${l.redSec}s Rot`;

      const pillClass = st.known ? st.phase : 'red';
      const pillLabel = st.known
        ? `${st.isGreenWindow ? 'GRÜN' : 'ROT'} ${Math.ceil(st.remainingSec)}s`
        : '—';

      row.innerHTML = `
        <div class="up-left">
          <div class="up-name">${escapeHtml(l.name)}</div>
          <div class="up-sub">${formatDist(item.distance)} · ${arrText}</div>
        </div>
        <div class="up-right">
          <span class="phase-pill ${pillClass}">${pillLabel}</span>
          <button class="mini-sync-btn" data-sync-green="${l.id}" title="Jetzt auf Grün setzen">⚡</button>
        </div>
      `;
      el.upcomingList.appendChild(row);
    }
  }

  // ---- Rendering: Corridor Strip & Ampel-Liste ----
  function renderCorridorStrip() {
    const now = Date.now();
    const activeDir = getActiveDirection();
    const minLon = 11.662;
    const maxLon = 11.850;
    const track = el.corridorTrack;
    track.innerHTML = '';

    for (const l of lights) {
      const pct = Math.max(3, Math.min(97, ((l.lon - minLon) / (maxLon - minLon)) * 100));
      const st = Engine.getLightStateAt(l, now, activeDir);
      const dot = document.createElement('span');
      dot.className = `corridor-dot ${st.known ? st.phase : 'red'}`;
      dot.style.left = `${pct}%`;
      dot.title = l.name;
      track.appendChild(dot);
    }

    if (gpsState.lon !== null) {
      const carPct = Math.max(2, Math.min(98, ((gpsState.lon - minLon) / (maxLon - minLon)) * 100));
      const car = document.createElement('span');
      car.className = 'corridor-car';
      car.style.left = `${carPct}%`;
      car.title = 'Deine Position';
      track.appendChild(car);
    }
  }

  function renderLightsList() {
    const query = (el.lightSearch.value || '').trim().toLowerCase();
    const sortMode = el.lightSort.value;
    const userPos = gpsState.lat !== null ? { lat: gpsState.lat, lon: gpsState.lon } : null;

    let items = lights.map((l) => ({
      light: l,
      distance: userPos ? Engine.haversineMeters(userPos.lat, userPos.lon, l.lat, l.lon) : null
    }));

    if (query) {
      items = items.filter(
        ({ light }) =>
          light.name.toLowerCase().includes(query) ||
          (light.area || '').toLowerCase().includes(query) ||
          (light.notes || '').toLowerCase().includes(query)
      );
    }

    if (sortMode === 'distance' && userPos) {
      items.sort((a, b) => a.distance - b.distance);
    } else {
      items.sort((a, b) => a.light.lon - b.light.lon);
    }

    const now = Date.now();
    const activeDir = getActiveDirection();
    el.lightsList.innerHTML = '';

    for (const { light, distance } of items) {
      const st = Engine.getLightStateAt(light, now, activeDir);
      const tEast = Engine.getDirectionalTiming(light, 'east');
      const tWest = Engine.getDirectionalTiming(light, 'west');
      const sameDurations = tEast.redSec === tWest.redSec && tEast.greenSec === tWest.greenSec;
      const timingSummary = sameDurations
        ? `Rot ${tEast.redSec}s / Grün ${tEast.greenSec}s`
        : `→ ${tEast.redSec}/${tEast.greenSec}s · ← ${tWest.redSec}/${tWest.greenSec}s`;

      const card = document.createElement('div');
      card.className = 'light-card';

      const pillClass = st.known ? st.phase : 'red';
      const pillText = st.known
        ? `${st.isGreenWindow ? 'GRÜN' : 'ROT'} ${Math.ceil(st.remainingSec)}s`
        : '—';

      card.innerHTML = `
        <div class="light-card-top">
          <div>
            <div class="light-card-title">
              ${escapeHtml(light.name)}
              ${light.isTemplate ? '<span class="template-tag">Vorlage</span>' : ''}
            </div>
            <div class="light-card-meta">
              ${escapeHtml(light.area || 'B304')} · ${timingSummary} · ${light.speedLimitKmh || 50} km/h
              ${distance !== null ? ` · ${formatDist(distance)}` : ''}
            </div>
          </div>
          <span class="phase-pill ${pillClass}">${pillText}</span>
        </div>
        <div class="light-card-actions">
          <button data-sync-green="${light.id}">⚡ Jetzt GRÜN</button>
          <button data-set-gps="${light.id}">📍 GPS hier</button>
          <button data-edit-light="${light.id}">✏️ Bearbeiten</button>
        </div>
      `;
      el.lightsList.appendChild(card);
    }
  }

  function populateRecorderSelect(selectedId) {
    const prev = selectedId || el.recLightSelect.value;
    el.recLightSelect.innerHTML = '';
    const sorted = [...lights].sort((a, b) => a.lon - b.lon);
    for (const l of sorted) {
      const opt = document.createElement('option');
      opt.value = l.id;
      opt.textContent = `${l.name} (${l.redSec}s/${l.greenSec}s)`;
      el.recLightSelect.appendChild(opt);
    }
    if (prev && sorted.some((l) => l.id === prev)) {
      el.recLightSelect.value = prev;
    }
    syncRecorderInputsWithSelection();
  }

  function syncRecorderInputsWithSelection() {
    const light = lights.find((l) => l.id === el.recLightSelect.value);
    if (!light) return;
    const dir = recorder.direction === 'west' ? 'west' : 'east';
    const timing = Engine.getDirectionalTiming(light, dir);
    el.recInputRed.value = timing.redSec;
    el.recInputGreen.value = timing.greenSec;
  }

  function renderAll() {
    renderHud();
    renderCorridorStrip();
    renderLightsList();
    populateRecorderSelect();
  }

  // ---- Recorder Logic ----
  function updateRecorderUi() {
    if (recorder.activePhase) {
      const sec = (Date.now() - recorder.phaseStartMs) / 1000;
      el.recTimer.textContent = `${sec.toFixed(1)} s`;
    } else {
      el.recTimer.textContent = '0.0 s';
    }

    el.recMeasuredRed.textContent = recorder.measuredRedSec !== null ? `${recorder.measuredRedSec} s` : '— s';
    el.recMeasuredGreen.textContent = recorder.measuredGreenSec !== null ? `${recorder.measuredGreenSec} s` : '— s';
    el.btnRecSave.disabled = recorder.measuredRedSec === null && recorder.measuredGreenSec === null;
  }

  function tapPhase(phase) {
    const now = Date.now();
    if (recorder.activePhase && recorder.activePhase !== phase) {
      const duration = Math.max(3, Math.round((now - recorder.phaseStartMs) / 1000));
      if (recorder.activePhase === 'red') {
        recorder.measuredRedSec = duration;
        el.recInputRed.value = duration;
      } else {
        recorder.measuredGreenSec = duration;
        el.recInputGreen.value = duration;
      }
    }

    recorder.activePhase = phase;
    recorder.phaseStartMs = now;
    if (phase === 'green') {
      recorder.anchorGreenMs = now;
      el.recStateBadge.textContent = 'Misst GRÜN…';
      el.recStateBadge.className = 'rec-badge green';
    } else {
      el.recStateBadge.textContent = 'Misst ROT…';
      el.recStateBadge.className = 'rec-badge red';
    }
    updateRecorderUi();
  }

  function resetRecorder() {
    recorder.activePhase = null;
    recorder.phaseStartMs = 0;
    recorder.measuredRedSec = null;
    recorder.measuredGreenSec = null;
    recorder.anchorGreenMs = null;
    el.recStateBadge.textContent = 'Bereit';
    el.recStateBadge.className = 'rec-badge';
    updateRecorderUi();
  }

  // ---- Modal Logic ----
  function openEditModal(light) {
    if (light) {
      const tEast = Engine.getDirectionalTiming(light, 'east');
      const tWest = Engine.getDirectionalTiming(light, 'west');
      el.modalTitle.textContent = 'Ampel bearbeiten';
      el.editId.value = light.id;
      el.editName.value = light.name;
      el.editRed.value = tEast.redSec;
      el.editGreen.value = tEast.greenSec;
      el.editRedWest.value = tWest.redSec;
      el.editGreenWest.value = tWest.greenSec;
      el.editSpeedLimit.value = light.speedLimitKmh || 50;
      el.editDirection.value = light.direction || 'both';
      el.editLat.value = light.lat;
      el.editLon.value = light.lon;
      el.editNotes.value = light.notes || '';
      el.btnDeleteLight.classList.remove('hidden');
    } else {
      el.modalTitle.textContent = 'Neue Ampel anlegen';
      el.editId.value = '';
      el.editName.value = '';
      el.editRed.value = 40;
      el.editGreen.value = 30;
      el.editRedWest.value = 40;
      el.editGreenWest.value = 30;
      el.editSpeedLimit.value = 50;
      el.editDirection.value = 'both';
      el.editLat.value = gpsState.lat !== null ? gpsState.lat.toFixed(6) : '48.109500';
      el.editLon.value = gpsState.lon !== null ? gpsState.lon.toFixed(6) : '11.738000';
      el.editNotes.value = '';
      el.btnDeleteLight.classList.add('hidden');
    }
    el.editModal.classList.remove('hidden');
  }

  function closeModal() {
    el.editModal.classList.add('hidden');
  }

  // ---- Wake Lock ----
  async function toggleWakeLock() {
    if (!('wakeLock' in navigator)) {
      showToast('Wake Lock in diesem Browser nicht unterstützt.');
      return;
    }
    try {
      if (wakeLock) {
        await wakeLock.release();
        wakeLock = null;
        el.btnWakeLock.classList.remove('active');
        el.wakeLabel.textContent = '☀️ Wach';
        showToast('Display-Sperre wieder normal.');
      } else {
        wakeLock = await navigator.wakeLock.request('screen');
        wakeLock.addEventListener('release', () => {
          wakeLock = null;
          el.btnWakeLock.classList.remove('active');
          el.wakeLabel.textContent = '☀️ Wach';
        });
        el.btnWakeLock.classList.add('active');
        el.wakeLabel.textContent = '☀️ Aktiv';
        showToast('Display bleibt während der Fahrt wach.');
      }
    } catch (_) {
      showToast('Display-Wachhalten konnte nicht aktiviert werden.');
    }
  }

  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  // ---- Event Listeners ----
  document.querySelectorAll('.tab-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.tab-btn').forEach((b) => b.classList.remove('active'));
      document.querySelectorAll('.tab-panel').forEach((p) => p.classList.remove('active'));
      btn.classList.add('active');
      document.getElementById(`panel-${btn.dataset.tab}`).classList.add('active');
    });
  });

  el.dirBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      el.dirBtns.forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      settings.directionMode = btn.dataset.dir;
      Data.saveSettings(settings);
      if (settings.directionMode !== 'auto') {
        tracker.setSimDirection(settings.directionMode);
      }
      renderHud();
    });
  });

  // Restore saved direction button state & corridor sync toggle
  el.dirBtns.forEach((b) => {
    b.classList.toggle('active', b.dataset.dir === (settings.directionMode || 'auto'));
  });
  el.chkCorridorSync.checked = settings.corridorSync !== false;
  el.chkCorridorSync.addEventListener('change', () => {
    settings.corridorSync = el.chkCorridorSync.checked;
    Data.saveSettings(settings);
    showToast(
      settings.corridorSync
        ? '🔗 Korridor-Sync aktiv (alle Ampeln ziehen mit)'
        : 'Einzel-Sync aktiv (nur gewählte Ampel)'
    );
  });

  el.btnToggleSim.addEventListener('click', () => {
    const nextSim = !tracker.simMode;
    el.btnToggleSim.classList.toggle('active', nextSim);
    el.simLabel.textContent = nextSim ? 'Demo AN' : 'Demo';
    el.simControls.classList.toggle('hidden', !nextSim);
    tracker.setSimMode(nextSim, settings.directionMode === 'west' ? 'west' : 'east');
    showToast(nextSim ? 'Simulations-Modus gestartet' : 'Echtes GPS wieder aktiv');
  });

  el.simSpeedSlider.addEventListener('input', (e) => {
    const v = Number(e.target.value);
    el.simSpeedVal.textContent = v;
    tracker.setSimSpeed(v);
  });

  el.simPosSlider.addEventListener('input', (e) => {
    const frac = Number(e.target.value) / 1000;
    tracker.setSimProgress(frac);
    el.simPosLabel.textContent = frac < 0.35 ? 'Waldtrudering' : frac < 0.7 ? 'Haar' : 'Vaterstetten';
  });

  el.btnWakeLock.addEventListener('click', toggleWakeLock);

  el.btnHeroSyncGreen.addEventListener('click', () => {
    if (currentHeroLightId) syncLightNow(currentHeroLightId, 'green');
  });

  el.btnHeroSyncRed.addEventListener('click', () => {
    if (currentHeroLightId) syncLightNow(currentHeroLightId, 'red');
  });

  // Delegated sync / edit / GPS clicks
  document.addEventListener('click', (e) => {
    const syncGreenId = e.target.closest('[data-sync-green]')?.dataset.syncGreen;
    if (syncGreenId) {
      syncLightNow(syncGreenId, 'green');
      return;
    }

    const setGpsId = e.target.closest('[data-set-gps]')?.dataset.setGps;
    if (setGpsId) {
      if (gpsState.lat === null) {
        showToast('Noch kein GPS-Fix vorhanden.');
        return;
      }
      const l = lights.find((x) => x.id === setGpsId);
      if (l) {
        l.lat = Number(gpsState.lat.toFixed(6));
        l.lon = Number(gpsState.lon.toFixed(6));
        l.isTemplate = false;
        Data.saveLights(lights);
        renderAll();
        showToast(`${l.name}: Aktuelles GPS gespeichert!`);
      }
      return;
    }

    const editId = e.target.closest('[data-edit-light]')?.dataset.editLight;
    if (editId) {
      const l = lights.find((x) => x.id === editId);
      if (l) openEditModal(l);
    }
  });

  // Recorder controls
  el.recLightSelect.addEventListener('change', syncRecorderInputsWithSelection);

  el.recDirBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      el.recDirBtns.forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      recorder.direction = btn.dataset.recDir;
      syncRecorderInputsWithSelection();
    });
  });

  function applyDirectionDurations(light, dirMode, redSec, greenSec, anchorMs) {
    const phases = ensureLightPhases(light);
    const dirs = dirMode === 'both' ? ['east', 'west'] : [dirMode];
    for (const d of dirs) {
      if (redSec !== null) phases[d].redSec = redSec;
      if (greenSec !== null) phases[d].greenSec = greenSec;
      if (anchorMs !== null) phases[d].anchorTimestamp = anchorMs;
    }
    light.redSec = phases.east.redSec;
    light.greenSec = phases.east.greenSec;
    if (phases.east.anchorTimestamp) light.anchorTimestamp = phases.east.anchorTimestamp;
  }

  el.btnRecNearest.addEventListener('click', () => {
    const userPos = gpsState.lat !== null ? { lat: gpsState.lat, lon: gpsState.lon } : null;
    const nearest = Engine.getNearestLight(lights, userPos);
    if (nearest && nearest.light) {
      el.recLightSelect.value = nearest.light.id;
      syncRecorderInputsWithSelection();
      showToast(`Gewählt: ${nearest.light.name}`);
    }
  });

  el.btnNewLightFromGps.addEventListener('click', () => {
    openEditModal(null);
  });

  el.btnTapRed.addEventListener('click', () => tapPhase('red'));
  el.btnTapGreen.addEventListener('click', () => tapPhase('green'));
  el.btnRecReset.addEventListener('click', resetRecorder);

  el.btnRecSave.addEventListener('click', () => {
    const light = lights.find((l) => l.id === el.recLightSelect.value);
    if (!light) return;
    const redVal = recorder.measuredRedSec !== null ? recorder.measuredRedSec : null;
    const greenVal = recorder.measuredGreenSec !== null ? recorder.measuredGreenSec : null;
    const dirForAnchor = recorder.direction === 'west' ? 'west' : 'east';
    const currentTiming = Engine.getDirectionalTiming(light, dirForAnchor);
    const effectiveGreen = greenVal !== null ? greenVal : currentTiming.greenSec;

    let anchorMs = null;
    if (recorder.anchorGreenMs !== null) {
      anchorMs = recorder.anchorGreenMs;
    } else if (recorder.activePhase === 'red') {
      anchorMs = recorder.phaseStartMs - effectiveGreen * 1000;
    }

    applyDirectionDurations(light, recorder.direction, redVal, greenVal, anchorMs);
    light.isTemplate = false;
    Data.saveLights(lights);
    resetRecorder();
    renderAll();
    const dirLabel = recorder.direction === 'east' ? '→ Vaterstetten' : recorder.direction === 'west' ? '← München' : 'Beide Richtungen';
    showToast(`${light.name} (${dirLabel}): Gemessene Zeiten gespeichert!`);
  });

  document.querySelectorAll('.step-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const target = document.getElementById(btn.dataset.target);
      const step = Number(btn.dataset.step);
      target.value = Math.max(5, Math.min(240, (Number(target.value) || 30) + step));
    });
  });

  el.btnSaveManualDurations.addEventListener('click', () => {
    const light = lights.find((l) => l.id === el.recLightSelect.value);
    if (!light) return;
    const redSec = Math.max(5, Math.min(240, Number(el.recInputRed.value) || 40));
    const greenSec = Math.max(5, Math.min(180, Number(el.recInputGreen.value) || 30));
    applyDirectionDurations(light, recorder.direction, redSec, greenSec, null);
    light.isTemplate = false;
    Data.saveLights(lights);
    renderAll();
    const dirLabel = recorder.direction === 'east' ? '→ Vaterstetten' : recorder.direction === 'west' ? '← München' : 'Beide Richtungen';
    showToast(`${light.name} (${dirLabel}): ${redSec}s Rot / ${greenSec}s Grün gespeichert.`);
  });

  el.btnSetLightGpsHere.addEventListener('click', () => {
    const light = lights.find((l) => l.id === el.recLightSelect.value);
    if (!light) return;
    if (gpsState.lat === null) {
      showToast('Kein GPS-Signal verfügbar.');
      return;
    }
    light.lat = Number(gpsState.lat.toFixed(6));
    light.lon = Number(gpsState.lon.toFixed(6));
    light.isTemplate = false;
    Data.saveLights(lights);
    renderAll();
    showToast(`${light.name}: Aktuelle GPS-Position gesetzt.`);
  });

  // Lights list controls
  el.lightSearch.addEventListener('input', renderLightsList);
  el.lightSort.addEventListener('change', renderLightsList);
  el.btnAddLightModal.addEventListener('click', () => openEditModal(null));
  el.btnCloseModal.addEventListener('click', closeModal);

  el.btnModalFillGps.addEventListener('click', () => {
    if (gpsState.lat === null) {
      showToast('Aktuell kein GPS-Signal vorhanden.');
      return;
    }
    el.editLat.value = gpsState.lat.toFixed(6);
    el.editLon.value = gpsState.lon.toFixed(6);
    showToast('GPS-Koordinaten übernommen.');
  });

  el.editLightForm.addEventListener('submit', (e) => {
    e.preventDefault();
    const id = el.editId.value;
    const eastRed = Math.max(5, Number(el.editRed.value) || 40);
    const eastGreen = Math.max(5, Number(el.editGreen.value) || 30);
    const westRed = Math.max(5, Number(el.editRedWest.value) || eastRed);
    const westGreen = Math.max(5, Number(el.editGreenWest.value) || eastGreen);

    const payload = {
      name: el.editName.value.trim(),
      redSec: eastRed,
      greenSec: eastGreen,
      speedLimitKmh: Math.max(20, Number(el.editSpeedLimit.value) || 50),
      direction: el.editDirection.value,
      lat: Number(el.editLat.value),
      lon: Number(el.editLon.value),
      notes: el.editNotes.value.trim(),
      isTemplate: false
    };

    if (id) {
      const existing = lights.find((l) => l.id === id);
      if (existing) {
        Object.assign(existing, payload);
        const phases = ensureLightPhases(existing);
        phases.east.redSec = eastRed;
        phases.east.greenSec = eastGreen;
        phases.west.redSec = westRed;
        phases.west.greenSec = westGreen;
      }
      showToast('Ampel aktualisiert.');
    } else {
      const now = Date.now();
      lights.push({
        id: `custom-${now}`,
        area: 'B304 / Eigene',
        anchorTimestamp: now,
        phases: {
          east: { redSec: eastRed, greenSec: eastGreen, anchorTimestamp: now },
          west: { redSec: westRed, greenSec: westGreen, anchorTimestamp: now }
        },
        ...payload
      });
      showToast('Neue Ampel angelegt!');
    }
    Data.saveLights(lights);
    closeModal();
    renderAll();
  });

  el.btnDeleteLight.addEventListener('click', () => {
    const id = el.editId.value;
    if (!id) return;
    lights = lights.filter((l) => l.id !== id);
    Data.saveLights(lights);
    closeModal();
    renderAll();
    showToast('Ampel gelöscht.');
  });

  // Export / Import / Reset
  el.btnExportJson.addEventListener('click', () => {
    const blob = new Blob([JSON.stringify(lights, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `ampelwelle-b304-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  });

  el.inputImportJson.addEventListener('change', (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result));
        if (Array.isArray(parsed) && parsed.length > 0 && parsed[0].lat) {
          lights = parsed;
          Data.saveLights(lights);
          renderAll();
          showToast(`${parsed.length} Ampeln importiert!`);
        } else {
          showToast('Ungültiges Ampel-JSON.');
        }
      } catch (_) {
        showToast('Fehler beim Lesen der JSON-Datei.');
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  });

  el.btnResetDefaults.addEventListener('click', () => {
    if (!confirm('Alle Ampeln auf die B304-Startvorlage zurücksetzen?')) return;
    lights = Data.resetLightsToDefaults();
    renderAll();
    showToast('B304-Vorlage wiederhergestellt.');
  });

  // Service Worker Registration
  if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) {
    navigator.serviceWorker.register('./sw.js').catch((err) => {
      console.warn('Service Worker Fehler:', err);
    });
  }

  // Live 250ms Tick für flüssige Countdowns & Stoppuhr
  setInterval(() => {
    renderHud();
    if (recorder.activePhase) {
      updateRecorderUi();
    }
  }, 250);

  // Langsamerer Refresh für Liste & Strip
  setInterval(() => {
    renderCorridorStrip();
    if (document.getElementById('panel-lights').classList.contains('active')) {
      renderLightsList();
    }
  }, 1000);

  // Init
  renderAll();
  tracker.startRealGps();
})();
