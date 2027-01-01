# Third-Party Notices

Syrtis itself is licensed under **GNU Affero General Public License v3.0 only (`AGPL-3.0-only`)**. See [`./LICENSE`](./LICENSE).

The third-party games bundled under `public/games/` and `server/browserquest/` remain subject to their respective upstream licenses below. Each game's original license file is preserved inside its directory.

---

## Summary

| Game | Upstream Repository | Author / Copyright | License | Preserved License File |
| --- | --- | --- | --- | --- |
| Tetris | https://github.com/MehmetMHY/tetris | Copyright (c) 2026 Mehmet Yilmaz | `MIT` | [`public/games/tetris/LICENSE`](./public/games/tetris/LICENSE) |
| A Dark Room | https://github.com/doublespeakgames/adarkroom | Michael Townsend & contributors (`doublespeakgames`) | `MPL-2.0` | [`public/games/adarkroom/LICENSE.md`](./public/games/adarkroom/LICENSE.md) |
| Trimps | https://github.com/Trimps/Trimps.github.io | Copyright (C) 2025 Zach Hood (`Greensatellite`) | `GPL-3.0-or-later`\* | [`public/games/trimps/license.txt`](./public/games/trimps/license.txt) |
| HexGL | https://github.com/BKcore/HexGL | Copyright (c) 2015 Thibaut Despoulain | `MIT` | [`public/games/hexgl/LICENSE`](./public/games/hexgl/LICENSE) |
| Particle Clicker | https://github.com/particle-clicker/particle-clicker | Copyright (c) 2014-2016 Igor Babuschkin, Kevin Dungs, Tadej Novak, Gabor Biro | `MIT` | [`public/games/particle-clicker/LICENSE`](./public/games/particle-clicker/LICENSE) |
| BrowserQuest (code) | https://github.com/mozilla/BrowserQuest | Mozilla & Little Workshop | `MPL-2.0` | [`public/games/browserquest/LICENSE`](./public/games/browserquest/LICENSE), [`server/browserquest/LICENSE`](./server/browserquest/LICENSE) |
| BrowserQuest (assets) | https://github.com/mozilla/BrowserQuest | Mozilla & Little Workshop (`http://www.littleworkshop.fr`) | `CC-BY-SA-3.0` | [`public/games/browserquest/LICENSE`](./public/games/browserquest/LICENSE) |

\* The header comment in `public/games/trimps/index.html` declares `GPL-3.0-or-later` (`GNU General Public License ... version 3 of the License, or (at your option) any later version`), while the upstream repository's `license.txt` file contains the `GPL-2.0` text. Both are preserved unmodified as distributed upstream.

---

## Detailed Notices & Modification Logs

### 1. Tetris (`MehmetMHY/tetris`) — MIT License

- **Source:** https://github.com/MehmetMHY/tetris
- **License text:** [`public/games/tetris/LICENSE`](./public/games/tetris/LICENSE)
- **Copyright:** `Copyright (c) 2026 Mehmet Yilmaz`
- **Modifications in `public/games/tetris/index.html`:**
  - Removed standalone service worker registration (`sw.js`) and manifest link so it does not collide with Syrtis's PWA/proxy service workers.
  - Added `postMessage` handlers for `SYRTIS_GAMES_MUTE` and `SYRTIS_GAMES_TAB_ACTIVE` (pause/mute integration).
  - Replaced line-clear MP3 playback with a synthesized Web Audio sine chime.

---

### 2. A Dark Room (`doublespeakgames/adarkroom`) — MPL-2.0

