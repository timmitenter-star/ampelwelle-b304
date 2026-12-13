(function (global) {
  'use strict';

  const EARTH_RADIUS_M = 6371000;
  const TO_RAD = Math.PI / 180;
  const TO_DEG = 180 / Math.PI;

  function haversineMeters(lat1, lon1, lat2, lon2) {
    const dLat = (lat2 - lat1) * TO_RAD;
    const dLon = (lon2 - lon1) * TO_RAD;
    const a =
      Math.sin(dLat / 2) * Math.sin(dLat / 2) +
      Math.cos(lat1 * TO_RAD) * Math.cos(lat2 * TO_RAD) *
      Math.sin(dLon / 2) * Math.sin(dLon / 2);
    const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
    return EARTH_RADIUS_M * c;
  }

  function bearingDegrees(lat1, lon1, lat2, lon2) {
    const phi1 = lat1 * TO_RAD;
    const phi2 = lat2 * TO_RAD;
    const dLon = (lon2 - lon1) * TO_RAD;
    const y = Math.sin(dLon) * Math.cos(phi2);
    const x =
      Math.cos(phi1) * Math.sin(phi2) -
      Math.sin(phi1) * Math.cos(phi2) * Math.cos(dLon);
    return ((Math.atan2(y, x) * TO_DEG) + 360) % 360;
  }

  function angleDiffDeg(a, b) {
    return Math.abs(((a - b + 540) % 360) - 180);
  }

  /**
   * Erkennt Fahrtrichtung entlang der B304 (Ost = Richtung Vaterstetten ~98°, West = Waldtrudering ~278°).
   */
  function detectCorridorDirection(headingDeg, fallbackDir) {
    if (typeof headingDeg === 'number' && !Number.isNaN(headingDeg)) {
      if (headingDeg >= 15 && headingDeg <= 165) return 'east';
      if (headingDeg >= 195 && headingDeg <= 345) return 'west';
    }
    return fallbackDir || 'east';
  }

  /**
   * Liefert Rot-/Grün-Zeiten und Anker-Zeitstempel für eine Richtung ('east' | 'west').
   */
  function getDirectionalTiming(light, dir) {
    const d = dir === 'west' ? 'west' : 'east';
    const p = light.phases && light.phases[d];
    if (p) {
      return {
        greenSec: Math.max(1, Number(p.greenSec) || Number(light.greenSec) || 30),
        redSec: Math.max(1, Number(p.redSec) || Number(light.redSec) || 40),
        anchorTimestamp: p.anchorTimestamp !== undefined ? p.anchorTimestamp : light.anchorTimestamp
      };
    }
    return {
      greenSec: Math.max(1, Number(light.greenSec) || 30),
      redSec: Math.max(1, Number(light.redSec) || 40),
      anchorTimestamp: light.anchorTimestamp
    };
  }

  /**
   * Berechnet aktuellen Status (rot/gelb/grün) einer Ampel zu Zeitstempel tMs für Richtung dir.
   */
  function getLightStateAt(light, tMs, dir) {
    const timing = getDirectionalTiming(light, dir);
    const greenSec = timing.greenSec;
    const redSec = timing.redSec;
    const cycleSec = greenSec + redSec;

    if (!timing.anchorTimestamp) {
      return {
        known: false,
        phase: 'unknown',
        remainingSec: 0,
        cycleSec,
        greenSec,
        redSec,
        posInCycleSec: 0,
        progressPct: 0
      };
    }

    const elapsedSec = (tMs - timing.anchorTimestamp) / 1000;
    const pos = ((elapsedSec % cycleSec) + cycleSec) % cycleSec;

    if (pos < greenSec) {
      const remainingSec = greenSec - pos;
      const isYellowSoon = remainingSec <= 3.0;
      return {
        known: true,
        phase: isYellowSoon ? 'yellow' : 'green',
        isGreenWindow: true,
        remainingSec,
        cycleSec,
        greenSec,
        redSec,
        posInCycleSec: pos,
        progressPct: (pos / greenSec) * 100
      };
    }

    const remainingSec = cycleSec - pos;
    return {
      known: true,
      phase: 'red',
      isGreenWindow: false,
      remainingSec,
      cycleSec,
      greenSec,
      redSec,
      posInCycleSec: pos,
      progressPct: ((pos - greenSec) / redSec) * 100
    };
  }

  /**
   * Berechnet Empfehlung für die Grüne Welle zur nächsten Ampel.
   */
  function computeGreenWave(light, distMeters, currentSpeedKmh, nowMs, dir) {
    const stateNow = getLightStateAt(light, nowMs, dir);
    if (!stateNow.known) {
      return {
        status: 'unknown',
        icon: '⏱️',
        headline: 'Noch keine Zeiten erfasst',
        detail: 'Tippe auf "Jetzt GRÜN" oder erfasse die Phasen im Messen-Tab.'
      };
    }

    const vMax = Math.max(30, Number(light.speedLimitKmh) || 50);
    const vMin = 25;

    if (distMeters <= 30) {
      if (stateNow.isGreenWindow) {
        return {
          status: 'hit',
          icon: '🟢',
          headline: `Direkt an Ampel – noch ${Math.ceil(stateNow.remainingSec)}s GRÜN`,
          detail: 'Bei Grün sicher durchfahren (oder 1× Sync tippen, falls abweichend).'
        };
      }
      return {
        status: 'red',
        icon: '🔴',
        headline: `An der Haltelinie – noch ${Math.ceil(stateNow.remainingSec)}s ROT`,
        detail: 'Startet bald auf Grün. Falls schon Grün: "Jetzt GRÜN (Sync)" tippen.'
      };
    }

    const moving = currentSpeedKmh >= 8;
    const evalSpeed = moving ? currentSpeedKmh : Math.min(vMax, 50);
    const etaSec = distMeters / (evalSpeed / 3.6);
    const stateAtArrival = getLightStateAt(light, nowMs + etaSec * 1000, dir);

    // Berechne zukünftige Grün-Fenster ab jetzt [wStart, wEnd] in Sekunden
    const { posInCycleSec, greenSec, cycleSec } = stateNow;
    const windows = [];
    if (posInCycleSec < greenSec) {
      windows.push([0, greenSec - posInCycleSec]);
      windows.push([cycleSec - posInCycleSec, cycleSec - posInCycleSec + greenSec]);
      windows.push([2 * cycleSec - posInCycleSec, 2 * cycleSec - posInCycleSec + greenSec]);
    } else {
      windows.push([cycleSec - posInCycleSec, cycleSec - posInCycleSec + greenSec]);
      windows.push([2 * cycleSec - posInCycleSec, 2 * cycleSec - posInCycleSec + greenSec]);
    }

    let bestRecommendation = null;
    for (let i = 0; i < windows.length; i++) {
      const wStart = windows[i][0];
      const wEnd = windows[i][1];
      const safeEnd = Math.max(wStart + 0.5, wEnd - 1.5);
      if (safeEnd <= 1.0) continue;

      const minSpeed = (distMeters / safeEnd) * 3.6;
      const maxSpeed = wStart > 0.5 ? (distMeters / wStart) * 3.6 : Infinity;

      const low = Math.max(vMin, minSpeed);
      const high = Math.min(vMax, maxSpeed);

      if (low <= high) {
        // Wähle komfortable Zielgeschwindigkeit im gültigen Bereich
        const refSpeed = moving ? currentSpeedKmh : Math.min(vMax, 50);
        let targetSpeed = Math.min(high, Math.max(low, refSpeed));
        // Vermeide genau auf der Kante zu fahren: etwas Richtung Mitte ziehen
        if (high - low >= 6) {
          const mid = (low + high) / 2;
          targetSpeed = Math.round((targetSpeed * 0.6) + (mid * 0.4));
        } else {
          targetSpeed = Math.round(targetSpeed);
        }
        bestRecommendation = {
          low: Math.round(low),
          high: Math.round(high),
          targetSpeed,
          etaAtTargetSec: Math.round(distMeters / (targetSpeed / 3.6))
        };
        break;
      }
    }

    if (moving && stateAtArrival.isGreenWindow && stateAtArrival.remainingSec >= 2) {
      return {
        status: 'hit',
        icon: '✅',
        headline: `Grüne Welle! Tempo ~${Math.round(currentSpeedKmh)} km/h halten`,
        detail: `Ankunft in ${Math.round(etaSec)}s bei GRÜN (noch ${Math.ceil(stateAtArrival.remainingSec)}s Restgrün).`
      };
    }

    if (bestRecommendation) {
      const { low, high, targetSpeed, etaAtTargetSec } = bestRecommendation;
      const rangeText = low === high ? `${targetSpeed} km/h` : `${low}–${high} km/h`;
      if (!moving) {
        return {
          status: 'hit',
          icon: '🌊',
          headline: `Zieltempo für Grüne Welle: ~${targetSpeed} km/h`,
          detail: `Bereich ${rangeText} (Limit ${vMax} km/h) · Ankunft in ca. ${etaAtTargetSec}s bei Grün.`
        };
      }
      if (targetSpeed > currentSpeedKmh + 4) {
        return {
          status: 'speedup',
          icon: '⚡',
          headline: `Auf ~${targetSpeed} km/h (Limit ${vMax}) → noch bei Grün`,
          detail: `Grün-Fenster bei ${rangeText} · Ankunft in ca. ${etaAtTargetSec}s.`
        };
      }
      if (targetSpeed < currentSpeedKmh - 4) {
        return {
          status: 'coast',
          icon: '🌊',
          headline: `Auf ~${targetSpeed} km/h ausrollen → Grüne Welle`,
          detail: `Optimalbereich ${rangeText} · vermeidet Wartezeit an der Ampel.`
        };
      }
      return {
        status: 'hit',
        icon: '✅',
        headline: `~${targetSpeed} km/h ideal für Grüne Welle`,
        detail: `Grün-Fenster bei ${rangeText} · Ankunft in ca. ${etaAtTargetSec}s.`
      };
    }

    return {
      status: 'red',
      icon: '🛑',
      headline: `Ankunft bei Rot (ca. ${Math.ceil(stateAtArrival.remainingSec)}s Wartezeit)`,
      detail: `Entspannt ausrollen – im Tempolimit (${vMax} km/h) ist kein direktes Grün erreichbar.`
    };
  }

  /**
   * Liefert kommende Ampeln in Fahrtrichtung sortiert nach Distanz.
   */
  function getUpcomingLights(lights, userPos, activeDir, headingDeg) {
    if (!userPos) {
      // Fallback ohne GPS: West->Ost bzw. Ost->West sortieren
      const sorted = [...lights].sort((a, b) =>
        activeDir === 'west' ? b.lon - a.lon : a.lon - b.lon
      );
      return sorted.map((light) => ({
        light,
        distance: null,
        bearing: null,
        ahead: true
      }));
    }

    const corridorBearing = activeDir === 'west' ? 278 : 98;
    const refBearing =
      typeof headingDeg === 'number' && !Number.isNaN(headingDeg)
        ? headingDeg
        : corridorBearing;

    const withMetrics = lights
      .filter((l) => l.direction === 'both' || l.direction === activeDir)
      .map((light) => {
        const distance = haversineMeters(userPos.lat, userPos.lon, light.lat, light.lon);
        const bearing = bearingDegrees(userPos.lat, userPos.lon, light.lat, light.lon);
        const diff = angleDiffDeg(bearing, refBearing);
        const ahead = distance <= 40 || diff <= 80;
        return { light, distance, bearing, ahead };
      });

    const aheadLights = withMetrics
      .filter((item) => item.ahead)
      .sort((a, b) => a.distance - b.distance);

    if (aheadLights.length > 0) {
      return aheadLights;
    }

    // Falls keine Ampel mehr voraus (z. B. Korridor-Ende erreicht), zeige nächste nach Distanz
    return withMetrics.sort((a, b) => a.distance - b.distance);
  }

  /**
   * Findet die nächstgelegene Ampel unabhängig von der Richtung.
   */
  function getNearestLight(lights, userPos) {
    if (!lights.length) return null;
    if (!userPos) return { light: lights[0], distance: null };
    let best = null;
    let bestDist = Infinity;
    for (const light of lights) {
      const d = haversineMeters(userPos.lat, userPos.lon, light.lat, light.lon);
      if (d < bestDist) {
        bestDist = d;
        best = light;
      }
    }
    return { light: best, distance: bestDist };
  }

  /**
   * Berechnet die vorzeichenbehaftete Zeitverschiebung (in ms, im Bereich [-Zyklus/2, +Zyklus/2]),
   * um die der anchorTimestamp aller Ampeln im Korridor verschoben werden muss,
   * wenn diese Ampel genau jetzt auf targetPhase ('green' | 'red') springt.
   */
  function computePhaseShiftMs(light, targetPhase, nowMs, dir) {
    const state = getLightStateAt(light, nowMs, dir);
    if (!state.known) return 0;

    const targetPosSec = targetPhase === 'green' ? 0 : state.greenSec;
    let deltaPosSec = targetPosSec - state.posInCycleSec;

    while (deltaPosSec > state.cycleSec / 2) deltaPosSec -= state.cycleSec;
    while (deltaPosSec < -state.cycleSec / 2) deltaPosSec += state.cycleSec;

    // pos = (now - anchor)/1000 -> um pos um +deltaPosSec zu verschieben, sinkt anchor um deltaPosSec
    return Math.round(-deltaPosSec * 1000);
  }

  global.AmpelEngine = {
    haversineMeters,
    bearingDegrees,
    detectCorridorDirection,
    getDirectionalTiming,
    getLightStateAt,
    computeGreenWave,
    getUpcomingLights,
    getNearestLight,
    computePhaseShiftMs
  };
})(window);
