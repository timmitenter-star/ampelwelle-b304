(function (global) {
  'use strict';

  const STORAGE_KEY = 'ampelwelle_b304_lights_v1';
  const SETTINGS_KEY = 'ampelwelle_b304_settings_v1';

  /**
   * Voreingestellte Kreuzungen entlang der Wasserburger Landstraße / B304
   * von München-Waldtrudering über Haar bis Vaterstetten (West -> Ost).
   * Koordinaten & Phasen sind editierbare Startvorlagen und können vor Ort
   * mit 1 Tipp ("Aktuelles GPS" / "Jetzt GRÜN") exakt eingemessen werden.
   */
  function createDefaultLights() {
    const now = Date.now();
    return [
      {
        id: 'b304-friedenspromenade',
        name: 'Wasserburger Landstr. / Friedenspromenade',
        area: 'Waldtrudering',
        lat: 48.1180,
        lon: 11.6660,
        redSec: 42,
        greenSec: 34,
        speedLimitKmh: 50,
        direction: 'both',
        anchorTimestamp: now - 12000,
        isTemplate: true,
        notes: 'Vorlage – vor Ort per GPS & Sync bestätigen'
      },
      {
        id: 'b304-jagdhorn',
        name: 'Wasserburger Landstr. / Jagdhornstraße',
        area: 'Waldtrudering',
        lat: 48.1120,
        lon: 11.7040,
        redSec: 38,
        greenSec: 32,
        speedLimitKmh: 50,
        direction: 'both',
        anchorTimestamp: now - 28000,
        isTemplate: true,
        notes: 'Vorlage – vor Ort per GPS & Sync bestätigen'
      },
      {
        id: 'b304-kameruner',
        name: 'Wasserburger Landstr. / Kameruner Straße',
        area: 'Waldtrudering / Haar',
        lat: 48.1086,
        lon: 11.7119,
        redSec: 40,
        greenSec: 32,
        speedLimitKmh: 50,
        direction: 'both',
        anchorTimestamp: now - 5000,
        isTemplate: true,
        notes: 'Stadtgrenze München / Haar'
      },
      {
        id: 'b304-haar-vocke',
        name: 'Wasserburger Str. / Vockestr. & Kirchenstr.',
        area: 'Haar Ortsmitte',
        lat: 48.1095,
        lon: 11.7380,
        redSec: 45,
        greenSec: 30,
        speedLimitKmh: 50,
        direction: 'both',
        anchorTimestamp: now - 48000,
        isTemplate: true,
        notes: 'Vorlage – Ortskern Haar'
      },
      {
        id: 'b304-haar-leib',
        name: 'Wasserburger Str. / Bahnhofstr. & Leibstr.',
        area: 'Haar Zentrum Ost',
        lat: 48.1085,
        lon: 11.7440,
        redSec: 40,
        greenSec: 32,
        speedLimitKmh: 50,
        direction: 'both',
        anchorTimestamp: now - 16000,
        isTemplate: true,
        notes: 'Vorlage – Haar Bahnhof/Leibstraße'
      },
      {
        id: 'b304-b471',
        name: 'B304 / B471 (Anschluss Haar / A99)',
        area: 'Haar Ost',
        lat: 48.1060,
        lon: 11.7725,
        redSec: 48,
        greenSec: 36,
        speedLimitKmh: 70,
        direction: 'both',
        anchorTimestamp: now - 56000,
        isTemplate: true,
        notes: 'Große Kreuzung B304 / B471'
      },
      {
        id: 'b304-waldbrunner',
        name: 'B304 / Waldbrunner Straße',
        area: 'Neukeferloh',
        lat: 48.1045,
        lon: 11.8150,
        redSec: 42,
        greenSec: 34,
        speedLimitKmh: 70,
        direction: 'both',
        anchorTimestamp: now - 22000,
        isTemplate: true,
        notes: 'Vorlage – Abzweig Neukeferloh'
      },
      {
        id: 'b304-rosenhof',
        name: 'B304 / Karl-Böhm-Str. (Rosenhofkreuzung)',
        area: 'Vaterstetten / Baldham',
        lat: 48.1030,
        lon: 11.8450,
        redSec: 46,
        greenSec: 34,
        speedLimitKmh: 60,
        direction: 'both',
        anchorTimestamp: now - 37000,
        isTemplate: true,
        notes: 'Vorlage – Kreuzung Vaterstetten/Baldham'
      }
    ];
  }

  function loadLights() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) {
        const defaults = createDefaultLights();
        saveLights(defaults);
        return defaults;
      }
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length > 0) {
        return parsed;
      }
    } catch (err) {
      console.warn('Fehler beim Laden der Ampeln:', err);
    }
    const defaults = createDefaultLights();
    saveLights(defaults);
    return defaults;
  }

  function saveLights(lights) {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(lights));
    } catch (err) {
      console.warn('Fehler beim Speichern der Ampeln:', err);
    }
  }

  function resetLightsToDefaults() {
    const defaults = createDefaultLights();
    saveLights(defaults);
    return defaults;
  }

  function loadSettings() {
    try {
      const raw = localStorage.getItem(SETTINGS_KEY);
      if (raw) {
        return Object.assign({ directionMode: 'auto', corridorSync: true }, JSON.parse(raw));
      }
    } catch (_) {}
    return { directionMode: 'auto', corridorSync: true };
  }

  function saveSettings(settings) {
    try {
      localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
    } catch (_) {}
  }

  global.AmpelData = {
    createDefaultLights,
    loadLights,
    saveLights,
    resetLightsToDefaults,
    loadSettings,
    saveSettings
  };
})(window);
