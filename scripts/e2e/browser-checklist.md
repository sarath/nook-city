# Browser smoke checklist — https://nook-city.vercel.app

Run on a 390x844 phone viewport, in an incognito profile (a fresh localStorage means a fresh scout).
Hook `console.error`/`console.warn`, `window.onerror`, `unhandledrejection` and `fetch` (log non-2xx responses) right after load.
Test data must use the `e2e_` prefix. Delete it afterwards: the scout rows, the gems and `nook-snaps` storage objects it made, any `gem_detour_votes` effects (`gems.detour_votes`, plus +15 royalty XP to the gem creator), and any crossed-paths +50 XP given to other scouts.

Last run: 2026-12-10 (prod build plus the local fixes below, re-checked on `vite` at localhost:5197).

| # | Step | Expect | Result |
|---|------|--------|--------|
| 1 | Load `/` | Field Guide onboarding dialog with a handle input, city picker and theme picker | PASS |
| 2 | Onboarding: handle `e2e_browser_k7`, Start Exploring | Dialog closes; `scouts.handle = '@e2e_browser_k7'` (claim_scout_handle 200) | PASS |
| 3 | Radar: map renders | "New York live radar map" with NYC street grid, East River, 3 TRAP zones, 21 gem markers (fogged ones show as glints), "2 live" realtime badge | PASS |
| 4 | Radar: district watermarks | 7 New York district labels, each in its own place | FIXED (they used to stack: Midtown East/Hell's Kitchen and Turtle Bay/Midtown South were drawn on top of each other) |
| 5 | Radar: tap map to walk | Player moves, FOG CLEARED goes from 14% to 28%, `fog_cells` upsert 201 | PASS |
| 6 | Radar: open gem sheet (Tudor City Greens) | Photo, hot/cold distance (1554m S, COLD), XP breakdown, Crowd Meter "2 / 10 snaps", recent snappers | PASS |
| 7 | Radar: vote "Worth the detour" | Button changes to "✓ Worth the detour (20)" with aria-pressed; `vote_gem_detour` 200; row in `gem_detour_votes` | PASS |
| 8 | Camera: Snap Scene (procedural synth) | "FRAME LOCKED · JPEG READY" preview; button changes to "Publish Gem" | PASS |
| 9 | Camera: Publish Gem | analyze-snap 200, storage upload 200, gems 201, gem_snaps 201, then the Polaroid reveal: "Stamped to Passport!", UNCHARTED 3x, XP breakdown (50 x3 = 150, then +30 First Discovery, +40 Zero tourists, +35 Golden hour = +255, "verified by analyze-snap") | PASS |
| 10 | Passport (from "View in Passport") | Stamps 3/12 (Espresso Scout, First Find, Golden Hour); "My Snaps (1)" shows the new Polaroid; Total XP updated | PASS |
| 11 | Trails: list New York trails | 3 trails; Start Hunt on "Whispers & Sake" | PASS |
| 12 | Trails: active hunt | Stop 1/4 clue "Read the Sidewalk" + hint, hot/cold "WARM 333m S", Signal Warmth 56%, check-in gated at 140m | PASS (the cropped clue is a gradient placeholder because the seed stop and gem have no `photo_url`) |
| 13 | Leaderboards: Weekly / Trailblazers / Deepest Cut / Districts | All 4 tabs render; YOU row is highlighted on Weekly ("#10 of 47") and Deepest Cut (unranked, "1 more to rank"); Trailblazers has no YOU row because the scout has no trails; Districts lists 7 NYC districts | PASS |
| 14 | Theme switch Journal / Night / Zine | `html[data-theme]` changes to journal / afterhours / zine, `--nook-bg` and the root background change, pressed state and `nook_theme_v1` are saved | PASS |
| 15 | City switch New York to Lisbon to New York | Map aria-label and the gem list change (6 Lisbon spots), then switch back | PASS |
| 16 | Tab switch scroll position | Each tab opens at the top | FIXED (Camera used to open about 400px down, mid-form, because it kept Radar's scroll) |
| 17 | Console / network errors | No console errors or uncaught exceptions. Non-2xx responses below | See notes |

## Non-2xx responses seen

- `POST /rest/v1/gems` 409: `gems_scout_id_fkey`. My scout row was deleted while the tab was open, by another concurrent verifier's `e2e%` cleanup. The snap had already gone to storage by then, which left an orphan object. Reloading recovered: the app re-created the scout from its `client_token`. This happened because of the test setup. The app has no way to recover mid-session when its scout row disappears.
- `POST /rest/v1/rpc/record_crossed_paths` 400 (seen 2 times, silently swallowed by the client). I could not reproduce it while capturing the response body. A deleted or random peer id returns 409, not 400. The likely cause is a presence peer from another test with a bad payload. Not fixed.

## Fixes

- `src/components/nook/RadarView.tsx`: district watermarks now sit at the centroid of each district's gems (projected with `coordsToMapXY` and clamped to the map). The fixed 5-slot `DISTRICT_ANCHORS` table is now only the fallback for districts with no gems.
- `src/App.tsx`: `window.scrollTo({ top: 0 })` on every `activeTab` change. Skipped under jsdom.
