# nook — Brand Style Guide, Game Ideation & Visual Assets

> **Skip the crowd. Find the hidden city.**  
> A real-time, phone-first hidden-gem photo and trail game for curious travelers and locals.

---

## Contents

- [mockups.html](./mockups.html) — Interactive HTML mockups for all 6 core features (Live Radar & Fog of War, Arcade Camera & Polaroid Reveal, Hot & Cold Compass, Mystery Trails & Royalties, City Passport, and Weekly Leaderboards & Blitz) with 3-theme switching.
- [style-guide.html](./style-guide.html) — Self-contained interactive style guide (brand lockup, tokens, 3 UI samples, interactive 24-icon switcher, and poster showcase).
- [tokens.css](./tokens.css) — CSS custom properties and tactile component utilities for all three themes.
- [nook-poster.jpg](./nook-poster.jpg) — Launch poster artwork (`3:4` risograph field-journal illustration).
- [cta-design-button.svg](./cta-design-button.svg) — Tactile CTA button graphic used in the root README.
- [icons/hud/](./icons/hud/) — Set A: 12 Radar, Camera HUD & Social vector icons (`24x24` grid, `2px` round stroke + duotone accent).
- [icons/stamps/](./icons/stamps/) — Set B: 12 Hidden Gem Stamps & Vibe Badge vector icons.

---

## 1. Core Game Concept & Mechanics

### The Anti-Tourist-Trap Twist
- **Fog of War City Map:** Every city starts shrouded in stylized fog. Physically walking clears fog around you in real time, revealing faint glints where other scouts dropped spots or trails.
- **Rarity & Crowd Multipliers:** Snapping well-known tourist landmarks gives a cheeky `Tourist Trap (+5)` stamp. Quiet alleys and untouched corners earn `Uncharted (3x)` or `First Discovery` bonuses.
- **Gem Graduation:** When a hidden gem accumulates too many recent check-ins (e.g. 30+ in a week), it "graduates" to *Found Out* and its point yield drops—constantly pushing players toward new blocks instead of overcrowding one cafe.

### Phone-First Toy Loop
1. **Camera + Radar Home:** Launches straight into a viewfinder + corner radar mini-map with a thumb-zone shutter button.
2. **Hot & Cold Compass:** No turn-by-turn map lines—guides you to a spot via a pulsing proximity ring, directional bearing, and haptic heartbeat.
3. **Instant Polaroid Reveal:** Photos "develop" in ~1.5s with AI-evaluated vibe tags (*Zero Tourists in Frame*, *Golden Hour*, *Street Cat Spotted*) and stamp into your **City Passport**.

### Real-Time Presence & Trails
- **Fuzzed Explorer Blips:** Live active players appear on the city map fuzzed by ~100–150m for privacy (plus one-tap Ghost Mode).
- **Live Status Flares:** Broadcast 20-minute intentions (`☕ Espresso hunt`, `🎨 Mural run`, `🌮 Street food`).
- **Crossed Paths Bonus:** Two players crossing nearby in real time trigger a `Crossed Paths! +50` buzz and 1-tap high-five.
- **Mystery Breadcrumbs:** Trails only reveal the next stop's distance and a cropped photo clue; snapping the match unlocks the next leg.
- **Trail Royalties:** Trail creators earn passive points whenever travelers complete and upvote (*"Worth the detour"*) their gems or trails.
- **Trip-Friendly Leaderboards:** Weekly resetting city boards (*This Week's Explorers*, *Top Trailblazers*, *Deepest Cut*, *Neighborhood Scouts*) so short-trip tourists can compete fairly.

---

## 2. Visual Identity & Style Guide

- **Aesthetic Direction:** *Tactile Handheld Radar Toy × Analog Polaroid Passport.* High contrast outdoors, chunky `2px` ink borders with `3px` hard offset shadows that squish `-2px` on press.
- **Typography:**
  - **Display / UI:** `Plus Jakarta Sans` (or rounded geometric sans fallback)
  - **Telemetry / Coordinates / XP:** `JetBrains Mono` with tabular numerals
- **Radii & Motion:** `16px` cards, `999px` stamp pills, `24px` bottom sheets, `180ms` spring snap, `1.5s` Polaroid develop curve.

---

## 3. Three Theme Samples

| # | Theme | Vibe | Key Tokens | Best For |
|---|---|---|---|---|
| **01** | **Field Journal** *(Recommended)* | Sunny paper, espresso ink, Polaroid charm | `#F7F3E9` Paper · `#1C1B18` Ink · `#FF5A36` Flare · `#2D7A5E` Moss · `#F2B705` Amber | Default daytime outdoor legibility |
| **02** | **After Hours** | OLED night radar, phosphor telemetry | `#0E1116` Asphalt · `#171C24` Smoked · `#36E5A3` Mint · `#FF6B3D` Tangerine | Automatic sunset / night blitz mode |
| **03** | **Sunbaked Zine** | Editorial travel zine, high-contrast blocks | `#F2ECE1` Bone · `#121629` Midnight · `#2653EB` Cobalt · `#FFBD1B` Marigold | Bold campaign / city-guide events |

---

## 4. Custom SVG Icon Sets (`24×24`, `2px` Round Stroke)

- **Set A — Radar, Camera HUD & Social (`design/icons/hud/`):**  
  `nook-pin`, `radar`, `shutter`, `trail`, `passport`, `crown`, `flare`, `crossed`, `ghost`, `compass`, `fog-clear`, `detour-up`
- **Set B — Hidden Gem Stamps & Vibe Badges (`design/icons/stamps/`):**  
  `alley`, `espresso`, `mural`, `courtyard`, `bookshop`, `rooftop`, `street-cat`, `noodles`, `quirky-spot`, `golden-hr`, `first-find`, `no-traps`

---

## 5. Launch Poster (`design/nook-poster.jpg`)

- **Art Direction:** `3:4` risograph illustration viewed from inside a shaded cobblestone archway into a hidden sun-dappled courtyard with a tiled walk-up espresso window, potted ferns, ginger cat, terracotta radar ping, and dotted breadcrumb trail—while distant tourists walk past unaware.
- **Headline Lockup:** `nook` / `SKIP THE CROWD · FIND THE HIDDEN CITY`