- **Source:** https://github.com/doublespeakgames/adarkroom
- **License:** Mozilla Public License Version 2.0 ([`public/games/adarkroom/LICENSE.md`](./public/games/adarkroom/LICENSE.md), https://www.mozilla.org/en-US/MPL/2.0/)
- **Attribution:** A Dark Room by Michael Townsend and contributors (`doublespeakgames`).
- **Modifications (available in Source Code Form in this repository):**
  - `public/games/adarkroom/index.html`: switched jQuery directly to bundled `lib/jquery.min.js` and removed Google Analytics (`gtag.js`).
  - `public/games/adarkroom/script/engine.js`: disabled redirects to missing standalone `browserWarning.html` / `mobileWarning.html` pages so the game runs inside the embedded viewport (including on mobile/tablet user agents).

---

### 3. Trimps (`Trimps/Trimps.github.io`) — GPL-3.0-or-later

- **Source:** https://github.com/Trimps/Trimps.github.io
- **License:** GNU General Public License v3.0 or later (declared in `public/games/trimps/index.html`; upstream `license.txt` containing GPL-2.0 text is also preserved unmodified at [`public/games/trimps/license.txt`](./public/games/trimps/license.txt)).
- **Copyright:** `Copyright (C) 2025 Zach Hood`
- **Modifications:** None. Distributed unmodified as static files in `public/games/trimps/`.

---

### 4. HexGL (`BKcore/HexGL`) — MIT License

- **Source:** https://github.com/BKcore/HexGL
- **License text:** [`public/games/hexgl/LICENSE`](./public/games/hexgl/LICENSE)
- **Copyright:** `Copyright (c) 2015 Thibaut Despoulain`
- **Modifications in `public/games/hexgl/index.html`:**
  - Changed favicon reference from external `http://hexgl.bkcore.com/favicon.png` to local `favicon.png`.
  - Removed legacy Google Analytics (`_gaq`) snippet.

---

### 5. Particle Clicker (`particle-clicker/particle-clicker`) — MIT License

- **Source:** https://github.com/particle-clicker/particle-clicker
- **License text:** [`public/games/particle-clicker/LICENSE`](./public/games/particle-clicker/LICENSE)
- **Copyright:** `Copyright (c) 2014-2016 Igor Babuschkin, Kevin Dungs, Tadej Novak, Gabor Biro`
- **Modifications in `public/games/particle-clicker/index.html`:**
  - Replaced Google Analytics loader with a no-op `ga()` stub and removed `js/analytics.js`.
  - Changed protocol-relative (`//`) CDN links to explicit `https://`.

---

### 6. BrowserQuest (`mozilla/BrowserQuest`) — MPL-2.0 (Code) / CC-BY-SA 3.0 (Content)

- **Source:** https://github.com/mozilla/BrowserQuest
- **Attribution:** Mozilla presents an HTML5 mini-MMORPG by **Little Workshop** (http://www.littleworkshop.fr).
- **Code License:** Mozilla Public License Version 2.0 (https://www.mozilla.org/en-US/MPL/2.0/). Preserved at [`public/games/browserquest/LICENSE`](./public/games/browserquest/LICENSE) and [`server/browserquest/LICENSE`](./server/browserquest/LICENSE).
- **Content / Assets License (sprites, tiles, audio, maps, fonts):** Creative Commons Attribution-ShareAlike 3.0 Unported (`CC-BY-SA 3.0`, https://creativecommons.org/licenses/by-sa/3.0/). Assets are distributed unmodified in `public/games/browserquest/`.
- **Modifications to MPL-2.0 code (available in Source Code Form in this repository):**
  - `public/games/browserquest/js/gametypes.js`: copied from upstream `shared/js/gametypes.js`.
  - `public/games/browserquest/js/game.js`: updated RequireJS module path to `'gametypes'` and configured direct WebSocket connection (`dispatcher = false`).
  - `public/games/browserquest/js/gameclient.js`: connected to same-origin `ws(s)://<host>/games/browserquest/ws` and replaced `alert()` calls with `log.error()`.
  - `public/games/browserquest/config/config_build.json` and `config_local.json`: added local config stubs for direct connection.
  - `server/browserquest/server/js/vendor/`: replaced legacy npm dependencies with local shims (`underscore.js` from BrowserQuest's bundled Underscore.js 1.1.7, `log.js`, `sanitizer.js`).
  - `server/browserquest/server/js/*.js`: updated `require()` paths to reference `./vendor/*` and removed unused `main.js` / `metrics.js`.
  - `server/browserquest/server/js/ws.js`: adapted WebSocket server to Syrtis's installed `ws` library.
  - `server/browserquest/server/js/map.js`: fixed missing comma in `var` declaration and replaced removed Node.js v0.4 `path.exists` with `fs.access`.
  - `server/browserquest/attachBrowserQuest.ts`: added Syrtis integration wrapper (lazy world boot, `/games/browserquest/ws`, `/games/browserquest/status`).

#### Bundled Library inside BrowserQuest
- **Underscore.js 1.1.7** (`public/games/browserquest/js/lib/underscore.min.js`, `server/browserquest/server/js/vendor/underscore.js`)
  - `Copyright (c) 2011 Jeremy Ashkenas, DocumentCloud Inc.`
  - License: MIT License.
