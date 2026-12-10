<div align="center">

# nook

### *Skip the crowd. Find the hidden city.*

<a href="./design/README.md">
  <img src="./design/nook-poster.jpg" alt="nook — Skip the crowd, find the hidden city" width="420" />
</a>

<br />

<p>
  <strong>Skip the tourist traps and play the city like a live treasure hunt.</strong><br />
  <strong>nook</strong> is a real-time, phone-first photo and trail game for curious travelers and locals. Wander down quiet blocks to clear the city's fog of war, spot fellow explorers on a live radar, follow cropped photo clues along mystery breadcrumb trails, and snap hidden local gems for instant Polaroid stamps and weekly city bragging rights.
</p>

<br />

<a href="./design/README.md">
  <img src="./design/cta-design-button.svg" alt="Open nook Design & Mockups" />
</a>

<br />

[**Style Guide**](./design/style-guide.html) · [**Feature Mockups**](./design/mockups.html) · [**SVG Icon Sets**](./design/icons/) · [**Design Docs**](./design/README.md)

</div>

---

## Overview

A phone-first, real-time hidden-gem travel game built with React 19, TypeScript, Tailwind CSS v4, and Supabase (PostgreSQL, Realtime Postgres Changes + Presence + Broadcast, Storage, and Edge Functions), deployed to Vercel with automated CI/CD on push to `main`.

## Features

- **Live Radar & Fog of War (`RadarView`)**:
  - Interactive Fog-of-War street grid across **Lisbon**, **Kyoto**, and **San Francisco** (tap anywhere on the map, use N/S/E/W controls, or toggle live GPS).
  - **Realtime Explorer Presence**: fuzzed (~110m privacy offset) explorer blips synced across connected browsers via Supabase Realtime Presence, with one-tap **Ghost Mode** and 20-minute **Status Flares** (`☕ Espresso hunt`, `🎨 Mural run`, `🐈 Street cat watch`, etc.).
  - **Fresh Footprints & Crossed Paths (`+50 XP`)**: glowing dotted breadcrumb trails and proximity wave/high-five events (`🙌`, `👋`, `☕`, `⚡`).
  - **Live City Blitzes**: timed city-wide multiplier events with live countdowns.
- **Anti-Tourist-Trap Scoring & Crowd Graduation (`GemDetailSheet` + Postgres Triggers)**:
  - Rarity multipliers (`★ UNCHARTED 3x`, `● HIDDEN GEM 2x`, `⚡ LOCAL PICK 1.5x`, and cheeky `TOURIST TRAP +5`).
  - Overcrowded spots automatically graduate to `found_out` at 10+ snaps via `handle_gem_snap_insert()` in Postgres.
  - **↑ Worth the detour** voting grants passive royalty XP to discoverers and trail creators.
- **Arcade Camera & Developing Polaroid (`CameraView` + `analyze-snap`)**:
  - Live device camera (`getUserMedia`), mobile photo upload (`capture="environment"`), and built-in procedural Scene Synth viewfinder for desktop testing.
  - **Ghost Frame** overlay for **Angle Match (`+90 XP`)** and **Remix (`+65 XP`)** snaps.
  - Uploads JPEGs to the `nook-snaps` Supabase Storage bucket, scores via the `analyze-snap` Edge Function, and develops a Polaroid card in 1.45s.
- **Mystery Trails & Hot/Cold Compass (`TrailsView` + `TrailCreatorModal`)**:
  - Progressive mystery clues showing only the active stop (`CROPPED CLUE` zoomed focal crop) while keeping later stops locked.
  - **Hot & Cold Proximity Compass** with directional bearing, distance in meters, warmth progress meter, and optional Web Audio sonar beep.
  - **Drop Trail** creator to chain 2–4 gems with custom cropped clue coordinates.
- **City Passport & Split Leaderboards (`PassportView` + `LeaderboardView`)**:
  - Collectible 12-stamp SVG sticker book (24 custom duotone icons) and filterable Polaroid gallery.
  - 4 trip-friendly leaderboard splits: **This Week**, **Top Trailblazers**, **Deepest Cut**, and **Districts**.
- **3 Switchable Themes**: **Field Journal**, **After Hours** (night mode), and **Sunbaked Zine**.

## Local Setup

```bash
npm ci
cp .env.example .env.local
# Fill VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY in .env.local
npm run dev
```

Verify locally:

```bash
npm run typecheck
npm test
npm run build
```

## Supabase & Auto-Deploy Pipeline

- **Migrations** (`supabase/migrations/`):
  - `20261210000001_init_realtime_hellos.sql` & `20261210000002_grant_hello_signals_access.sql`: initial connectivity & Realtime setup
  - `20261210000004_nook_core_schema.sql`: `scouts`, `gems`, `gem_snaps`, `trails`, `trail_stops`, `trail_runs`, `city_blitzes`, `crossed_paths_events`, `fog_cells`, RPCs, triggers, RLS, and `supabase_realtime` publication
  - `20261210000005_nook_storage_and_seed.sql`: `nook-snaps` Storage bucket and starter seed data
- **Edge Functions** (`supabase/functions/`):
  - `health`: service health check
  - `analyze-snap`: anti-cheat frame validation, rarity multiplier & vibe tag scoring
- **GitHub Actions** (`.github/workflows/deploy.yml`): runs `verify` (`typecheck`, `test`, `build`) → `deploy-supabase` (applies unapplied SQL migrations & deploys all Edge Functions) → `deploy-vercel` (production deployment to Vercel).
