# WS ATLAS — War Selection community archive

![Unofficial fan project](https://img.shields.io/badge/unofficial-fan%20project-lightgrey)
![No affiliation with Glyph Worlds](https://img.shields.io/badge/affiliation-none%20with%20Glyph%20Worlds-lightgrey)

**WS ATLAS** is an unofficial, community-run companion site for the real-time strategy game
**War Selection**. It gathers maps, mods, unit and research data, replay analysis, leaderboards and
Steam player statistics in one place, in French, English and Chinese.

- Live site: **https://stats.warselection.fr**
- Repository: `AdrienRmd/War_Selection_Modding`
- Upstream project: [`AustinLiu5567/ws-lab`](https://github.com/AustinLiu5567/ws-lab) — WS ATLAS
  started as a snapshot of ws-lab (website v8) and keeps tracking it.

> **Unofficial fan project — no affiliation with Glyph Worlds.** War Selection names, game data and
> imagery belong to their respective rights holders. See [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).

## Features

| Area | What it offers |
|------|----------------|
| Map archive | 172 collected community maps with codes, previews, authors and test notes (`/maps`) |
| Unit archive | 453 units browsable by era: raw stats, weapons, armour, official names (`/units`) |
| Research archive | 156 researches with descriptions and unlocked units (`/researches`) |
| Modding tree | ~9,063 game parameter nodes, expandable node by node with path search (`/modding`) |
| Mod workbench | Pick a base unit, tune values, export Lua (`/workbench`, simplified mode in `/workbench/simple`) |
| Mod library | Curated and community-submitted mods with moderation (`/mods`) |
| Replay analysis | Paste a replay code; data is fetched from the official game API (`games-api.warselect.io`) only (`/replay`) |
| Players & rankings | Player profiles, leaderboards and season statistics (`/players`, `/season-statistics`) |
| Steam charts | Live concurrent players, 24 h peak, all-time record and monthly history (`/steam`); the live count is also shown on the home page |

Archive counters are never hard-coded: they are derived from the embedded dataset indexes and refreshed
at runtime from `/wus-data/updated-at.json` when available.

## Tech stack

- **Next.js 16 / React 19** built with **vinext** into a Cloudflare **Workers** bundle (`dist/`).
- Served by **wrangler** in local mode (`wrangler dev --local`) behind an Apache reverse proxy.
- **D1** (SQLite) for accounts, submissions, replays and Steam samples; **R2** for uploaded files.
  Logical binding names (`DB`, `BUCKET`) are declared in `.openai/hosting.json`.
- Schema migrations with **Drizzle** (`drizzle/`), tests with **Vitest**, linting with ESLint.
- Game datasets are **static files** served under `/wus-data` (not bundled in the Worker).

## Getting started

Local setup, the build guard, database migrations and the development server are documented in
**[DEVELOPMENT.md](DEVELOPMENT.md)**. In short:

```sh
npm run install:ci          # install from the lockfile
WS_ATLAS_DEPLOY=1 npm run build   # build is locked by scripts/guard-build.mjs
npm run dev                 # local dev server (port 5173)
```

Useful checks:

```sh
npx tsc --noEmit
npm run lint
npm test
```

## Data pipeline

- Game data comes from a **versioned dataset** (`ds-<timestamp>-v<version>-b<build>`), produced
  outside this repository and published by `wus-publish`.
- When the published dataset changes, `scripts/site-refresh-on-data.sh` regenerates every site index,
  runs the tests and only then commits and redeploys. Unchanged dataset = no-op.
- Steam player counts are sampled every 10 minutes from the official Steam API by
  `scripts/steam-collect.mjs` (systemd user timer, see `deploy/vps/`) and stored in D1; monthly history
  is seeded from `db/seeds/`.

## Project layout

```text
app/          routes, pages, API handlers and stylesheets
components/   React components (UI, replay, workbench, Steam charts…)
lib/          data access, i18n dictionaries (lib/french.ts, lib/english.ts), replay parser
db/, drizzle/ schema, seeds and migrations (schema only, no production data)
scripts/      build helpers, data refresh and collectors
deploy/       server deployment scripts and units
tests/        Vitest suites
```

## Security

- Read **[SECURITY.md](SECURITY.md)** before running or hosting the site. Authentication currently
  relies on identity headers from a trusted gateway: never expose the development server or deploy it
  behind an untrusted public host.
- Never commit `.env`, `.dev.vars`, keys, runtime state (`.wrangler/`), user uploads or production exports.
- Uploaded Lua/ZIP files are stored, never executed.

## Licensing and third-party content

No blanket open-source licence applies to this repository. Game data, maps, community images, the
replay parser port and vendored design assets each keep their own terms — see
**[THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)** before redistributing anything.

## Credits

- Upstream WS ATLAS / ws-lab by **AustinLiu5567**.
- Replay parser ported from **IbubussI / wsunitstats-static**; replay page design and icons reused from
  **WS Replay Stats** by malticNL (details in THIRD_PARTY_NOTICES.md).
- Map and mod authors from the War Selection community.

War Selection is developed by Glyph Worlds. This project is not endorsed by or affiliated with them.
