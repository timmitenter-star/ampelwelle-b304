# AmpelWelle B304 (iPhone PWA)

Progressive Web App zur manuellen Erfassung von Rot-/Grün-Zeiten, Live-Countdown-Anzeige und Grüne-Welle-Empfehlung entlang der **Wasserburger Landstraße / B304 (Waldtrudering – Haar – Vaterstetten)**.

## So bekommst du die App aufs iPhone (ohne Mac / ohne App Store)

> **Wichtig:** iPhone Safari erlaubt GPS (`Geolocation`) und das Offline-Speichern als App nur über eine **HTTPS-Adresse**.

1. **Auf GitHub Pages online stellen (ohne Git-Installation per Browser):**
   - Erstelle auf [https://github.com](https://github.com) ein neues **Public**-Repository (z. B. `ampelwelle-b304`).
   - Klicke auf **„uploading an existing file“** (oder **Add file → Upload files**).
   - Öffne den Ordner `AmpelWelle-PWA` und ziehe **alle Dateien und Unterordner darin** (`index.html`, `manifest.json`, `styles.css`, `sw.js`, `.nojekyll`, `js/`, `icons/`) in das Upload-Feld → **Commit changes**.
   - Gehe im Repository auf **Settings → Pages** → unter *Build and deployment* bei **Source** `Deploy from a branch` wählen, Branch `main` und Ordner `/ (root)` → **Save**.
   - Nach ~1 Minute ist die App unter `https://<dein-username>.github.io/ampelwelle-b304/` per HTTPS erreichbar.

2. **Auf dem iPhone als App installieren:**
   - Öffne den HTTPS-Link in **Safari** auf deinem iPhone.
   - Tippe unten auf das **Teilen-Symbol** (Quadrat mit Pfeil nach oben) → **„Zum Home-Bildschirm“** → **Hinzufügen**.
   - Starte **AmpelWelle** vom Home-Bildschirm und erlaube den **Standortzugriff (GPS)** beim ersten Öffnen.

## Funktionen im Überblick

- **Fahrt-Modus (Grüne Welle + Live-Countdown):**
  - Zeigt Entfernung zur nächsten Ampel, aktuelle Phase (**GRÜN / BALD ROT / ROT**) mit Restsekunden und Balken.
  - Berechnet anhand von Geschwindigkeit, Entfernung und Tempolimit eine **Grüne-Welle-Empfehlung** (Tempo halten, leicht beschleunigen innerhalb des Limits oder ausrollen).
  - **1-Tap-Sync (`⚡ Jetzt GRÜN (Sync)` / `🔴 Jetzt ROT (Sync)`):** Wenn sich eine Ampel wegen Tageszeitprogramm (Berufsverkehr / Abend) verschoben hat, genügt ein Tipp beim Umschalten, um den Countdown sofort wieder exakt zu synchronisieren.
  - **Automatische Richtungserkennung** (Waldtrudering → Vaterstetten vs. Vaterstetten → Waldtrudering), auch manuell umschaltbar.
  - **☀️ Wach-Button:** Hält das iPhone-Display während der Fahrt aktiv (Wake Lock).

- **Messen-Modus (`⏱️ Messen`):**
  - Große Stoppuhr-Buttons (**`🔴 Jetzt ROT`** / **`🟢 Jetzt GRÜN`**) zum bequemen Einmessen vor Ort (am besten durch den Beifahrer).
  - **`📍 Aktuelles GPS hier speichern`** speichert exakt deine aktuelle Haltelinien-Position für die gewählte Ampel.

- **B304-Startvorlage (`📍 Ampeln`):**
  - 8 typische Kreuzungen zwischen Waldtrudering (Friedenspromenade) und Vaterstetten (Rosenhofkreuzung) sind bereits als editierbare Vorlage angelegt.
  - **Demo-Modus:** Über den Button **`Demo`** oben rechts kannst du die komplette Grüne-Welle-Anzeige schon zu Hause am Schreibtisch testen.

## Hinweis zur Verkehrssicherheit

Bedienung (insbesondere manuelles Stoppen von Ampelzeiten) bitte nur im Stand oder durch einen Beifahrer vornehmen.
