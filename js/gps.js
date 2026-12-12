(function (global) {
  'use strict';

  /**
   * Kapselt iPhone Safari Geolocation (watchPosition) inkl. Geschwindigkeits-Glättung
   * sowie einen eingebauten Simulations-Modus entlang der B304 zum Testen zu Hause.
   */
  class GpsTracker {
    constructor(onUpdate, onError) {
      this.onUpdate = onUpdate;
      this.onError = onError;
      this.watchId = null;
      this.lastFix = null;
      this.smoothedSpeedKmh = 0;
      this.headingDeg = null;
      this.accuracyM = null;

      this.simMode = false;
      this.simTimer = null;
      this.simProgress = 0.12; // 0..1 entlang Waldtrudering -> Vaterstetten
      this.simSpeedKmh = 52;
      this.simDir = 'east';
    }

    startRealGps() {
      if (this.simMode) return;
      if (!('geolocation' in navigator)) {
        this.onError({
          code: 'UNSUPPORTED',
          message: 'Dieser Browser unterstützt kein GPS.'
        });
        return;
      }
      if (!window.isSecureContext && location.hostname !== 'localhost' && location.hostname !== '127.0.0.1') {
        this.onError({
          code: 'INSECURE_CONTEXT',
          message: 'iPhone GPS benötigt HTTPS (z. B. über Netlify Drop oder GitHub Pages). Du kannst solange den Demo-Modus oben testen.'
        });
        return;
      }

      if (this.watchId !== null) {
        navigator.geolocation.clearWatch(this.watchId);
      }

      this.watchId = navigator.geolocation.watchPosition(
        (pos) => this._handlePosition(pos),
        (err) => {
          let msg = 'GPS-Signal nicht verfügbar.';
          if (err.code === 1) {
            msg = 'Standortzugriff verweigert. Bitte in iOS unter Einstellungen → Safari → Standort erlauben.';
          } else if (err.code === 2) {
            msg = 'GPS-Position aktuell nicht ermittelbar (im Gebäude?).';
          } else if (err.code === 3) {
            msg = 'GPS-Timeout – warte auf Satellitenfix…';
          }
          this.onError({ code: err.code, message: msg });
        },
        {
          enableHighAccuracy: true,
          maximumAge: 1000,
          timeout: 10000
        }
      );
    }

    stopRealGps() {
      if (this.watchId !== null && 'geolocation' in navigator) {
        navigator.geolocation.clearWatch(this.watchId);
        this.watchId = null;
      }
    }

    _handlePosition(pos) {
      if (this.simMode) return;
      const { latitude, longitude, speed, heading, accuracy } = pos.coords;
      const now = pos.timestamp || Date.now();
      this.accuracyM = accuracy;

      let instantSpeedKmh = null;
      if (typeof speed === 'number' && !Number.isNaN(speed) && speed >= 0) {
        instantSpeedKmh = speed * 3.6;
      }

      let computedHeading = null;
      if (this.lastFix) {
        const dt = (now - this.lastFix.time) / 1000;
        const dist = global.AmpelEngine.haversineMeters(
          this.lastFix.lat,
          this.lastFix.lon,
          latitude,
          longitude
        );
        if (dt >= 0.4 && dist >= 1.5) {
          if (instantSpeedKmh === null) {
            instantSpeedKmh = (dist / dt) * 3.6;
          }
          computedHeading = global.AmpelEngine.bearingDegrees(
            this.lastFix.lat,
            this.lastFix.lon,
            latitude,
            longitude
          );
        }
      }

      if (instantSpeedKmh !== null) {
        // Rauschen unter 2 km/h als Stand behandeln
        const cleanSpeed = instantSpeedKmh < 2.2 ? 0 : Math.min(140, instantSpeedKmh);
        this.smoothedSpeedKmh = this.smoothedSpeedKmh * 0.45 + cleanSpeed * 0.55;
      }

      if (typeof heading === 'number' && !Number.isNaN(heading) && heading >= 0 && this.smoothedSpeedKmh >= 4) {
        this.headingDeg = heading;
      } else if (computedHeading !== null && this.smoothedSpeedKmh >= 4) {
        this.headingDeg = computedHeading;
      }

      this.lastFix = { lat: latitude, lon: longitude, time: now };

      this.onUpdate({
        lat: latitude,
        lon: longitude,
        speedKmh: this.smoothedSpeedKmh,
        headingDeg: this.headingDeg,
        accuracyM: this.accuracyM,
        isSimulated: false,
        timestamp: now
      });
    }

    setSimMode(enabled, dir) {
      this.simMode = enabled;
      if (dir && dir !== 'auto') this.simDir = dir;

      if (enabled) {
        this.stopRealGps();
        if (this.simTimer) clearInterval(this.simTimer);
        let lastTick = Date.now();
        this._emitSim();
        this.simTimer = setInterval(() => {
          const now = Date.now();
          const dt = (now - lastTick) / 1000;
          lastTick = now;

          // B304 Korridorlänge ca. 13.600 m zwischen Friedenspromenade und Rosenhof
          const totalMeters = 13600;
          const deltaFraction = ((this.simSpeedKmh / 3.6) * dt) / totalMeters;
          if (this.simDir === 'west') {
            this.simProgress -= deltaFraction;
            if (this.simProgress < 0) this.simProgress = 1;
          } else {
            this.simProgress += deltaFraction;
            if (this.simProgress > 1) this.simProgress = 0;
          }
          this._emitSim();
        }, 500);
      } else {
        if (this.simTimer) {
          clearInterval(this.simTimer);
          this.simTimer = null;
        }
        this.startRealGps();
      }
    }

    setSimSpeed(kmh) {
      this.simSpeedKmh = Number(kmh) || 0;
      if (this.simMode) this._emitSim();
    }

    setSimProgress(fraction) {
      this.simProgress = Math.max(0, Math.min(1, Number(fraction) || 0));
      if (this.simMode) this._emitSim();
    }

    setSimDirection(dir) {
      if (dir === 'east' || dir === 'west') {
        this.simDir = dir;
        if (this.simMode) this._emitSim();
      }
    }

    _emitSim() {
      // Interpoliert linear entlang der B304 Waldtrudering (48.1180, 11.6660) -> Vaterstetten (48.1030, 11.8450)
      const startLat = 48.1180;
      const startLon = 11.6660;
      const endLat = 48.1030;
      const endLon = 11.8450;

      const lat = startLat + (endLat - startLat) * this.simProgress;
      const lon = startLon + (endLon - startLon) * this.simProgress;
      const headingDeg = this.simDir === 'west' ? 278 : 98;

      this.onUpdate({
        lat,
        lon,
        speedKmh: this.simSpeedKmh,
        headingDeg,
        accuracyM: 5,
        isSimulated: true,
        simProgress: this.simProgress,
        timestamp: Date.now()
      });
    }
  }

  global.GpsTracker = GpsTracker;
})(window);
